-- Foto → Handschrift: Tageslimit für die KI-Erkennung (POST /api/tafel, scripts/tafel-handler.mjs).
-- Der Server ruft public.tafel_take(p_limit) mit dem Anmelde-Token des Nutzers auf: die Funktion zählt
-- eine Erkennung für auth.uid() und sagt, ob heute noch eine frei ist. Die Zähltabelle liegt im Schema
-- "private" und ist über die API weder lesbar noch änderbar; gespeichert werden nur Nutzer-ID, Tag, Anzahl
-- (keine Bilder, keine Texte). Einspielen: im Supabase-SQL-Editor ausführen (Migrationen "handschrift_tafel" und
-- "handschrift_tafel_rls"; beides ist im Dezember 2026 in der echten Datenbank eingespielt worden).
--
-- ÄNDERUNG 15.12.2026 (Sicherheitsprüfung) – Datei NOCH EINMAL ausführen, dann den Server-Schlüssel setzen:
--   Bisher konnte jedes Konto public.tafel_take direkt über die Supabase-API aufrufen (z. B. 500-mal mit p_limit 500)
--   und damit das Gesamtlimit für ALLE Konten aufbrauchen – die KI-Erkennung wäre für den Rest des Tages für alle aus.
--   Jetzt zählt die Funktion nur noch, wenn der Aufruf den Server-Schlüssel im Header „x-tafel-key“ mitbringt; den
--   kennt nur der Cloudflare-Worker (Secret TAFEL_KEY). In der Datenbank liegt nur seine SHA-256-Prüfsumme.
--   1. Zufälligen Schlüssel erzeugen, z. B.:  openssl rand -hex 32
--   2. Hier im SQL-Editor:                    select private.set_tafel_key('<Schlüssel>');
--   3. Beim Worker:                           npx wrangler secret put TAFEL_KEY   (denselben Schlüssel eingeben)
--   Solange Schritt 2 oder 3 fehlt, lehnt die Funktion ab und die KI-Erkennung bleibt aus (der Worker meldet
--   „nicht verfügbar“, die Erkennung auf dem Gerät geht weiter). Den Schlüssel NICHT in dieses Repository schreiben.

create schema if not exists private;
revoke all on schema private from anon, authenticated;

create table if not exists private.tafel_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null default current_date,
  count   integer not null default 0,
  primary key (user_id, day)
);
revoke all on private.tafel_usage from anon, authenticated;
-- zusätzliche Absicherung wie bei den übrigen Tabellen in "private": Row Level Security an, keine Policies
-- (die Funktion unten läuft als Eigentümer und ist davon nicht betroffen)
alter table private.tafel_usage enable row level security;

-- Server-Schlüssel des Workers (nur als SHA-256). Setzen/ändern nur im SQL-Editor: select private.set_tafel_key('…');
create table if not exists private.tafel_key (
  id         int primary key default 1 check (id = 1),
  hash       bytea not null,
  updated_at timestamptz not null default now()
);
alter table private.tafel_key enable row level security;
revoke all on private.tafel_key from public, anon, authenticated;

create or replace function private.set_tafel_key(k text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if k is null or length(k) < 32 then
    raise exception 'Der Server-Schlüssel braucht mindestens 32 Zeichen (z. B. openssl rand -hex 32).';
  end if;
  insert into private.tafel_key (id, hash) values (1, sha256(convert_to(k, 'UTF8')))
  on conflict (id) do update set hash = excluded.hash, updated_at = now();
end;
$$;
revoke all on function private.set_tafel_key(text) from public, anon, authenticated;

create or replace function public.tafel_take(p_limit integer default 30)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  lim integer := greatest(1, least(coalesce(p_limit, 30), 500));
  -- Gesamtgrenze für ALLE Konten zusammen pro Tag. Konten sind gratis (und lassen sich per Skript anlegen), das
  -- Limit je Konto allein schützt also nicht vor Kostenmissbrauch. Bei Bedarf anpassen (Kosten je Foto: siehe README).
  global_cap constant integer := 500;
  -- Header der Anfrage (PostgREST); fehlt beim Aufruf im SQL-Editor
  sent text := nullif(coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json ->> 'x-tafel-key', '');
  n integer;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  -- Nur der eigene Server darf zählen (siehe ÄNDERUNG oben). Ohne passenden Schlüssel: nichts zählen, nichts speichern.
  if sent is null or not exists (select 1 from private.tafel_key k where k.id = 1 and k.hash = sha256(convert_to(sent, 'UTF8'))) then
    return json_build_object('ok', false, 'error', 'key', 'used', 0, 'limit', lim);
  end if;
  if (select coalesce(sum(count), 0) from private.tafel_usage where day = current_date) >= global_cap then
    return json_build_object('ok', false, 'used', 0, 'limit', lim, 'global', true);
  end if;
  -- alte Tage aufräumen (alle Konten: Zähler älter als 7 Tage braucht niemand mehr – Speicherbegrenzung)
  delete from private.tafel_usage where day < current_date - 7;
  insert into private.tafel_usage (user_id, day, count) values (uid, current_date, 0)
    on conflict (user_id, day) do nothing;
  update private.tafel_usage set count = count + 1
    where user_id = uid and day = current_date and count < lim
    returning count into n;
  if n is null then
    select count into n from private.tafel_usage where user_id = uid and day = current_date;
    return json_build_object('ok', false, 'used', n, 'limit', lim);
  end if;
  return json_build_object('ok', true, 'used', n, 'limit', lim);
end;
$$;

revoke all on function public.tafel_take(integer) from public, anon;
grant execute on function public.tafel_take(integer) to authenticated;

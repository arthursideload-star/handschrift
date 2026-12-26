-- Foto → Handschrift: Tageslimit für die KI-Erkennung (POST /api/tafel, scripts/tafel-handler.mjs).
-- Der Server ruft public.tafel_take(p_limit) mit dem Anmelde-Token des Nutzers auf: die Funktion zählt
-- eine Erkennung für auth.uid() und sagt, ob heute noch eine frei ist. Die Zähltabelle liegt im Schema
-- "private" und ist über die API weder lesbar noch änderbar; gespeichert werden nur Nutzer-ID, Tag, Anzahl
-- (keine Bilder, keine Texte). Einspielen: im Supabase-SQL-Editor ausführen (Migrationen "handschrift_tafel" und
-- "handschrift_tafel_rls"; beides ist im Dezember 2026 in der echten Datenbank eingespielt worden). Ist das schon
-- geschehen, reicht für die neuen Grenzen supabase/tafel-limit.sql (gleiche Funktion wie unten).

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

create or replace function public.tafel_take(p_limit integer default 10)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  -- Grenze je Konto und Tag. Sie steht HIER und nicht im Aufruf: Jedes angemeldete Konto kann diese Funktion direkt über
  -- die API aufrufen und dabei p_limit frei wählen. p_limit kann die Grenze nur senken, nie anheben (es bleibt, damit
  -- der Server vor und nach dem Einspielen gleich funktioniert).
  max_per_user constant integer := 10;
  -- Grenze für ALLE Konten zusammen pro Tag. Konten sind gratis (und lassen sich per Skript anlegen), das Limit je Konto
  -- allein schützt also nicht vor Kosten: 50 Fotos sind geschätzt 3 bis 11 $ am Tag (Kosten je Foto: siehe README).
  global_cap constant integer := 50;
  lim integer := greatest(1, least(coalesce(p_limit, max_per_user), max_per_user));
  n integer;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if (select coalesce(sum(count), 0) from private.tafel_usage where day = current_date) >= global_cap then
    return json_build_object('ok', false, 'used', 0, 'limit', lim, 'global', true);
  end if;
  -- alte Tage aufräumen (nur eigene Zeilen, klein gehalten)
  delete from private.tafel_usage where user_id = uid and day < current_date - 7;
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

-- Live-Dashboard (dashboard/index.html) hinter einem Login.
-- Nur Summen und Zeitpunkte, keine Namen/E-Mails – und nur nach Anmeldung mit dem Zugangscode.
--
-- Ablauf:
--   1. Diese Datei einmal im Supabase-SQL-Editor ausführen.
--   2. Zugangscode setzen (NICHT in dieses Repo schreiben, es ist öffentlich):
--        select private.set_dashboard_password('…');
--      Derselbe Befehl ändert den Code später; dabei werden alle offenen Sitzungen abgemeldet.
--
-- public.dashboard_login(pw)      → { ok, token } oder { ok:false, error: wrong|locked|no_password }
-- public.dashboard_stats(token)   → Zahlen, oder { error: 'auth' } ohne gültige Sitzung
-- public.dashboard_logout(token)  → beendet die Sitzung
-- public.ping()                   → App meldet „bin online“ (angemeldete Nutzer, ca. jede Minute)
-- public.log_export(kind)         → App zählt einen Export (png | pdf | goodnotes)
-- Schutz gegen Raten: nach 10 falschen Codes in 15 Minuten von derselben IP (nur als SHA-256 gespeichert)
-- pausiert der Login für diese IP, nach 200 falschen Codes insgesamt für alle. Sitzungen gelten 7 Tage.
-- Der Code liegt nur als bcrypt-Hash in der Datenbank, Sitzungen nur als SHA-256 ihres Tokens.
--
-- Rückgängig:
--   drop function public.dashboard_login(text), public.dashboard_stats(text), public.dashboard_logout(text),
--                 private.set_dashboard_password(text), private.client_key();
--   drop table private.dashboard_secret, private.dashboard_sessions, private.dashboard_fails;
--   drop function public.ping(), public.log_export(text); drop table private.presence, private.exports;
--
-- Diese Datei darf mehrfach ausgeführt werden (Zugangscode und Sitzungen bleiben erhalten).

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Die alte, öffentlich aufrufbare Version ohne Login entfernen.
drop function if exists public.dashboard_stats();

create table if not exists private.dashboard_secret (
  id         int primary key default 1 check (id = 1),
  hash       text not null,
  updated_at timestamptz not null default now()
);
create table if not exists private.dashboard_sessions (
  token_hash bytea primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table if not exists private.dashboard_fails (
  at  timestamptz not null default now(),
  who text not null default ''
);
alter table private.dashboard_fails add column if not exists who text not null default '';
create index if not exists dashboard_fails_who on private.dashboard_fails (who, at);
alter table private.dashboard_secret   enable row level security;
alter table private.dashboard_sessions enable row level security;
alter table private.dashboard_fails    enable row level security;
revoke all on private.dashboard_secret, private.dashboard_sessions, private.dashboard_fails from public, anon, authenticated;

-- Zugangscode setzen/ändern (nur im SQL-Editor, nicht über die API aufrufbar).
create or replace function private.set_dashboard_password(pw text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pw is null or length(pw) < 12 then
    raise exception 'Der Zugangscode braucht mindestens 12 Zeichen.';
  end if;
  insert into private.dashboard_secret (id, hash) values (1, extensions.crypt(pw, extensions.gen_salt('bf', 10)))
  on conflict (id) do update set hash = excluded.hash, updated_at = now();
  delete from private.dashboard_sessions where true; -- Supabase verlangt bei jedem delete eine Bedingung
  delete from private.dashboard_fails where true;
end;
$$;
revoke all on function private.set_dashboard_password(text) from public, anon, authenticated;

-- Wer fragt: SHA-256 der IP aus den Request-Headern (für die Sperre pro IP, ohne die IP zu speichern).
create or replace function private.client_key()
returns text
language sql
stable
set search_path = ''
as $$
  select encode(extensions.digest(coalesce(
    nullif(split_part(coalesce((current_setting('request.headers', true))::json ->> 'cf-connecting-ip', ''), ',', 1), ''),
    nullif(split_part(coalesce((current_setting('request.headers', true))::json ->> 'x-forwarded-for', ''), ',', 1), ''),
    'unknown'), 'sha256'), 'hex');
$$;

create or replace function public.dashboard_login(pw text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  max_fails  constant int := 10;
  max_global constant int := 200;
  me     text := private.client_key();
  h      text;
  fails  int;
  total  int;
  oldest timestamptz;
  tok    text;
  expires timestamptz := now() + interval '7 days';
begin
  perform pg_advisory_xact_lock(hashtext('handschrift.dashboard_login'));
  delete from private.dashboard_fails where at < now() - interval '15 minutes';
  select count(*) filter (where who = me), min(at) filter (where who = me), count(*)
    into fails, oldest, total from private.dashboard_fails;
  if fails >= max_fails or total >= max_global then
    return jsonb_build_object('ok', false, 'error', 'locked',
      'retry_in', greatest(1, ceil(extract(epoch from (coalesce(oldest, now()) + interval '15 minutes' - now()))))::int);
  end if;

  select s.hash into h from private.dashboard_secret s where s.id = 1;
  if h is null or pw is null or length(pw) > 200 or extensions.crypt(pw, h) <> h then
    insert into private.dashboard_fails (who) values (me);
    return jsonb_build_object('ok', false, 'error', 'wrong', 'left', greatest(0, max_fails - fails - 1));
  end if;

  delete from private.dashboard_fails where who = me;
  delete from private.dashboard_sessions where expires_at < now();
  tok := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.dashboard_sessions (token_hash, expires_at) values (sha256(convert_to(tok, 'UTF8')), expires);
  return jsonb_build_object('ok', true, 'token', tok, 'expires_at', expires);
end;
$$;

create or replace function public.dashboard_logout(token text)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  delete from private.dashboard_sessions where token_hash = sha256(convert_to(coalesce(token, ''), 'UTF8'));
  select jsonb_build_object('ok', true);
$$;

-- ------------------------------------------------------------------ Online & Exporte
-- „Gerade online“: die App ruft public.ping() auf, solange sie offen und sichtbar ist (eine Zeile pro Konto,
-- nur der letzte Zeitpunkt). Exporte: eine Zeile pro Export mit Art und Zeitpunkt, kein Inhalt.
create table if not exists private.presence (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  last_seen timestamptz not null default now()
);
create table if not exists private.exports (
  id      bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  kind    text not null check (kind in ('png', 'pdf', 'goodnotes')),
  at      timestamptz not null default now()
);
create index if not exists exports_at_idx on private.exports (at);
create index if not exists exports_user_at_idx on private.exports (user_id, at);
alter table private.presence enable row level security;
alter table private.exports  enable row level security;
revoke all on private.presence, private.exports from public, anon, authenticated;

create or replace function public.ping()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into private.presence (user_id, last_seen)
  select auth.uid(), now() where auth.uid() is not null
  on conflict (user_id) do update set last_seen = excluded.last_seen;
$$;

create or replace function public.log_export(kind text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or kind not in ('png', 'pdf', 'goodnotes') then return; end if;
  -- Schutz gegen Spam: höchstens 60 Exporte pro Konto in 10 Minuten werden gezählt.
  if (select count(*) from private.exports e where e.user_id = auth.uid() and e.at > now() - interval '10 minutes') >= 60 then
    return;
  end if;
  insert into private.exports (user_id, kind) values (auth.uid(), kind);
  update private.presence set last_seen = now() where user_id = auth.uid();
end;
$$;

revoke all on function public.ping(), public.log_export(text) from public, anon;
grant execute on function public.ping(), public.log_export(text) to authenticated;

create or replace function public.dashboard_stats(token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if token is null or not exists (
    select 1 from private.dashboard_sessions s
    where s.token_hash = sha256(convert_to(token, 'UTF8')) and s.expires_at > now()
  ) then
    return jsonb_build_object('error', 'auth');
  end if;

  return jsonb_build_object(
    'total',        (select count(*) from auth.users),
    'confirmed',    (select count(*) from auth.users where email_confirmed_at is not null),
    'new_24h',      (select count(*) from auth.users where created_at > now() - interval '24 hours'),
    'new_7d',       (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'active_24h',   (select count(*) from auth.users where last_sign_in_at > now() - interval '24 hours'),
    'active_7d',    (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'fonts',        (select count(*) from public.fonts where font is not null),
    'with_template',(select count(*) from public.fonts where template is not null),
    'first_signup', (select min(created_at) from auth.users),
    'signups',      (select coalesce(jsonb_agg(created_at order by created_at desc), '[]'::jsonb)
                     from (select created_at from auth.users order by created_at desc limit 60) s),
    'per_day',      (select coalesce(jsonb_agg(jsonb_build_object('d', d::date, 'n', n) order by d), '[]'::jsonb)
                     from (select g.d, (select count(*) from auth.users u where u.created_at::date = g.d::date) as n
                           from generate_series(current_date - 13, current_date, interval '1 day') as g(d)) x),
    -- seit v2: Online, Exporte, ganzer Verlauf, Konten mit Status (ältere Dashboards ignorieren das)
    'online_now',   (select count(*) from private.presence where last_seen > now() - interval '2 minutes'),
    'online_24h',   (select count(*) from private.presence where last_seen > now() - interval '24 hours'),
    'exports',      (select jsonb_object_agg(r.k, jsonb_build_object(
                       'all',       (select count(*) from private.exports e where e.at > r.since),
                       'png',       (select count(*) from private.exports e where e.at > r.since and e.kind = 'png'),
                       'pdf',       (select count(*) from private.exports e where e.at > r.since and e.kind = 'pdf'),
                       'goodnotes', (select count(*) from private.exports e where e.at > r.since and e.kind = 'goodnotes')))
                     from (values ('24h', now() - interval '24 hours'), ('7d', now() - interval '7 days'),
                                  ('30d', now() - interval '30 days'), ('all', '-infinity'::timestamptz)) as r(k, since)),
    'exports_per_day', (select coalesce(jsonb_agg(jsonb_build_object('d', g.d::date,
                          'n', (select count(*) from private.exports e where e.at::date = g.d::date)) order by g.d), '[]'::jsonb)
                        from generate_series(current_date - 29, current_date, interval '1 day') as g(d)),
    'per_day_all',  (select coalesce(jsonb_agg(jsonb_build_object('d', d::date, 'n', n) order by d), '[]'::jsonb)
                     from (select g.d, (select count(*) from auth.users u where u.created_at::date = g.d::date) as n
                           from generate_series(least(current_date - 13, coalesce((select min(created_at)::date from auth.users), current_date)),
                                                current_date, interval '1 day') as g(d)) x),
    'accounts',     (select coalesce(jsonb_agg(jsonb_build_object(
                       'at',       u.created_at,
                       'font',     exists (select 1 from public.fonts f where f.user_id = u.id and f.font is not null),
                       'template', exists (select 1 from public.fonts f where f.user_id = u.id and f.template is not null),
                       'online',   exists (select 1 from private.presence p where p.user_id = u.id and p.last_seen > now() - interval '2 minutes'),
                       'exports',  (select count(*) from private.exports e where e.user_id = u.id)
                     ) order by u.created_at desc), '[]'::jsonb)
                     from (select id, created_at from auth.users order by created_at desc limit 60) u),
    'now',          now()
  );
end;
$$;

revoke all on function public.dashboard_login(text), public.dashboard_logout(text), public.dashboard_stats(text) from public;
grant execute on function public.dashboard_login(text), public.dashboard_logout(text), public.dashboard_stats(text) to anon, authenticated;

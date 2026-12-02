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
-- Schutz gegen Raten: nach 10 falschen Codes in 15 Minuten nimmt der Login für alle eine Pause.
-- Der Code liegt nur als bcrypt-Hash in der Datenbank, Sitzungen nur als SHA-256 ihres Tokens.
--
-- Rückgängig:
--   drop function public.dashboard_login(text), public.dashboard_stats(text), public.dashboard_logout(text),
--                 private.set_dashboard_password(text);
--   drop table private.dashboard_secret, private.dashboard_sessions, private.dashboard_fails;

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
  at timestamptz not null default now()
);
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
  if pw is null or length(pw) < 4 then
    raise exception 'Der Zugangscode braucht mindestens 4 Zeichen.';
  end if;
  insert into private.dashboard_secret (id, hash) values (1, extensions.crypt(pw, extensions.gen_salt('bf', 10)))
  on conflict (id) do update set hash = excluded.hash, updated_at = now();
  delete from private.dashboard_sessions where true; -- Supabase verlangt bei jedem delete eine Bedingung
  delete from private.dashboard_fails where true;
end;
$$;
revoke all on function private.set_dashboard_password(text) from public, anon, authenticated;

create or replace function public.dashboard_login(pw text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  max_fails constant int := 10;
  h      text;
  fails  int;
  oldest timestamptz;
  tok    text;
  expires timestamptz := now() + interval '30 days';
begin
  delete from private.dashboard_fails where at < now() - interval '15 minutes';
  select count(*), min(at) into fails, oldest from private.dashboard_fails;
  if fails >= max_fails then
    return jsonb_build_object('ok', false, 'error', 'locked',
      'retry_in', greatest(1, ceil(extract(epoch from (oldest + interval '15 minutes' - now()))))::int);
  end if;

  select s.hash into h from private.dashboard_secret s where s.id = 1;
  if h is null then
    return jsonb_build_object('ok', false, 'error', 'no_password');
  end if;

  if pw is null or length(pw) > 200 or extensions.crypt(pw, h) <> h then
    insert into private.dashboard_fails default values;
    return jsonb_build_object('ok', false, 'error', 'wrong', 'left', max_fails - fails - 1);
  end if;

  delete from private.dashboard_fails where true;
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
    'now',          now()
  );
end;
$$;

revoke all on function public.dashboard_login(text), public.dashboard_logout(text), public.dashboard_stats(text) from public;
grant execute on function public.dashboard_login(text), public.dashboard_logout(text), public.dashboard_stats(text) to anon, authenticated;

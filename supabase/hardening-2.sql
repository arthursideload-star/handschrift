-- Härtung Runde 2 (Prüfbericht Dezember 2026). Im Supabase-SQL-Editor ausführen
-- (wurde als Migration "handschrift_hardening_2" schon eingespielt).

-- 1) Schrift-Spalte: 3 MB reichen (größte echte Schrift < 300 kB).
alter table public.fonts drop constraint if exists fonts_font_size;
alter table public.fonts add constraint fonts_font_size
  check (font is null or pg_column_size(font) < 3 * 1024 * 1024);

-- 2) Dashboard-Login: Fehlversuche pro Absender (IP) zählen, damit Fremde den Besitzer nicht
--    aussperren können; zusätzlich eine hohe globale Grenze. Versuche werden serialisiert
--    (advisory lock), damit parallele Anfragen die Grenze nicht umgehen.
alter table private.dashboard_fails add column if not exists who text not null default '';
create index if not exists dashboard_fails_who on private.dashboard_fails (who, at);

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
revoke all on function private.client_key() from public, anon, authenticated;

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
  delete from private.dashboard_sessions where true;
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
  max_fails  constant int := 10;   -- pro Absender in 15 Minuten
  max_global constant int := 200;  -- alle zusammen in 15 Minuten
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
revoke all on function public.dashboard_login(text) from public;
grant execute on function public.dashboard_login(text) to anon, authenticated;

-- Bestehende Sitzungen auf höchstens 7 Tage kürzen.
update private.dashboard_sessions set expires_at = least(expires_at, now() + interval '7 days') where true;

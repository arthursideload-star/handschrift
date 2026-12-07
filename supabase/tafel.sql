-- Foto → Handschrift: Tageslimit für die KI-Erkennung (POST /api/tafel, scripts/tafel-handler.mjs).
-- Der Server ruft public.tafel_take(p_limit) mit dem Anmelde-Token des Nutzers auf: die Funktion zählt
-- eine Erkennung für auth.uid() und sagt, ob heute noch eine frei ist. Die Zähltabelle liegt im Schema
-- "private" und ist über die API weder lesbar noch änderbar; gespeichert werden nur Nutzer-ID, Tag, Anzahl
-- (keine Bilder, keine Texte). Einspielen: im Supabase-SQL-Editor ausführen (Migration "handschrift_tafel").

create schema if not exists private;
revoke all on schema private from anon, authenticated;

create table if not exists private.tafel_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null default current_date,
  count   integer not null default 0,
  primary key (user_id, day)
);
revoke all on private.tafel_usage from anon, authenticated;

create or replace function public.tafel_take(p_limit integer default 30)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  lim integer := greatest(1, least(coalesce(p_limit, 30), 500));
  n integer;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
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

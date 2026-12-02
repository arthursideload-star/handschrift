-- Live-Dashboard (dashboard/index.html): nur Summen, keine Namen/E-Mails.
-- Öffentlich aufrufbar (anon), liefert ein JSON mit Zählern. Rückgängig:
--   drop function public.dashboard_stats();
create or replace function public.dashboard_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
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
$$;
revoke all on function public.dashboard_stats() from public;
grant execute on function public.dashboard_stats() to anon, authenticated;

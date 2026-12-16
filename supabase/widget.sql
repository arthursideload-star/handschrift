-- Zahlen für das iPhone-Widget „Handschrift-Cockpit“ (Claude-App).
-- Der Cloudflare Worker liefert sie unter https://deinehandschrift.com/zahlen.json aus (scripts/zahlen-handler.mjs),
-- das Widget holt sie etwa alle 15 Minuten.
--
-- Was herauskommt, sind nur Summen, keine Namen, E-Mails oder einzelne Konten:
--   users     alle Konten
--   usersNew  neue Konten der letzten 24 Stunden
--   views     Seitenaufrufe der letzten 24 Stunden (supabase/seitenaufrufe.sql)
--   days      die letzten 7 Tage nach deutscher Zeit: [{ d: 'YYYY-MM-DD', views, signups }]
--
-- ACHTUNG: Diese Summen sind damit öffentlich – jeder, der die Adresse kennt, sieht sie
-- (anders als die Zentrale mit Zugangscode). So vom Besitzer gewünscht (16.12.2026).
--
-- Ausführen: einmal im Supabase-SQL-Editor; darf mehrfach ausgeführt werden.
-- Rückgängig: drop function public.widget_zahlen();

create or replace function public.widget_zahlen()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'users',    (select count(*) from auth.users),
    'usersNew', (select count(*) from auth.users where created_at > now() - interval '24 hours'),
    'views',    (select coalesce(sum(views), 0) from private.page_views where hour >= date_trunc('hour', now()) - interval '23 hours'),
    'days',     (select coalesce(jsonb_agg(jsonb_build_object(
                   'd',       g.d::date,
                   'views',   (select coalesce(sum(p.views), 0) from private.page_views p where (p.hour at time zone 'Europe/Berlin')::date = g.d::date),
                   'signups', (select count(*) from auth.users u where (u.created_at at time zone 'Europe/Berlin')::date = g.d::date)
                 ) order by g.d), '[]'::jsonb)
                 from generate_series((now() at time zone 'Europe/Berlin')::date - 6, (now() at time zone 'Europe/Berlin')::date, interval '1 day') as g(d))
  );
$$;

revoke all on function public.widget_zahlen() from public;
grant execute on function public.widget_zahlen() to anon, authenticated;

-- Seitenaufrufe für das iPhone-Widget „Besucher“: GET https://deinehandschrift.com/api/besucher
-- (Cloudflare Worker, scripts/besucher-api.mjs). Braucht supabase/seitenaufrufe.sql.
-- Diese Datei einmal im Supabase-SQL-Editor ausführen; sie darf mehrfach ausgeführt werden.
--
-- Geliefert werden nur Summen – keine Personendaten, nichts aus den Konten:
--   tz        Zeitzone der Tage (Europe/Berlin)          since  Beginn der Zählung (erste gezählte Stunde)
--   total     Aufrufe seit Beginn der Zählung            now    Zeitpunkt der Antwort
--   per_day   [{ d: 'YYYY-MM-DD', n: alle Aufrufe, e: davon Fehlerseite }] – die letzten 30 Tage bis heute
--   per_hour  [{ h: Stundenbeginn, n }] – die letzten 48 Stunden bis zur laufenden Stunde
--
-- WICHTIG: Anders als public.dashboard_page_views(token) braucht diese Funktion KEINEN Zugangscode.
-- Ein Widget auf dem Home-Bildschirm kann keinen Code sicher speichern, deshalb geht es nur so:
-- Wer die Adresse kennt, kann diese Zahlen (und nur diese) abrufen.
-- Nicht gewollt? Diese Datei nicht ausführen (die Adresse antwortet dann mit 503) – oder rückgängig machen:
--   drop function public.widget_page_views();

create or replace function public.widget_page_views()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz      constant text := 'Europe/Berlin';
  today   date := (now() at time zone tz)::date;
  first_d date := today - 29;
begin
  return jsonb_build_object(
    'tz',       tz,
    'since',    (select min(hour) from private.page_views),
    'total',    (select coalesce(sum(views), 0) from private.page_views),
    'per_day',  (select coalesce(jsonb_agg(jsonb_build_object('d', g.d::date, 'n', coalesce(x.n, 0), 'e', coalesce(x.e, 0)) order by g.d), '[]'::jsonb)
                 from generate_series(first_d, today, interval '1 day') as g(d)
                 left join (select (hour at time zone tz)::date as d, sum(views) as n,
                                   sum(views) filter (where path = '404') as e
                            from private.page_views
                            where hour >= (first_d::timestamp at time zone tz)
                            group by 1) x on x.d = g.d::date),
    'per_hour', (select coalesce(jsonb_agg(jsonb_build_object('h', g.h, 'n', coalesce(x.n, 0)) order by g.h), '[]'::jsonb)
                 from generate_series(date_trunc('hour', now()) - interval '47 hours', date_trunc('hour', now()), interval '1 hour') as g(h)
                 left join (select hour, sum(views) as n
                            from private.page_views
                            where hour >= date_trunc('hour', now()) - interval '47 hours'
                            group by hour) x on x.hour = g.h),
    'now',      now()
  );
end;
$$;
revoke all on function public.widget_page_views() from public;
grant execute on function public.widget_page_views() to anon, authenticated;

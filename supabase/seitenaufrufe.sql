-- Seitenaufrufe für die Zentrale (dashboard/index.html, Karte „Seitenaufrufe“).
-- Braucht supabase/dashboard.sql (Login der Zentrale). Diese Datei einmal im Supabase-SQL-Editor ausführen;
-- sie darf mehrfach ausgeführt werden (gezählte Aufrufe bleiben erhalten).
--
-- Wer zählt: der Cloudflare Worker (scripts/pageviews.mjs) ruft bei jedem echten Seitenaufruf
-- public.log_page_view(p) auf. Es gibt kein Skript im Browser, keine Cookies, nichts wird auf dem Gerät gespeichert.
--
-- Was gespeichert wird: pro Stunde und Seite EINE Zahl – z. B. „7.12., 15–16 Uhr, Startseite: 42“.
-- Keine IP-Adresse, kein Browser, keine Herkunft, kein Zeitpunkt einzelner Aufrufe. Es entstehen also
-- keine personenbezogenen Daten (DSGVO); die Tabelle ist nur über die Zentrale (mit Zugangscode) lesbar.
--
-- public.log_page_view(p)            → zählt einen Aufruf von p ('/' = Startseite/App, '404' = Fehlerseite)
-- public.dashboard_page_views(token) → Zahlen für die Zentrale, oder { error: 'auth' } ohne gültige Sitzung
--
-- Schutz gegen Spam: Die Funktion ist öffentlich aufrufbar (der Worker nutzt den öffentlichen Schlüssel).
-- Mehr als 30 000 Aufrufe pro Seite und Stunde werden nicht gezählt – das begrenzt, wie stark jemand die
-- Zahlen künstlich aufblähen kann. Bei Bedarf unten bei max_per_hour anpassen.
--
-- Rückgängig (löscht auch alle gezählten Aufrufe):
--   drop function public.log_page_view(text), public.dashboard_page_views(text);
--   drop table private.page_views;

create schema if not exists private;

create table if not exists private.page_views (
  hour  timestamptz not null,                       -- Beginn der Stunde
  path  text        not null check (path in ('/', '404')),
  views integer     not null default 0 check (views >= 0),
  primary key (hour, path)
);
alter table private.page_views enable row level security;
revoke all on private.page_views from public, anon, authenticated;

create or replace function public.log_page_view(p text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  max_per_hour constant int := 30000;
begin
  if p is null or p not in ('/', '404') then return; end if;
  insert into private.page_views as v (hour, path, views) values (date_trunc('hour', now()), p, 1)
  on conflict (hour, path) do update set views = v.views + 1 where v.views < max_per_hour;
end;
$$;
revoke all on function public.log_page_view(text) from public;
grant execute on function public.log_page_view(text) to anon, authenticated;

-- Zahlen für die Zentrale. Tage nach deutscher Zeit (Europe/Berlin).
--   total     Aufrufe seit Beginn der Zählung      since  Beginn der Zählung (erste gezählte Stunde)
--   by_path   { "/": n, "404": n } seit Beginn
--   per_day   [{ d: 'YYYY-MM-DD', n: alle Aufrufe, e: davon Fehlerseite }] – höchstens 400 Tage, bis heute
--   per_hour  [{ h: Stundenbeginn, n, e }] – die letzten 48 Stunden, bis zur laufenden Stunde
create or replace function public.dashboard_page_views(token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz       constant text := 'Europe/Berlin';
  today    date := (now() at time zone tz)::date;
  first_d  date;
begin
  if token is null or not exists (
    select 1 from private.dashboard_sessions s
    where s.token_hash = sha256(convert_to(token, 'UTF8')) and s.expires_at > now()
  ) then
    return jsonb_build_object('error', 'auth');
  end if;

  select (min(hour) at time zone tz)::date into first_d from private.page_views;
  first_d := greatest(today - 399, least(coalesce(first_d, today), today - 13));

  return jsonb_build_object(
    'tz',       tz,
    'since',    (select min(hour) from private.page_views),
    'total',    (select coalesce(sum(views), 0) from private.page_views),
    'by_path',  (select coalesce(jsonb_object_agg(path, n), '{}'::jsonb)
                 from (select path, sum(views) as n from private.page_views group by path) x),
    'per_day',  (select coalesce(jsonb_agg(jsonb_build_object('d', g.d::date, 'n', coalesce(x.n, 0), 'e', coalesce(x.e, 0)) order by g.d), '[]'::jsonb)
                 from generate_series(first_d, today, interval '1 day') as g(d)
                 left join (select (hour at time zone tz)::date as d, sum(views) as n,
                                   sum(views) filter (where path = '404') as e
                            from private.page_views
                            where hour >= (first_d::timestamp at time zone tz)
                            group by 1) x on x.d = g.d::date),
    'per_hour', (select coalesce(jsonb_agg(jsonb_build_object('h', g.h, 'n', coalesce(x.n, 0), 'e', coalesce(x.e, 0)) order by g.h), '[]'::jsonb)
                 from generate_series(date_trunc('hour', now()) - interval '47 hours', date_trunc('hour', now()), interval '1 hour') as g(h)
                 left join (select hour, sum(views) as n, sum(views) filter (where path = '404') as e
                            from private.page_views
                            where hour >= date_trunc('hour', now()) - interval '47 hours'
                            group by hour) x on x.hour = g.h),
    'now',      now()
  );
end;
$$;
revoke all on function public.dashboard_page_views(text) from public;
grant execute on function public.dashboard_page_views(text) to anon, authenticated;

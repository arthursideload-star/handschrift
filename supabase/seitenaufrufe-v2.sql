-- Seitenaufrufe, zweiter Teil: Themenseiten (/goodnotes, /en/ …) und Kampagnen-Kürzel (…/?k=tiktok-1).
-- Braucht supabase/dashboard.sql und supabase/seitenaufrufe.sql. Einmal im Supabase-SQL-Editor ausführen; darf mehrfach
-- ausgeführt werden (gezählte Aufrufe bleiben erhalten).
--
-- Ändert nichts an der bisherigen Zählung: Startseite und Fehlerseite laufen weiter über public.log_page_view, Zentrale
-- und iPhone-Widgets zeigen dieselben Zahlen wie vorher. Ohne diese Datei werden Themenseiten einfach nicht gezählt.
--
-- Was gespeichert wird: pro Tag und Name EINE Zahl, z. B. „26.12., /goodnotes: 42“. Keine IP-Adresse, kein Browser,
-- keine Herkunft, kein Zeitpunkt, keine Verbindung zwischen Aufrufen. Ein Kürzel sagt nur, welcher Link geklickt wurde.
--
-- Gezählt werden nur Namen, die in private.zaehl_namen stehen (die Funktion ist öffentlich aufrufbar; so kann niemand
-- die Tabelle mit erfundenen Namen füllen):
--   neue Themenseite:  insert into private.zaehl_namen values ('seite', '/neue-seite') on conflict do nothing;
--   neues Kürzel:      insert into private.zaehl_namen values ('kuerzel', 'tiktok-1') on conflict do nothing;
--                      → Link dazu: https://deinehandschrift.com/?k=tiktok-1   (a–z, 0–9 und „-“, höchstens 24 Zeichen)
--
-- public.log_seite(p, k)          → zählt einen Aufruf der Themenseite p (oder null) und des Kürzels k (oder null)
-- public.dashboard_seiten(token)  → Zahlen für die Zentrale, oder { error: 'auth' } ohne gültige Sitzung
--
-- Rückgängig (löscht auch diese Zahlen):
--   drop function public.log_seite(text, text), public.dashboard_seiten(text);
--   drop table private.seiten_aufrufe, private.zaehl_namen;

create schema if not exists private;

create table if not exists private.zaehl_namen (
  art  text not null check (art in ('seite', 'kuerzel')),
  name text not null check (name ~ '^(/[a-z0-9/-]{0,60}|[a-z0-9][a-z0-9-]{0,23})$'),
  primary key (art, name)
);
alter table private.zaehl_namen enable row level security;
revoke all on private.zaehl_namen from public, anon, authenticated;

insert into private.zaehl_namen (art, name) values
  ('seite', '/abi-lernzettel'),
  ('seite', '/arbeitsblatt'),
  ('seite', '/chatgpt'),
  ('seite', '/eigene-handschrift'),
  ('seite', '/goodnotes'),
  ('seite', '/handschrift-generator'),
  ('seite', '/lehrkraefte'),
  ('seite', '/lernzettel'),
  ('seite', '/mathe'),
  ('seite', '/mindmap'),
  ('seite', '/schreibschrift'),
  ('seite', '/vergleich'),
  ('seite', '/wenn-schreiben-schwerfaellt'),
  ('seite', '/en/'),
  ('seite', '/en/chatgpt'),
  ('seite', '/en/goodnotes'),
  ('seite', '/en/handwriting-font'),
  ('seite', '/en/math'),
  ('seite', '/en/study-notes'),
  ('seite', '/en/worksheet')
on conflict do nothing;

create table if not exists private.seiten_aufrufe (
  tag   date    not null, -- nach deutscher Zeit
  art   text    not null,
  name  text    not null,
  views integer not null default 0 check (views >= 0),
  primary key (tag, art, name),
  foreign key (art, name) references private.zaehl_namen (art, name) on delete cascade
);
alter table private.seiten_aufrufe enable row level security;
revoke all on private.seiten_aufrufe from public, anon, authenticated;

create or replace function public.log_seite(p text default null, k text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  max_per_day constant int := 200000; -- begrenzt, wie stark jemand die Zahlen künstlich aufblähen kann
begin
  insert into private.seiten_aufrufe as v (tag, art, name, views)
    select (now() at time zone 'Europe/Berlin')::date, z.art, z.name, 1
    from private.zaehl_namen z
    where (z.art = 'seite' and z.name = p) or (z.art = 'kuerzel' and z.name = k)
  on conflict (tag, art, name) do update set views = v.views + 1 where v.views < max_per_day;
end;
$$;
revoke all on function public.log_seite(text, text) from public;
grant execute on function public.log_seite(text, text) to anon, authenticated;

-- Je Name: heute, die letzten 7 und 30 Tage, insgesamt. Namen ohne Aufrufe stehen mit 0 dabei.
create or replace function public.dashboard_seiten(token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Berlin')::date;
begin
  if token is null or not exists (
    select 1 from private.dashboard_sessions s
    where s.token_hash = sha256(convert_to(token, 'UTF8')) and s.expires_at > now()
  ) then
    return jsonb_build_object('error', 'auth');
  end if;
  return jsonb_build_object(
    'since', (select min(tag) from private.seiten_aufrufe),
    'rows', (
      select coalesce(jsonb_agg(jsonb_build_object('art', x.art, 'name', x.name, 'heute', x.d1, 'd7', x.d7, 'd30', x.d30, 'all', x.n) order by x.n desc, x.name), '[]'::jsonb)
      from (
        select z.art, z.name,
               coalesce(sum(v.views) filter (where v.tag = today), 0) as d1,
               coalesce(sum(v.views) filter (where v.tag > today - 7), 0) as d7,
               coalesce(sum(v.views) filter (where v.tag > today - 30), 0) as d30,
               coalesce(sum(v.views), 0) as n
        from private.zaehl_namen z
        left join private.seiten_aufrufe v on v.art = z.art and v.name = z.name
        group by z.art, z.name
      ) x
    )
  );
end;
$$;
revoke all on function public.dashboard_seiten(text) from public;
grant execute on function public.dashboard_seiten(text) to anon, authenticated;

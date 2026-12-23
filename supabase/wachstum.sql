-- Rückmeldungen, Einladungen und Seitenzähler (Dezember 2026).
-- Diese Datei einmal im Supabase-SQL-Editor ausführen (Projekt „handschrift“). Sie darf mehrfach ausgeführt werden,
-- vorhandene Einträge bleiben erhalten. Solange sie fehlt, läuft die App normal weiter: Einladungslinks zählen dann
-- nicht mit, Rückmeldungen können nicht abgeschickt werden und Seiten werden nicht gezählt.
--
-- Was gespeichert wird (steht so auch in datenschutz.html):
--   private.feedback     Rückmeldung nach einem Export: „echt“ oder „stimmt nicht“, dazu freiwilliger Text (max. 1000 Zeichen)
--   private.invites      ein zufälliger Einladungscode je Konto, das einlädt
--   private.invited      welches neue Konto über welche Einladung kam (nur Konto-Nummern)
--   private.page_usage   Seiten je Konto und Monat. NUR zum Zählen, es gibt kein Limit. Grundlage für die spätere
--                        Entscheidung, wo ein faires Seitenlimit liegen könnte.
-- Texte, Bilder und Dateien werden nie gespeichert. Wird ein Konto gelöscht, verschwinden alle Zeilen mit.
--
-- Ansehen (im SQL-Editor):
--   select created_at, rating, message, info from private.feedback order by created_at desc limit 100;
--   select count(*) from private.invited;                                      -- Konten über Einladungen
--   select month, count(*) as konten, percentile_cont(array[0.5, 0.9, 0.99]) within group (order by pages) as seiten_50_90_99
--     from private.page_usage group by month order by month;                   -- wie viele Seiten sind normal?
--
-- Rückgängig (löscht die Einträge):
--   drop function public.send_feedback(text, text, jsonb), public.my_invite(), public.redeem_invite(text), public.log_pages(int), public.my_pages();
--   drop table private.feedback, private.invited, private.invites, private.page_usage;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ------------------------------------------------------------------ Rückmeldungen
create table if not exists private.feedback (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  rating     text not null check (rating in ('gut', 'schlecht')),
  message    text not null default '' check (length(message) <= 1000),
  info       jsonb not null default '{}'::jsonb check (pg_column_size(info) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists feedback_user on private.feedback (user_id, created_at);
alter table private.feedback enable row level security;
revoke all on private.feedback from public, anon, authenticated;

create or replace function public.send_feedback(rating text, message text, info jsonb)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or rating is null or rating not in ('gut', 'schlecht') then return false; end if;
  -- Schutz gegen Spam: höchstens 20 Rückmeldungen je Konto und Tag
  if (select count(*) from private.feedback f where f.user_id = auth.uid() and f.created_at > now() - interval '1 day') >= 20 then
    return false;
  end if;
  insert into private.feedback (user_id, rating, message, info)
  values (auth.uid(), send_feedback.rating, left(coalesce(send_feedback.message, ''), 1000),
          case when pg_column_size(send_feedback.info) <= 1000 then coalesce(send_feedback.info, '{}'::jsonb) else '{}'::jsonb end);
  return true;
end;
$$;

-- ------------------------------------------------------------------ Einladungen
create table if not exists private.invites (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  code       text not null unique check (code ~ '^[a-z0-9]{8}$'),
  created_at timestamptz not null default now()
);
create table if not exists private.invited (
  user_id    uuid primary key references auth.users (id) on delete cascade, -- das neue Konto (jedes zählt nur einmal)
  inviter    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (user_id <> inviter)
);
create index if not exists invited_inviter on private.invited (inviter);
alter table private.invites enable row level security;
alter table private.invited enable row level security;
revoke all on private.invites, private.invited from public, anon, authenticated;

-- Eigener Code (wird beim ersten Aufruf angelegt) und wie viele Konten darüber kamen: { code, count }
create or replace function public.my_invite()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c text;
begin
  if auth.uid() is null then return null; end if;
  select i.code into c from private.invites i where i.user_id = auth.uid();
  while c is null loop
    insert into private.invites (user_id, code)
    values (auth.uid(), substr(md5(gen_random_uuid()::text), 1, 8))
    on conflict do nothing;
    select i.code into c from private.invites i where i.user_id = auth.uid();
  end loop;
  return jsonb_build_object('code', c, 'count', (select count(*) from private.invited v where v.inviter = auth.uid()));
end;
$$;

-- Das neue Konto löst den Code ein. Zählt nur in den ersten 14 Tagen nach dem Anlegen und nur einmal.
create or replace function public.redeem_invite(code text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  host uuid;
begin
  if auth.uid() is null or code is null then return false; end if;
  select i.user_id into host from private.invites i where i.code = lower(redeem_invite.code);
  if host is null or host = auth.uid() then return false; end if;
  if not exists (select 1 from auth.users u where u.id = auth.uid() and u.created_at > now() - interval '14 days') then return false; end if;
  insert into private.invited (user_id, inviter) values (auth.uid(), host) on conflict (user_id) do nothing;
  return found;
end;
$$;

-- ------------------------------------------------------------------ Seiten zählen (kein Limit)
create table if not exists private.page_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  month   date not null,
  pages   integer not null default 0 check (pages >= 0),
  primary key (user_id, month)
);
alter table private.page_usage enable row level security;
revoke all on private.page_usage from public, anon, authenticated;

create or replace function public.log_pages(pages int)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or pages is null or pages < 1 then return; end if;
  insert into private.page_usage as p (user_id, month, pages)
  values (auth.uid(), date_trunc('month', now() at time zone 'Europe/Berlin')::date, least(log_pages.pages, 200))
  on conflict (user_id, month) do update set pages = least(p.pages + excluded.pages, 1000000);
end;
$$;

create or replace function public.my_pages()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.pages from private.page_usage p
                    where p.user_id = auth.uid() and p.month = date_trunc('month', now() at time zone 'Europe/Berlin')::date), 0);
$$;

revoke all on function public.send_feedback(text, text, jsonb), public.my_invite(), public.redeem_invite(text), public.log_pages(int), public.my_pages() from public, anon;
grant execute on function public.send_feedback(text, text, jsonb), public.my_invite(), public.redeem_invite(text), public.log_pages(int), public.my_pages() to authenticated;

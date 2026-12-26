-- „Konto löschen“ in der App (js/cloud.js → deleteAccount): Jede angemeldete Person kann ihr EIGENES Konto löschen.
-- Einmal im Supabase-Dashboard ausführen: SQL Editor → New query → alles einfügen → Run. Mehrfach ausführen schadet nicht.
--
-- Solange das hier fehlt, löscht die App trotzdem die Schrift (Tabelle fonts), die Chat-Kopie und alles auf dem Gerät. Nur der
-- Login (E-Mail, Passwort) und die Statistik-Zeilen bleiben, und die App sagt das auch so.
--
-- Was mit dem Konto verschwindet, regeln die Fremdschlüssel (on delete cascade): fonts, presence, feedback, invites, invited,
-- page_usage, tafel_usage. In exports bleibt die Zeile ohne Bezug zur Person stehen (user_id wird null). Sitzungen und
-- Anmeldewege löscht Supabase selbst mit.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer          -- auth.users darf sonst nur Supabase ändern
set search_path = ''      -- jeder Name steht mit Schema da, nichts lässt sich unterschieben
as $$
declare
  me uuid := auth.uid();  -- aus dem geprüften Token, nie aus der Anfrage: Fremde Konten sind nicht erreichbar
begin
  if me is null then
    raise exception 'nicht angemeldet' using errcode = '42501';
  end if;
  delete from auth.users where id = me;
end;
$$;

comment on function public.delete_my_account() is 'Löscht das Konto der angemeldeten Person samt aller Daten (js/cloud.js).';

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Damit die Funktion in der App sofort erreichbar ist
notify pgrst, 'reload schema';

-- Kontrolle (liest nur): Hier darf keine Zeile stehen. Steht eine da, verweist eine Tabelle auf ein Konto, ohne beim Löschen
-- mitzumachen. Dann schlägt „Konto löschen“ fehl, und die Tabelle braucht „on delete cascade“ oder „on delete set null“.
select c.conrelid::regclass as tabelle, c.conname as verweis
from pg_catalog.pg_constraint c
where c.contype = 'f'
  and c.confrelid = 'auth.users'::regclass
  and c.confdeltype not in ('c', 'n');

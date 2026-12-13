-- Sicherheits-Härtung der Datenbank – vom Besitzer im Supabase-SQL-Editor auszuführen (nicht automatisch).
-- Stand der Prüfung (Dezember 2026): Der Trigger auto_confirm_user ist in der echten Datenbank AKTIV, und
-- supabase/tafel.sql ist noch NICHT eingespielt.
--
-- ============================================================================================================
-- 1) E-Mail-Bestätigung wieder einschalten  (WICHTIG – erst Voraussetzungen erfüllen!)
-- ============================================================================================================
-- Problem: Der Trigger (supabase/schema.sql, „TEMPORARY“) bestätigt jede Registrierung sofort, ohne dass die E-Mail-
-- Adresse geprüft wird. Folgen: Jeder kann ein Konto mit der Adresse eines anderen anlegen (Namen/Schul-Adressen
-- vortäuschen, fremde Adressen mit Mails zuspammen) und mit Wegwerf-Konten Limits umgehen.
--
-- Voraussetzungen, BEVOR du den Block unten ausführst (sonst kann sich niemand mehr registrieren, weil keine
-- Bestätigungs-Mail ankommt):
--   a) Supabase → Authentication → SMTP Settings: eigenen SMTP-Dienst eintragen (z. B. Resend, Brevo, Postmark,
--      Absender auf deiner Domain deinehandschrift.com mit SPF/DKIM). Die eingebaute Supabase-Mail liefert nur an
--      Team-Mitglieder und ist stark begrenzt.
--   b) Supabase → Authentication → Providers → Email: „Confirm email“ AN.
--   c) Eine Test-Registrierung mit einer fremden Adresse machen: die Mail muss ankommen.
--
-- Dann:
--   drop trigger if exists auto_confirm_user on auth.users;
--   drop function if exists private.auto_confirm_user();
--
-- (Bereits bestätigte Konten bleiben bestätigt – es gibt aktuell 0 unbestätigte.)
--
-- ============================================================================================================
-- 2) KI-Tageslimit einspielen
-- ============================================================================================================
-- supabase/tafel.sql ausführen (legt private.tafel_usage und public.tafel_take an, jetzt mit Gesamtgrenze
-- für alle Konten). Bis dahin lehnt der Server die KI-Erkennung ab (Erkennung auf dem Gerät geht weiter).
--
-- ============================================================================================================
-- 3) Kein SQL, sondern Schalter im Supabase-Dashboard
-- ============================================================================================================
--   - Authentication → Sign In / Providers → Email → „Prevent use of leaked passwords“ AN
--     (prüft Passwörter gegen HaveIBeenPwned; je nach Tarif nur im Pro-Plan verfügbar).
--   - Authentication → Sign In / Providers → Email → Mindestlänge des Passworts auf 8–10 setzen.
--   - Authentication → Attack Protection: CAPTCHA (Cloudflare Turnstile) aktivieren – bremst Massen-Registrierungen.
--   - Authentication → URL Configuration: „Site URL“ = https://deinehandschrift.com und unter „Redirect URLs“ nur
--     die echten Adressen (https://deinehandschrift.com/** und ggf. die GitHub-Pages-Adresse), keine Platzhalter.
--
-- ============================================================================================================
-- Prüfen (nur lesend)
-- ============================================================================================================
select tgname as trigger_name, tgenabled as an
  from pg_trigger
 where tgrelid = 'auth.users'::regclass and not tgisinternal;          -- auto_confirm_user sollte danach fehlen

select to_regclass('private.tafel_usage') is not null as tafel_limit_eingespielt;

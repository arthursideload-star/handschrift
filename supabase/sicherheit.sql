-- Sicherheits-Härtung der Datenbank: Stand und offene Punkte (Dezember 2026).
--
-- ERLEDIGT (in der echten Datenbank, Projekt "handschrift"):
--   - supabase/tafel.sql ist eingespielt (Migrationen "handschrift_tafel" und "handschrift_tafel_rls"): Tageslimit je
--     Konto UND Gesamtlimit für alle Konten (500 Erkennungen pro Tag, anpassbar: "global_cap" in public.tafel_take).
--     Getestet mit einem Block, der am Ende abbricht (nichts gespeichert): 1. und 2. Aufruf ok, 3. über dem Limit
--     abgelehnt, ohne Anmeldung abgelehnt; anon darf die Funktion nicht aufrufen.
--
-- OFFEN (Sicherheitsprüfung 15.12.2026, siehe AUDIT-2026-12.md):
--   - supabase/tafel.sql NOCH EINMAL ausführen und den Server-Schlüssel setzen (Anleitung oben in tafel.sql). Bis dahin
--     kann jedes angemeldete Konto public.tafel_take direkt aufrufen und das Gesamtlimit für alle verbrauchen (wirkt
--     erst, wenn die KI-Erkennung eingeschaltet ist).
--
-- BEWUSST SO GELASSEN (Entscheidung des Besitzers):
--   - Der Trigger auto_confirm_user bleibt AKTIV. Registrierungen werden ohne E-Mail-Bestätigung freigeschaltet, damit
--     sich Schüler ohne Code-Mail anmelden und nicht abbrechen. Folge: Jeder kann ein Konto mit einer beliebigen
--     Adresse anlegen. Abgefedert wird das dadurch, dass teure Dinge (KI-Erkennung) Limits je Adresse und je Tag für
--     alle Konten zusammen haben (TAFEL_LIMIT in wrangler.jsonc, public.tafel_take). Abschnitt 1 unten ist nur für den
--     Fall, dass du das später ändern willst.
--
-- ============================================================================================================
-- 1) OPTIONAL, nur wenn du die E-Mail-Bestätigung später doch einschalten willst
-- ============================================================================================================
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
-- ============================================================================================================
-- 2) Schalter im Supabase-Dashboard (kein SQL; per Werkzeug nicht erreichbar, daher von Hand)
-- ============================================================================================================
--   - Authentication → Sign In / Providers → Email → „Prevent use of leaked passwords“ AN
--     (prüft Passwörter gegen HaveIBeenPwned). ACHTUNG: laut Supabase-Dokumentation nur im Pro-Plan und höher
--     verfügbar; im Free-Plan gibt es den Schalter nicht.
--   - Authentication → Sign In / Providers → Email → Mindestlänge des Passworts auf 8 oder mehr setzen.
--   - Authentication → URL Configuration: „Site URL“ = https://deinehandschrift.com und unter „Redirect URLs“ nur
--     die echten Adressen (https://deinehandschrift.com/** und ggf. die GitHub-Pages-Adresse), keine Platzhalter.
--   - CAPTCHA (Authentication → Attack Protection) NICHT einfach einschalten: Supabase verlangt dann bei jeder
--     Registrierung, Anmeldung und jedem Passwort-Reset ein Captcha-Token (options.captchaToken). Die App schickt
--     noch keines, Login und Registrierung wären sofort kaputt. Erst die Turnstile-Einbindung in der App bauen
--     (und die Adresse challenges.cloudflare.com in die CSP in scripts/security-headers.mjs aufnehmen), dann
--     im Dashboard aktivieren.
--
-- ============================================================================================================
-- Prüfen (nur lesend)
-- ============================================================================================================
select tgname as trigger_name, tgenabled as an
  from pg_trigger
 where tgrelid = 'auth.users'::regclass and not tgisinternal;          -- auto_confirm_user: bleibt (siehe oben)

select to_regclass('private.tafel_usage') is not null as tafel_limit_eingespielt;   -- sollte true sein
select to_regclass('private.tafel_key') is not null as tafel_schluessel_eingespielt;  -- nach dem erneuten Einspielen true
-- danach: select count(*) from private.tafel_key;   -- 1, sobald private.set_tafel_key(...) gelaufen ist

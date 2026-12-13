# Sicherheit

Du hast eine Sicherheitslücke in deinehandschrift.com oder in diesem Repository gefunden? Danke!

- **Bitte nicht öffentlich** als Issue melden, sondern per E-Mail an **kontakt@deinehandschrift.com** (Betreff „Sicherheit“)
  oder über GitHub → *Security* → *Report a vulnerability*.
- Schreib kurz, was du gefunden hast, wo (Adresse/Datei) und wie man es nachstellen kann. Bitte greife keine Daten
  anderer Nutzer ab und halte die Seite nicht mit Massenanfragen auf.
- Wir antworten so schnell wie möglich und melden uns, sobald die Lücke geschlossen ist.

Wie die App abgesichert ist (Kurzfassung, Details im Code):

- Zugriff auf die Daten regelt Row Level Security in Supabase (`supabase/schema.sql`); der Supabase-Schlüssel im Code ist
  der öffentliche „publishable key“, kein Geheimnis. Geheimnisse (Anthropic-Schlüssel, Cloudflare-Token, Zieladresse
  des Kontaktformulars) liegen nur als Worker-/GitHub-Secrets, nie im Repository.
- Sicherheits-Header (CSP, HSTS, X-Frame-Options …): `scripts/security-headers.mjs`.
- Fremder Code wird nur mit Integritätsprüfung geladen (`js/pdfimport.js`, `js/ocr.js`, `js/local-ocr.js`); der
  Supabase-Client liegt selbst gehostet in `js/vendor/`.

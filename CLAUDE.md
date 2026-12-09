# Handschrift – Hinweise für Claude

Handschrift-App (reines HTML/CSS/JS, ES-Module, kein Build-Schritt). Überblick und Technik: `README.md`.

## Arbeiten
- Lokal starten: `node scripts/dev-server.mjs 4200` → http://localhost:4200
- Tests: `node tests/unit.test.mjs`, `node tests/worksheet.test.mjs`, `node tests/headers.test.mjs` (Sicherheits-Header/CSP; baut den Worker nach `dist/`) (E2E-Tests in `tests/*.spec.mjs` / `tests/e2e.mjs` brauchen Playwright; sie nutzen `tests/fake-supabase.js`, also kein echtes Konto nötig).
- Nie direkt auf `main` arbeiten: eigener Branch, Änderungen als Pull Request.
- Nichts deployen (Cloudflare-Worker/`wrangler`) und nichts in der echten Supabase-Datenbank ändern – das macht der Besitzer.
- Keine Geheimnisse committen. Der Supabase-Schlüssel in `js/cloud.js` ist der öffentliche Anon-Key (Zugriff regelt Row Level Security).
- Wird eine Datei geändert, die der Service Worker cached, die Cache-Version in `sw.js` erhöhen.
- Texte in der App sind Deutsch.
- Sicherheits-Header (CSP, X-Frame-Options): einzige Quelle `scripts/security-headers.mjs`, genutzt von `build-worker.mjs` und `dev-server.mjs`. Neue externe Adresse (Skript, Verbindung, Bild …) oder neues Inline-`<script>` → Policy dort anpassen (Hashes der Inline-Skripte entstehen automatisch); `node tests/headers.test.mjs` prüfen.

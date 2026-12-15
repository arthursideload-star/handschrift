# Handschrift – Hinweise für Claude

Handschrift-App (reines HTML/CSS/JS, ES-Module, kein Build-Schritt). Überblick und Technik: `README.md`.

## Arbeiten
- Lokal starten: `node scripts/dev-server.mjs 4200` → http://localhost:4200
- Tests: `node tests/unit.test.mjs`, `node tests/worksheet.test.mjs` (E2E-Tests in `tests/*.spec.mjs` / `tests/e2e.mjs` brauchen Playwright; sie nutzen `tests/fake-supabase.js`, also kein echtes Konto nötig).
- Nie direkt auf `main` arbeiten: eigener Branch, Änderungen als Pull Request.
- Nichts deployen (Cloudflare-Worker/`wrangler`) und nichts in der echten Supabase-Datenbank ändern – das macht der Besitzer.
- Keine Geheimnisse committen. Der Supabase-Schlüssel in `js/cloud.js` ist der öffentliche Anon-Key (Zugriff regelt Row Level Security).
- Wird eine Datei geändert, die der Service Worker cached, die Cache-Version in `sw.js` erhöhen.
- Texte in der App sind Deutsch.
- Geräte nach Wichtigkeit: **iPad (Safari, Apple Pencil)** > Android-Tablet > Handy > PC. Neue Oberfläche zuerst auf dem iPad denken: Touch-Ziele ≥ 44 px, Textfelder ≥ 16 px, kein globales `touch-action: none` (Scrollen und Zoomen müssen gehen), `svh` statt `vh`. Prüfen mit `node tests/ipad.spec.mjs` – das ist nur eine Chromium-Emulation, kein echtes Safari.

## Maskottchen
- Hauptfigur der App ist **Zack** (Arbeitsname, vorher „Stifti“), ein blauer Stift. Nebenfiguren **Karo** (Papier) und **Gummi** (Radiergummi) gibt es nur auf der Webseite, nie in TikToks.
- Aussehen, Stimme, Regeln und Dateien stehen in `MASKOTTCHEN.md`. Vor jeder Arbeit mit dem Maskottchen (Bilder, Texte, Videos, Oberfläche) zuerst lesen. SVGs liegen in `img/maskottchen/` und werden aus `scripts/maskottchen/` erzeugt.

# Handschrift – Hinweise für Claude

Handschrift-App (reines HTML/CSS/JS, ES-Module, kein Build-Schritt). Überblick und Technik: `README.md`.

## Arbeiten
- Lokal starten: `node scripts/dev-server.mjs 4200` → http://localhost:4200
- Tests: `node tests/unit.test.mjs`, `node tests/worksheet.test.mjs` (E2E-Tests in `tests/*.spec.mjs` / `tests/e2e.mjs` brauchen Playwright; sie nutzen `tests/fake-supabase.js`, also kein echtes Konto nötig).
- Nie direkt auf `main` arbeiten: eigener Branch, Änderungen als Pull Request.
- Veröffentlichen (Anweisung des Besitzers vom 15.12.2026): Änderungen immer auf **beide** Seiten bringen – (1) GitHub (`arthursideload-star/handschrift`: Pull Request → `main`, daraus baut GitHub Pages) und (2) die richtige Seite deinehandschrift.com (Cloudflare-Worker: `node scripts/fetch-models.mjs`, `node scripts/build-worker.mjs`, `npx wrangler deploy`). Danach prüfen, dass die Seite dem Stand von `main` entspricht (Dateien von deinehandschrift.com holen und per SHA-256 mit `main` vergleichen). Der Deploy-Job auf GitHub schlägt fehl (Cloudflare-Fehler 9109), solange das Secret `CLOUDFLARE_API_TOKEN` nicht erneuert ist – dann den Worker von Hand hochladen. In der Cloud-Sitzung kommt Cloudflare über den eingebauten Zugang (Dummy-Token reicht). Neue statische Dateien lassen sich von dort aber nicht hochladen (401): deshalb `node scripts/build-worker.mjs --im-worker` bauen, dann steckt alles außer den Modellen und `/lib` im Worker (Testseite zusätzlich `--ohne-modelle`). `scripts/fetch-models.mjs` nimmt `curl`, wenn Node-`fetch` nicht durch den Proxy kommt.
- Nichts in der echten Supabase-Datenbank ändern – das macht der Besitzer.
- Keine Geheimnisse committen. Der Supabase-Schlüssel in `js/cloud.js` ist der öffentliche Anon-Key (Zugriff regelt Row Level Security).
- Wird eine Datei geändert, die der Service Worker cached, die Cache-Version in `sw.js` (`VERSION`) und `APP_VERSION` in `js/main.js` gemeinsam erhöhen, danach `node scripts/sw-stand.mjs`.
- Texte in der App sind Deutsch.

## Maskottchen
- Hauptfigur der App ist **Zack** (Arbeitsname, vorher „Stifti“), ein blauer Stift. Nebenfiguren **Karo** (Papier) und **Gummi** (Radiergummi) gibt es nur auf der Webseite, nie in TikToks.
- Aussehen, Stimme, Regeln und Dateien stehen in `MASKOTTCHEN.md`. Vor jeder Arbeit mit dem Maskottchen (Bilder, Texte, Videos, Oberfläche) zuerst lesen. SVGs liegen in `img/maskottchen/` und werden aus `scripts/maskottchen/` erzeugt.

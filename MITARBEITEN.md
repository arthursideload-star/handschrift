# Mitarbeiten an Handschrift

Du brauchst: ein **GitHub-Konto** und ein **Claude Pro/Max-Abo** (deine eigenen Tokens werden benutzt, nicht die vom Besitzer).

## Einmalig einrichten
1. Einladung zum Repo auf GitHub **annehmen** (Link kommt per Mail / vom Besitzer). Ohne Einladung geht auch ein Fork – dann Pull Requests an dieses Repo.
2. https://claude.ai/code öffnen, mit deinem Claude-Konto anmelden.
3. „GitHub verbinden“ → die **Claude GitHub App** erlauben (für dieses Repo reicht).
4. Neue Sitzung → Repo `arthursideload-star/handschrift` auswählen.

## Arbeiten
- Claude beschreiben, was geändert werden soll. Es arbeitet auf einem eigenen Branch (`claude/…`) und pusht dorthin.
- Zum Übernehmen: Pull Request öffnen (Claude bitten: „Erstell einen Pull Request“). Der Besitzer prüft und merged.
- Regeln stehen in `CLAUDE.md`; Claude liest sie automatisch.

## Tests
Bei jedem Pull Request laufen auf GitHub die Unit-Tests, ein Probe-Build des Workers und eine Auswahl der Browser-Tests (`.github/workflows/tests.yml`). Ohne grüne Unit-Tests wird auch nicht veröffentlicht.

```bash
npm ci && npm test                 # Unit-Tests
node tests/links.spec.mjs          # ein Browser-Test (braucht Playwright + Chromium, PORT=… wählt den Port)
```

Neue Datei, die die App lädt? In `sw.js` (`SHELL`) eintragen – `tests/shell.test.mjs` sagt, wenn etwas fehlt.

## Lokal ausprobieren (optional)
```bash
node scripts/dev-server.mjs 4200
```
→ http://localhost:4200 (Node.js nötig, sonst nichts zu installieren).

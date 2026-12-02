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

## Lokal ausprobieren (optional)
```bash
node scripts/dev-server.mjs 4200
```
→ http://localhost:4200 (Node.js nötig, sonst nichts zu installieren).

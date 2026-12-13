// Prüfsummen (SHA-256) der Inline-Skripte einer HTML-Seite für die Content-Security-Policy.
// Nur für Build und Dev-Server (nutzt node:crypto), nicht für den Worker selbst.
import { createHash } from 'node:crypto';

/** → ['sha256-…', …] – ein Eintrag je <script>…</script> ohne src (Inhalt genau so, wie er im Dokument steht). */
export function inlineScriptHashes(html) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  for (let m; (m = re.exec(html)); ) {
    if (/\bsrc\s*=/i.test(m[1]) || !m[2].trim()) continue;
    out.push('sha256-' + createHash('sha256').update(m[2], 'utf8').digest('base64'));
  }
  return out;
}

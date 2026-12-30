// Eingebettete Browser (TikTok, Instagram …): Google lehnt dort jede Anmeldung ab (Fehler 403 disallowed_useragent).
// Die Anmeldekarte zeigt deshalb statt des Google-Knopfs, wie man die Seite im richtigen Browser öffnet.
const APPS = [
  [/musical_ly|BytedanceWebview|TikTok|\btrill/i, 'TikTok'],
  [/Barcelona \d/, 'Threads'],
  [/Instagram/, 'Instagram'],
  [/MessengerForiOS|MessengerLite|Orca-Android/, 'Messenger'],
  [/FBAN|FBAV|FB_IAB|FBIOS/, 'Facebook'],
  [/Snapchat/, 'Snapchat'],
  [/Twitter/, 'X'],
  [/Pinterest/, 'Pinterest'],
  [/LinkedInApp/, 'LinkedIn'],
];

/**
 * In welcher App läuft die Seite? → Name, '' (irgendein eingebetteter Browser) oder null (normaler Browser).
 * @param {{ standalone?: boolean, touch?: boolean }} [o] standalone: vom Home-Bildschirm geöffnet, touch: Gerät mit Touch
 */
export function inApp(ua, { standalone = false, touch = false } = {}) {
  const hit = APPS.find(([re]) => re.test(ua));
  if (hit) return hit[1];
  if (/Android.*; wv\)/.test(ua)) return '';
  // iPhone und iPad: Safari nennt sich „Safari/…“, eine Webansicht in einer App nicht. Vom Home-Bildschirm fehlt es auch.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch);
  return ios && !standalone && /AppleWebKit/.test(ua) && !/Safari\//.test(ua) ? '' : null;
}

export const currentApp = () => inApp(navigator.userAgent, {
  standalone: navigator.standalone === true || matchMedia('(display-mode: standalone)').matches,
  touch: navigator.maxTouchPoints > 1,
});

/**
 * Text sofort (ohne Warten) in die Zwischenablage, auch dort, wo die neue Schnittstelle gesperrt ist. → true, wenn es geklappt hat
 * Nötig, wenn derselbe Tipp gleich danach eine andere Seite öffnet: Dann käme navigator.clipboard zu spät.
 */
export function copyNow(text) {
  const ta = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  const had = document.activeElement;
  ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(ta); // hinter einem offenen Dialog lässt sich nichts auswählen
  ta.select();
  ta.setSelectionRange(0, text.length); // iPhone, iPad
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (_) {
    /* dann eben von Hand */
  }
  ta.remove();
  had?.focus?.({ preventScroll: true });
  return ok;
}

/** Text in die Zwischenablage → true, wenn es geklappt hat */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    return copyNow(text);
  }
}

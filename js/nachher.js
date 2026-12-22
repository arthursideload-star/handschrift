// Was nach dem Export passiert: kurze Rückfrage „Wie sieht deine Seite aus?“, Freunde einladen, Seiten zählen.
// Braucht supabase/wachstum.sql. Fehlt es auf dem Server, läuft alles andere weiter: Der Einladungslink geht dann ohne
// Code raus, und eine Rückmeldung meldet ehrlich, dass sie nicht ankam.
import * as store from './store.js';
import { callRpc, getUser } from './cloud.js';
import { cleanFont } from './fontcheck.js';
import { layoutText } from './layout.js';
import { normalizeText } from './charset.js';
import { paperGeometry, paperOps } from './paper.js';
import { renderPage } from './render.js';
import { toast } from './util.js';
import { t, lang } from './sprache.js';

const read = (k, d = null) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch (_) {
    return d;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch (_) {
    /* privater Modus */
  }
};

// ------------------------------------------------------------------ Einladung: Code aus ?von=… merken und einlösen
const VON = 'handschrift.von';
export const inviteCode = (search) => /^[a-z0-9]{4,12}$/i.exec(new URLSearchParams(search).get('von') || '')?.[0].toLowerCase() || null;

if (typeof location !== 'undefined') {
  const code = inviteCode(location.search);
  if (code) {
    try {
      localStorage.setItem(VON, code);
    } catch (_) {
      /* privater Modus */
    }
    const url = new URL(location.href);
    url.searchParams.delete('von');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  document.addEventListener('handschrift:authed', redeem);
  document.addEventListener('handschrift:exported', (e) => {
    if (e.detail?.written === false) return; // leeres Schreibblatt, Test-Dateien
    callRpc('log_pages', { pages: Math.max(1, e.detail?.pages || 1) }); // nur eine Zahl pro Monat, kein Limit
    setTimeout(() => askFeedback(e.detail || {}), 1600);
  });
  document.addEventListener('handschrift:account', (e) => fillPages(e.detail.dialog));
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('[data-invite]')) return;
    e.preventDefault();
    openInvite();
  });
}

async function redeem() {
  const code = localStorage.getItem(VON);
  if (!code || !getUser()) return;
  const r = await callRpc('redeem_invite', { code });
  if (r.ok) localStorage.removeItem(VON);
}

async function fillPages(dlg) {
  const p = dlg.querySelector('[data-pages]');
  if (!p) return;
  const r = await callRpc('my_pages');
  if (!r.ok || !(r.data > 0)) return;
  p.textContent = r.data === 1 ? 'Diesen Monat hast du 1 Seite exportiert.' : `Diesen Monat hast du ${r.data} Seiten exportiert.`;
  p.hidden = false;
}

// ------------------------------------------------------------------ Rückfrage nach dem Export
const FB = 'handschrift.feedback'; // { n: Exporte seit der letzten Frage, at: Zeitpunkt der letzten Frage }
const FB_EVERY = 15;
const FB_DAYS = 30;

/** Beim ersten Export fragen, danach erst wieder nach vielen Exporten und mindestens einem Monat. */
export function shouldAsk(s, now = Date.now()) {
  return !s.at || (s.n >= FB_EVERY && now - s.at > FB_DAYS * 86400e3);
}

function askFeedback(detail) {
  const s = read(FB, { n: 0, at: 0 });
  s.n = (s.n || 0) + 1;
  if (!shouldAsk(s) || document.querySelector('.tour, dialog[open], #fb-card') || document.body.dataset.auth !== 'unlocked') return write(FB, s);
  write(FB, { n: 0, at: Date.now() });

  const card = document.createElement('section');
  card.id = 'fb-card';
  card.className = 'fb-card';
  card.setAttribute('aria-label', 'Rückmeldung');
  document.body.append(card);
  const close = () => {
    card.remove();
    document.removeEventListener('click', leave, true);
  };
  // Wer weitermacht, will nicht gefragt werden: Karte weg beim Wechsel des Bereichs (außer es steht schon Text drin)
  const leave = (e) => {
    if (e.target.closest?.('[data-tab], #set-writemode button') && !card.querySelector('textarea')?.value.trim()) close();
  };
  document.addEventListener('click', leave, true);
  const show = (html) => {
    card.innerHTML = `<button type="button" class="fb-x" aria-label="Schließen">×</button>${html}`;
    card.querySelector('.fb-x').onclick = close;
  };
  const send = async (rating, message = '') => {
    const { ok } = await callRpc('send_feedback', { rating, message: message.slice(0, 1000), info: { export: detail.kind || '', seiten: detail.pages || 1 } });
    return ok;
  };

  show(`<h3>Wie sieht deine Seite aus?</h3>
    <div class="row wrap"><button type="button" class="btn" data-r="gut">Sieht echt aus</button><button type="button" class="btn" data-r="schlecht">Da stimmt was nicht</button></div>`);
  card.querySelector('[data-r="gut"]').onclick = () => {
    send('gut');
    show(`<h3>Das freut mich!</h3><p>Kennst du jemanden, der das auch brauchen kann?</p>
      <div class="row wrap"><button type="button" class="btn primary" data-invite>Freunde einladen</button></div>`);
    card.querySelector('[data-invite]').addEventListener('click', close);
  };
  card.querySelector('[data-r="schlecht"]').onclick = () => {
    show(`<h3>Was stimmt nicht?</h3><textarea id="fb-text" rows="3" maxlength="1000" placeholder="z. B. Die Buchstaben stehen zu eng" aria-label="Was stimmt nicht?"></textarea>
      <div class="row wrap"><button type="button" class="btn primary" data-send>Abschicken</button></div><p class="muted small">Dein Text und deine Seite werden nicht mitgeschickt.</p>`);
    const ta = card.querySelector('textarea');
    ta.focus();
    const b = card.querySelector('[data-send]');
    b.onclick = async () => {
      b.disabled = true;
      if (await send('schlecht', ta.value.trim())) {
        show('<h3>Danke, ist angekommen!</h3><p>Ich schaue es mir an.</p>');
        setTimeout(close, 4000);
      } else {
        b.disabled = false;
        toast('Das konnte gerade nicht abgeschickt werden. Schreib mir gern über „Kontakt“ ganz unten.', 'error', 7000);
      }
    };
  };
}

// ------------------------------------------------------------------ Freunde einladen
const CARD = { w: 120, h: 80 }; // mm
const cardText = () => (lang() === 'en' ? 'Hi, this is my handwriting.\nTry yours!' : 'Hi, das ist meine Schrift.\nProbier deine aus!');

/** Karte mit der eigenen Schrift als PNG; null, wenn dafür noch Buchstaben fehlen. */
async function inviteCard(url) {
  const { font, valid } = cleanFont(await store.get('font').catch(() => null));
  if (!valid) return null;
  const settings = (await store.get('settings').catch(() => null)) || {};
  const geo = paperGeometry('liniert-weit', CARD, 0, 12);
  const cursive = settings.script === 'cursive' && !!font.cursive;
  const res = layoutText(normalizeText(cardText()), font, {
    page: CARD, geo, capHeight: geo.spacing * 0.62, messiness: 0.35, slant: settings.slant || 0, letterSpacing: 1, wordSpacing: 1, seed: settings.seed || 5, cursive,
  });
  if (res.missing.size && !cursive) return null;
  const color = /^#[0-9a-f]{6}$/i.test(settings.inkColor) && settings.inkColor !== '#f2f2f2' ? settings.inkColor : '#1f2f6b';
  const px = 9;
  const c = renderPage(document.createElement('canvas'), res.pages[0], paperOps('liniert-weit', 'weiss', CARD, 0, 12), { type: 'ballpoint', color, width: 0.45 }, CARD, px);
  const ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#2b4acb';
  ctx.font = `600 ${Math.round(4.2 * px)}px system-ui, sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillText(url.replace(/^https?:\/\//, '').replace(/\/?(\?.*)?$/, ''), c.width - 8 * px, c.height - 6 * px);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  return new File([blob], 'Meine-Handschrift.png', { type: 'image/png' });
}

async function openInvite() {
  document.getElementById('account-dialog')?.close();
  document.getElementById('invite-dialog')?.remove();
  const dlg = document.createElement('dialog');
  dlg.id = 'invite-dialog';
  dlg.className = 'cloud-dialog';
  dlg.innerHTML = `<div class="cloud-form">
      <h2>Freunde einladen</h2>
      <div class="inv-card" data-card><p class="muted small">Deine Karte wird geschrieben …</p></div>
      <p class="muted small" data-count hidden></p>
      <label class="cloud-field"><span>Dein Link</span><input type="text" readonly data-url translate="no"></label>
      <div class="cloud-actions"><button type="button" class="btn primary" data-share>Link teilen</button><button type="button" class="btn" data-save disabled>Bild sichern</button></div>
      <div class="cloud-actions between"><span></span><button type="button" class="link" data-close>Schließen</button></div>
    </div>`;
  document.body.append(dlg);
  dlg.showModal();
  dlg.addEventListener('close', () => dlg.remove());
  const q = (s) => dlg.querySelector(s);
  q('[data-close]').onclick = () => dlg.close();

  const base = location.origin + location.pathname;
  let url = base;
  let file = null;
  q('[data-url]').value = url;
  q('[data-url]').onfocus = (e) => e.target.select();
  q('[data-share]').onclick = async () => {
    const text = t('Ich schreibe damit in meiner eigenen Handschrift. Probier deine aus:');
    if (navigator.share) {
      try {
        const data = file && navigator.canShare?.({ files: [file] }) ? { files: [file], text: `${text} ${url}` } : { text, url };
        await navigator.share(data);
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast('Link kopiert. Schick ihn deinen Freunden.', 'ok');
    } catch (_) {
      q('[data-url]').focus();
      toast('Kopier den Link aus dem Feld.');
    }
  };

  const r = await callRpc('my_invite');
  if (r.ok && /^[a-z0-9]{4,12}$/.test(r.data?.code || '')) {
    url = `${base}?von=${r.data.code}`;
    q('[data-url]').value = url;
    if (r.data.count > 0) {
      q('[data-count]').textContent = r.data.count === 1 ? '1 Person ist schon über deinen Link dabei.' : `${r.data.count} Leute sind schon über deinen Link dabei.`;
      q('[data-count]').hidden = false;
    }
  }
  file = await inviteCard(base).catch((err) => {
    console.warn('Einladungskarte', err);
    return null;
  });
  const box = q('[data-card]');
  if (!file) {
    box.innerHTML = '<p class="muted small">Für eine Karte in deiner Schrift fehlen noch ein paar Buchstaben. Den Link kannst du schon teilen.</p>';
    return;
  }
  const img = document.createElement('img');
  img.alt = 'Karte in deiner Handschrift: Hi, das ist meine Schrift. Probier deine aus!';
  img.src = URL.createObjectURL(file);
  dlg.addEventListener('close', () => URL.revokeObjectURL(img.src));
  box.replaceChildren(img);
  const save = q('[data-save]');
  save.disabled = false;
  save.onclick = () => {
    const a = document.createElement('a');
    a.href = img.src;
    a.download = file.name;
    a.click();
  };
}

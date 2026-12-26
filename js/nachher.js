// Was nach dem Export passiert: EINE Karte mit Datei, kurzer Rückfrage „Sieht echt aus?“ und Teilen, dazu Freunde einladen,
// Text als Link verschicken, einmal der Tipp „Zum Home-Bildschirm“, Seiten zählen.
// Braucht supabase/wachstum.sql. Fehlt es auf dem Server, läuft alles andere weiter: Der Einladungslink geht dann ohne
// Code raus, und eine Rückmeldung meldet ehrlich, dass sie nicht ankam.
import * as store from './store.js';
import { callRpc, getUser } from './cloud.js';
import { cleanFont } from './fontcheck.js';
import { layoutText } from './layout.js';
import { normalizeText } from './charset.js';
import { paperGeometry, paperOps } from './paper.js';
import { renderPage } from './render.js';
import { toast, makeDialog, canShareFiles } from './util.js';
import { shareLink, LINK_LIMIT } from './formen.js';
import { canvasBlob } from './ausgabe.js';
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
  });
  document.addEventListener('handschrift:delivery', (e) => showResult(e.detail));
  document.addEventListener('handschrift:account', (e) => fillPages(e.detail.dialog));
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // Android/Chrome: erst nach dem zweiten Export anbieten, nicht mitten in der Arbeit
    installPrompt = e;
  });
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

// ------------------------------------------------------------------ Ergebniskarte
const COUNT = 'handschrift.exporte'; // Zahl der Exporte auf diesem Gerät (für den Home-Bildschirm-Tipp)
const HOME = 'handschrift.homeTip'; // schon gezeigt
let installPrompt = null;
let closeCard = null;

const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
/** Nach dem zweiten Export, einmal, nur am Handy oder Tablet und nicht, wenn die App schon auf dem Home-Bildschirm liegt. */
export const shouldTipHome = ({ count, shown, touch, installed }) => count >= 2 && !shown && touch && !installed;

const WHAT = {
  goodnotes: ['Deine GoodNotes-Datei ist fertig.', (n) => `${n} GoodNotes-Dateien sind fertig, eine pro Seite.`],
  pdf: ['Dein PDF ist fertig.', (n) => `${n} PDFs sind fertig.`],
  png: ['Dein Bild ist fertig.', (n) => `${n} Bilder sind fertig.`],
  json: ['Deine Schrift ist gesichert.', (n) => `${n} Dateien sind fertig.`],
};

function showResult(d) {
  closeCard?.();
  if (document.body.dataset.auth !== 'unlocked') return;
  const saved = d.how === 'shared' || d.how === 'downloaded';
  const card = document.createElement('section');
  card.id = d.written ? 'fb-card' : 'result-card';
  card.className = 'fb-card';
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', 'Export');
  const n = d.list.length;
  const [one, many] = WHAT[d.ext] || WHAT.json;
  const title = !d.written && d.ext === 'pdf' ? 'Dein Schreibblatt ist fertig.' : n > 1 ? many(n) : one;
  const notes = [...d.notes];
  if (saved && d.kind === 'goodnotes' && d.how === 'downloaded') notes.unshift('In GoodNotes: Neu → Importieren.');
  const share = canShareFiles(d.list);
  const head = saved ? title : d.how === 'aborted' ? 'Noch nicht gesichert.' : title;
  const text = saved ? '' : d.how === 'aborted' ? '<p>Die Datei ist fertig, du hast sie nur noch nicht gesichert.</p>' : '<p>Tipp noch einmal, dann öffnet sich das Teilen-Menü.</p>';
  const actions = saved
    ? `${share ? '<button type="button" class="btn small" data-again="share">Nochmal teilen</button>' : ''}<button type="button" class="btn small" data-again="download">${share ? 'Herunterladen' : 'Nochmal laden'}</button>`
    : `<button type="button" class="btn primary"${d.how === 'tap' ? ' id="share-ready"' : ''} data-again="share">${d.how === 'aborted' ? 'Nochmal' : 'Sichern oder teilen'}</button><button type="button" class="btn" data-again="download">Herunterladen</button>`;
  card.innerHTML = `<button type="button" class="fb-x" aria-label="Schließen">×</button>
    ${saved ? '<img class="fb-zack" src="img/maskottchen/zack-gesicht-begeistert.svg" alt="" width="56" height="56">' : ''}
    <div role="status"><h3>${head}</h3>${text}<p class="fb-notes small muted" data-notes hidden></p></div>
    <div class="row wrap">${actions}</div><div data-more-card></div>`;
  if (notes.length) {
    card.querySelector('[data-notes]').replaceChildren(...notes.map((x) => Object.assign(document.createElement('span'), { textContent: x })));
    card.querySelector('[data-notes]').hidden = false;
  }
  document.body.append(card);
  const close = () => {
    card.remove();
    document.removeEventListener('click', leave, true);
    document.removeEventListener('input', typing, true);
    document.removeEventListener('keydown', esc);
    if (closeCard === close) closeCard = null;
  };
  // Wer weitermacht, will die Karte nicht mehr sehen: weg beim Wechsel des Bereichs und beim Tippen im Text (außer es steht schon eine Rückmeldung drin)
  const busy = () => card.querySelector('textarea')?.value.trim();
  const leave = (e) => e.target.closest?.('[data-tab], #set-writemode button') && !busy() && close();
  const typing = (e) => !card.contains(e.target) && e.target.matches?.('textarea') && !busy() && close();
  const esc = (e) => e.key === 'Escape' && !document.querySelector('dialog[open]') && close();
  document.addEventListener('click', leave, true);
  document.addEventListener('input', typing, true);
  document.addEventListener('keydown', esc);
  closeCard = close;
  card.querySelector('.fb-x').onclick = close;
  card.querySelectorAll('[data-again]').forEach((b) => {
    b.onclick = () => {
      b.disabled = true;
      d.again(b.dataset.again).catch((err) => toast(err?.message || String(err), 'error', 6000)); // zeigt danach eine neue Karte
    };
  });
  if (saved && d.written) moreFor(card.querySelector('[data-more-card]'), d, close);
}

/** Unterer Teil der Karte: Rückfrage, beim zweiten Mal der Home-Bildschirm, immer ein Weg zum Teilen. */
function moreFor(box, d, close) {
  const count = (read(COUNT, 0) || 0) + 1;
  write(COUNT, count);
  const s = read(FB, { n: 0, at: 0 });
  s.n = (s.n || 0) + 1;
  const home = shouldTipHome({ count, shown: !!read(HOME), touch: matchMedia('(pointer: coarse)').matches, installed: standalone() });
  const ask = shouldAsk(s);
  write(FB, ask ? { n: 0, at: Date.now() } : s);
  if (ask) return feedback(box, d);
  if (home) return homeTip(box, close);
  friends(box);
}

function friends(box, lead = '') {
  box.innerHTML = `${lead}<div class="row wrap"><button type="button" class="btn small" data-share-text>An Freunde schicken</button><button type="button" class="btn small ghost" data-invite>Freunde einladen</button></div>`;
}

function feedback(box, detail) {
  const send = async (rating, message = '') => {
    const { ok } = await callRpc('send_feedback', { rating, message: message.slice(0, 1000), info: { export: detail.kind || '', seiten: detail.pages || 1 } });
    return ok;
  };
  box.innerHTML = `<h4>Sieht echt aus?</h4>
    <div class="row wrap"><button type="button" class="btn small" data-r="gut">Ja, sieht echt aus</button><button type="button" class="btn small" data-r="schlecht">Da stimmt was nicht</button></div>`;
  box.querySelector('[data-r="gut"]').onclick = () => {
    send('gut');
    friends(box, '<h4>Das freut mich!</h4><p class="small">Kennst du jemanden, der das auch brauchen kann?</p>');
    box.querySelector('[data-invite]').focus();
  };
  box.querySelector('[data-r="schlecht"]').onclick = () => {
    box.innerHTML = `<h4>Was stimmt nicht?</h4><textarea id="fb-text" rows="3" maxlength="1000" placeholder="z. B. Die Buchstaben stehen zu eng" aria-label="Was stimmt nicht?"></textarea>
      <div class="row wrap"><button type="button" class="btn primary" data-send>Abschicken</button></div><p class="muted small">Dein Text und deine Seite werden nicht mitgeschickt.</p>`;
    const ta = box.querySelector('textarea');
    ta.focus();
    const b = box.querySelector('[data-send]');
    b.onclick = async () => {
      b.disabled = true;
      if (await send('schlecht', ta.value.trim())) {
        box.innerHTML = '<h4 role="status">Danke, ist angekommen!</h4><p class="small">Ich schaue es mir an.</p>';
      } else {
        b.disabled = false;
        toast('Das konnte gerade nicht abgeschickt werden. Schreib mir gern über „Kontakt“ ganz unten.', 'error', 7000);
      }
    };
  };
}

function homeTip(box, close) {
  write(HOME, 1);
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1);
  const how = installPrompt ? '' : ios
    ? '<p class="small">Tipp in Safari auf „Teilen“ (Kästchen mit Pfeil) und dann auf „Zum Home-Bildschirm“.</p>'
    : '<p class="small">Öffne das Menü des Browsers (drei Punkte) und tipp auf „App installieren“ oder „Zum Startbildschirm hinzufügen“.</p>';
  box.innerHTML = `<h4>Leg die App auf deinen Home-Bildschirm</h4><p class="small">Dann ist sie wie eine normale App mit einem Tipp offen.</p>${how}
    <div class="row wrap">${installPrompt ? '<button type="button" class="btn small primary" data-install>Hinzufügen</button>' : ''}<button type="button" class="btn small" data-ok>Alles klar</button></div>`;
  box.querySelector('[data-ok]').onclick = close;
  box.querySelector('[data-install]')?.addEventListener('click', async () => {
    const p = installPrompt;
    installPrompt = null;
    close();
    await p.prompt();
  });
}

// ------------------------------------------------------------------ An Freunde schicken: der Text als Link (#text=…&form=…)
/**
 * @param {{ text: string, form: string }} o  Text und Form (text, notes, table, mindmap, timeline)
 */
export async function openShareText({ text, form }) {
  if (!text.trim()) return toast('Gib zuerst einen Text ein.', 'error');
  const base = location.origin + location.pathname;
  let url = shareLink(base, text, form);
  if (!url) {
    return toast(`Dein Text ist zu lang für einen Link (höchstens etwa ${LINK_LIMIT} Zeichen). Schick lieber das PDF.`, 'error', 7000);
  }
  const dlg = makeDialog('share-dialog', 'An Freunde schicken', `
    <p>Wer den Link öffnet, sieht deinen Text und kann ihn in der eigenen Handschrift schreiben lassen.</p>
    <p class="muted small">Dein Text steht im Link. Jeder, der den Link hat, kann ihn lesen.</p>
    <label class="cloud-field"><span>Link mit deinem Text</span><input type="text" readonly data-url translate="no"></label>
    <div class="cloud-actions">${navigator.share ? '<button type="button" class="btn primary" data-share>Link teilen</button>' : ''}<button type="button" class="btn${navigator.share ? '' : ' primary'}" data-copy>Link kopieren</button></div>
    <div class="cloud-actions between"><span></span><button type="button" class="link" data-close>Schließen</button></div>`);
  const field = dlg.querySelector('[data-url]');
  field.value = url;
  field.onfocus = () => field.select();
  dlg.querySelector('[data-share]')?.addEventListener('click', async () => {
    try {
      await navigator.share({ url });
      dlg.close();
    } catch (err) {
      if (err?.name !== 'AbortError') dlg.querySelector('[data-copy]').click();
    }
  });
  dlg.querySelector('[data-copy]').onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      dlg.close();
      toast('Link kopiert. Schick ihn deinen Freunden.', 'ok');
    } catch (_) {
      field.focus();
      toast('Kopier den Link aus dem Feld.');
    }
  };
  // Kommt jemand über den Link dazu, zählt das wie eine Einladung
  const code = await inviteCodeOfMine();
  if (code && dlg.isConnected) field.value = url = shareLink(`${base}?von=${code}`, text, form) || url;
}

async function inviteCodeOfMine() {
  const r = await callRpc('my_invite');
  return r.ok && /^[a-z0-9]{4,12}$/.test(r.data?.code || '') ? r.data.code : null;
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
  const blob = await canvasBlob(c);
  return new File([blob], 'Meine-Handschrift.png', { type: 'image/png' });
}

async function openInvite() {
  document.getElementById('account-dialog')?.close();
  const dlg = makeDialog('invite-dialog', 'Freunde einladen', `
      <div class="inv-card" data-card><p class="muted small">Deine Karte wird geschrieben …</p></div>
      <p class="muted small" data-count hidden></p>
      <label class="cloud-field"><span>Dein Link</span><input type="text" readonly data-url translate="no"></label>
      <div class="cloud-actions"><button type="button" class="btn primary" data-share>Link teilen</button><button type="button" class="btn" data-save disabled>Bild sichern</button></div>
      <div class="cloud-actions between"><span></span><button type="button" class="link" data-close>Schließen</button></div>`);
  const q = (s) => dlg.querySelector(s);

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

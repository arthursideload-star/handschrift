// Small shared helpers.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function randomSeed() {
  return (Math.random() * 2 ** 31) >>> 0;
}

export function uuidUpper() {
  if (crypto.randomUUID) return crypto.randomUUID().toUpperCase();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`.toUpperCase();
}

export function rand32() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

// Dateien übergeben: auf iPad, iPhone und Android über das Teilen-Menü (→ „In GoodNotes öffnen“), sonst als Download.
// Was dabei herauskam, zeigt danach EINE Karte (js/nachher.js hört auf 'handschrift:delivery'), keine Meldungen nebenher.

/** Teilen-Menü nur, wo man mit dem Finger tippt: am Computer führt es in eine Sackgasse, dort ist ein Download richtig. */
export const canShareFiles = (files) => {
  if (!navigator.share || !navigator.canShare) return false;
  const touch = matchMedia('(pointer: coarse)').matches || (/Mac|iPad|iPhone/.test(navigator.platform || '') && navigator.maxTouchPoints > 1); // iPad mit Maus oder Trackpad
  return touch && navigator.canShare({ files });
};

const KINDS = { png: 'png', pdf: 'pdf', goodnotes: 'goodnotes' };
/**
 * Ergebnis melden. Gezählt (js/cloud.js → public.log_export, nur die Art, kein Inhalt, kein Dateiname) wird nur, was wirklich
 * gesichert ist: weder ein abgebrochenes Teilen-Menü noch eine Datei, die noch auf den Fingertipp wartet.
 */
function report(how, files, o) {
  const ext = (files[0]?.name.match(/\.([a-z]+)$/i) || [])[1]?.toLowerCase();
  const detail = { kind: KINDS[ext] || null, files: files.length, pages: o.pages ?? files.length, written: o.written !== false, card: true };
  const saved = how === 'shared' || how === 'downloaded';
  document.dispatchEvent(new CustomEvent('handschrift:delivery', { detail: { ...detail, how, ext, notes: o.notes || [], list: files, again: (mode) => handOver(files, o, mode) } }));
  if (saved && detail.kind && !o.counted) {
    o.counted = true; // „Nochmal laden“ ist kein neuer Export
    document.dispatchEvent(new CustomEvent('handschrift:exported', { detail }));
  }
  return how;
}

async function handOver(files, o, mode) {
  if (mode !== 'download' && canShareFiles(files)) {
    try {
      await navigator.share({ files });
      return report('shared', files, o);
    } catch (err) {
      if (err?.name === 'AbortError') return report('aborted', files, o);
      // iPad/iPhone: hat das Erstellen zu lange gedauert, gilt das Tippen nicht mehr. Ein neuer Tipp auf der Karte darf teilen.
      if (err?.name === 'NotAllowedError') return report('tap', files, o);
    }
  }
  await downloadFiles(files);
  return report('downloaded', files, o);
}

/**
 * @param {File[]} files
 * @param {{ pages?: number, written?: boolean, notes?: string[] }} [o]  pages: Seiten in den Dateien ·
 *   written: false = nichts Geschriebenes (leeres Schreibblatt, Test-Dateien) · notes: Hinweise für die Ergebniskarte
 * @returns {Promise<'shared'|'downloaded'|'aborted'|'tap'>}
 */
export const deliverFiles = (files, o = {}) => handOver(files, { ...o });

// Normal blob download (works in desktop browsers, but some in-app browsers and Safari
// versions drop the file name or extension of blob downloads).
function blobDownload(f) {
  const url = URL.createObjectURL(f);
  const a = document.createElement('a');
  a.href = url;
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 120000); // iOS Safari reads the blob lazily
}

let noServerRoute = false; // host answered, but has no POST /_download (plain static server)
async function hasServerDownload() {
  if (noServerRoute || navigator.onLine === false) return false;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 2500);
    const r = await fetch('/_download?ping=1', { cache: 'no-store', signal: ctl.signal });
    clearTimeout(t);
    if (r.status === 204) return true;
    noServerRoute = true; // 404 etc.: this host does not offer the route
    return false;
  } catch (_) {
    return false; // offline or slow: use the normal blob download this time
  }
}

async function toBase64(file) {
  const u8 = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Real HTTP download: the server answers with "Content-Disposition: attachment; filename=…",
// so the browser saves exactly "name.goodnotes" – independent of blob quirks.
// The file travels as a real multipart file field (no base64 inflation); old browsers that
// cannot fill a file input from script use a base64 text field instead.
async function serverDownload(f) {
  let frame = document.getElementById('dl-frame');
  if (!frame) {
    frame = document.createElement('iframe');
    frame.id = 'dl-frame';
    frame.name = 'dl-frame';
    frame.hidden = true;
    frame.setAttribute('aria-hidden', 'true');
    document.body.appendChild(frame);
  }
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = '/_download';
  form.target = 'dl-frame';
  form.enctype = 'multipart/form-data';
  form.hidden = true;
  const name = document.createElement('input');
  name.type = 'hidden';
  name.name = 'name';
  name.value = f.name;
  form.appendChild(name);
  let attached = false;
  try {
    const input = document.createElement('input');
    input.type = 'file';
    input.name = 'file';
    const dt = new DataTransfer();
    dt.items.add(f);
    input.files = dt.files;
    attached = input.files.length === 1 && input.files[0].size === f.size;
    if (attached) form.appendChild(input);
  } catch (_) {
    attached = false;
  }
  if (!attached) {
    const ta = document.createElement('textarea');
    ta.name = 'data';
    ta.value = await toBase64(f);
    form.appendChild(ta);
  }
  document.body.appendChild(form);
  form.submit();
  setTimeout(() => form.remove(), 8000);
}

export async function downloadFiles(files) {
  const viaServer = await hasServerDownload();
  for (const f of files) {
    if (viaServer) {
      try {
        await serverDownload(f);
      } catch (_) {
        blobDownload(f);
      }
    } else {
      blobDownload(f);
    }
    await new Promise((r) => setTimeout(r, 350));
  }
}

export function toast(msg, kind = 'info', ms = 3800) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.dataset.kind = kind;
  el.classList.add('show');
  document.dispatchEvent(new CustomEvent('handschrift:toast', { detail: { msg, kind } })); // z. B. für Zack (js/zack-companion.js)
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), ms);
}

/**
 * Dialog mit beschrifteter Überschrift. html ist fester Text der App; Text des Nutzers nur über textContent einsetzen.
 * @returns {HTMLDialogElement} schon geöffnet; beim Schließen verschwindet er ganz
 */
export function makeDialog(id, title, html) {
  document.getElementById(id)?.close();
  document.getElementById(id)?.remove();
  const dlg = document.createElement('dialog');
  dlg.id = id;
  dlg.className = 'cloud-dialog';
  dlg.setAttribute('aria-labelledby', `${id}-title`);
  dlg.innerHTML = `<div class="cloud-form"><h2 id="${id}-title">${title}</h2>${html}</div>`;
  dlg.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => dlg.close()));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

/** Knopf in einer Auswahl an- oder ausschalten: sichtbar (Klasse) und für Vorlese-Programme (aria-pressed). */
export function setOn(b, on) {
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(!!on));
}

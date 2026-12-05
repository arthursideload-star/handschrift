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

/** canvas.toBlob as a promise; a missing blob (out of memory) becomes a readable error. */
export function canvasBlob(canvas, type = 'image/png', quality) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Das Bild konnte nicht erzeugt werden (zu wenig Speicher?). Versuch es mit weniger Seiten.'))),
        type,
        quality,
      );
    } catch (err) {
      reject(new Error('Das Bild konnte nicht erzeugt werden (zu wenig Speicher?). Versuch es mit weniger Seiten.'));
    }
  });
}

/** Free a canvas' pixel memory right away (iPad Safari keeps big canvases around otherwise). */
export function releaseCanvas(canvas) {
  canvas.width = 0;
  canvas.height = 0;
}

// Offer files to the user: on iPad use the share sheet (→ "In GoodNotes öffnen"),
// otherwise trigger normal downloads.
export async function deliverFiles(files) {
  if (navigator.canShare && navigator.share) {
    try {
      if (navigator.canShare({ files })) {
        await navigator.share({ files });
        return 'shared';
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return 'aborted';
      // iPad/iPhone: building the file took too long, the tap "expired" and Safari
      // refuses the share sheet. Offer a button – a fresh tap is allowed to share.
      if (err && err.name === 'NotAllowedError') return shareOnTap(files);
    }
  }
  return downloadFiles(files);
}

function shareOnTap(files) {
  document.getElementById('share-ready')?.remove();
  const btn = document.createElement('button');
  btn.id = 'share-ready';
  btn.type = 'button';
  btn.textContent = files.length > 1 ? `📤 ${files.length} Dateien sichern / teilen` : `📤 ${files[0].name} sichern / teilen`;
  btn.style.cssText =
    'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;padding:14px 22px;border:0;border-radius:14px;background:#0a84ff;color:#fff;font:600 16px system-ui;box-shadow:0 6px 24px rgba(0,0,0,.25)';
  document.body.appendChild(btn);
  return new Promise((resolve) => {
    // Nobody tapped: give up after a minute, so the export buttons are not blocked forever.
    const giveUp = setTimeout(() => {
      btn.remove();
      resolve('aborted');
    }, 60000);
    btn.onclick = async () => {
      clearTimeout(giveUp);
      btn.remove();
      try {
        await navigator.share({ files });
        resolve('shared');
      } catch (err) {
        resolve(err && err.name === 'AbortError' ? 'aborted' : downloadFiles(files));
      }
    };
  });
}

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

async function downloadFiles(files) {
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
  showResultBar(files);
  return 'downloaded';
}

// After a download (no share sheet): a bar that stays, so the file can be fetched or shared again.
function showResultBar(files) {
  let held = files; // dropped on close/timeout so the big blobs can be garbage-collected
  if (!files || !files.length) {
    toast('Nichts zu exportieren – keines der Zeichen ist in deiner Schrift vorhanden.');
    return;
  }
  document.getElementById('result-bar')?.remove();
  const bar = document.createElement('div');
  bar.id = 'result-bar';
  bar.setAttribute('role', 'status');
  bar.style.cssText =
    'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:9998;display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center;max-width:calc(100vw - 24px);padding:12px 16px;border-radius:14px;background:#1d2433;color:#fff;font:500 14px system-ui;box-shadow:0 8px 30px rgba(0,0,0,.3);pointer-events:none';
  const label = document.createElement('span');
  label.textContent = files.length > 1 ? `${files.length} Dateien erstellt.` : `${files[0].name} erstellt.`;
  bar.appendChild(label);
  const mk = (text, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.style.cssText = 'padding:8px 12px;border:0;border-radius:9px;background:#fff;color:#1d2433;font:600 14px system-ui;cursor:pointer;pointer-events:auto';
    b.onclick = fn;
    bar.appendChild(b);
  };
  mk('Nochmal laden', () => held && downloadFiles(held));
  if (navigator.canShare && navigator.share && navigator.canShare({ files: held })) {
    mk('Teilen', async () => {
      try {
        if (held) await navigator.share({ files: held });
      } catch (_) {}
    });
  }
  const cleanup = () => {
    held = null;
    bar.remove();
    document.removeEventListener('click', away, true);
  };
  mk('Schließen', cleanup);
  document.body.appendChild(bar);
  const away = (e) => e.target.closest && e.target.closest('[data-tab]') && cleanup(); // Reiterwechsel räumt auf
  document.addEventListener('click', away, true);
  setTimeout(cleanup, 25000);
}

export function toast(msg, kind = 'info', ms = 3800) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.dataset.kind = kind;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), ms);
}

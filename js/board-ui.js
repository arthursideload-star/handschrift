// Foto → Handschrift: Assistent in vier Schritten.
//   1. Foto   – Kamera oder Galerie (auch Einfügen/Ziehen am Computer)
//   2. Ausschnitt – erkannte Tafel-/Blattecken prüfen und verschieben, Erkennungsweg wählen
//   3. Erkennen   – nur echte Schritte: Bild vorbereiten → Texterkennung auf dem Gerät (Standard, kostenlos: PaddleOCR im
//                   Browser, js/board-ocr.js) bzw. KI über den Server (nur wenn eingerichtet) → Gliederung
//   4. Prüfen     – Foto, erkannter Text, Gliederung und unsichere Stellen nebeneinander; alles änderbar
// Ergebnis: Tafel-Markup (js/board-doc.js) → Schreiben-Tab im Modus „Notizen“ (js/notes-layout.js).

import { detectBoard, loadPhoto, processBoard } from './board-image.js';
import { tafelStatus, recognizeBoard } from './board-api.js';
import { aiToMarkup, findUnsure, resolveUnsure, acceptAllUnsure, markupToHtml, missingLines } from './board-doc.js';
import { readBoard } from './board-ocr.js';
import { LOCAL_OCR_MB, localOcrSupported, localOcrCached, preloadLocalOcr } from './local-ocr.js';
import { getAccessToken } from './cloud.js';
import { setOn } from './util.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const squash = (s) => String(s).toLowerCase().replace(/\[\?|\?\]|__|\*\*|~~|[#>$|\\]/g, ' ').replace(/^\s*[-*]\s+/, '').replace(/\s+/g, ' ').trim();

const HTML = `
<div class="bd-wrap">
  <header class="bd-head">
    <h2 id="bd-title">Foto → Handschrift</h2>
    <ol class="bd-steps" aria-label="Schritte">
      <li data-step="pick">Foto</li><li data-step="crop">Ausschnitt</li><li data-step="run">Erkennen</li><li data-step="review">Prüfen</li>
    </ol>
    <button type="button" class="bd-close" data-act="close" aria-label="Schließen">×</button>
  </header>

  <section class="bd-pane" data-pane="pick">
    <div class="bd-pick">
      <label class="btn primary bd-big"><input type="file" accept="image/*" capture="environment" data-file hidden>📷 Foto aufnehmen</label>
      <label class="btn bd-big"><input type="file" accept="image/*" data-file hidden>🖼️ Foto auswählen</label>
    </div>
    <p class="muted small bd-drop-hint">Am Computer kannst du ein Bild auch hierher ziehen oder mit Strg/⌘ + V einfügen.</p>
    <ul class="bd-tips small">
      <li>Die ganze Tafel (bzw. Seite) aufs Bild, möglichst gerade von vorn.</li>
      <li>Ohne Blitz – Spiegelungen machen Kreide und Marker unlesbar.</li>
      <li>Sehr volle Tafel? Lieber zwei Fotos (links und rechts) nacheinander umwandeln.</li>
    </ul>
    <p class="muted small bd-privacy">Datenschutz: Bei der Erkennung auf dem Gerät (Standard) verlässt das Foto dein Gerät nicht. Nur wenn du die KI-Erkennung wählst, schickt die App den zugeschnittenen, aufbereiteten Ausschnitt über unseren Server an die KI Claude von Anthropic in den <b>USA</b>; unser Server speichert das Foto nicht. Bitte nur Fotos ohne erkennbare Personen schicken. Mehr dazu in der <a href="./datenschutz.html" target="_blank" rel="noopener">Datenschutzerklärung</a>.</p>
  </section>

  <section class="bd-pane" data-pane="crop" hidden>
    <p class="bd-crop-info small" data-crop-info></p>
    <div class="bd-crop" data-crop>
      <svg class="bd-quad" data-quad preserveAspectRatio="none"><polygon /></svg>
    </div>
    <div class="row wrap bd-crop-tools">
      <button type="button" class="btn small" data-act="full">Ganzes Bild</button>
      <button type="button" class="btn small" data-act="detected" hidden>Erkannte Ecken</button>
      <button type="button" class="btn small ghost" data-act="other">Anderes Foto</button>
      <label class="check small"><input type="checkbox" data-enhance checked> Bild verbessern (Schatten, Kontrast)</label>
    </div>
    <div class="field">
      <span class="label">Erkennung</span>
      <div class="segmented" data-method>
        <button type="button" data-v="device">Auf dem Gerät – kostenlos</button>
        <button type="button" data-v="ai">KI über den Server</button>
      </div>
      <p class="muted small hint" data-method-hint></p>
      <p class="muted small bd-ocr-load" data-ocr-load hidden></p>
    </div>
    <div class="bd-actions">
      <button type="button" class="btn ghost" data-act="back-pick">Zurück</button>
      <button type="button" class="btn primary" data-act="run">Text erkennen →</button>
    </div>
  </section>

  <section class="bd-pane" data-pane="run" hidden>
    <ol class="bd-progress" data-progress></ol>
    <div class="notice bd-error" data-error hidden></div>
    <div class="bd-actions">
      <button type="button" class="btn ghost" data-act="cancel">Abbrechen</button>
      <button type="button" class="btn" data-act="retry" hidden>Noch einmal</button>
      <button type="button" class="btn" data-act="device" hidden>Auf dem Gerät erkennen</button>
    </div>
  </section>

  <section class="bd-pane" data-pane="review" hidden>
    <div class="bd-review">
      <div class="bd-photo-col">
        <div class="bd-photo" data-photo><div class="bd-hl" data-hl hidden></div></div>
        <p class="muted small">Tippe in der Gliederung auf eine Zeile, um sie im Foto zu sehen.</p>
      </div>
      <div class="bd-text-col">
        <p class="bd-summary" data-summary></p>
        <div class="notice small" data-notes hidden></div>
        <div class="bd-unsure" data-unsure-box hidden>
          <div class="bd-unsure-head"><b data-unsure-title></b><button type="button" class="btn small" data-act="accept-all">Alle Vorschläge übernehmen</button></div>
          <ol class="bd-unsure-list" data-unsure></ol>
        </div>
        <div class="segmented bd-view" data-view>
          <button type="button" data-v="layout" class="on">Gliederung</button>
          <button type="button" data-v="edit">Text bearbeiten</button>
        </div>
        <div class="bd-preview" data-preview translate="no"></div>
        <div data-editor hidden>
          <textarea class="bd-markup" data-markup rows="14" spellcheck="false" aria-label="Erkannter Text mit Gliederung"></textarea>
          <details class="bd-help small"><summary>So funktioniert die Gliederung</summary>
            <p><code># Überschrift</code>, <code>## Unterüberschrift</code> · <code>- Stichpunkt</code> (2 Leerzeichen davor = eingerückt) · <code>1.</code>/<code>a)</code> Nummern · <code>&gt; Merksatz</code> (Kasten) · <code>$$ a² + b² = c² $$</code> Formel · <code>| A | B |</code> Tabelle · <code>---</code> Trennlinie · <code>[Skizze: Titel | Beschriftung]</code> · <code>H_2O</code>, <code>x^2</code> tief/hoch · <code>__wichtig__</code> unterstrichen · <code>[?Wort?]</code> unsicher, <code>[?]</code> unleserlich.</p>
          </details>
        </div>
      </div>
    </div>
    <div class="bd-actions bd-final">
      <button type="button" class="btn ghost" data-act="back-crop">Zurück</button>
      <label class="check small" data-append-wrap hidden><input type="checkbox" data-append> an meinen Text anhängen</label>
      <button type="button" class="btn primary" data-act="done">In Handschrift umwandeln</button>
    </div>
  </section>
</div>`;

/**
 * @param {{ onDone:(markup:string, opt:{append:boolean})=>void, hasText:()=>boolean, toast:Function }} o
 */
export function initBoard(o) {
  let dlg = null;
  const st = { photo: null, quad: null, detected: null, info: null, method: 'device', aiOk: false, proc: null, result: null, markup: '', runGen: 0, abort: null, timer: 0, pre: null, ocrReady: false };
  const q = (sel) => dlg.querySelector(sel);
  const qa = (sel) => [...dlg.querySelectorAll(sel)];

  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'board-dialog';
    dlg.setAttribute('aria-labelledby', 'bd-title');
    dlg.innerHTML = HTML;
    document.body.append(dlg);
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      close();
    });
    dlg.addEventListener('click', onClick);
    qa('[data-file]').forEach((inp) =>
      inp.addEventListener('change', (e) => {
        const f = e.target.files[0];
        e.target.value = '';
        if (f) choose(f);
      }),
    );
    // Ziehen & Einfügen (Computer)
    dlg.addEventListener('dragover', (e) => {
      if (!q('[data-pane="pick"]').hidden) e.preventDefault();
    });
    dlg.addEventListener('drop', (e) => {
      const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
      if (f && !q('[data-pane="pick"]').hidden) {
        e.preventDefault();
        choose(f);
      }
    });
    document.addEventListener('paste', (e) => {
      if (!dlg.open || q('[data-pane="pick"]').hidden) return;
      const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
      if (f) choose(f);
    });
    q('[data-method]').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (b && !b.disabled) setMethod(b.dataset.v);
    });
    q('[data-view]').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (b) setView(b.dataset.v);
    });
    q('[data-markup]').addEventListener('input', (e) => {
      st.markup = e.target.value;
      renderUnsure();
      renderSummary();
    });
    q('[data-preview]').addEventListener('click', (e) => {
      const el = e.target.closest('[data-line]');
      if (el) highlight(+el.dataset.line);
    });
    q('[data-unsure]').addEventListener('click', onUnsure);
    q('[data-unsure]').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('.bd-fix')) {
        e.preventDefault();
        e.target.closest('li').querySelector('[data-act="ok"]').click();
      }
    });
    new ResizeObserver(() => placeHandles()).observe(q('[data-crop]'));
  }

  // ---------------------------------------------------------------- Schritte
  function show(step) {
    qa('.bd-pane').forEach((p) => (p.hidden = p.dataset.pane !== step));
    const order = ['pick', 'crop', 'run', 'review'];
    qa('.bd-steps li').forEach((li) => {
      const i = order.indexOf(li.dataset.step), k = order.indexOf(step);
      li.classList.toggle('on', i === k);
      li.classList.toggle('done', i < k);
    });
    dlg.dataset.step = step;
  }

  function open() {
    if (!dlg) build();
    reset();
    show('pick');
    dlg.showModal();
    localOcrCached().then((ok) => {
      st.ocrReady = ok;
      if (dlg.open) setMethod(st.method);
    });
    tafelStatus().then((s) => {
      st.aiOk = s.configured;
      // Standard ist immer die kostenlose Erkennung auf dem Gerät; die KI nur, wenn man sie ausdrücklich wählt
      setMethod(st.method);
    });
  }

  function reset() {
    st.runGen++;
    if (st.abort) st.abort.abort();
    stopPreload();
    clearInterval(st.timer);
    Object.assign(st, { photo: null, quad: null, detected: null, info: null, proc: null, result: null, markup: '' });
    q('[data-crop]').querySelectorAll('canvas, .bd-handle').forEach((n) => n.remove());
    q('[data-photo]').querySelectorAll('canvas').forEach((n) => n.remove());
  }

  function close() {
    if (dlg.dataset.step === 'review' && st.markup && !confirm('Den erkannten Text verwerfen?')) return;
    reset();
    dlg.close();
  }

  function onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'close') close();
    else if (act === 'back-pick' || act === 'other') (reset(), show('pick'));
    else if (act === 'full') setQuad(null);
    else if (act === 'detected') setQuad(st.detected);
    else if (act === 'run') run(st.method);
    else if (act === 'cancel') {
      st.runGen++;
      if (st.abort) st.abort.abort();
      clearInterval(st.timer);
      show(st.photo ? 'crop' : 'pick');
      if (st.photo && st.method === 'device') startPreload(); // Abbrechen beendet auch ein laufendes Vorladen
    } else if (act === 'retry') run(st.method);
    else if (act === 'device') (setMethod('device'), run('device'));
    else if (act === 'back-crop') show('crop');
    else if (act === 'accept-all') {
      setMarkup(acceptAllUnsure(st.markup));
    } else if (act === 'done') finish();
  }

  // ---------------------------------------------------------------- 1. Foto
  async function choose(file) {
    if (!/^image\//.test(file.type) && !/\.(jpe?g|png|heic|heif|webp)$/i.test(file.name || '')) {
      o.toast('Bitte ein Foto (JPG, PNG oder HEIC) wählen.', 'error');
      return;
    }
    const gen = ++st.runGen;
    const busy = q('[data-pane="pick"]');
    busy.classList.add('busy');
    try {
      const photo = await loadPhoto(file, 4000);
      if (gen !== st.runGen) return;
      await frame();
      const det = detectBoard(photo);
      if (gen !== st.runGen) return;
      Object.assign(st, { photo, info: det, detected: det.quad, quad: det.quad });
      const wrap = q('[data-crop]');
      wrap.querySelectorAll('canvas, .bd-handle').forEach((n) => n.remove());
      photo.className = 'bd-img';
      wrap.prepend(photo);
      for (let i = 0; i < 4; i++) wrap.append(handle(i));
      const what = { green: 'Grüne Tafel', black: 'Tafel', white: det.method === 'sheet' ? 'Blatt' : 'Whiteboard' }[det.kind];
      q('[data-crop-info]').innerHTML = det.quad
        ? `<b>${what} erkannt.</b> Stimmen die Ecken? Zieh sie sonst an die Ränder des Bereichs, der übertragen werden soll.`
        : `<b>Keine Kante gefunden</b> – es wird das ganze Foto genommen. Zieh die Ecken an die Ränder, wenn nur ein Teil übertragen werden soll.`;
      q('[data-act="detected"]').hidden = !det.quad;
      setQuad(det.quad);
      show('crop');
      if (st.method === 'device') startPreload();
    } catch (err) {
      o.toast(err.message || 'Das Foto konnte nicht geöffnet werden.', 'error', 6000);
    } finally {
      busy.classList.remove('busy');
    }
  }

  // ---------------------------------------------------------------- 2. Ausschnitt
  const fullQuad = () => [[0, 0], [st.photo.width - 1, 0], [st.photo.width - 1, st.photo.height - 1], [0, st.photo.height - 1]];
  function setQuad(qd) {
    st.quad = qd ? qd.map((p) => [...p]) : null;
    placeHandles();
  }
  function handle(i) {
    const h = document.createElement('button');
    h.type = 'button';
    h.className = 'bd-handle';
    h.dataset.i = i;
    h.setAttribute('aria-label', ['Ecke oben links', 'Ecke oben rechts', 'Ecke unten rechts', 'Ecke unten links'][i] + ' (Pfeiltasten verschieben)');
    h.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      h.setPointerCapture(e.pointerId);
      if (!st.quad) st.quad = fullQuad();
      const move = (ev) => {
        const r = st.photo.getBoundingClientRect();
        const x = ((ev.clientX - r.left) / r.width) * st.photo.width, y = ((ev.clientY - r.top) / r.height) * st.photo.height;
        st.quad[i] = [Math.max(0, Math.min(st.photo.width - 1, x)), Math.max(0, Math.min(st.photo.height - 1, y))];
        placeHandles();
      };
      const up = () => {
        h.removeEventListener('pointermove', move);
        h.removeEventListener('pointerup', up);
        h.removeEventListener('pointercancel', up);
      };
      h.addEventListener('pointermove', move);
      h.addEventListener('pointerup', up);
      h.addEventListener('pointercancel', up);
    });
    h.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d) return;
      e.preventDefault();
      if (!st.quad) st.quad = fullQuad();
      const s = Math.max(st.photo.width, st.photo.height) / 100;
      const p = st.quad[i];
      st.quad[i] = [Math.max(0, Math.min(st.photo.width - 1, p[0] + d[0] * s)), Math.max(0, Math.min(st.photo.height - 1, p[1] + d[1] * s))];
      placeHandles();
    });
    return h;
  }
  function placeHandles() {
    if (!dlg || !st.photo) return;
    const qd = st.quad || fullQuad();
    const W = st.photo.width, H = st.photo.height;
    qa('.bd-handle').forEach((h) => {
      const [x, y] = qd[+h.dataset.i];
      h.style.left = `${(x / W) * 100}%`;
      h.style.top = `${(y / H) * 100}%`;
    });
    const svg = q('[data-quad]');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.querySelector('polygon').setAttribute('points', qd.map((p) => p.join(',')).join(' '));
    svg.classList.toggle('full', !st.quad);
  }

  function setMethod(m) {
    st.method = m === 'ai' && st.aiOk ? 'ai' : 'device';
    if (!dlg) return;
    qa('[data-method] button').forEach((b) => {
      setOn(b, b.dataset.v === st.method);
      if (b.dataset.v === 'ai') {
        b.disabled = !st.aiOk;
        b.title = st.aiOk ? '' : 'Auf diesem Server nicht eingerichtet';
      }
    });
    let hint;
    if (st.method === 'ai') hint = 'Liest auch schwer lesbare Handschrift, erkennt Formeln, Überschriften, Listen und Tabellen. Der Ausschnitt wird dafür an den Server geschickt. Dauert meist 20–60 Sekunden.';
    else if (!localOcrSupported()) hint = 'Dieser Browser kann die neue Erkennung nicht ausführen (WebAssembly SIMD fehlt – bitte Browser/iOS aktualisieren). Es wird die einfache Texterkennung genutzt, die nur gut lesbare Druckschrift zuverlässig liest.';
    else hint = `Kostenlos und ohne Upload – das Foto bleibt auf deinem Gerät. Liest Kreide- und Handschrift, Ziffern und einfache Formeln; unsichere Wörter werden markiert. ${st.ocrReady ? 'Die Erkennung ist bereits geladen und funktioniert auch offline.' : `Beim ersten Mal wird die Erkennung einmalig geladen (ca. ${LOCAL_OCR_MB} MB), danach geht es auch offline.`}`;
    q('[data-method-hint]').textContent = hint;
    if (st.method === 'device' && dlg.dataset.step === 'crop') startPreload();
  }

  // Erkennung vorab laden, während man die Ecken prüft (nur Download + Speichern, kein Start – schont den Speicher).
  // Nicht bei „Datensparmodus“; dann lädt sie erst beim Erkennen.
  function startPreload() {
    if (st.pre || st.ocrReady || !localOcrSupported() || navigator.connection?.saveData) return;
    const ctrl = new AbortController();
    st.pre = ctrl;
    const line = q('[data-ocr-load]');
    const mb = (b) => (b / 1e6).toFixed(0);
    preloadLocalOcr({
      signal: ctrl.signal,
      onProgress: (p) => {
        if (st.pre !== ctrl || p.phase !== 'load' || !p.total || p.cached) return;
        line.hidden = false;
        line.textContent = `Erkennung wird geladen (einmalig): ${mb(p.loaded)} von ${mb(p.total)} MB`;
      },
    })
      .then((ok) => {
        if (st.pre !== ctrl) return;
        st.ocrReady = ok;
        line.hidden = !ok;
        line.textContent = ok ? 'Erkennung geladen – sie funktioniert ab jetzt auch offline.' : '';
        setMethod(st.method);
      })
      .catch(() => {
        if (st.pre === ctrl) line.hidden = true; // Fehler zeigt erst das Erkennen (mit Ersatzweg)
      })
      .finally(() => {
        if (st.pre === ctrl) st.pre = null;
      });
  }
  function stopPreload() {
    const ctrl = st.pre;
    st.pre = null;
    if (ctrl) ctrl.abort();
    if (dlg) q('[data-ocr-load]').hidden = true;
  }

  // ---------------------------------------------------------------- 3. Erkennen
  const STEPS = {
    ai: ['Ausschnitt entzerren und verbessern', 'KI liest den Text', 'Gliederung übernehmen'],
    device: ['Ausschnitt entzerren und verbessern', 'Texterkennung laden', 'Text erkennen', 'Gliederung übernehmen'],
  };
  function setSteps(method) {
    q('[data-progress]').innerHTML = STEPS[method].map((t, i) => `<li data-i="${i}"><span class="bd-dot"></span><span class="bd-step-text">${t}</span><span class="bd-step-extra"></span></li>`).join('');
    q('[data-error]').hidden = true;
    q('[data-act="retry"]').hidden = true;
    q('[data-act="device"]').hidden = true;
    q('[data-act="cancel"]').hidden = false;
    q('[data-act="cancel"]').textContent = 'Abbrechen';
  }
  function step(i, state, extra) {
    const li = q(`[data-progress] li[data-i="${i}"]`);
    if (!li) return;
    if (state) li.dataset.state = state;
    if (extra != null) li.querySelector('.bd-step-extra').textContent = extra;
    // alle davor erledigt
    if (state === 'active' || state === 'done') qa('[data-progress] li').forEach((x) => +x.dataset.i < i && (x.dataset.state = 'done'));
  }

  async function run(method) {
    // Gratis-Grenze für Fotos (js/pro-anlaesse.js): zählt je Foto einmal, und nur, wenn die Erkennung geklappt hat
    const neuesFoto = st.gezaehlt !== st.photo;
    if (neuesFoto && !document.dispatchEvent(new CustomEvent('handschrift:foto', { detail: 'start', cancelable: true }))) return;
    const gen = ++st.runGen;
    if (st.abort) st.abort.abort();
    st.abort = new AbortController();
    clearInterval(st.timer);
    show('run');
    setSteps(method);
    const alive = () => gen === st.runGen;
    try {
      step(0, 'active');
      await frame();
      const proc = await processBoard(st.photo, st.quad, { enhance: q('[data-enhance]').checked, dark: st.info?.dark, forAI: method === 'ai', forOCR: method === 'device' && !localOcrSupported(), keepRaw: method === 'device' && localOcrSupported() });
      if (!alive()) return;
      st.proc = proc;
      step(0, 'done');
      let result;
      if (method === 'ai') {
        step(1, 'active', '');
        const t0 = Date.now();
        st.timer = setInterval(() => step(1, null, `${Math.round((Date.now() - t0) / 1000)} s`), 1000);
        const token = await getAccessToken();
        const data = await recognizeBoard(proc.images, { token, board: st.info?.kind, signal: st.abort.signal });
        clearInterval(st.timer);
        if (!alive()) return;
        step(1, 'done', `${Math.round((Date.now() - t0) / 1000)} s`);
        step(2, 'active');
        const conv = aiToMarkup(data);
        result = {
          method,
          markup: conv.markup,
          lines: data.lines.map((l) => ({ text: l.text, box: l.box })),
          scale: proc.canvas.width / proc.plan.overview.w,
          notes: data.notes || '',
          recovered: conv.recovered,
          dropped: conv.dropped,
          missing: missingLines(data.lines, conv.markup),
          fallback: !!data.fallback,
          quota: data.quota,
        };
        step(2, 'done');
      } else {
        step(1, 'active', '');
        const mb = (b) => (b / 1e6).toFixed(0);
        const r = await readBoard(proc, {
          signal: st.abort.signal,
          onProgress: (p) => {
            if (!alive()) return;
            if (p.phase === 'read') step(2, 'active', p.progress ? `${Math.round(p.progress * 100)} %` : '');
            else if (p.phase === 'init') step(1, 'active', 'wird gestartet …');
            else if (p.total) step(1, 'active', p.cached ? 'aus dem Speicher' : `${mb(p.loaded)} von ${mb(p.total)} MB (einmalig)`);
            else step(1, 'active', p.progress ? `${Math.round(p.progress * 100)} %` : '');
          },
        });
        if (!alive()) return;
        if (r.info.engine === 'paddle') st.ocrReady = true;
        step(3, 'active');
        result = {
          method,
          engine: r.info.engine,
          reduced: !!r.info.reduced,
          markup: r.markup,
          lines: r.lines.map((l) => ({ text: l.text, box: [l.x0, l.y0, l.x1, l.y1] })),
          scale: 1,
          notes: '',
          recovered: 0,
          dropped: 0,
          missing: [],
        };
        step(3, 'done');
      }
      if (!result.markup.trim()) {
        throw Object.assign(new Error(method === 'ai' ? 'Auf dem Foto wurde kein Text gefunden.' : 'Es wurde kein Text erkannt. Versuch ein schärferes Foto mit mehr Licht oder zieh die Ecken enger um die Schrift.'), { code: 'empty' });
      }
      st.result = result;
      if (neuesFoto) document.dispatchEvent(new CustomEvent('handschrift:foto', { detail: 'fertig' }));
      st.gezaehlt = st.photo;
      showReview();
    } catch (err) {
      clearInterval(st.timer);
      if (!alive() || err.code === 'aborted') return;
      if (!err.code) console.error(err); // erwartete Fehler (Limit, offline …) stehen nur in der Oberfläche
      const box = q('[data-error]');
      box.hidden = false;
      box.textContent = err.message || 'Die Erkennung ist fehlgeschlagen.';
      qa('[data-progress] li').forEach((li) => li.dataset.state === 'active' && (li.dataset.state = 'error'));
      q('[data-act="cancel"]').textContent = 'Zurück';
      q('[data-act="retry"]').hidden = ['limit', 'not_configured', 'unauthorized', 'too_long', 'refusal', 'empty'].includes(err.code);
      q('[data-act="device"]').hidden = method !== 'ai';
    }
  }

  // ---------------------------------------------------------------- 4. Prüfen
  function showReview() {
    const box = q('[data-photo]');
    box.querySelectorAll('canvas').forEach((n) => n.remove());
    const c = st.proc.canvas;
    c.className = 'bd-img';
    box.prepend(c);
    q('[data-hl]').hidden = true;
    const r = st.result;
    const notes = [];
    if (r.notes) notes.push(`Hinweis der Erkennung: ${esc(r.notes)}`);
    if (r.recovered) notes.push(`${r.recovered} Zeile${r.recovered === 1 ? ' war' : 'n waren'} keinem Abschnitt zugeordnet und ${r.recovered === 1 ? 'wurde' : 'wurden'} an ihrer Stelle eingefügt.`);
    if (r.missing.length) notes.push(`Achtung: ${r.missing.length} erkannte Zeile(n) fehlen in der Gliederung: ${r.missing.map((t) => `„${esc(t)}“`).join(', ')}`);
    if (r.method === 'device' && r.engine === 'paddle') notes.push('Erkannt auf dem Gerät (kostenlos, ohne Upload). Bitte mit dem Foto vergleichen: unsichere Wörter sind markiert; Hoch- und Tiefstellungen, Brüche und Wurzeln kommen als einfache Zeichen an (z. B. x2 statt x²) – bei Bedarf unter „Text bearbeiten“ ergänzen.');
    else if (r.method === 'device') notes.push('Erkannt mit der einfachen Texterkennung (die neue Erkennung lief in diesem Browser nicht): bitte besonders sorgfältig prüfen – Handschrift und Formeln werden dabei oft falsch gelesen.');
    if (r.reduced) notes.push('Der erste Versuch lief nicht durch (vermutlich zu wenig freier Arbeitsspeicher). Das Foto wurde deshalb in geringerer Auflösung gelesen – kleine Schrift kann fehlen. Andere Apps oder Tabs schließen und noch einmal erkennen lassen hilft.');
    if (r.fallback) notes.push('Diese Erkennung wurde von einem Ersatzmodell erledigt.');
    const n = q('[data-notes]');
    n.hidden = !notes.length;
    n.innerHTML = notes.join('<br>');
    q('[data-append-wrap]').hidden = !o.hasText();
    q('[data-append]').checked = false;
    setMarkup(r.markup);
    setView('layout');
    show('review');
  }

  function setMarkup(m) {
    st.markup = m;
    const ta = q('[data-markup]');
    if (ta.value !== m) ta.value = m;
    renderUnsure();
    renderSummary();
    if (!q('[data-preview]').hidden) q('[data-preview]').innerHTML = markupToHtml(st.markup);
  }

  function renderSummary() {
    const lines = st.markup.split('\n').filter((l) => /[^\s|:$\-]/.test(l)).length; // ohne Leerzeilen, Trennlinien und Tabellen-Trennzeilen
    const spots = findUnsure(st.markup);
    const guesses = spots.filter((s) => s.guess != null).length;
    const unreadable = spots.length - guesses;
    const parts = [`<b>${lines} Zeile${lines === 1 ? '' : 'n'}</b> erkannt`];
    if (guesses) parts.push(`${guesses} unsicher`);
    if (unreadable) parts.push(`${unreadable} unleserlich`);
    if (!spots.length) parts.push('keine unsicheren Stellen');
    q('[data-summary]').innerHTML = parts.join(' · ');
  }

  function renderUnsure() {
    const spots = findUnsure(st.markup);
    const box = q('[data-unsure-box]');
    box.hidden = !spots.length;
    if (!spots.length) return;
    const guesses = spots.filter((s) => s.guess != null).length;
    q('[data-unsure-title]').textContent = `Bitte prüfen (${spots.length})`;
    q('[data-act="accept-all"]').hidden = !guesses;
    q('[data-unsure]').innerHTML = spots
      .map(
        (s) => `<li data-i="${s.index}" data-line="${s.line}">
  <div class="bd-ctx">${esc(s.before)}<mark>${s.guess != null ? esc(s.guess) : 'unleserlich'}</mark>${esc(s.after)}</div>
  <div class="bd-fixrow">
    <input class="input bd-fix" value="${esc(s.guess ?? '')}" placeholder="${s.guess != null ? '' : 'Text eintragen, falls du ihn kennst'}" aria-label="Richtiger Text">
    <button type="button" class="btn small" data-act="ok">Übernehmen</button>
    ${s.guess != null ? '<button type="button" class="btn small ghost" data-act="keep" title="Als unleserlich markiert lassen – in der Handschrift steht dann [?]">Unleserlich</button>' : ''}
    <button type="button" class="btn small ghost" data-act="show" aria-label="Im Foto zeigen">🔍</button>
  </div>
</li>`,
      )
      .join('');
  }

  function onUnsure(e) {
    const b = e.target.closest('[data-act]');
    const li = e.target.closest('li[data-i]');
    if (!li) return;
    if (!b) return;
    e.stopPropagation();
    const i = +li.dataset.i;
    if (b.dataset.act === 'show') return highlight(+li.dataset.line);
    if (b.dataset.act === 'ok') {
      const v = li.querySelector('.bd-fix').value.trim();
      setMarkup(resolveUnsure(st.markup, i, v || null));
    } else if (b.dataset.act === 'keep') setMarkup(resolveUnsure(st.markup, i, null));
  }

  function setView(v) {
    qa('[data-view] button').forEach((b) => setOn(b, b.dataset.v === v));
    q('[data-preview]').hidden = v !== 'layout';
    q('[data-editor]').hidden = v !== 'edit';
    if (v === 'layout') q('[data-preview]').innerHTML = markupToHtml(st.markup);
  }

  /** Zeile des Markups im Foto markieren (über den Text der erkannten Zeilen). */
  function highlight(lineIdx) {
    const r = st.result;
    const hl = q('[data-hl]');
    const text = squash(st.markup.split('\n')[lineIdx] || '');
    if (!text || !r) return (hl.hidden = true);
    let best = null, bestLen = 0;
    for (const l of r.lines) {
      const t = squash(l.text);
      if (!l.box || !t) continue;
      if ((text.includes(t) || t.includes(text)) && t.length > bestLen) (best = l), (bestLen = t.length);
    }
    if (!best) return (hl.hidden = true);
    const c = st.proc.canvas;
    const [x0, y0, x1, y1] = best.box.map((v) => v * r.scale);
    const pad = 0.006;
    hl.style.left = `${Math.max(0, x0 / c.width - pad) * 100}%`;
    hl.style.top = `${Math.max(0, y0 / c.height - pad) * 100}%`;
    hl.style.width = `${((x1 - x0) / c.width + 2 * pad) * 100}%`;
    hl.style.height = `${((y1 - y0) / c.height + 2 * pad) * 100}%`;
    hl.hidden = false;
    const col = q('.bd-photo-col');
    if (col.scrollHeight > col.clientHeight + 1) hl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // hohes Foto am Computer
    qa('[data-preview] .hl').forEach((x) => x.classList.remove('hl'));
    q(`[data-preview] [data-line="${lineIdx}"]`)?.classList.add('hl');
  }

  function finish() {
    const m = st.markup.trim();
    if (!m) return o.toast('Es ist kein Text da, der umgewandelt werden kann.', 'error');
    const append = !q('[data-append-wrap]').hidden && q('[data-append]').checked;
    const unsure = findUnsure(m).length;
    st.markup = '';
    reset();
    dlg.close();
    o.onDone(m, { append, unsure });
  }

  return { open };
}

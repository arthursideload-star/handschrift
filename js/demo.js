// „Ausprobieren ohne Konto“: links tippen, rechts steht es in einer Beispielschrift auf Papier. Läuft ganz im Browser.
// Füllt jedes Element mit [data-demo] (Seiten aus scripts/seiten.mjs); die Startseite ruft mountDemo() selbst auf.
//   data-demo-text, data-demo-paper (liniert | kariert | leer …), data-demo-lang (de | en)
import { layoutNotes } from './notes-layout.js';
import { paperGeometry, paperOps } from './paper.js';
import { renderPage } from './render.js';
import { unpackGlyphs } from './schriftformat.js';

const T = {
  de: {
    label: 'Schreib hier etwas', sheet: 'Beispielschrift', mess: 'Unordentlichkeit', paper: 'Papier',
    papers: { liniert: 'Liniert', kariert: 'Kariert', leer: 'Blanko' }, dots: 'Gepunktet',
    cta: 'Mit meiner Schrift schreiben', note: 'Kostenlos. Zum Testen reichen 14 Buchstaben, das dauert etwa drei Minuten.',
    more: 'Der Rest passt auf die nächste Seite.', fail: 'Die Vorschau lädt gerade nicht. Probier es gleich nochmal.', start: 'Der Herbst ist meine liebste Jahreszeit.',
  },
  en: {
    label: 'Write something here', sheet: 'Sample handwriting', mess: 'Messiness', paper: 'Paper',
    papers: { liniert: 'Lined', kariert: 'Grid', leer: 'Blank' }, dots: 'Dotted',
    cta: 'Write it in my handwriting', note: 'Free. 14 letters are enough to try it, that takes about three minutes.',
    more: 'The rest goes on the next page.', fail: 'The preview is not loading right now. Please try again.', start: 'Autumn is my favourite season.',
  },
};
const MAX = 600;
const PAGE = { w: 128, h: 80 }; // mm: ein Zettel, kein ganzes Blatt, damit die Schrift auch auf dem Handy groß genug ist
const PEN = { type: 'ballpoint', color: '#1f2f6b', width: 0.42 };

let fontPromise = null;
export function loadSampleFont() {
  fontPromise ||= fetch(new URL('./beispielschrift.json', import.meta.url))
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((raw) => ({ version: 1, glyphs: unpackGlyphs(raw) }))
    .catch((err) => {
      fontPromise = null; // nächster Versuch darf neu laden
      throw err;
    });
  return fontPromise;
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * @param {HTMLElement} el
 * @param {{ text?: string, paper?: string, lang?: string, cta?: string, href?: string, onStart?: (text: string, changed: boolean) => void }} [o]
 */
export function mountDemo(el, o = {}) {
  if (el.dataset.demoOn) return;
  el.dataset.demoOn = '1';
  const lang = (o.lang || el.dataset.demoLang) === 'en' ? 'en' : 'de';
  const t = T[lang];
  const st = { paper: o.paper || el.dataset.demoPaper || 'liniert', mess: 35, seed: 7 };
  const kinds = { ...t.papers };
  if (st.paper === 'gepunktet') (kinds.gepunktet = t.dots), delete kinds.leer; // GoodNotes-Seiten: Punkte statt Blanko
  if (!kinds[st.paper]) st.paper = 'liniert';
  el.classList.add('demo');
  el.innerHTML = `
    <div class="demo-in">
      <label class="demo-label"></label>
      <textarea class="demo-text" rows="3" maxlength="${MAX}" spellcheck="false"></textarea>
    </div>
    <figure class="demo-sheet"><canvas class="demo-page"></canvas><figcaption></figcaption></figure>
    <p class="demo-more" role="status" hidden></p>
    <div class="demo-tools">
      <div class="demo-papers" role="group"></div>
      <label class="demo-mess"><span></span><input type="range" min="0" max="100" step="5"></label>
    </div>
    <div class="demo-go"><a class="btn primary big demo-cta"></a><p class="demo-note"></p></div>`;
  const q = (s) => el.querySelector(s);
  const id = `demo-${Math.random().toString(36).slice(2, 8)}`;
  const ta = q('.demo-text');
  const canvas = q('canvas');
  q('.demo-label').textContent = t.label;
  q('.demo-label').htmlFor = ta.id = id;
  q('figcaption').textContent = t.sheet;
  q('.demo-mess span').textContent = t.mess;
  q('.demo-papers').setAttribute('aria-label', t.paper);
  q('.demo-more').textContent = t.more;
  q('.demo-note').textContent = t.note;
  q('.demo-cta').textContent = o.cta || t.cta;
  canvas.setAttribute('role', 'img');
  const initial = (o.text || el.dataset.demoText || t.start).slice(0, MAX);
  ta.value = initial;

  const papers = q('.demo-papers');
  for (const [k, name] of Object.entries(kinds)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.v = k;
    b.textContent = name;
    b.onclick = () => {
      st.paper = k;
      sync();
      draw();
    };
    papers.append(b);
  }
  const mess = q('.demo-mess input');
  mess.value = st.mess;
  mess.oninput = () => {
    st.mess = Number(mess.value);
    draw();
  };
  const cta = q('.demo-cta');
  const link = () => `${o.href || new URL(lang === 'en' ? '../?lang=en' : '..', import.meta.url).href}#text=${encodeURIComponent(ta.value)}`;
  cta.href = '#';
  cta.onclick = (e) => {
    if (o.onStart) {
      e.preventDefault();
      o.onStart(ta.value, ta.value !== initial);
    } else cta.href = link();
  };
  const sync = () => papers.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === st.paper)));
  sync();

  let font = null;
  let anim = 0;
  function layout() {
    const geo = paperGeometry(st.paper, PAGE, 0, 10);
    const res = layoutNotes(ta.value.replace(/\r\n?/g, '\n').trim(), font, {
      page: PAGE, geo, capHeight: geo.spacing * 0.62, messiness: st.mess / 100, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: st.seed, symbols: true,
    });
    return { page: res.pages[0] || { strokes: [] }, more: res.pages.length > 1, ops: paperOps(st.paper, 'weiss', PAGE, 0, 10) };
  }
  function paint(strokes, ops, page) {
    const w = Math.max(200, canvas.parentElement.clientWidth);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    renderPage(canvas, { ...page, strokes }, ops, PEN, PAGE, (w * dpr) / PAGE.w);
    canvas.style.width = `${w}px`;
  }
  function draw({ write = false } = {}) {
    if (!font) return;
    cancelAnimationFrame(anim);
    const r = layout();
    canvas.setAttribute('aria-label', `${t.sheet}: ${ta.value.slice(0, 160)}`);
    q('.demo-more').hidden = !r.more;
    const all = r.page.strokes;
    if (!write || reduced() || all.length < 4) return paint(all, r.ops, r.page);
    // einmal am Anfang: Strich für Strich, damit man sieht, was passiert
    const t0 = performance.now();
    const ms = Math.min(2600, 500 + all.length * 18);
    const step = (now) => {
      const n = Math.ceil(Math.min(1, (now - t0) / ms) * all.length);
      paint(all.slice(0, n), r.ops, r.page);
      if (n < all.length) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  let timer = 0;
  ta.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(draw, 60);
  });

  let lastW = 0;
  const start = () =>
    loadSampleFont().then((f) => {
      font = f;
      draw({ write: true });
      new ResizeObserver(() => {
        const w = canvas.parentElement.clientWidth;
        if (w && w !== lastW) {
          if (lastW) draw();
          lastW = w;
        }
      }).observe(canvas.parentElement);
    }).catch((err) => {
      console.warn('Demo', err);
      q('.demo-more').textContent = t.fail;
      q('.demo-more').hidden = false;
    });
  // erst laden, wenn die Demo in die Nähe des Bildschirms kommt
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    start();
  }, { rootMargin: '200px' });
  io.observe(el);
}

if (typeof document !== 'undefined') document.querySelectorAll('[data-demo]').forEach((el) => mountDemo(el));

// Anleitungsseiten: Kopier-Knopf unter jedem Kasten zum Kopieren
for (const pre of document.querySelectorAll('article pre')) {
  const en = document.documentElement.lang === 'en';
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'kopieren', textContent: en ? 'Copy' : 'Kopieren' });
  b.onclick = async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent);
      b.textContent = en ? 'Copied' : 'Kopiert';
      setTimeout(() => (b.textContent = en ? 'Copy' : 'Kopieren'), 2000);
    } catch (_) {
      getSelection().selectAllChildren(pre);
    }
  };
  pre.after(b);
}

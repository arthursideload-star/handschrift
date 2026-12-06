// Die 10 Prüfstand-Szenarien für „Foto → Handschrift“ (siehe run.mjs).
//
// Jede Zeile hat ihren Sollinhalt `t` genau so, wie die KI sie nach den Regeln in scripts/tafel-handler.mjs liefern
// soll (Unicode-Hoch-/Tiefstellung, → ⇒ ±, [?Lesung?] für unsichere, [?] für unlesbare Stellen). Daraus entstehen
// das Foto (gezeichnet im Browser, mit Perspektive, Licht und Störungen) und die Sollantwort (lines + blocks).
//
// Zeilenfelder: t Sollinhalt · x,y Position (Anteil der Tafelfläche) · s Schriftgröße in px · c Farbe · a Bereich
// · mark Aufzählungszeichen nur im Bild · draw HTML statt t (z. B. weggewischte Wörter) · cols Tabellenspalten (x-Anteile)
// Blöcke: [Typ, [Zeilennummern ab 1], { level, header, title }]

const CHALK = '#f1f1e6';
const MARKER = '#1d2433';

export const SCENARIOS = [
  {
    id: '01-gruene-tafel',
    name: 'Grüne Kreidetafel',
    what: 'Biologie, klassische grüne Tafel, leicht von links fotografiert, Kreidereste',
    board: 'green',
    size: [1500, 950],
    photo: [2400, 1800],
    persp: { ry: 10, rx: 3, rz: -1.5 },
    smudge: 0.5,
    lines: [
      { t: 'Die Zelle', x: 0.05, y: 0.06, s: 64 },
      { t: 'Bestandteile:', x: 0.05, y: 0.22 },
      { t: 'Zellkern – Steuerzentrale', x: 0.08, y: 0.32, mark: '•' },
      { t: 'Zellmembran – Grenze nach außen', x: 0.08, y: 0.42, mark: '•' },
      { t: 'Mitochondrien – Energie (ATP)', x: 0.08, y: 0.52, mark: '•' },
      { t: 'Pflanzenzelle zusätzlich: Zellwand, Chloroplasten, Vakuole', x: 0.05, y: 0.66 },
      { t: 'Hausaufgabe: S. 34, Nr. 2a–c', x: 0.62, y: 0.88, s: 30, a: 2 },
    ],
    blocks: [['heading', [1], { level: 1 }], ['text', [2]], ['bullet', [3, 4, 5]], ['text', [6]], ['text', [7]]],
  },
  {
    id: '02-volle-tafel',
    name: 'Volle Tafel, drei Bereiche',
    what: 'Erdkunde, drei Spalten mit kleiner Schrift, Foto 4000 × 3000 px – die App schickt zusätzlich vergrößerte Ausschnitte',
    board: 'green',
    size: [3000, 1700],
    photo: [4000, 3000],
    persp: { ry: 4, rx: 2, rz: 0.6 },
    smudge: 0.7,
    fontSize: 20,
    lines: [
      { t: 'Klimazonen der Erde', x: 0.02, y: 0.05, s: 34, a: 1 },
      { t: 'Tropen: heiß, feucht, Regenwald', x: 0.03, y: 0.18, mark: '–', a: 1 },
      { t: 'Subtropen: trockene Sommer, milde Winter', x: 0.03, y: 0.27, mark: '–', a: 1 },
      { t: 'Gemäßigte Zone: vier Jahreszeiten', x: 0.03, y: 0.36, mark: '–', a: 1 },
      { t: 'Polare Zone: kalt, kaum Niederschlag', x: 0.03, y: 0.45, mark: '–', a: 1 },
      { t: 'Klimadiagramm lesen', x: 0.36, y: 0.05, s: 30, a: 2 },
      { t: '1. Ort, Höhe ü. NN, Lage', x: 0.36, y: 0.18, a: 2 },
      { t: '2. Temperaturkurve (rot) in °C', x: 0.36, y: 0.27, a: 2 },
      { t: '3. Niederschlag (blau) in mm', x: 0.36, y: 0.36, a: 2 },
      { t: '4. humid / arid bestimmen', x: 0.36, y: 0.45, a: 2 },
      { t: 'Beispiel Berlin', x: 0.69, y: 0.05, s: 30, a: 3 },
      { t: 'Jahresmitteltemperatur: 9,6 °C', x: 0.69, y: 0.18, a: 3 },
      { t: 'Jahresniederschlag: 591 mm', x: 0.69, y: 0.27, a: 3 },
      { t: 'wärmster Monat: Juli (19,3 °C)', x: 0.69, y: 0.36, a: 3 },
      { t: 'kältester Monat: Januar (0,6 °C)', x: 0.69, y: 0.45, a: 3 },
      { t: '→ gemäßigte Zone', x: 0.69, y: 0.56, a: 3 },
      { t: 'Datum: 14.11.', x: 0.88, y: 0.9, s: 18, a: 3 },
    ],
    dividers: [0.34, 0.67],
    blocks: [
      ['heading', [1], { level: 1 }],
      ['bullet', [2, 3, 4, 5]],
      ['heading', [6], { level: 2 }],
      ['numbered', [7, 8, 9, 10]],
      ['heading', [11], { level: 2 }],
      ['text', [12, 13, 14, 15, 16, 17]],
    ],
  },
  {
    id: '03-whiteboard-farbig',
    name: 'Whiteboard, mehrfarbig, Spiegelung',
    what: 'Englisch, Marker in Blau/Rot/Grün/Schwarz, Lichtspiegelung oben rechts',
    board: 'white',
    size: [1600, 1000],
    photo: [2400, 1800],
    persp: { ry: -7, rx: 2, rz: 1 },
    glare: [0.72, 0.22, 0.85],
    font: "'Liberation Sans', Arial, sans-serif",
    lines: [
      { t: 'Simple Past vs. Present Perfect', x: 0.05, y: 0.05, s: 56, c: '#1f4fbf' },
      { t: 'Simple Past', x: 0.05, y: 0.2, s: 44, c: '#c62828' },
      { t: 'abgeschlossene Handlung in der Vergangenheit', x: 0.07, y: 0.29, c: MARKER, mark: '•' },
      { t: 'Signalwörter: yesterday, last week, ago, in 2010', x: 0.07, y: 0.37, c: MARKER, mark: '•' },
      { t: 'Present Perfect', x: 0.05, y: 0.5, s: 44, c: '#2e7d32' },
      { t: 'Ergebnis / Bezug zur Gegenwart', x: 0.07, y: 0.59, c: MARKER, mark: '•' },
      { t: 'Signalwörter: already, ever, never, just, since, for', x: 0.07, y: 0.67, c: MARKER, mark: '•' },
      { t: 'I have lived here since 2015.', x: 0.07, y: 0.8, c: '#1f4fbf' },
      { t: 'She went to London last year.', x: 0.07, y: 0.88, c: '#c62828' },
    ],
    blocks: [
      ['heading', [1], { level: 1 }],
      ['heading', [2], { level: 2 }],
      ['bullet', [3, 4]],
      ['heading', [5], { level: 2 }],
      ['bullet', [6, 7]],
      ['example', [8, 9]],
    ],
  },
  {
    id: '04-mathe-formeln',
    name: 'Mathe-Formeln',
    what: 'Quadratische Gleichungen: Brüche, Hoch-/Tiefstellung, Wurzel, ±, ⇒, Minuszeichen',
    board: 'green',
    size: [1500, 1000],
    photo: [2400, 1800],
    persp: { ry: -6, rx: 4, rz: 1.2 },
    smudge: 0.4,
    lines: [
      { t: 'Quadratische Gleichungen', x: 0.05, y: 0.05, s: 56 },
      { t: 'Normalform: x² + px + q = 0', x: 0.05, y: 0.18 },
      { t: 'x_{1,2} = −p/2 ± √((p/2)² − q)', draw: 'x<sub>1,2</sub> = −p/2 ± √((p/2)² − q)', x: 0.2, y: 0.3 },
      { t: 'Beispiel: x² − 6x + 8 = 0', x: 0.05, y: 0.44 },
      { t: 'p = −6; q = 8', x: 0.2, y: 0.54 },
      { t: 'x_{1,2} = 3 ± √(9 − 8) = 3 ± 1', draw: 'x<sub>1,2</sub> = 3 ± √(9 − 8) = 3 ± 1', x: 0.2, y: 0.63 },
      { t: 'x₁ = 4; x₂ = 2', draw: 'x<sub>1</sub> = 4; x<sub>2</sub> = 2', x: 0.2, y: 0.72 },
      { t: 'D = (p/2)² − q > 0 ⇒ zwei Lösungen', x: 0.05, y: 0.86, box: true },
    ],
    blocks: [['heading', [1], { level: 1 }], ['text', [2]], ['formula', [3]], ['text', [4]], ['formula', [5, 6, 7]], ['box', [8]]],
  },
  {
    id: '05-chemie-formeln',
    name: 'Chemie-Formeln',
    what: 'Reaktionsgleichungen mit Indizes, Ladungen, Reaktionspfeilen ⇌, ΔH, Minuszeichen',
    board: 'white',
    size: [1500, 1000],
    photo: [2400, 1800],
    persp: { ry: 6, rx: -2, rz: -0.8 },
    font: "'Liberation Sans', Arial, sans-serif",
    lines: [
      { t: 'Knallgasreaktion', x: 0.05, y: 0.05, s: 56, c: '#1f4fbf' },
      { t: '2 H₂ + O₂ → 2 H₂O', draw: '2 H<sub>2</sub> + O<sub>2</sub> → 2 H<sub>2</sub>O', x: 0.15, y: 0.18, c: MARKER },
      { t: 'ΔH = −572 kJ/mol (exotherm)', x: 0.05, y: 0.29, c: '#c62828' },
      { t: 'Ionen:', x: 0.05, y: 0.42, c: MARKER },
      { t: 'Fe³⁺ + 3 OH⁻ → Fe(OH)₃', draw: 'Fe<sup>3+</sup> + 3 OH<sup>−</sup> → Fe(OH)<sub>3</sub>', x: 0.15, y: 0.51, c: MARKER },
      { t: 'Na⁺ + Cl⁻ ⇌ NaCl', draw: 'Na<sup>+</sup> + Cl<sup>−</sup> ⇌ NaCl', x: 0.15, y: 0.6, c: MARKER },
      { t: 'CO₂ + H₂O ⇌ H₂CO₃', draw: 'CO<sub>2</sub> + H<sub>2</sub>O ⇌ H<sub>2</sub>CO<sub>3</sub>', x: 0.15, y: 0.69, c: MARKER },
      { t: 'Merke: Bei einer Redoxreaktion werden Elektronen (e⁻) übertragen.', draw: 'Merke: Bei einer Redoxreaktion werden Elektronen (e<sup>−</sup>) übertragen.', x: 0.05, y: 0.84, c: '#2e7d32', box: true, s: 30 },
    ],
    blocks: [['heading', [1], { level: 1 }], ['formula', [2]], ['text', [3, 4]], ['formula', [5, 6, 7]], ['box', [8]]],
  },
  {
    id: '06-schraeg',
    name: 'Stark schräg fotografiert',
    what: 'Physik, dunkle Tafel, Foto von der Seite (ca. 35°) – starke Perspektive',
    board: 'black',
    size: [1500, 950],
    photo: [2400, 1800],
    persp: { ry: 36, rx: 5, rz: -5 },
    lines: [
      { t: 'Ohmsches Gesetz', x: 0.05, y: 0.06, s: 64 },
      { t: 'U = R · I', x: 0.3, y: 0.22, s: 50 },
      { t: 'U: Spannung in Volt (V)', x: 0.08, y: 0.38, mark: '•' },
      { t: 'R: Widerstand in Ohm (Ω)', x: 0.08, y: 0.48, mark: '•' },
      { t: 'I: Stromstärke in Ampere (A)', x: 0.08, y: 0.58, mark: '•' },
      { t: 'Bsp.: R = 100 Ω, I = 0,2 A ⇒ U = 20 V', x: 0.05, y: 0.75 },
    ],
    blocks: [['heading', [1], { level: 1 }], ['formula', [2]], ['bullet', [3, 4, 5]], ['text', [6]]],
  },
  {
    id: '07-schatten-schlechtes-licht',
    name: 'Schatten und schlechtes Licht',
    what: 'Deutsch, grüne Tafel, harter Schatten quer über der Tafel, dunkel, verrauscht, leicht unscharf',
    board: 'green',
    size: [1500, 950],
    photo: [2400, 1800],
    persp: { ry: 5, rx: 2, rz: 0.8 },
    shadow: 'linear-gradient(115deg, transparent 0 38%, rgba(0,0,0,.62) 44% 70%, rgba(0,0,0,.25) 80%, transparent 92%)',
    light: 0.62,
    noise: 0.16,
    blur: 1.1,
    smudge: 0.6,
    lines: [
      { t: 'Kommasetzung', x: 0.05, y: 0.06, s: 64 },
      { t: 'Ein Komma steht …', x: 0.05, y: 0.22 },
      { t: 'vor Konjunktionen wie aber, sondern, denn', x: 0.08, y: 0.33, mark: '•' },
      { t: 'zwischen Haupt- und Nebensatz', x: 0.08, y: 0.43, mark: '•' },
      { t: 'bei Aufzählungen ohne „und“/„oder“', x: 0.08, y: 0.53, mark: '•' },
      { t: 'Beispiel: Ich komme, wenn ich Zeit habe.', x: 0.05, y: 0.7 },
    ],
    blocks: [['heading', [1], { level: 1 }], ['text', [2]], ['bullet', [3, 4, 5]], ['example', [6]]],
  },
  {
    id: '08-stichpunkte-definitionen',
    name: 'Stichpunkte und Definitionen',
    what: 'Politik, Whiteboard: Definition im Kasten, Stichpunkte in zwei Ebenen, Unterstreichung',
    board: 'white',
    size: [1500, 1050],
    photo: [2400, 1800],
    persp: { ry: -4, rx: 3, rz: -0.6 },
    font: "'Liberation Sans', Arial, sans-serif",
    lines: [
      { t: 'Gewaltenteilung', x: 0.05, y: 0.05, s: 56, c: MARKER },
      { t: 'Def.: Aufteilung der Staatsgewalt auf voneinander unabhängige Organe', x: 0.05, y: 0.17, c: '#1f4fbf', box: true, s: 32 },
      { t: 'Legislative (Bundestag, Bundesrat)', x: 0.07, y: 0.32, c: MARKER, mark: '•' },
      { t: 'beschließt Gesetze', x: 0.13, y: 0.4, c: MARKER, mark: '–' },
      { t: 'Exekutive (Bundesregierung)', x: 0.07, y: 0.5, c: MARKER, mark: '•' },
      { t: 'führt Gesetze aus', x: 0.13, y: 0.58, c: MARKER, mark: '–' },
      { t: 'Judikative (Gerichte)', x: 0.07, y: 0.68, c: MARKER, mark: '•' },
      { t: 'spricht Recht', x: 0.13, y: 0.76, c: MARKER, mark: '–' },
      { t: 'Ziel: __Machtmissbrauch verhindern__', draw: 'Ziel: <u>Machtmissbrauch verhindern</u>', x: 0.05, y: 0.88, c: '#c62828' },
    ],
    blocks: [
      ['heading', [1], { level: 1 }],
      ['box', [2]],
      ['bullet', [3], { level: 1 }],
      ['bullet', [4], { level: 2 }],
      ['bullet', [5], { level: 1 }],
      ['bullet', [6], { level: 2 }],
      ['bullet', [7], { level: 1 }],
      ['bullet', [8], { level: 2 }],
      ['text', [9]],
    ],
  },
  {
    id: '09-tabelle-pfeile',
    name: 'Tabelle und Pfeile',
    what: 'Geschichte, grüne Tafel: Pfeilkette, Tabelle mit Kopfzeile und Gitterlinien, ⇒',
    board: 'green',
    size: [1600, 1000],
    photo: [2400, 1800],
    persp: { ry: -9, rx: 3, rz: 1.5 },
    smudge: 0.5,
    lines: [
      { t: 'Industrialisierung', x: 0.05, y: 0.05, s: 60 },
      { t: 'Dampfmaschine → Fabriken → Landflucht → Verstädterung', x: 0.05, y: 0.19 },
      { t: 'Jahr | Ereignis', x: 0.08, y: 0.33, cols: [0.08, 0.24], head: true },
      { t: '1769 | Watt verbessert die Dampfmaschine', x: 0.08, y: 0.43, cols: [0.08, 0.24] },
      { t: '1835 | erste deutsche Eisenbahn', x: 0.08, y: 0.53, cols: [0.08, 0.24] },
      { t: '1883 | Krankenversicherung', x: 0.08, y: 0.63, cols: [0.08, 0.24] },
      { t: 'Folgen: Soziale Frage ⇒ Arbeiterbewegung', x: 0.05, y: 0.8 },
    ],
    table: { x0: 0.06, x1: 0.8, y0: 0.31, rowH: 0.1, rows: 4, cols: [0.22] },
    blocks: [['heading', [1], { level: 1 }], ['text', [2]], ['table', [3, 4, 5, 6], { header: true }], ['text', [7]]],
  },
  {
    id: '10-teilweise-unleserlich',
    name: 'Teilweise unleserlich',
    what: 'Biologie, dunkle Tafel: ein Wort halb weggewischt, ein Wort unlesbar, Formel mit Indizes',
    board: 'black',
    size: [1500, 950],
    photo: [2400, 1800],
    persp: { ry: 7, rx: 2, rz: -1 },
    smudge: 0.8,
    lines: [
      { t: 'Photosynthese', x: 0.05, y: 0.06, s: 64 },
      { t: '6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂', draw: '6 CO<sub>2</sub> + 6 H<sub>2</sub>O → C<sub>6</sub>H<sub>12</sub>O<sub>6</sub> + 6 O<sub>2</sub>', x: 0.12, y: 0.22, s: 44 },
      { t: 'findet in den Chloroplasten statt', x: 0.08, y: 0.4, mark: '•' },
      { t: 'benötigt Licht und [?Chlorophyll?]', draw: 'benötigt Licht und <span class="wipe">Chlorophyll</span>', x: 0.08, y: 0.5, mark: '•' },
      { t: 'Produkte: Traubenzucker und [?]', draw: 'Produkte: Traubenzucker und <span class="gone">Sauerstoff</span>', x: 0.08, y: 0.6, mark: '•' },
      { t: 'Lichtreaktion / Dunkelreaktion', x: 0.05, y: 0.78 },
    ],
    // Für die Erkennung auf dem Gerät zählt nur, was lesbar ist (unleserlich = nicht zu erwarten)
    blocks: [['heading', [1], { level: 1 }], ['formula', [2]], ['bullet', [3, 4, 5]], ['text', [6]]],
  },
];

/** Sollantwort der KI (wie /api/tafel sie liefert) – Boxen in Pixeln der Übersicht (w × h). */
export function idealAnswer(sc, w, h) {
  return {
    content_type: sc.board === 'white' ? 'whiteboard' : 'tafel',
    lines: sc.lines.map((l, i) => ({
      id: i + 1,
      text: l.t,
      area: l.a || 1,
      box: [Math.round(l.x * w), Math.round(l.y * h), Math.round(Math.min(0.98, l.x + 0.5) * w), Math.round((l.y + 0.07) * h)],
    })),
    blocks: sc.blocks.map(([type, ids, o = {}]) => ({ type, level: o.level || 1, line_ids: ids, header: !!o.header, title: o.title || '' })),
    notes: '',
  };
}

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

/** HTML-Szene: Wand, Tafel mit Rahmen, Schrift, Störungen. Ecken der Tafelfläche als Markierungen (#c0 … #c3). */
export function sceneHtml(sc) {
  const [bw, bh] = sc.size;
  const [pw, ph] = sc.photo;
  const p = sc.persp || {};
  const dark = sc.board !== 'white';
  const surface = { green: '#2e4a3b', black: '#25292b', white: '#f3f4f1' }[sc.board];
  const frame = dark ? '22px solid #7a5a3a' : '16px solid #b9bcc0';
  const font = sc.font || "'DejaVu Sans', 'FreeSans', sans-serif";
  const ink = dark ? CHALK : MARKER;
  const fs = sc.fontSize || 36;
  const scale = Math.min((pw * 0.84) / bw, (ph * 0.8) / bh);
  const lines = sc.lines
    .map((l) => {
      const style = `left:${l.x * 100}%;top:${l.y * 100}%;font-size:${l.s || fs}px;color:${l.c || ink}`;
      if (l.cols) {
        const cells = l.t.split(' | ');
        return cells
          .map((cell, i) => `<div class="ln" style="${style};left:${l.cols[i] * 100}%;${l.head ? 'font-weight:600' : ''}">${esc(cell)}</div>`)
          .join('');
      }
      const html = l.draw || esc(l.t);
      const body = l.box ? `<span class="bx" style="border-color:${l.c || ink}">${html}</span>` : html;
      return `<div class="ln" style="${style}">${l.mark ? `<span class="mk">${l.mark}</span>` : ''}${body}</div>`;
    })
    .join('');
  const t = sc.table;
  const table = t
    ? [...Array(t.rows + 1)].map((_, i) => `<div class="rule" style="left:${t.x0 * 100}%;width:${(t.x1 - t.x0) * 100}%;top:${(t.y0 + i * t.rowH) * 100}%;${i === 1 ? 'border-top-width:7px;border-top-style:double' : ''}"></div>`).join('') +
      [t.x0, ...t.cols, t.x1].map((x) => `<div class="vrule" style="left:${x * 100}%;top:${t.y0 * 100}%;height:${t.rows * t.rowH * 100}%"></div>`).join('')
    : '';
  const dividers = (sc.dividers || []).map((x) => `<div class="vrule" style="left:${x * 100}%;top:4%;height:90%"></div>`).join('');
  const smudges = sc.smudge
    ? [...Array(6)]
        .map((_, i) => {
          const x = (i * 37) % 90, y = (i * 53) % 80, a = (dark ? 0.06 : 0.04) * sc.smudge;
          return `<div style="position:absolute;left:${x}%;top:${y}%;width:${18 + (i % 3) * 9}%;height:${12 + (i % 2) * 10}%;border-radius:50%;background:${dark ? `rgba(255,255,255,${a})` : `rgba(80,90,120,${a})`};filter:blur(30px)"></div>`;
        })
        .join('')
    : '';
  const glare = sc.glare ? `<div style="position:absolute;inset:0;background:radial-gradient(ellipse 30% 22% at ${sc.glare[0] * 100}% ${sc.glare[1] * 100}%, rgba(255,255,255,${sc.glare[2]}), transparent 70%)"></div>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:${pw}px;height:${ph}px;overflow:hidden}
.scene{position:absolute;inset:0;background:linear-gradient(170deg,#e4dfd3,#bdb6a6 70%,#9c9586);perspective:${Math.round(pw * 0.9)}px;filter:brightness(${sc.light || 1}) blur(${sc.blur || 0}px)}
.board{position:absolute;left:${(pw - bw) / 2}px;top:${(ph - bh) / 2}px;width:${bw}px;height:${bh}px;background:${surface};border:${frame};box-sizing:content-box;
  transform:scale(${scale.toFixed(3)}) rotateY(${p.ry || 0}deg) rotateX(${p.rx || 0}deg) rotate(${p.rz || 0}deg);transform-origin:50% 50%;box-shadow:0 30px 60px rgba(0,0,0,.35)}
.surf{position:absolute;inset:0;overflow:hidden}
.ln{position:absolute;white-space:nowrap;font-family:${font};letter-spacing:.01em;line-height:1.2;${dark ? 'filter:url(#chalk);text-shadow:0 0 1px rgba(255,255,255,.5)' : ''}}
.mk{display:inline-block;width:1.1em}
.bx{border:3px solid;padding:4px 12px}
.rule{position:absolute;border-top:3px solid ${ink};opacity:.85}
.vrule{position:absolute;border-left:3px solid ${ink};opacity:.85}
.wipe{opacity:.38;filter:blur(1.6px)}
.gone{opacity:.1;filter:blur(4px)}
.c{position:absolute;width:0;height:0}
</style></head><body>
<svg width="0" height="0" style="position:absolute"><filter id="chalk"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="4" result="n"/>
<feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.25" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>
<filter id="noise"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="9"/><feColorMatrix type="saturate" values="0"/></filter></svg>
<div class="scene"><div class="board"><div class="surf">${smudges}${table}${dividers}${lines}${glare}</div>
<div class="c" id="c0" style="left:0;top:0"></div><div class="c" id="c1" style="left:100%;top:0"></div>
<div class="c" id="c2" style="left:100%;top:100%"></div><div class="c" id="c3" style="left:0;top:100%"></div></div>
${sc.shadow ? `<div style="position:absolute;inset:0;background:${sc.shadow}"></div>` : ''}
${sc.noise ? `<svg style="position:absolute;inset:0;width:100%;height:100%;opacity:${sc.noise};mix-blend-mode:overlay"><rect width="100%" height="100%" filter="url(#noise)"/></svg>` : ''}
</div></body></html>`;
}

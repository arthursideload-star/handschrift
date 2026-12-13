// Ton für das TikTok „Sonntag, 21:47“: alle Geräusche werden hier berechnet (keine Aufnahmen, keine fremden Dateien)
// und nach dem Zeitplan der Bühne gemischt (toene() in video/buehne/zeitplan.mjs).
//
//   node video/ton/ton.mjs      → video/out/ton.wav (48 kHz, Stereo, 16 Bit)
//
// Ohne Stimme und ohne Musik: In TikTok kommt ein Trend-Sound dazu. Jedes Geräusch hat einen festen Zufallswert,
// damit der Ton bei jedem Lauf gleich herauskommt.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toene, DAUER } from '../buehne/zeitplan.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const SR = 48000;
const TAU = Math.PI * 2;

// ------------------------------------------------------------------ Bausteine
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Zustandsvariablen-Filter (TPT), verträgt sich ändernde Frequenzen: nach step() stehen lp, bp, hp bereit. */
class Filter {
  constructor() { this.a = 0; this.b = 0; this.lp = 0; this.bp = 0; this.hp = 0; }
  step(x, fc, q = 0.707) {
    const g = Math.tan((Math.PI * Math.min(fc, SR * 0.45)) / SR), k = 1 / q;
    const a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
    const v3 = x - this.b, v1 = a1 * this.a + a2 * v3, v2 = this.b + a2 * this.a + a3 * v3;
    this.a = 2 * v1 - this.a;
    this.b = 2 * v2 - this.b;
    this.lp = v2; this.bp = v1; this.hp = x - k * v1 - v2;
  }
}
const n = (sek) => Math.max(1, Math.round(sek * SR));
const noise = (r) => r() * 2 - 1;
/** Ton mit Anschlag und Abklingen (Sinus, optional mit Obertönen [Verhältnis, Stärke, Abklingzeit]). */
function ton(buf, at, f, dec, amp = 1, teile = []) {
  const i0 = n(at);
  for (let i = 0; i < n(dec * 6) && i0 + i < buf.length; i++) {
    const t = i / SR, an = Math.min(1, t / 0.0025);
    let v = Math.sin(TAU * f * t) * Math.exp(-t / dec);
    for (const [r, s, d] of teile) v += s * Math.sin(TAU * f * r * t) * Math.exp(-t / d);
    buf[i0 + i] += amp * an * v;
  }
}
/** Kurzes Klicken aus Rauschen (Hochpass, oben bei 9 kHz begrenzt), z. B. Anschlag eines Stifts oder Auslöser. */
function klick(buf, at, r, { fc = 3000, dec = 0.003, amp = 1, q = 0.7 } = {}) {
  const f = new Filter(), oben = new Filter(), i0 = n(at);
  for (let i = 0; i < n(dec * 8) && i0 + i < buf.length; i++) {
    f.step(noise(r), fc, q);
    oben.step(f.hp, 9000);
    buf[i0 + i] += amp * oben.lp * Math.exp(-(i / SR) / dec);
  }
}
const TONLEITER = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2, 9 / 4]; // Dur-Pentatonik, zwei Oktaven

// ------------------------------------------------------------------ Geräusche (Mono, Länge passend)
const GERAEUSCHE = {
  /** Übergang: Luftzug, der mit der Spur von links nach rechts über die Karte wischt. */
  wusch({ dauer = 0.46 }, r) {
    const b = new Float32Array(n(dauer + 0.05));
    const f1 = new Filter(), f2 = new Filter();
    for (let i = 0; i < b.length; i++) {
      const u = Math.min(1, i / n(dauer)), s = Math.sin(Math.PI * u);
      const x = noise(r);
      f1.step(x, 380 + 2600 * s * s, 0.9);
      f2.step(x, 700, 0.7);
      b[i] = (f1.bp * 1.0 + f2.lp * 0.35) * s ** 1.6;
    }
    return { b, pan: (u) => -0.75 + 1.5 * u };
  },
  /** Abhaken: kurzer Stiftstrich, dann zwei helle Töne (Quinte), Stufe für Stufe höher. */
  haken({ stufe = 0 }, r) {
    const b = new Float32Array(n(0.7));
    const f = new Filter();
    for (let i = 0; i < n(0.09); i++) {
      f.step(noise(r), 4200, 0.7);
      b[i] += 0.35 * f.bp * Math.sin((Math.PI * i) / n(0.09));
    }
    const f0 = 523.25 * TONLEITER[stufe % TONLEITER.length];
    const marimba = [[3.9, 0.25, 0.025], [2.0, 0.1, 0.06]];
    ton(b, 0.06, f0, 0.11, 0.8, marimba);
    ton(b, 0.13, f0 * 1.5, 0.14, 0.9, marimba);
    return { b };
  },
  /** Satz erscheint: weiches „Plopp“ (Ton fällt schnell ab). */
  plopp(_, r) {
    const b = new Float32Array(n(0.12));
    let ph = 0;
    for (let i = 0; i < b.length; i++) {
      const t = i / SR;
      ph += (TAU * (240 + 720 * Math.exp(-t / 0.011))) / SR;
      b[i] = Math.sin(ph) * (1 - Math.exp(-t / 0.0015)) * Math.exp(-t / 0.028);
    }
    klick(b, 0, r, { fc: 3500, dec: 0.0015, amp: 0.15 });
    return { b };
  },
  /** Stift auf Papier: viele kurze, überlappende Striche aus gefiltertem Rauschen, dazu feine Papierkörnung. */
  kritzeln({ dauer = 1 }, r) {
    const len = n(dauer + 0.08), b = new Float32Array(len), env = new Float32Array(len), mix = new Float32Array(len);
    for (let t = 0; t < dauer;) {
      const d = 0.06 + r() * 0.1, a = 0.55 + r() * 0.45, m = r(), i0 = n(t), m0 = n(d);
      for (let i = 0; i < m0 && i0 + i < len; i++) {
        const w = Math.sin((Math.PI * i) / m0) ** 2;
        env[i0 + i] += a * w;
        mix[i0 + i] = m;
      }
      t += 0.045 + r() * 0.06;
    }
    const lo = new Filter(), hi = new Filter(), korn = new Filter(), koerper = new Filter();
    for (let i = 0; i < len; i++) {
      const x = noise(r);
      lo.step(x, 2300, 0.9);
      hi.step(x, 3900, 0.9);
      const imp = r() < 260 / SR ? noise(r) * 6 : 0;
      korn.step(imp, 5200, 2);
      koerper.step(x, 320, 0.7);
      const fade = Math.min(1, i / n(0.015), (len - i) / n(0.05));
      const e = Math.min(1.2, env[i]);
      b[i] = fade * (e * (lo.bp * (1 - mix[i]) + hi.bp * mix[i] * 0.9 + koerper.lp * 0.12) + korn.bp * 0.25 * e);
    }
    return { b, pan: () => 0.1 };
  },
  /** Fortschritt und Haken am Schluss: kurzer, heller Holzton, Stufe für Stufe höher. */
  tick({ stufe = 0 }, r) {
    const b = new Float32Array(n(0.3));
    ton(b, 0, 1046.5 * TONLEITER[stufe % TONLEITER.length], 0.045, 0.9, [[3.9, 0.3, 0.012]]);
    klick(b, 0, r, { fc: 4500, dec: 0.0015, amp: 0.25 });
    return { b };
  },
  /** Tippen auf einen Knopf: kurzes, gedämpftes „Tock“. */
  tipp(_, r) {
    const b = new Float32Array(n(0.1));
    let ph = 0;
    for (let i = 0; i < b.length; i++) {
      const t = i / SR;
      ph += (TAU * (430 + 320 * Math.exp(-t / 0.006))) / SR;
      b[i] = Math.sin(ph) * Math.exp(-t / 0.016);
    }
    klick(b, 0, r, { fc: 2600, dec: 0.002, amp: 0.35, q: 1.2 });
    return { b };
  },
  /** Verschieben: leises Gleiten, das etwas höher wird. */
  zieh({ dauer = 0.5 }, r) {
    const b = new Float32Array(n(dauer + 0.03));
    const f = new Filter();
    for (let i = 0; i < b.length; i++) {
      const u = Math.min(1, i / n(dauer));
      f.step(noise(r), 520 + 420 * u, 1.3);
      b[i] = f.bp * Math.sin(Math.PI * u) ** 0.7;
    }
    return { b };
  },
  /** Foto: zwei mechanische Klicks des Auslösers. */
  foto(_, r) {
    const b = new Float32Array(n(0.25));
    klick(b, 0, r, { fc: 1500, dec: 0.004, amp: 0.8 });
    ton(b, 0, 3200, 0.008, 0.25);
    klick(b, 0.075, r, { fc: 1200, dec: 0.005, amp: 1 });
    ton(b, 0.075, 2400, 0.01, 0.3);
    ton(b, 0.075, 180, 0.02, 0.4);
    return { b };
  },
  /** Radieren: Reiben hin und her (sechs Züge wie die Bewegung des Radierers), mit rauem Haften und Gleiten. */
  radieren({ dauer = 1 }, r) {
    const len = n(dauer + 0.1), b = new Float32Array(len);
    const f1 = new Filter(), f2 = new Filter(), rau = new Filter();
    for (let i = 0; i < len; i++) {
      const u = Math.min(1, i / n(dauer)), x = noise(r);
      f1.step(x, 1100, 0.8);
      f2.step(x, 2600, 1.0);
      rau.step(noise(r), 45, 0.7);
      const zug = 0.3 + 0.7 * Math.abs(Math.cos(6 * Math.PI * u)) ** 0.8;
      const fade = Math.min(1, i / n(0.04), (len - i) / n(0.12));
      b[i] = fade * zug * (0.75 + 2.5 * rau.lp) * (f1.bp + 0.5 * f2.bp);
    }
    return { b };
  },
  /** Uhr am Schluss: heller Glockenton. */
  ding() {
    const b = new Float32Array(n(1.8));
    ton(b, 0, 1568, 0.55, 1, [[2.0, 0.35, 0.3], [3.0, 0.18, 0.18], [4.2, 0.1, 0.09]]);
    ton(b, 0, 784, 0.4, 0.25);
    return { b };
  },
  /** „ZACK!“: tiefer Schlag mit Knall, danach Konfetti-Glitzern. */
  zack(_, r) {
    const b = new Float32Array(n(1.6));
    let ph = 0;
    for (let i = 0; i < n(0.9); i++) {
      const t = i / SR;
      ph += (TAU * (52 + 120 * Math.exp(-t / 0.045))) / SR;
      b[i] += Math.tanh(2.2 * Math.sin(ph) * Math.exp(-t / 0.22));
    }
    klick(b, 0, r, { fc: 2200, dec: 0.025, amp: 0.7 });
    const noten = [2093, 2349, 2637, 3136, 3520];
    for (let k = 0; k < 12; k++) {
      const t = 0.1 + r() * 0.9;
      ton(b, t, noten[Math.floor(r() * noten.length)], 0.05, 0.22 * (1 - t / 1.2));
    }
    return { b };
  },
};

// ------------------------------------------------------------------ Mischen
/** Lautheit angleichen: kurze Klicks nach Spitze, lange Geräusche nach Energie (100 ms), dann laut (0–1). */
function angleichen(b) {
  let peak = 0;
  for (const v of b) peak = Math.max(peak, Math.abs(v));
  const w = n(0.1);
  let sum = 0, best = 0;
  for (let i = 0; i < b.length; i++) {
    sum += b[i] * b[i];
    if (i >= w) sum -= b[i - w] * b[i - w];
    best = Math.max(best, sum);
  }
  const rms = Math.sqrt(best / w);
  return peak > 0 ? Math.min(0.9 / peak, 0.16 / Math.max(rms, 1e-9)) : 0;
}

export function mischen(cues = toene(), dauer = DAUER) {
  const len = n(dauer), L = new Float32Array(len), R = new Float32Array(len);
  cues.forEach((c, idx) => {
    const g = GERAEUSCHE[c.ton];
    if (!g) throw new Error(`unbekanntes Geräusch: ${c.ton}`);
    const { b, pan } = g(c, rng(1000 + idx * 7919));
    const k = angleichen(b) * c.laut, i0 = n(c.t);
    for (let i = 0; i < b.length && i0 + i < len; i++) {
      const p = pan ? pan(i / b.length) : 0; // −1 links … 1 rechts, gleich laut in der Mitte
      const a = ((p + 1) * Math.PI) / 4;
      L[i0 + i] += b[i] * k * Math.cos(a) * Math.SQRT2;
      R[i0 + i] += b[i] * k * Math.sin(a) * Math.SQRT2;
    }
  });
  // weich begrenzen, oberhalb 15 kHz sanft abschneiden, dann auf −1,5 dBTP (echte Spitze, damit AAC nicht übersteuert)
  for (const ch of [L, R]) {
    const f = new Filter();
    for (let i = 0; i < len; i++) {
      const v = ch[i];
      f.step(Math.abs(v) > 0.8 ? Math.sign(v) * (0.8 + 0.2 * Math.tanh((Math.abs(v) - 0.8) / 0.2)) : v, 15000);
      ch[i] = f.lp;
    }
  }
  const tp = Math.max(echteSpitze(L), echteSpitze(R));
  const g = tp > 0 ? 10 ** (-1.5 / 20) / tp : 1;
  for (let i = 0; i < len; i++) { L[i] *= g; R[i] *= g; }
  return { L, R };
}

/** Echte Spitze (zwischen den Abtastwerten, vierfach überabgetastet) – nur dort gerechnet, wo es laut ist. */
export function echteSpitze(x) {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const taps = 16;
  let tp = peak;
  for (let i = taps; i < x.length - taps; i++) {
    if (Math.abs(x[i]) < 0.4 * peak) continue;
    for (const f of [0.25, 0.5, 0.75]) {
      let s = 0;
      for (let k = -taps + 1; k <= taps; k++) {
        const d = k - f;
        s += x[i + k] * (Math.sin(Math.PI * d) / (Math.PI * d)) * (0.5 + 0.5 * Math.cos((Math.PI * d) / taps));
      }
      tp = Math.max(tp, Math.abs(s));
    }
  }
  return tp;
}

function wav({ L, R }) {
  const len = L.length, data = Buffer.alloc(len * 4);
  for (let i = 0; i < len; i++) {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), i * 4);
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), i * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cues = toene();
  const out = join(ROOT, 'video/out/ton.wav');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, wav(mischen(cues)));
  const zahl = {};
  for (const c of cues) zahl[c.ton] = (zahl[c.ton] || 0) + 1;
  console.log(`Ton: ${cues.length} Geräusche (${Object.entries(zahl).map(([k, v]) => `${v}× ${k}`).join(', ')}) → ${out}`);
}

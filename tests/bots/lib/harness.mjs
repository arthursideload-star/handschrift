// Gemeinsames Gerüst: Browser-Kontext, Recorder (Konsole/Netz), Schritte, Befunde, Audit-Helfer.
import { signedIn } from '../../login-helper.mjs';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { DEVICES, SHOT_DIR, DL_DIR, sleep } from './config.mjs';
import { fileURLToPath } from 'node:url';

const CDN = /cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/;
const FAKE_SB = readFileSync(fileURLToPath(new URL('../../fake-supabase.js', import.meta.url)), 'utf8');

/**
 * Fake-Supabase der App-Tests (tests/fake-supabase.js) OHNE gespeicherte Sitzung – das Login-Gate bleibt sichtbar.
 * cfg → window.__FAKE: { signUp: 'confirm'|'session'|'exists'|'mailfail', users: {mail:{password,unconfirmed}}, code, refreshFails, initialDelay }
 * local → localStorage-Werte, die einmal pro Tab-Sitzung gesetzt werden.
 */
export async function installGateFake(context, cfg = {}, local = {}) {
  await context.addInitScript(
    ({ cfg, local }) => {
      window.__FAKE = cfg;
      try {
        if (!sessionStorage.getItem('__botSeeded')) {
          sessionStorage.setItem('__botSeeded', '1');
          for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
        }
      } catch (_) {
        /* about:blank */
      }
    },
    { cfg, local },
  );
  await context.route(CDN, (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE_SB }),
  );
}

const require = createRequire(import.meta.url);
export const { chromium } = require('playwright');

const slug = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[äÄ]/g, 'ae').replace(/[öÖ]/g, 'oe').replace(/[üÜ]/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

export class BotRun {
  /**
   * @param o { bot, deviceKey, browser, base, quick }
   */
  constructor(o) {
    Object.assign(this, o);
    this.device = DEVICES[o.deviceKey];
    this.steps = [];
    this.issues = [];
    this.externals = new Map(); // host → Set(url)
    this.notes = [];
    this.rec = { console: [], pageErrors: [], failed: [], bad: [], dialogs: [], all: [] };
    this.shotDir = join(SHOT_DIR, o.deviceKey);
    this.dlDir = join(DL_DIR, `${o.bot}-${o.deviceKey}`);
    mkdirSync(this.shotDir, { recursive: true });
    rmSync(this.dlDir, { recursive: true, force: true });
    mkdirSync(this.dlDir, { recursive: true });
    this.downloads = [];
    this.dialogPolicy = (d) => true; // true = akzeptieren
    this.ignoreErrors = null; // RegExp: Konsolenfehler, die in allen Schritten erwartet sind
    this.t0 = Date.now();
  }

  get origin() {
    return new URL(this.base).origin;
  }

  /** Neuen Browser-Kontext (frisches Profil) + Seite öffnen. */
  async open({ url = '/', permissions = [], gate = null, local = {}, tour = false, email = 'bot@example.com', ignoreHTTPSErrors = false, extra = {}, goto = true, initScripts = [] } = {}) {
    const d = this.device;
    this.context = await this.browser.newContext({
      viewport: d.viewport,
      deviceScaleFactor: d.deviceScaleFactor,
      hasTouch: d.hasTouch,
      isMobile: d.isMobile,
      acceptDownloads: true,
      ignoreHTTPSErrors,
      locale: 'de-DE',
      timezoneId: 'Europe/Berlin',
      permissions,
      ...extra,
    });
    this.context.setDefaultTimeout(8000);
    for (const s of initScripts) await this.context.addInitScript(s);
    // Die Bots sprechen nie mit dem echten Supabase-Backend (Konten/Zeilen) – egal ob das Netz offen ist.
    await this.context.route(/\.supabase\.co\//, (route) => route.abort('blockedbyclient'));
    // Pflicht-Login: Bots arbeiten als angemeldeter Test-Nutzer (Rundgang gilt als gesehen, außer tour:true).
    // gate:{…} lässt das Login-Gate stehen (frisches Profil ohne Sitzung) und konfiguriert das Fake-Supabase.
    if (gate) await installGateFake(this.context, gate, local);
    else await signedIn(this.context, email, { tour });
    // Rückfrage bei fehlenden Zeichen vor dem Export: Die Bots haben sich schon entschieden (geprüft in tests/export.spec.mjs)
    await this.context.addInitScript(() => { try { localStorage.setItem('handschrift.luecken', 'sample'); } catch (_) { /* about:blank */ } });
    this.page = await this.context.newPage();
    this.attach(this.page);
    if (goto) await this.page.goto(new URL(url, this.base).href, { waitUntil: 'load' });
    return this.page;
  }

  attach(page) {
    const rec = this.rec;
    const isExternal = (u) => {
      try {
        const o = new URL(u);
        return /^https?:$/.test(o.protocol) && o.origin !== this.origin;
      } catch {
        return false;
      }
    };
    const noteExternal = (u) => {
      const h = new URL(u).host;
      if (!this.externals.has(h)) this.externals.set(h, new Set());
      this.externals.get(h).add(u.split('?')[0]);
    };
    page.on('console', (m) => {
      const type = m.type();
      if (type !== 'error' && type !== 'warning') return;
      const loc = m.location();
      if (loc && loc.url && isExternal(loc.url)) return noteExternal(loc.url);
      const text = m.text();
      // "Failed to load resource" für externe Hosts trägt die URL oft nur im Text
      if (/Failed to load resource/.test(text) && loc.url && isExternal(loc.url)) return;
      rec.console.push({ type, text, at: Date.now(), url: loc && loc.url, line: loc && loc.lineNumber });
    });
    page.on('pageerror', (e) => rec.pageErrors.push({ text: String((e && e.stack) || e).split('\n').slice(0, 4).join(' | '), at: Date.now() }));
    page.on('requestfailed', (r) => {
      const u = r.url();
      if (isExternal(u)) return noteExternal(u);
      const why = (r.failure() && r.failure().errorText) || '';
      if (/ERR_ABORTED/.test(why)) return; // z. B. beim Neuladen/Navigieren
      rec.failed.push({ url: u, why, at: Date.now() });
    });
    page.on('response', (r) => {
      const u = r.url();
      if (isExternal(u)) {
        if (r.status() >= 400) noteExternal(u);
        return;
      }
      if (r.status() >= 400 && !/favicon/.test(u)) rec.bad.push({ url: u, status: r.status(), at: Date.now() });
    });
    page.on('dialog', async (d) => {
      rec.dialogs.push({ type: d.type(), message: d.message(), at: Date.now() });
      const accept = this.dialogPolicy(d);
      try {
        await (accept ? d.accept() : d.dismiss());
      } catch {
        /* Dialog schon weg */
      }
    });
    page.on('download', async (dl) => {
      const name = dl.suggestedFilename();
      const path = join(this.dlDir, `${(this._dlSeq = (this._dlSeq || 0) + 1)}-${name}`);
      try {
        await dl.saveAs(path);
        this.downloads.push({ name, path, at: Date.now(), size: readFileSync(path).length });
      } catch (e) {
        this.downloads.push({ name, path: null, error: e.message, at: Date.now() });
      }
    });
    page.on('filechooser', (fc) => fc.setFiles([]).catch(() => {}));
    page.on('popup', (p) => p.close().catch(() => {}));
  }

  /** Seite im aktuellen Kontext ersetzen (z. B. nach Offline-Test). */
  async newPage() {
    this.page = await this.context.newPage();
    this.attach(this.page);
    return this.page;
  }

  async close() {
    try {
      await this.context?.close();
    } catch {
      /* ignore */
    }
  }

  // ---------------------------------------------------------------- Schritte
  mark() {
    const r = this.rec;
    return { c: r.console.length, p: r.pageErrors.length, f: r.failed.length, b: r.bad.length, d: r.dialogs.length };
  }

  since(m, ignore, ignoreConsole) {
    const r = this.rec;
    const out = [];
    const skip = (t) => (ignore && ignore.test(t)) || (this.ignoreErrors && this.ignoreErrors.test(t));
    const skipC = (t) => skip(t) || (ignoreConsole && ignoreConsole.test(t));
    for (const e of r.console.slice(m.c)) if (e.type === 'error' && !skipC(e.text)) out.push(`Konsole: ${e.text}${e.url ? ` (${e.url.replace(this.origin, '')}:${e.line})` : ''}`);
    for (const e of r.pageErrors.slice(m.p)) if (!skip(e.text)) out.push(`Seitenfehler: ${e.text}`);
    for (const e of r.failed.slice(m.f)) if (!skip(e.url)) out.push(`Anfrage fehlgeschlagen: ${e.url.replace(this.origin, '')} (${e.why})`);
    for (const e of r.bad.slice(m.b)) if (!skip(e.url)) out.push(`HTTP ${e.status}: ${e.url.replace(this.origin, '')}`);
    return out;
  }

  /**
   * Ein Prüfschritt. fn darf werfen (→ ❌). Neue Konsolen-/Seitenfehler im Schritt machen ihn ebenfalls ❌.
   * opts: { shot, issue: {key,sev,title,where,repro,...}, ignoreErrors: RegExp, warn: bool, expectFail: bool }
   */
  async step(name, fn, opts = {}) {
    const m = this.mark();
    const issuesBefore = this.issueTouches || 0;
    const t = Date.now();
    let err = null;
    let result;
    try {
      result = await fn();
    } catch (e) {
      err = e;
    }
    const problems = this.since(m, opts.ignoreErrors, opts.ignoreConsole);
    const msgs = [];
    if (err) msgs.push(String(err && err.message ? err.message : err).split('\n').slice(0, 3).join(' ').slice(0, 600));
    msgs.push(...problems.slice(0, 5));
    if (problems.length > 5) msgs.push(`… und ${problems.length - 5} weitere Fehler`);
    const ok = !err && !problems.length;
    let shot = null;
    if ((!ok || opts.shot) && this.page && !this.page.isClosed()) shot = await this.screenshot(name, { quiet: true });
    const status = ok ? '✅' : opts.warn ? '⚠️' : '❌';
    const row = { bot: this.bot, device: this.deviceKey, step: name, status, error: msgs.join(' ‖ '), shot, ms: Date.now() - t };
    this.steps.push(row);
    if (!ok && opts.issue) this.issue({ ...opts.issue, evidence: opts.issue.evidence || row.error, shot });
    else if (!ok && !opts.warn && (this.issueTouches || 0) === issuesBefore) {
      this.issue({ key: `auto:${this.bot}:${slug(name)}`, sev: 'P1', title: `Schritt fehlgeschlagen: ${name}`, auto: true, evidence: row.error, shot, repro: [`Bot „${this.bot}“, Schritt „${name}“`] });
    }
    return result;
  }

  /** Befund eintragen (dedupliziert nach key, merkt sich Geräte). */
  issue(i) {
    this.issueTouches = (this.issueTouches || 0) + 1;
    const ex = this.issues.find((x) => x.key === i.key);
    if (ex) {
      ex.count = (ex.count || 1) + 1;
      return ex;
    }
    const item = { sev: 'P2', ...i, bot: this.bot, device: this.deviceKey, count: 1 };
    this.issues.push(item);
    return item;
  }

  note(text) {
    this.notes.push(text);
  }

  async screenshot(name, { quiet = false, fullPage = false, locator } = {}) {
    const file = `${this.bot}-${slug(name)}.png`;
    const path = join(this.shotDir, file);
    try {
      const target = locator || this.page;
      await target.screenshot({ path, fullPage, timeout: 8000, animations: 'disabled' });
      return `screenshots/${this.deviceKey}/${file}`;
    } catch (e) {
      if (!quiet) throw e;
      return null;
    }
  }

  // ---------------------------------------------------------------- Helfer
  /** Wartet, bis die App initialisiert ist (Tabs aktiv, Version sichtbar). */
  async ready() {
    const p = this.page;
    await p.waitForFunction(() => document.querySelector('.tab.active') && document.getElementById('app-version')?.textContent, null, { timeout: 15000 });
    // Handy: Einstellungen sind unter der Vorschau eingeklappt
    await p.evaluate(() => document.querySelectorAll('.set-toggle[aria-expanded="false"]').forEach((b) => b.click()));
    await sleep(150);
  }

  async tab(name) {
    await this.page.locator('.zc-x').first().click({ timeout: 300 }).catch(() => {}); // Zacks Sprechblase kann den Link verdecken
    const p = this.page;
    const sel = `[data-tab="${name}"]`;
    const card = p.locator('.fb-card .fb-x'); // Rückfrage nach dem Export wegtippen
    if (await card.isVisible()) await this.tapLocator(card);
    const active = () => p.evaluate((n) => !!document.getElementById('tab-' + n)?.classList.contains('active'), name);
    // Tabelle, Mindmap und Zeitstrahl sind Formen unter „Schreiben“; „Schreiben“ öffnet zuerst die letzte Form
    if (!(await p.locator(sel).isVisible())) await this.tapLocator(p.locator('[data-tab="write"]'));
    await this.tapLocator(p.locator(sel));
    if (name === 'write' && !(await active())) await this.tapLocator(p.locator(sel));
    await p.waitForFunction((n) => document.getElementById('tab-' + n)?.classList.contains('active'), name);
    await sleep(120);
  }

  /** GoodNotes-Vorlagen laden (Liste #gn-list .gn-item). files: Pfade oder {name,mimeType,buffer}. */
  async loadTemplates(files) {
    const p = this.page;
    await this.tab('gn');
    const before = await p.locator('#gn-list .gn-item').count();
    const list = Array.isArray(files) ? files : [files];
    await p.locator('#gn-template').setInputFiles(list);
    await p.waitForFunction((n) => document.querySelectorAll('#gn-list .gn-item').length >= n, before + list.length, { timeout: 10000 });
    return p.locator('#gn-list .gn-item').count();
  }

  templateCount() {
    return this.page.locator('#gn-list .gn-item').count();
  }

  /** Alle Vorlagen aus der Liste löschen (Papierkorb je Eintrag). */
  async removeTemplates() {
    const p = this.page;
    await this.tab('gn');
    for (let i = 0; i < 40; i++) {
      const n = await p.locator('#gn-list .gn-item').count();
      if (!n) return;
      await p.locator('#gn-list .gn-item .gn-del').first().click();
      await p.waitForFunction((k) => document.querySelectorAll('#gn-list .gn-item').length === k - 1, n, { timeout: 5000 });
    }
  }

  /** Alle <details> der aktuellen Ansicht aufklappen (Einstellungsgruppen). */
  async expandAll() {
    await this.page.evaluate(() => document.querySelectorAll('.tab.active details').forEach((d) => (d.open = true)));
  }

  async tapLocator(loc, opts = {}) {
    if (this.device.hasTouch && !opts.click) return loc.tap(opts);
    return loc.click(opts);
  }

  /** Antippen; wenn das Element außerhalb des Bildschirms liegt, wird ein P1-Befund erzeugt. */
  async tapChecked(loc, label, id = label) {
    try {
      await this.tapLocator(loc, { timeout: 3500 });
    } catch (e) {
      const pos = await loc.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: Math.round(r.left), right: Math.round(r.right), vw: document.documentElement.clientWidth };
      }).catch(() => null);
      if (pos && (pos.right > pos.vw + 2 || pos.left < -2)) {
        this.issue({
          key: `unreachable:${this.deviceKey}:${id}`,
          sev: 'P1',
          title: `Schaltfläche „${label}“ liegt außerhalb des Bildschirms und lässt sich nicht antippen (${this.device.label})`,
          evidence: `Rand rechts ${pos.right}px bei Viewport-Breite ${pos.vw}px – Seite ist breiter als der Bildschirm`,
          repro: [`Viewport ${this.device.viewport.width}×${this.device.viewport.height}`, 'Reiter „Meine Schrift“ öffnen', `„${label}“ antippen`],
          where: 'css/app.css:188 (.font-layout { grid-template-columns: 1fr } ohne minmax(0,1fr)) und css/app.css:141 (.editor-actions ohne Umbruch)',
        });
      }
      throw e;
    }
  }

  async toastText() {
    return this.page.evaluate(() => {
      const t = document.getElementById('toast');
      return t && t.classList.contains('show') ? { text: t.textContent, kind: t.dataset.kind || '' } : null;
    });
  }

  async waitToast(re, timeout = 4000) {
    const p = this.page;
    await p.waitForFunction(
      ([src, flags]) => {
        const t = document.getElementById('toast');
        return t && t.classList.contains('show') && new RegExp(src, flags).test(t.textContent);
      },
      [re.source, re.flags],
      { timeout },
    );
    return (await this.toastText()).text;
  }

  /** Alle Downloads seit `since` (ms) einsammeln, bis es 900 ms ruhig ist. */
  async collectDownloads(trigger, { timeout = 60000, quiet = 450, min = 0 } = {}) {
    const startIdx = this.downloads.length;
    await trigger();
    const t0 = Date.now();
    let last = Date.now();
    let seen = startIdx;
    while (Date.now() - t0 < timeout) {
      await sleep(150);
      if (this.downloads.length !== seen) {
        seen = this.downloads.length;
        last = Date.now();
      }
      if (this.downloads.length - startIdx >= Math.max(min, 1) && Date.now() - last > quiet) break;
      if (min === 0 && this.downloads.length === startIdx && Date.now() - t0 > 2500) break; // nichts zu erwarten
      if (min > 1 && this.downloads.length - startIdx >= min && Date.now() - last > quiet) break;
    }
    return this.downloads.slice(startIdx);
  }

  deleteDownload(d) {
    if (d && d.path) {
      try { rmSync(d.path, { force: true }); } catch { /* ignore */ }
    }
  }

  /** IndexedDB der App direkt lesen/schreiben (für Seeding und Prüfungen). */
  async idbGet(key) {
    return this.page.evaluate(
      (k) =>
        new Promise((res, rej) => {
          const r = indexedDB.open('handschrift');
          r.onsuccess = () => {
            const g = r.result.transaction('kv').objectStore('kv').get(k);
            g.onsuccess = () => res(g.result === undefined ? null : g.result);
            g.onerror = () => rej(g.error);
          };
          r.onerror = () => rej(r.error);
        }),
      key,
    );
  }

  async idbSet(key, value) {
    return this.page.evaluate(
      ([k, v]) =>
        new Promise((res, rej) => {
          const r = indexedDB.open('handschrift', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('kv');
          r.onsuccess = () => {
            const tx = r.result.transaction('kv', 'readwrite');
            tx.objectStore('kv').put(v, k);
            tx.oncomplete = () => res(true);
            tx.onerror = () => rej(tx.error);
          };
          r.onerror = () => rej(r.error);
        }),
      [key, value],
    );
  }

  /** Schrift in IndexedDB einspielen und neu laden → App startet mit fertiger Schrift. */
  async seedFont(font, { reload = true } = {}) {
    await this.idbSet('font', font);
    if (reload) {
      await this.page.reload({ waitUntil: 'load' });
      await this.ready();
    }
  }

  // ---------------------------------------------------------------- Overlays / Login-Gate
  /**
   * Erkennt Einführungs-Overlays (Tutorial/Tour) und Login-Gates und räumt sie weg.
   * Gibt eine Liste der behandelten Overlays zurück.
   */
  async dismissOverlays({ allowMockLogin = true } = {}) {
    const handled = [];
    for (let round = 0; round < 12; round++) {
      const info = await this.page.evaluate(() => {
        const vw = innerWidth, vh = innerHeight;
        const vis = (el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
        };
        // Kandidaten: offene Dialoge, aria-modal, oder große feste Ebenen über der App
        const cands = [...document.querySelectorAll('dialog[open], [role=dialog], [aria-modal=true], body *')]
          .filter((el) => {
            if (!vis(el)) return false;
            if (el.id === 'toast' || el.id === 'share-ready') return false;
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            if (el.matches('dialog[open], [aria-modal=true]')) return true;
            if (el.matches('[role=dialog]')) return r.width * r.height > vw * vh * 0.2;
            if (cs.position !== 'fixed' && cs.position !== 'absolute') return false;
            if (el.closest('.topbar')) return false;
            const z = Number(cs.zIndex) || 0;
            return z >= 50 && r.width * r.height > vw * vh * 0.5;
          });
        if (!cands.length) return null;
        const el = cands[cands.length - 1];
        const buttons = [...el.querySelectorAll('button, a, [role=button]')].filter(vis).map((b, i) => ({ i, text: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 60) }));
        const mark = 'ovl-' + Math.random().toString(36).slice(2, 8);
        el.setAttribute('data-bot-overlay', mark);
        return {
          mark,
          desc: (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : '')),
          hasPassword: !!el.querySelector('input[type=password]'),
          hasEmail: !!el.querySelector('input[type=email], input[name=email]'),
          isDialog: el.tagName === 'DIALOG',
          buttons,
          text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 120),
        };
      });
      if (!info) break;
      const pick = (re) => info.buttons.find((b) => re.test(b.text));
      const choice =
        pick(/überspringen|skip|ohne (konto|anmeld|login)|als gast|nicht jetzt|später|spaeter|no thanks/i) ||
        pick(/schließen|close|×|✕|verstanden|alles klar|los geht|loslegen|fertig|starten|ok\b|weiter|next|continue|zum start/i);
      if (info.hasPassword && !choice) {
        if (!allowMockLogin) break;
        handled.push(`Login-Gate (${info.desc}) → Mock-Login`);
        await this.mockLogin();
        continue;
      }
      if (choice) {
        const loc = this.page.locator(`[data-bot-overlay="${info.mark}"]`).locator('button, a, [role=button]').filter({ visible: true }).nth(choice.i);
        handled.push(`Overlay ${info.desc}: „${choice.text}“ geklickt`);
        await loc.click({ timeout: 3000 }).catch(() => {});
        await sleep(250);
        continue;
      }
      // keine bekannte Schaltfläche: Escape versuchen, sonst aufgeben
      handled.push(`Overlay ${info.desc} (${info.text.slice(0, 50)}…) → Escape`);
      await this.page.keyboard.press('Escape');
      await sleep(250);
      const still = await this.page.locator(`[data-bot-overlay="${info.mark}"]`).isVisible().catch(() => false);
      if (still) {
        await this.page.evaluate((m) => document.querySelector(`[data-bot-overlay="${m}"]`)?.removeAttribute('data-bot-overlay'), info.mark);
        break;
      }
    }
    if (handled.length) this.note(`Overlay behandelt: ${handled.join('; ')}`);
    return handled;
  }

  /** Falls ein Login-Gate die App blockiert: mit dem Fake-Supabase der App-Tests anmelden (Konto existiert dort). */
  async mockLogin(email = 'bot@example.com', password = 'geheim1234') {
    if (!this._fakeInstalled) {
      await installGateFake(this.context, { users: { [email]: { password } } });
      this._fakeInstalled = true;
      await this.page.reload({ waitUntil: 'load' });
      await sleep(500);
    }
    const p = this.page;
    await p.getByRole('tab', { name: 'Anmelden' }).click().catch(() => {});
    const em = p.locator('#gate-email, input[type=email]').filter({ visible: true }).first();
    if (await em.count()) {
      await em.fill(email);
      await p.locator('#gate-pw, input[type=password]').filter({ visible: true }).first().fill(password);
      await p.locator('#auth-gate button[type=submit]').click().catch(() => p.keyboard.press('Enter'));
      await p.waitForFunction(() => document.body.dataset.auth === 'unlocked', null, { timeout: 8000 }).catch(() => {});
    }
  }

  // ---------------------------------------------------------------- Layout-Audit
  /**
   * Prüft die aktuelle Ansicht: horizontaler Überlauf, Elemente außerhalb des Viewports,
   * verdeckte/nicht klickbare Bedienelemente, zu kleine Touch-Ziele.
   */
  async audit({ scope = 'body', touchMin = 28 } = {}) {
    const res = await this.page.evaluate(
      ({ scope, touchMin, touch }) => {
        const vw = document.documentElement.clientWidth;
        const vh = innerHeight;
        const root = document.querySelector(scope) || document.body;
        const vis = (el) => {
          const r = el.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) return false;
          for (let e = el; e && e !== document.body; e = e.parentElement) {
            const cs = getComputedStyle(e);
            if (cs.display === 'none' || cs.visibility === 'hidden' || e.hidden) return false;
            if (e.tagName === 'DETAILS' && !e.open && el !== e.querySelector('summary') && !e.querySelector('summary').contains(el)) return false;
          }
          return true;
        };
        const name = (el) => {
          if (el.id) return '#' + el.id;
          const t = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30);
          const cls = el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
          const data = [...el.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}=${a.value}]`).join('');
          return `${el.tagName.toLowerCase()}${cls}${data}${t ? ` „${t}“` : ''}`;
        };
        const scrollParent = (el) => {
          for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
            const cs = getComputedStyle(e);
            if (/(auto|scroll)/.test(cs.overflowX) && e.scrollWidth > e.clientWidth) return e;
          }
          return null;
        };
        const out = { vw, vh, docScrollW: document.documentElement.scrollWidth, hScroll: document.documentElement.scrollWidth > vw + 1, offscreen: [], obscured: [], small: [], scrollable: [] };
        const all = [...root.querySelectorAll('*')].filter((el) => !['SCRIPT', 'STYLE', 'OPTION', 'PATH', 'SVG', 'LINE'].includes(el.tagName.toUpperCase()) && !(el instanceof SVGElement && el.tagName !== 'svg'));
        for (const el of all) {
          if (!vis(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.right > vw + 2 || r.left < -2) {
            const sp = scrollParent(el);
            if (sp) {
              if (!out.scrollable.includes(name(sp))) out.scrollable.push(name(sp));
              continue;
            }
            // nur "oberste" Überläufer melden (Kinder überspringen)
            if (el.parentElement && (() => { const pr = el.parentElement.getBoundingClientRect(); return pr.right > vw + 2 || pr.left < -2; })()) continue;
            out.offscreen.push({ el: name(el), left: Math.round(r.left), right: Math.round(r.right) });
          }
        }
        const ctl = [...root.querySelectorAll('button, a[href], select, input:not([type=hidden]), textarea, summary, label.btn, [role=button]')].filter((el) => !el.disabled && vis(el) && !(el.type === 'file'));
        for (const el of ctl) {
          el.scrollIntoView({ block: 'center', inline: 'center' });
          const r = el.getBoundingClientRect();
          if (r.right < 0 || r.left > vw || r.bottom < 0 || r.top > vh) continue;
          const cx = Math.min(vw - 1, Math.max(1, r.left + r.width / 2));
          const cy = Math.min(vh - 1, Math.max(1, r.top + r.height / 2));
          const top = document.elementFromPoint(cx, cy);
          const ok = top && (el === top || el.contains(top) || top.contains(el) || (top.closest('label') && top.closest('label').contains(el)) || (el.closest('label') && el.closest('label') === top.closest('label')));
          if (!ok) out.obscured.push({ el: name(el), by: top ? name(top) : 'nichts', at: [Math.round(cx), Math.round(cy)] });
          if (touch && Math.min(r.width, r.height) < touchMin && !(el.tagName === 'INPUT' && /checkbox|radio|range/.test(el.type))) out.small.push({ el: name(el), w: Math.round(r.width), h: Math.round(r.height) });
        }
        window.scrollTo(0, 0);
        document.querySelector('main')?.scrollTo?.(0, 0);
        return out;
      },
      { scope, touchMin, touch: this.device.hasTouch },
    );
    return res;
  }
}

// ---------------------------------------------------------------- generische Hilfen
export const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

/** Seitenanzahl aus "N Seite(n)" im Vorschau-Kopf. */
export async function pageCount(page, sel = '#page-info') {
  const t = (await page.locator(sel).first().textContent()) || '';
  const m = t.match(/(\d+)\s+Seite/);
  return m ? Number(m[1]) : null;
}

/** Wartet, bis der Debounce-Render fertig ist (Vorschau-Leinwände vorhanden und still). */
export async function settleRender(page, ms = 450) {
  await sleep(ms);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

export function fileReadBuf(path) {
  return readFileSync(path);
}

export { sleep, existsSync, writeFileSync, join, mkdirSync };

// Gemeinsame Konfiguration der Bots.
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const BOTS_DIR = join(fileURLToPath(new URL('.', import.meta.url)), '..');
export const REPO_ROOT = join(BOTS_DIR, '..', '..');
export const SHOT_DIR = join(BOTS_DIR, 'screenshots');
export const DL_DIR = join(BOTS_DIR, 'downloads');
export const CACHE_DIR = join(BOTS_DIR, '.cache');

/** Geräteprofile (Viewport + Touch). Alle Bots laufen auf allen drei. */
export const DEVICES = {
  desktop: { label: 'Desktop 1366×900', viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, hasTouch: false, isMobile: false },
  ipad: { label: 'iPad 1024×768', viewport: { width: 1024, height: 768 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false },
  phone: { label: 'Phone 390×844', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
};

export const BOT_NAMES = ['neuling', 'schreiber', 'diagramm', 'chaos', 'offline', 'login'];

export const BOT_LABEL = {
  neuling: 'Neuling',
  schreiber: 'Schreiber',
  diagramm: 'Diagramm-Bot',
  chaos: 'Chaos-Bot',
  offline: 'Offline-Bot',
  login: 'Login-Bot',
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

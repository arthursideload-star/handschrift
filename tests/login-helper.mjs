// Shared test helper: puts a browser context "behind" the mandatory login gate.
// Replaces the Supabase CDN module with tests/fake-supabase.js and seeds a stored
// session, so the app unlocks right away (like a returning, signed-in user).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CDN = /\/js\/vendor\/supabase\.js/;
const fakeSrc = readFileSync(fileURLToPath(new URL('./fake-supabase.js', import.meta.url)), 'utf8');

// opts.tour: true = keep the first-visit tour (otherwise it is marked as seen).
// opts.greet: true = show the welcome animation (otherwise: like a reload in an open tab, no greeting).
export async function signedIn(context, email = 'test@example.com', opts = {}) {
  await context.addInitScript(({ email, tour, greet }) => {
    try {
      // about:blank / data: frames have no localStorage – nothing to seed there
      window.__FAKE = window.__FAKE || {};
      // Die Einstellungen sind in der App eingeklappt; Tests bedienen sie direkt
      document.addEventListener('handschrift:authed', () => {
        document.querySelectorAll('.controls details').forEach((d) => (d.open = true));
        // erst jetzt ist init() fertig (data-auth="unlocked" steht schon vorher da) – darauf warten die Tests
        document.documentElement.dataset.appReady = '1';
      });
      if (!tour) localStorage.setItem('handschrift.tourDone', '1');
      if (!greet) {
        sessionStorage.setItem('handschrift.visit', '1');
        localStorage.setItem('handschrift.lastSeen', String(Date.now()));
      }
      const user = { id: `u-${email}`, email, identities: [{ provider: 'email' }] };
      if (!localStorage.getItem('handschrift.auth')) localStorage.setItem('handschrift.auth', JSON.stringify({ access_token: 'fake', user }));
      localStorage.setItem('handschrift.lastUser', JSON.stringify({ id: user.id, email }));
    } catch (_) {
      /* ignore */
    }
  }, { email, tour: !!opts.tour, greet: !!opts.greet });
  await context.route(CDN, (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fakeSrc }),
  );
}

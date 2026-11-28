// Gefälschtes supabase-js (ESM) für den Login-Bot. Wird über page.route statt des jsdelivr-Imports geliefert.
// Steuerbar von außen über window.__fakeSb (Szenarien) – die App merkt nichts.
export const FAKE_SUPABASE_MODULE = `
const state = (window.__fakeSb = window.__fakeSb || {
  users: { 'schueler@example.com': { password: 'geheim123', confirmed: true } },
  session: null,
  row: null,           // Cloud-Zeile { font, settings, template, updated_at }
  rowOverride: null,
  fail: null,          // z. B. 'network' → alle Aufrufe schlagen mit "Failed to fetch" fehl
  calls: [],
  listeners: [],
  signUpAutoSession: false,
});
try { const s = localStorage.getItem('fakeSb.session'); if (s && !state.session) state.session = JSON.parse(s); } catch (_) {}
try { const r = localStorage.getItem('fakeSb.row'); if (r && !state.row) state.row = JSON.parse(r); } catch (_) {}
const log = (n, a) => state.calls.push([n, a]);
const err = (message) => ({ message });
const mk = (email) => ({ id: 'u-' + email, email });
const emit = (event, session) => { state.session = session; try { localStorage.setItem('fakeSb.session', JSON.stringify(session)); } catch (_) {} state.listeners.forEach((cb) => cb(event, session)); };
state.emit = emit;
const net = () => state.fail === 'network' && Promise.reject(new TypeError('Failed to fetch'));

function query(table) {
  const q = { filters: [], op: 'select' };
  const run = async () => {
    log('from.' + table + '.' + q.op, q.payload);
    if (state.fail === 'network') return { data: null, error: err('Failed to fetch') };
    if (state.fail === 'rls') return { data: null, error: err('new row violates row-level security policy') };
    if (q.op === 'upsert') {
      state.row = { ...(state.row || {}), ...q.payload, updated_at: new Date().toISOString() };
      try { localStorage.setItem('fakeSb.row', JSON.stringify(state.row)); } catch (_) {}
      return { data: { updated_at: state.row.updated_at }, error: null };
    }
    return { data: state.row ? (q.cols === 'updated_at' ? { updated_at: state.row.updated_at } : state.row) : null, error: null };
  };
  const api = {
    select(cols) { q.cols = cols === '*' ? '*' : cols; return api; },
    eq() { return api; },
    upsert(payload) { q.op = 'upsert'; q.payload = payload; return api; },
    maybeSingle: run,
    single: run,
    then(res, rej) { return run().then(res, rej); },
  };
  return api;
}

const auth = {
  onAuthStateChange(cb) {
    state.listeners.push(cb);
    setTimeout(() => cb('INITIAL_SESSION', state.session), 0);
    return { data: { subscription: { unsubscribe() {} } } };
  },
  async getSession() { return { data: { session: state.session }, error: null }; },
  async signInWithPassword({ email, password }) {
    log('signIn', { email });
    if (state.fail === 'network') return { data: null, error: err('Failed to fetch') };
    if (state.fail === 'ratelimit') return { data: null, error: err('Request rate limit reached') };
    const u = state.users[email];
    if (!u || u.password !== password) return { data: null, error: err('Invalid login credentials') };
    if (!u.confirmed) return { data: null, error: err('Email not confirmed') };
    const session = { user: mk(email), access_token: 'fake' };
    setTimeout(() => emit('SIGNED_IN', session), 10);
    return { data: { session, user: session.user }, error: null };
  },
  async signUp({ email, password }) {
    log('signUp', { email });
    if (state.fail === 'network') return { data: null, error: err('Failed to fetch') };
    if (state.users[email]) return { data: null, error: err('User already registered') };
    if (password.length < 6) return { data: null, error: err('Password should be at least 6 characters') };
    state.users[email] = { password, confirmed: state.autoConfirm !== false };
    if (state.signUpAutoSession) {
      const session = { user: mk(email), access_token: 'fake' };
      setTimeout(() => emit('SIGNED_IN', session), 10);
      return { data: { session, user: session.user }, error: null };
    }
    return { data: { session: null, user: mk(email) }, error: null };
  },
  async signOut() { log('signOut'); emit('SIGNED_OUT', null); return { error: null }; },
  async resend(args) { log('resend', args); if (state.fail === 'network') return { error: err('Failed to fetch') }; return { error: null }; },
  async resetPasswordForEmail(email) { log('reset', { email }); if (state.fail === 'network') return { error: err('Failed to fetch') }; return { error: null }; },
  async updateUser() { return { data: {}, error: null }; },
};

export function createClient() { return { auth, from: query }; }
export default { createClient };
`;

/** Route für page/context: ersetzt den jsdelivr-Import durch das Fake-Modul. */
export async function installFakeSupabase(target) {
  await target.route(/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: FAKE_SUPABASE_MODULE }),
  );
}

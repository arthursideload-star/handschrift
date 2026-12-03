// Fake @supabase/supabase-js for tests/auth.spec.mjs. Served instead of the jsdelivr
// module (page.route). Behaviour is set per test via window.__FAKE (addInitScript):
//   signUp: 'confirm' (default: no session, mail sent) | 'session' (auto-confirm) | 'exists' | 'mailfail'
//   users: { 'a@b.de': { password: '…', unconfirmed?: true } }
//   code: '123456'  (valid signup code)
//   keepHash: true  (do not strip #access_token… from the URL – the app has to do it)
//   refreshFails: true  (INITIAL_SESSION null but the stored session is kept – token refresh failed offline)
// Every call is recorded in window.__sbCalls; the "database" lives in localStorage 'fake.db'.

const cfg = () => window.__FAKE || {};
const calls = (window.__sbCalls ||= []);

export function createClient(_url, _key, opts) {
  const storageKey = opts.auth.storageKey;
  const subs = new Set();
  const load = () => JSON.parse(localStorage.getItem(storageKey) || 'null');
  const save = (s) => (s ? localStorage.setItem(storageKey, JSON.stringify(s)) : localStorage.removeItem(storageKey));
  const emit = (ev, s) => subs.forEach((cb) => cb(ev, s));
  const session = (email) => ({ access_token: 'fake', user: { id: `u-${email}`, email, created_at: '2026-01-02T03:04:05Z', identities: [{ provider: 'email' }] } });
  const fail = (message, code) => ({ data: { user: null, session: null }, error: { message, code, status: 400 } });

  // Links from mails (#access_token=…&type=signup|recovery)
  let recovery = false;
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get('access_token')) {
    save(session(hash.get('email') || 'link@example.com'));
    recovery = hash.get('type') === 'recovery';
    if (!cfg().keepHash) history.replaceState(null, '', location.pathname); // keepHash: like a client that leaves the hash in the URL
  }

  const auth = {
    onAuthStateChange(cb) {
      subs.add(cb);
      setTimeout(() => {
        cb('INITIAL_SESSION', cfg().refreshFails ? null : load());
        if (recovery) cb('PASSWORD_RECOVERY', load());
      }, cfg().initialDelay || 0);
      return { data: { subscription: { unsubscribe: () => subs.delete(cb) } } };
    },
    async getSession() {
      return { data: { session: load() }, error: null };
    },
    async signUp({ email, password, options }) {
      calls.push(['signUp', email, options]);
      const mode = cfg().signUp || 'confirm';
      if (mode === 'session') {
        const s = session(email);
        save(s);
        emit('SIGNED_IN', s);
        return { data: { session: s, user: s.user }, error: null };
      }
      if (mode === 'exists') return { data: { session: null, user: { id: 'fake', email, identities: [] } }, error: null };
      if (mode === 'mailfail') return fail('Error sending confirmation email', 'unexpected_failure');
      if (password.length < 8) return fail('Password should be at least 8 characters.', 'weak_password');
      return { data: { session: null, user: { id: `u-${email}`, email, identities: [{}] } }, error: null };
    },
    async signInWithPassword({ email, password }) {
      calls.push(['signIn', email]);
      const u = (cfg().users || {})[email];
      if (!u || u.password !== password) return fail('Invalid login credentials', 'invalid_credentials');
      if (u.unconfirmed) return fail('Email not confirmed', 'email_not_confirmed');
      const s = session(email);
      save(s);
      emit('SIGNED_IN', s);
      return { data: { session: s, user: s.user }, error: null };
    },
    async verifyOtp(args) {
      calls.push(['verifyOtp', args]);
      if (args.token !== (cfg().code || '123456')) return fail('Token has expired or is invalid', 'otp_expired');
      const s = session(args.email);
      save(s);
      emit('SIGNED_IN', s);
      return { data: { session: s, user: s.user }, error: null };
    },
    async resend(args) {
      calls.push(['resend', args]);
      return { data: {}, error: null };
    },
    async resetPasswordForEmail(email, o) {
      calls.push(['reset', email, o]);
      return { data: {}, error: null };
    },
    async updateUser(attrs) {
      calls.push(['updateUser', attrs]);
      return { data: { user: load()?.user }, error: null };
    },
    async signOut(o) {
      calls.push(['signOut', o]);
      save(null);
      emit('SIGNED_OUT', null);
      return { error: null };
    },
  };

  // Fake table 'fonts' (rows by user_id in localStorage 'fake.db'). updated_at behaves like the
  // server trigger: set on every insert/update, strictly increasing. update().eq('updated_at', x)
  // only matches when the row still has that value (compare-and-swap).
  //   window.__FAKE.dbStatus = 401  → every request fails like an expired JWT
  //   window.__FAKE.dbError = 'msg' → every request fails with that message
  const db = () => JSON.parse(localStorage.getItem('fake.db') || '{}');
  const saveDb = (d) => localStorage.setItem('fake.db', JSON.stringify(d));
  const stamp = () => {
    const t = Math.max(Date.now(), Number(localStorage.getItem('fake.clock') || 0) + 1);
    localStorage.setItem('fake.clock', String(t));
    return new Date(t).toISOString().replace('Z', '000+00:00');
  };
  function from() {
    const f = {};
    let op = 'select';
    let payload = null;
    let one = false;
    const run = () => {
      const c = cfg();
      if (c.dbStatus === 401) return { data: null, error: { status: 401, code: 'PGRST301', message: 'JWT expired' } };
      if (c.dbError) return { data: null, error: { message: c.dbError } };
      const d = db();
      const row = d[f.user_id] || null;
      if (op === 'select') {
        calls.push(['select']);
        return { data: one ? row : row ? [row] : [], error: null };
      }
      if (op === 'insert') {
        calls.push(['insert', Object.keys(payload).sort()]);
        if (d[payload.user_id]) return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
        d[payload.user_id] = { ...payload, updated_at: stamp() };
        saveDb(d);
        return { data: one ? { updated_at: d[payload.user_id].updated_at } : [{ updated_at: d[payload.user_id].updated_at }], error: null };
      }
      // update
      calls.push(['update', Object.keys(payload).sort(), f.updated_at]);
      if (!row || (f.updated_at !== undefined && row.updated_at !== f.updated_at)) return { data: [], error: null };
      d[f.user_id] = { ...row, ...payload, updated_at: stamp() };
      saveDb(d);
      return { data: [{ updated_at: d[f.user_id].updated_at }], error: null };
    };
    const q = {
      select: () => q,
      eq: (k, v) => ((f[k] = v), q),
      update: (p) => ((op = 'update'), (payload = p), q),
      insert: (p) => ((op = 'insert'), (payload = p), q),
      maybeSingle: () => ((one = true), Promise.resolve(run())),
      single: () => ((one = true), Promise.resolve(run())),
      then: (res, rej) => Promise.resolve(run()).then(res, rej),
    };
    return q;
  }

  // functions.invoke: 'delete-account' removes the user's row; cfg().deleteFails makes it fail.
  const functions = {
    async invoke(name, opts) {
      calls.push(['invoke', name, opts && opts.method]);
      if (cfg().deleteFails) return { data: null, error: { message: 'Edge Function returned a non-2xx status code' } };
      const s = load();
      if (!s) return { data: null, error: { message: 'Not signed in' } };
      const d = db();
      delete d[s.user.id];
      localStorage.setItem('fake.db', JSON.stringify(d));
      return { data: { ok: true }, error: null };
    },
  };

  return { auth, from, functions };
}

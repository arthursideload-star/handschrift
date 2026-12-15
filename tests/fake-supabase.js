// Fake @supabase/supabase-js for tests/auth.spec.mjs. Served instead of the jsdelivr
// module (page.route). Behaviour is set per test via window.__FAKE (addInitScript):
//   signUp: 'confirm' (default: no session, mail sent) | 'session' (auto-confirm) | 'exists' | 'mailfail'
//   users: { 'a@b.de': { password: '…', unconfirmed?: true } }
//   code: '123456'  (valid signup code)
//   refreshFails: true  (INITIAL_SESSION null but the stored session is kept – token refresh failed offline)
//   oauth: 'ok' (default: "Weiter mit Google" comes back signed in) | 'cancel' (error in the URL) | 'stay' | 'fail'
//   googleEmail: 'g@example.com'  (account that comes back from Google)
// Every call is recorded in window.__sbCalls; the "database" lives in localStorage 'fake.db'.

const cfg = () => window.__FAKE || {};
const calls = (window.__sbCalls ||= []);

export function createClient(_url, _key, opts) {
  const storageKey = opts.auth.storageKey;
  const subs = new Set();
  const load = () => JSON.parse(localStorage.getItem(storageKey) || 'null');
  const save = (s) => (s ? localStorage.setItem(storageKey, JSON.stringify(s)) : localStorage.removeItem(storageKey));
  const emit = (ev, s) => subs.forEach((cb) => cb(ev, s));
  const session = (email) => ({ access_token: 'fake', user: { id: `u-${email}`, email, identities: [{ provider: 'email' }] } });
  const fail = (message, code) => ({ data: { user: null, session: null }, error: { message, code, status: 400 } });

  // Links from mails (#access_token=…&type=signup|recovery)
  let recovery = false;
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get('access_token')) {
    save(session(hash.get('email') || 'link@example.com'));
    recovery = hash.get('type') === 'recovery';
    history.replaceState(null, '', location.pathname);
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
    // „Weiter mit Google“: die echte Bibliothek wechselt die Seite zu Google und kommt über Supabase mit der Sitzung im
    // #-Teil zurück. Hier: oauth = 'ok' (Standard) springt gleich mit Sitzung zurück, 'cancel' mit Fehler im #-Teil
    // (Abbruch bei Google), 'stay' bleibt stehen (Seite wechselt nicht), 'fail' liefert einen Fehler des Clients.
    async signInWithOAuth(args) {
      calls.push(['oauth', args]);
      const mode = cfg().oauth || 'ok';
      if (mode === 'fail') return { data: { provider: args.provider, url: null }, error: { message: 'Failed to fetch', status: 0 } };
      if (mode === 'stay') return { data: { provider: args.provider, url: 'https://accounts.google.test/' }, error: null };
      const back = mode === 'cancel' ? '#error=access_denied&error_code=access_denied&error_description=Access+denied' : `#access_token=google&token_type=bearer&provider=google&email=${cfg().googleEmail || 'g@example.com'}`;
      // wie der echte Weg über Google: eine neue Seite wird geladen (nur #… zu ändern wäre kein Neuladen)
      setTimeout(() => location.assign(`${location.pathname}?oauth=google${back}`), 30);
      return { data: { provider: args.provider, url: 'https://accounts.google.test/' }, error: null };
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

  const db = () => JSON.parse(localStorage.getItem('fake.db') || '{}');
  function from() {
    const f = {};
    const q = {
      select: () => q,
      eq: (k, v) => ((f[k] = v), q),
      async maybeSingle() {
        calls.push(['select']);
        return { data: db()[f.user_id] || null, error: null };
      },
      upsert(payload) {
        calls.push(['upsert', Object.keys(payload).sort()]);
        const d = db();
        const row = { ...(d[payload.user_id] || {}), ...payload, updated_at: new Date().toISOString() };
        d[payload.user_id] = row;
        localStorage.setItem('fake.db', JSON.stringify(d));
        return { select: () => ({ single: async () => ({ data: { updated_at: row.updated_at }, error: null }) }) };
      },
    };
    return q;
  }

  return { auth, from };
}

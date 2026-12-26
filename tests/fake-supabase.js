// Fake @supabase/supabase-js for tests/auth.spec.mjs. Served instead of the jsdelivr
// module (page.route). Behaviour is set per test via window.__FAKE (addInitScript):
//   signUp: 'confirm' (default: no session, mail sent) | 'session' (auto-confirm) | 'exists' | 'mailfail'
//   users: { 'a@b.de': { password: '…', unconfirmed?: true } }
//   code: '123456'  (valid signup code)
//   refreshFails: true  (INITIAL_SESSION null but the stored session is kept – token refresh failed offline)
//   oauth: 'ok' (default: "Weiter mit Google" comes back signed in) | 'cancel' (error in the URL) | 'stay' | 'fail'
//   googleEmail: 'g@example.com'  (account that comes back from Google)
//   identities: ['google', 'email']  (Anmeldewege des Kontos, das von Google zurückkommt)
//   failPassword: true  (updateUser lehnt ab)
//   rpc: { delete_my_account: 'ok' }  (Server-Funktionen, die es gibt; ohne rpc fehlt die Methode ganz)
//   db: 'offline' (nichts kommt an) | 'lost' (kommt an, aber die Antwort geht verloren)
// Every call is recorded in window.__sbCalls; the "database" lives in localStorage 'fake.db'. Zwei Geräte teilen sich eine
// Datenbank, wenn der Test window.__fakeDb bereitstellt (context.exposeFunction → runDb in Node, siehe tests/abgleich.spec.mjs).

const cfg = () => window.__FAKE || {};
const calls = (globalThis.__sbCalls ||= []);

// ------------------------------------------------------------------ die Tabelle fonts, so wie Postgres sie behandelt
/** jsonb behält die Reihenfolge der Felder nicht: erst nach Länge, dann nach Bytes sortiert */
const jsonb = (v) => {
  if (Array.isArray(v)) return v.map(jsonb);
  if (!v || typeof v !== 'object') return v ?? null;
  const bytes = (k) => new TextEncoder().encode(k);
  const order = (a, b) => {
    const [x, y] = [bytes(a), bytes(b)];
    if (x.length !== y.length) return x.length - y.length;
    const i = x.findIndex((c, k) => c !== y[k]);
    return i < 0 ? 0 : x[i] - y[i];
  };
  return Object.fromEntries(Object.keys(v).sort(order).filter((k) => v[k] !== undefined).map((k) => [k, jsonb(v[k])]));
};
let micros = 0;
const now = () => `${new Date().toISOString().slice(0, -1)}${String(++micros % 1000).padStart(3, '0')}+00:00`; // eindeutig, wie timestamptz

/** Eine Anfrage auf { user_id: Zeile } ausführen (verändert db) → { data, error } */
export function runDb(db, { op, filter = {}, payload }) {
  const hits = Object.values(db).filter((r) => Object.entries(filter).every(([k, v]) => r[k] === v));
  const row = () => ({ font: null, settings: null, template: null, ...jsonb(payload), updated_at: now() });
  if (op === 'select') return { data: hits, error: null };
  if (op === 'delete') {
    hits.forEach((r) => delete db[r.user_id]);
    return { data: hits, error: null };
  }
  if (op === 'update') {
    hits.forEach((r) => Object.assign(r, jsonb(payload), { updated_at: now() }));
    return { data: hits, error: null };
  }
  if (op === 'insert' && db[payload.user_id]) return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "fonts_pkey"' } };
  db[payload.user_id] = op === 'upsert' && db[payload.user_id] ? { ...db[payload.user_id], ...jsonb(payload), updated_at: now() } : row();
  return { data: [db[payload.user_id]], error: null };
}

async function request(req) {
  const mode = cfg().db;
  const lost = { data: null, error: { message: 'TypeError: Failed to fetch' } };
  if (mode === 'offline') return lost;
  let res;
  if (window.__fakeDb) res = await window.__fakeDb(req);
  else {
    const db = JSON.parse(localStorage.getItem('fake.db') || '{}');
    res = runDb(db, req);
    if (req.op !== 'select') localStorage.setItem('fake.db', JSON.stringify(db));
  }
  return mode === 'lost' && req.op !== 'select' ? lost : res;
}

/** Inhalt eines Tokens aus einem Link (kopf.inhalt.unterschrift) */
const claims = (token) => {
  try {
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
  } catch (_) {
    return {};
  }
};

export function createClient(_url, _key, opts) {
  const storageKey = opts.auth.storageKey;
  const subs = new Set();
  const load = () => JSON.parse(localStorage.getItem(storageKey) || 'null');
  const save = (s) => (s ? localStorage.setItem(storageKey, JSON.stringify(s)) : localStorage.removeItem(storageKey));
  const emit = (ev, s) => subs.forEach((cb) => cb(ev, s));
  const session = (email, ways = ['email']) => ({ access_token: 'fake', user: { id: `u-${email}`, email, identities: ways.map((provider) => ({ provider })) } });
  const fail = (message, code) => ({ data: { user: null, session: null }, error: { message, code, status: 400 } });

  // Links from mails (#access_token=…&type=signup|recovery)
  let recovery = false;
  const hash = new URLSearchParams(location.hash.slice(1));
  const detect = opts.auth.detectSessionInUrl;
  if (hash.get('access_token') && (typeof detect === 'function' ? detect(new URL(location.href), Object.fromEntries(hash)) : detect)) {
    save(session(hash.get('email') || claims(hash.get('access_token')).email || 'link@example.com', hash.get('provider') === 'google' ? cfg().identities || ['google'] : undefined));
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
    async setSession({ access_token }) {
      const { email } = claims(access_token);
      calls.push(['setSession', email]);
      if (!email) return fail('Invalid Refresh Token: Already Used', 'refresh_token_already_used');
      const s = session(email);
      save(s);
      emit('SIGNED_IN', s);
      return { data: { session: s, user: s.user }, error: null };
    },
    async updateUser(attrs) {
      calls.push(['updateUser', attrs]);
      if (cfg().failPassword) return fail('New password reauthentication needed', 'reauthentication_needed');
      return { data: { user: load()?.user }, error: null };
    },
    async signOut(o) {
      calls.push(['signOut', o]);
      if (o?.scope === 'others') return { error: null }; // diese Sitzung bleibt
      save(null);
      emit('SIGNED_OUT', null);
      return { error: null };
    },
  };

  function from() {
    const req = { op: 'select', filter: {} };
    let one = '';
    const run = async () => {
      calls.push([req.op, ...(req.payload ? [Object.keys(req.payload).sort()] : [])]);
      const { data, error } = await request(req);
      if (error || !one) return { data, error };
      return data.length || one === 'maybe' ? { data: data[0] || null, error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } };
    };
    const write = (op) => (payload) => (Object.assign(req, { op, payload }), q);
    const q = {
      select: () => q,
      eq: (k, v) => ((req.filter[k] = v), q),
      insert: write('insert'),
      update: write('update'),
      upsert: write('upsert'),
      delete: write('delete'),
      maybeSingle: () => ((one = 'maybe'), run()),
      single: () => ((one = 'one'), run()),
      then: (ok, bad) => run().then(ok, bad),
    };
    return q;
  }

  const rpc = async (name, args) => {
    calls.push(['rpc', name, args]);
    return name in cfg().rpc ? { data: cfg().rpc[name], error: null } : { data: null, error: { code: 'PGRST202', message: `Could not find the function public.${name}` } };
  };
  return { auth, from, ...(cfg().rpc ? { rpc } : {}) };
}

// Gespieltes Stripe (und Resend, und die Anmeldung) für tests/pro-handler.test.mjs und scripts/dev-server.mjs.
// Antworten haben die Form der echten API (Version in scripts/stripe.mjs), aber nur die Felder, die der Server liest.
// Liegt STRIPE_SPEC=<openapi.spec3.json von github.com/stripe/openapi> in der Umgebung, wird jede Anfrage dagegen geprüft.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Diese eine Sitzung der Zentrale (dashboard/) gilt */
export const ZENTRALE = 'sitzung-der-zentrale-123';
const SPEC = process.env.STRIPE_SPEC ? JSON.parse(readFileSync(process.env.STRIPE_SPEC, 'utf8')) : null;
const uuid = (s) => createHash('sha256').update(s).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-4$3-8$4-$5');

/** a[b][0]=1 → { a: { b: { 0: '1' } } } */
function lesen(q) {
  const out = {};
  for (const [k, v] of q) {
    const teile = k.replace(/\]/g, '').split('[');
    let o = out;
    teile.slice(0, -1).forEach((t) => (o = o[t] ||= {}));
    o[teile.at(-1)] = v;
  }
  return out;
}
function pruefen(methode, pfad, daten) {
  const weg = Object.keys(SPEC.paths).find((p) => SPEC.paths[p][methode.toLowerCase()] && new RegExp(`^${p.replace(/\{[^}]+\}/g, '[^/]+')}$`).test(`/v1/${pfad}`));
  if (!weg) throw new Error(`Stripe kennt ${methode} ${pfad} nicht`);
  const op = SPEC.paths[weg][methode.toLowerCase()];
  const schema = op.requestBody?.content?.['application/x-www-form-urlencoded']?.schema;
  const felder = schema?.properties && Object.keys(schema.properties).length ? schema.properties : Object.fromEntries((op.parameters || []).map((p) => [p.name, p.schema]));
  const ref = (s) => (s?.$ref ? SPEC.components.schemas[s.$ref.split('/').pop()] : s);
  const tief = (s, v, wo) => {
    s = ref(s);
    if (!s) throw new Error(`Stripe kennt ${wo} nicht`);
    const wahl = s.anyOf ? s.anyOf.map(ref) : [s];
    const fehler = [];
    for (const w of wahl) {
      try {
        if (typeof v === 'object') {
          if (w.type === 'array') return Object.values(v).forEach((x, i) => tief(w.items, x, `${wo}[${i}]`));
          if (w.type !== 'object') throw new Error(`${wo}: kein Objekt`);
          for (const r of w.required || []) if (!(r in v)) throw new Error(`${wo}[${r}] fehlt`);
          for (const [k, x] of Object.entries(v)) {
            if (w.properties && k in w.properties) tief(w.properties[k], x, `${wo}[${k}]`);
            else if (!w.additionalProperties) throw new Error(`Stripe kennt ${wo}[${k}] nicht`);
          }
          return;
        }
        if (w.type === 'object' || w.type === 'array') throw new Error(`${wo}: Objekt erwartet`);
        if (w.enum && !w.enum.includes(v)) throw new Error(`${wo}: ${v} ist nicht erlaubt`);
        if (w.type === 'integer' && !/^-?\d+$/.test(v)) throw new Error(`${wo}: keine Zahl`);
        if (w.type === 'boolean' && !/^(true|false)$/.test(v)) throw new Error(`${wo}: kein ja/nein`);
        if (w.maxLength && v.length > w.maxLength) throw new Error(`${wo}: zu lang`);
        return;
      } catch (e) {
        fehler.push(e.message);
      }
    }
    throw new Error(fehler.join(' | '));
  };
  for (const r of schema?.required || []) if (!(r in daten)) throw new Error(`${pfad}: ${r} fehlt`);
  for (const [k, v] of Object.entries(daten)) tief(felder[k], v, k);
}

export function fakeStripe(site = 'https://test.deinehandschrift.com', uhr = () => Date.now()) {
  const st = { sitzungen: {}, rechnungen: {}, doppelt: {}, ereignisse: {}, kunden: new Set(), hooks: [], zurueck: [], mails: [], anfragen: [], erstellt: {}, kaputt: null };
  let n = 0;
  const nr = (p) => `${p}_${String(++n).padStart(6, '0')}`;
  const ja = (d) => Response.json(d);
  const nein = (status, code, param) => Response.json({ error: { type: 'invalid_request_error', code, param, message: code } }, { status });
  const ereignis = (type, object) => ((st.ereignisse[nr('evt')] = { type, data: { object } }), `evt_${String(n).padStart(6, '0')}`);

  function api(methode, pfad, d) {
    if (SPEC) pruefen(methode, pfad, d);
    st.anfragen.push({ methode, pfad, d });
    if (st.kaputt?.test(`${methode} ${pfad}`)) return nein(500, 'api_error');
    const [was, id, tat] = pfad.startsWith('checkout/') ? pfad.split('/').slice(1) : pfad.split('/');
    if (was === 'sessions') {
      if (!id) {
        if (d.customer && !st.kunden.has(d.customer)) return nein(400, 'resource_missing', 'customer');
        const s = { id: `cs_test_${nr('x')}`, object: 'checkout.session', status: 'open', payment_status: 'unpaid', mode: d.mode, client_reference_id: d.client_reference_id, metadata: d.metadata, customer: d.customer || null, amount_total: d.mode === 'setup' ? null : Number(d.line_items[0].price_data.unit_amount), expires_at: Math.floor(uhr() / 1000) + 86400, success_url: d.success_url, cancel_url: d.cancel_url, d };
        s.url = `${site}/fake-stripe/kasse/${s.id}`;
        st.sitzungen[s.id] = s;
        return ja(s);
      }
      const s = st.sitzungen[id];
      if (!s) return nein(404, 'resource_missing');
      if (tat === 'expire') {
        if (s.status !== 'open') return nein(400, 'not_open');
        s.status = 'expired';
      }
      return ja({ ...s, setup_intent: s.pm && d.expand ? { id: 'seti_1', payment_method: s.pm } : null });
    }
    if (was === 'invoiceitems') {
      const r = st.rechnungen[d.invoice];
      if (r?.status !== 'draft') return nein(400, 'invoice_not_editable');
      r.total += Number(d.amount);
      return ja({ id: nr('ii') });
    }
    if (was === 'invoices') {
      if (!id && methode === 'GET') return ja({ data: Object.values(st.rechnungen).filter((r) => r.customer === d.customer).reverse() });
      if (!id) {
        if (!st.kunden.has(d.customer) || d.default_payment_method !== `pm_${d.customer}`) return nein(400, 'resource_missing', 'customer');
        const r = { id: nr('in'), object: 'invoice', status: 'draft', customer: d.customer, total: 0, amount_paid: 0, attempted: false, parent: null, metadata: d.metadata, automatically_finalizes_at: Number(d.automatically_finalizes_at), d };
        st.rechnungen[r.id] = r;
        return ja(r);
      }
      const r = st.rechnungen[id];
      if (!r) return nein(404, 'resource_missing');
      if (methode === 'DELETE') {
        if (r.status !== 'draft') return nein(400, 'invoice_not_editable');
        delete st.rechnungen[id];
        return ja({ id, deleted: true });
      }
      if (tat === 'void') r.status = 'void';
      return ja(r);
    }
    if (was === 'events') return st.ereignisse[id] ? ja({ id, ...st.ereignisse[id] }) : nein(404, 'resource_missing');
    if (was === 'refunds') return st.zurueck.push(d.payment_intent), ja({ id: nr('re'), status: 'succeeded' });
    if (was === 'webhook_endpoints') {
      if (methode === 'GET') return ja({ data: st.hooks });
      st.hooks.push({ id: nr('we'), url: d.url, status: 'enabled' });
      return ja(st.hooks.at(-1));
    }
    throw new Error(`Fake-Stripe: ${methode} ${pfad}`);
  }

  return {
    st,
    fetch: async (url, o = {}) => {
      const u = new URL(url);
      if (u.pathname.endsWith('/rpc/dashboard_page_views')) return ja(JSON.parse(o.body).token === ZENTRALE ? { per_day: [] } : { error: 'auth' });
      if (u.pathname === '/auth/v1/user') {
        const wer = /^Bearer (fake\S*)$/.exec(o.headers.authorization)?.[1];
        return wer ? ja({ id: uuid(wer), email: `${wer}@example.com`, created_at: st.erstellt[wer] || new Date(uhr()).toISOString() }) : new Response('', { status: 401 });
      }
      if (u.host === 'api.resend.com') {
        const weg = /^\/emails\/([^/]+)\/cancel$/.exec(u.pathname);
        if (weg) return (st.mails.find((m) => m.id === weg[1]).zurueck = true), ja({});
        st.mails.push({ id: nr('mail'), ...JSON.parse(o.body) });
        return ja({ id: st.mails.at(-1).id });
      }
      if (u.host !== 'api.stripe.com') throw new Error(`unerwartet: ${url}`);
      const key = o.headers['idempotency-key'];
      if (key && st.doppelt[key]) return ja(st.doppelt[key]);
      const r = api(o.method, u.pathname.replace('/v1/', ''), lesen(o.body ? new URLSearchParams(o.body) : u.searchParams));
      if (key && r.ok) st.doppelt[key] = await r.clone().json();
      return r;
    },
    /** Auf der Bezahlseite bezahlen → Nummer der Meldung an den Webhook */
    zahlen(id, { spaeter = false } = {}) {
      const s = st.sitzungen[id];
      if (s?.status !== 'open') throw new Error(`Kasse ${id} ist ${s?.status}`);
      s.status = 'complete';
      if (!s.customer) st.kunden.add((s.customer = nr('cus')));
      if (s.mode === 'setup') {
        s.pm = `pm_${s.customer}`;
        s.payment_status = 'no_payment_required';
      } else {
        s.payment_intent = nr('pi');
        s.payment_status = spaeter ? 'unpaid' : 'paid';
      }
      return ereignis('checkout.session.completed', { id });
    },
    geldDa: (id) => ((st.sitzungen[id].payment_status = 'paid'), ereignis('checkout.session.async_payment_succeeded', { id })),
    /** Testwoche zu Ende: Stripe bucht die vorgemerkte Rechnung ab (oder es klappt nicht) → Nummer der Meldung, null wenn es keine gibt */
    abbuchen(klappt = true) {
      const r = Object.values(st.rechnungen).find((x) => x.status === 'draft' && x.automatically_finalizes_at * 1000 <= uhr());
      if (!r) return null;
      Object.assign(r, { status: klappt ? 'paid' : 'open', attempted: true, amount_paid: klappt ? r.total : 0, payments: { data: klappt ? [{ status: 'paid', payment: { payment_intent: nr('pi') } }] : [] } });
      return ereignis(klappt ? 'invoice.paid' : 'invoice.payment_failed', { id: r.id });
    },
    ereignis,
    /** Bezahlseite für den Browser: /fake-stripe/kasse/<id>, ?zahlen bezahlt und leitet zurück */
    async seite(req) {
      const u = new URL(req.url);
      const id = u.pathname.split('/').pop();
      const s = st.sitzungen[id];
      if (!s) return new Response('weg', { status: 404 });
      if (!u.searchParams.has('zahlen')) return new Response(`<!doctype html><meta charset="utf-8"><title>Stripe (gespielt)</title><h1>${(s.d.payment_intent_data || s.d.setup_intent_data).description}</h1><p>${s.d.custom_text.submit.message}</p><p>${s.d.customer_email || ''}</p><a id="zahlen" href="?zahlen">Bezahlen</a> <a id="zurueck" href="${s.cancel_url}">Zurück</a>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      this.zahlen(id);
      return new Response(null, { status: 303, headers: { location: s.success_url.replace('{CHECKOUT_SESSION_ID}', id) } });
    },
  };
}

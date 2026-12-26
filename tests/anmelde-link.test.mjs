// Links mit fertiger Anmeldung (js/anmelde-link.js): node --test tests/anmelde-link.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { decideLink, parseLink } from '../js/anmelde-link.js';

const jwt = (o) => `kopf.${Buffer.from(JSON.stringify(o)).toString('base64url')}.unterschrift`;
const hash = (o, type) => `#access_token=${jwt(o)}&refresh_token=r1&expires_in=3600&token_type=bearer${type ? `&type=${type}` : ''}`;
const mia = { sub: 'u-mia', email: 'mia@example.com' };

test('Link lesen: Konto, E-Mail mit Umlauten, Art', () => {
  assert.equal(parseLink('#abschnitt'), null);
  assert.equal(parseLink('#error=access_denied'), null);
  const l = parseLink(hash({ sub: 'u1', email: 'jürgen@example.com' }, 'recovery'));
  assert.deepEqual([l.id, l.email, l.type, l.google, l.refresh_token], ['u1', 'jürgen@example.com', 'recovery', false, 'r1']);
  assert.equal(parseLink(hash(mia)).google, true);
  const bad = parseLink('#access_token=kaputt');
  assert.deepEqual([bad.id, bad.email], ['', '']);
});

test('Google: nur, wenn dieser Browser es gerade selbst gestartet hat', () => {
  const l = parseLink(hash(mia));
  assert.equal(decideLink(l, { started: true }), 'annehmen');
  assert.equal(decideLink(l), 'fragen', 'fremder Link ohne Start hier');
  assert.equal(decideLink(l, { mail: 'mia@example.com' }), 'fragen', 'eine angeforderte Mail erlaubt keinen Google-Link');
});

test('Mail-Links: nur für die Adresse, für die hier eine Mail angefordert wurde', () => {
  const l = parseLink(hash(mia, 'signup'));
  assert.equal(decideLink(l, { mail: ' MIA@example.com' }), 'annehmen');
  assert.equal(decideLink(l, { mail: 'tom@example.com' }), 'fragen');
  assert.equal(decideLink(l), 'fragen');
  assert.equal(decideLink(l, { started: true }), 'fragen', 'der Google-Merker erlaubt keinen Mail-Link');
  assert.equal(decideLink(parseLink('#access_token=kaputt&type=signup'), { mail: '' }), 'fragen');
});

test('Schon angemeldet: dasselbe Konto ohne Frage, ein anderes nie ohne Frage', () => {
  const l = parseLink(hash(mia, 'recovery'));
  assert.equal(decideLink(l, { current: { id: 'u-mia' } }), 'annehmen');
  assert.equal(decideLink(l, { current: { id: 'u-tom' }, mail: 'mia@example.com' }), 'fragen');
  assert.equal(decideLink(parseLink(hash(mia)), { current: { id: 'u-tom' }, started: true }), 'fragen');
});

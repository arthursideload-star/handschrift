// Rückfrage und Einladung (js/nachher.js), Wörterbuch (js/sprache-en.js): node --test tests/nachher.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { inviteCode, shouldAsk } from '../js/nachher.js';

test('Einladungscode: nur Buchstaben und Ziffern', () => {
  assert.equal(inviteCode('?von=Ab12cd34'), 'ab12cd34');
  assert.equal(inviteCode('?von=<script>'), null);
  assert.equal(inviteCode('?von=abc'), null);
  assert.equal(inviteCode(''), null);
});

test('Rückfrage: beim ersten Export, dann erst nach 15 Exporten und einem Monat', () => {
  const day = 86400e3;
  assert.equal(shouldAsk({ n: 1, at: 0 }), true);
  assert.equal(shouldAsk({ n: 3, at: 100 * day }, 101 * day), false);
  assert.equal(shouldAsk({ n: 40, at: 100 * day }, 110 * day), false);
  assert.equal(shouldAsk({ n: 15, at: 100 * day }, 131 * day), true);
});

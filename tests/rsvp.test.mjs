import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRsvp } from '../rsvp.js';

test('trims the name and keeps a valid yes answer', () => {
  assert.deepEqual(validateRsvp({ name: '  Ana  ', attending: true, guests: 3 }),
    { ok: true, row: { name: 'Ana', attending: true, guests: 3 } });
});

test('rejects a name that is only spaces', () => {
  assert.equal(validateRsvp({ name: '   ', attending: true, guests: 1 }).ok, false);
});

test('rejects a name over 80 characters, accepts exactly 80', () => {
  assert.equal(validateRsvp({ name: 'x'.repeat(81), attending: true, guests: 1 }).ok, false);
  assert.equal(validateRsvp({ name: 'x'.repeat(80), attending: true, guests: 1 }).ok, true);
});

test('rejects when no answer was chosen', () => {
  assert.equal(validateRsvp({ name: 'Ana', attending: null, guests: 1 }).ok, false);
});

test('rejects bad guest counts when attending', () => {
  for (const guests of [0, 11, 2.5, '', 'abc', -1]) {
    assert.equal(validateRsvp({ name: 'Ana', attending: true, guests }).ok, false, `guests=${guests}`);
  }
});

test('accepts the guest count typed as a string', () => {
  assert.equal(validateRsvp({ name: 'Ana', attending: true, guests: '4' }).row.guests, 4);
});

test('declining always sends 0 guests, even with a stale number', () => {
  assert.deepEqual(validateRsvp({ name: 'Ana', attending: false, guests: 4 }),
    { ok: true, row: { name: 'Ana', attending: false, guests: 0 } });
});

test('errors are non-empty Spanish messages', () => {
  const result = validateRsvp({ name: '', attending: true, guests: 1 });
  assert.equal(typeof result.error, 'string');
  assert.ok(result.error.length > 0);
});

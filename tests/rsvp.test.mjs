import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRsvp, validateRsvpEdit, validatePeopleNames } from '../rsvp.js';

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

test('admin edit returns only name, guests and children', () => {
  assert.deepEqual(validateRsvpEdit({ name: '  Familia Ruiz ', attending: true, guests: '3', children: '2' }),
    { ok: true, row: { name: 'Familia Ruiz', guests: 3, children: 2 } });
});

test('admin edit rejects bad children counts', () => {
  for (const children of [-1, 11, 1.5, '', 'abc', undefined]) {
    assert.equal(validateRsvpEdit({ name: 'Ana', attending: true, guests: 2, children }).ok, false, `children=${children}`);
  }
});

test('admin edit keeps the name and guest rules of the guest form', () => {
  assert.equal(validateRsvpEdit({ name: ' ', attending: true, guests: 2, children: 0 }).ok, false);
  assert.equal(validateRsvpEdit({ name: 'Ana', attending: true, guests: 0, children: 0 }).ok, false);
});

test('admin edit of a declined response only changes the name', () => {
  assert.deepEqual(validateRsvpEdit({ name: 'Ana', attending: false, guests: 4, children: 3 }),
    { ok: true, row: { name: 'Ana', guests: 0, children: 0 } });
});

test('admin edit drops surplus saved names when the counts go down', () => {
  assert.deepEqual(
    validateRsvpEdit({ name: 'Ana', attending: true, guests: 1, children: 0, adultNames: ['Ana', 'Luis'], childNames: ['Leo'] }),
    { ok: true, row: { name: 'Ana', guests: 1, children: 0, adult_names: ['Ana'], child_names: [] } });
  assert.deepEqual(
    validateRsvpEdit({ name: 'Ana', attending: true, guests: 2, children: 1, adultNames: ['Ana', 'Luis'], childNames: ['Leo'] }).row,
    { name: 'Ana', guests: 2, children: 1 });
  assert.deepEqual(
    validateRsvpEdit({ name: 'Ana', attending: false, guests: 0, children: 0, adultNames: ['Ana'], childNames: [] }).row,
    { name: 'Ana', guests: 0, children: 0, adult_names: [] });
});

test('people names are trimmed, blanks dropped, and limited to the counts', () => {
  assert.deepEqual(
    validatePeopleNames({ adults: [' Ana ', '', 'Luis'], children: ['Leo', '  '], guests: 3, childrenCount: 2 }),
    { ok: true, row: { adult_names: ['Ana', 'Luis'], child_names: ['Leo'] } });
  assert.equal(validatePeopleNames({ adults: ['A', 'B', 'C'], children: [], guests: 2, childrenCount: 0 }).ok, false);
  assert.equal(validatePeopleNames({ adults: [], children: ['A'], guests: 2, childrenCount: 0 }).ok, false);
  assert.equal(validatePeopleNames({ adults: ['x'.repeat(81)], children: [], guests: 1, childrenCount: 0 }).ok, false);
  assert.deepEqual(validatePeopleNames({ adults: ['', ''], children: [], guests: 2, childrenCount: 0 }),
    { ok: true, row: { adult_names: [], child_names: [] } });
});

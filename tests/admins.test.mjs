import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAdminEmail } from '../admins.js';

test('trims and lower-cases a valid email', () => {
  assert.deepEqual(normalizeAdminEmail('  Ana.Perez+admin@Hotmail.com '), { ok: true, email: 'ana.perez+admin@hotmail.com' });
});

test('rejects blank, malformed and oversized emails', () => {
  for (const bad of ['', '   ', undefined, 'ana', 'ana@', '@correo.com', 'ana@correo', 'a na@correo.com', 'a@b@c.com', `${'a'.repeat(250)}@x.co`]) {
    assert.equal(normalizeAdminEmail(bad).ok, false, String(bad));
  }
});

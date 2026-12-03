import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeRsvps, funnelRows } from '../stats.js';

test('counts confirmed parties, headcount and declines', () => {
  const rows = [
    { attending: true, guests: 2 },
    { attending: true, guests: 3 },
    { attending: false, guests: 0 },
  ];
  assert.deepEqual(summarizeRsvps(rows), { parties: 2, headcount: 5, declined: 1 });
});

test('an empty list summarizes to zeros', () => {
  assert.deepEqual(summarizeRsvps([]), { parties: 0, headcount: 0, declined: 0 });
});

test('funnelRows lists every event type in order, including video likes, zero-filled', () => {
  const rows = funnelRows([{ type: 'visit', total: 9, visitors: 4 }]);
  assert.deepEqual(rows.map((r) => r.type),
    ['visit', 'open_envelope', 'reach_end', 'music_toggle', 'click_confirmar', 'view_confirmar', 'footer_like']);
  assert.deepEqual(rows[0], { type: 'visit', visitors: 4, total: 9 });
  assert.deepEqual(rows[1], { type: 'open_envelope', visitors: 0, total: 0 });
});

test('funnelRows keeps repeat video taps and distinct people as separate metrics', () => {
  const rows = funnelRows([{ type: 'footer_like', total: '12', visitors: '3' }]);
  assert.deepEqual(rows.find(row => row.type === 'footer_like'), { type: 'footer_like', total: 12, visitors: 3 });
});

test('funnelRows converts string counts from the API into numbers', () => {
  const [visit] = funnelRows([{ type: 'visit', total: '9', visitors: '4' }]);
  assert.equal(visit.total, 9);
  assert.equal(visit.visitors, 4);
});

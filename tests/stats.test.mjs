import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeRsvps, funnelRows, averageVisitMinutes } from '../stats.js';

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
    ['visit', 'open_envelope', 'reach_end', 'music_toggle', 'click_confirmar', 'view_confirmar', 'footer_like', 'footer_sound_toggle']);
  assert.deepEqual(rows[0], { type: 'visit', visitors: 4, total: 9 });
  assert.deepEqual(rows[1], { type: 'open_envelope', visitors: 0, total: 0 });
});

test('time samples are excluded from the interaction table', () => {
  const rows = funnelRows([{ type: 'time_spent', total: 50, visitors: 2, duration_ms: 300000 }]);
  assert.equal(rows.some(row => row.type === 'time_spent'), false);
});

test('average minutes uses total visible time and people with timing data, including string counts', () => {
  assert.equal(averageVisitMinutes([
    { type: 'visit', visitors: 100, total: 300 },
    { type: 'time_spent', visitors: '2', total: '60', duration_ms: '900000' },
  ]), 7.5);
});

test('average time is unavailable until there is valid timing data', () => {
  for (const summary of [[], [{ type: 'visit', visitors: 10 }],
    [{ type: 'time_spent', visitors: 0, duration_ms: 0 }],
    [{ type: 'time_spent', visitors: 1 }],
    [{ type: 'time_spent', visitors: 'bad', duration_ms: 1000 }]]) {
    assert.equal(averageVisitMinutes(summary), null);
  }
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

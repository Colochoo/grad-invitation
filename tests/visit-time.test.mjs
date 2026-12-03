import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startVisitTimer } from '../visit-time.js';

function setup(t, hidden = false) {
  const previous = { document: globalThis.document, window: globalThis.window, localStorage: globalThis.localStorage };
  const document = new EventTarget(), window = new EventTarget(), store = new Map(), calls = [];
  document.hidden = hidden;
  Object.assign(globalThis, {
    document, window,
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
  });
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, init, row: JSON.parse(init.body) });
    return { ok: true, text: async () => '' };
  });
  t.mock.timers.enable({ apis: ['setInterval'] });
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  startVisitTimer();
  return {
    document, window, store, calls,
    advance(ms) {
      while (ms > 0) {
        const step = Math.min(1000, ms);
        now += step;
        t.mock.timers.tick(step);
        ms -= step;
      }
    },
    visibility(hidden) { document.hidden = hidden; document.dispatchEvent(new Event('visibilitychange')); },
  };
}

test('foreground heartbeats report each elapsed interval once and flush the last remainder', t => {
  const h = setup(t);
  h.advance(14000);
  assert.equal(h.calls.length, 0);
  h.advance(18000);
  h.visibility(true);
  assert.deepEqual(h.calls.map(call => call.row.duration_ms), [15000, 15000, 2000]);
  assert.ok(h.calls.every(call => call.row.type === 'time_spent' && call.init.keepalive));
});

test('background time is excluded, including an initially hidden page', t => {
  const h = setup(t, true);
  h.advance(60000);
  assert.equal(h.calls.length, 0);
  h.visibility(false);
  h.advance(6000);
  h.visibility(true);
  h.advance(60000);
  h.visibility(false);
  h.advance(4000);
  h.visibility(true);
  assert.deepEqual(h.calls.map(call => call.row.duration_ms), [6000, 4000]);
});

test('visibility and pagehide do not double-count, and back-forward cache resumes a fresh interval', t => {
  const h = setup(t);
  h.advance(6000);
  h.visibility(true);
  h.window.dispatchEvent(new Event('pagehide'));
  h.advance(60000);
  h.document.hidden = false;
  h.window.dispatchEvent(new Event('pageshow'));
  h.advance(3000);
  h.window.dispatchEvent(new Event('pagehide'));
  h.advance(60000);
  h.window.dispatchEvent(new Event('pageshow'));
  h.advance(4000);
  h.window.dispatchEvent(new Event('pagehide'));
  assert.deepEqual(h.calls.map(call => call.row.duration_ms), [6000, 3000, 4000]);
});

test('duplicate visible and pageshow events do not create overlapping timers', t => {
  const h = setup(t);
  h.visibility(false);
  h.window.dispatchEvent(new Event('pageshow'));
  h.advance(15000);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].row.duration_ms, 15000);
});

test('owner tracking exclusion applies to time measurements', t => {
  const h = setup(t);
  h.store.set('no-track', '1');
  h.advance(15000);
  h.visibility(true);
  assert.equal(h.calls.length, 0);
});

test('blocked storage does not interrupt the page or timer', t => {
  const h = setup(t);
  globalThis.localStorage.getItem = () => { throw new Error('denied'); };
  assert.doesNotThrow(() => { h.advance(15000); h.visibility(true); });
  assert.equal(h.calls.length, 0);
});

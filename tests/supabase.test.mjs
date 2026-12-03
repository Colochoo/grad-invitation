import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { track, request, disableTracking, EVENT_TYPES, SUPABASE_KEY } from '../supabase.js';

let calls;
let store;

function installStubs(fetchImpl) {
  calls = [];
  store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  globalThis.fetch = fetchImpl ?? (async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 201, text: async () => '' };
  });
}
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => installStubs());

test('track posts a visit event with keepalive, apikey and a visitor id', async () => {
  track('visit');
  await tick();
  assert.equal(calls.length, 1);
  const { url, init } = calls[0];
  assert.ok(url.endsWith('/rest/v1/events'));
  assert.equal(init.method, 'POST');
  assert.equal(init.keepalive, true);
  assert.equal(init.headers.apikey, SUPABASE_KEY);
  assert.equal(init.headers.Authorization, undefined);
  const body = JSON.parse(init.body);
  assert.equal(body.type, 'visit');
  assert.match(body.visitor_id, /^[0-9a-f-]{36}$/);
});

test('track reuses the stored visitor id', async () => {
  track('visit');
  track('reach_end');
  await tick();
  const ids = calls.map((c) => JSON.parse(c.init.body).visitor_id);
  assert.equal(ids[0], ids[1]);
  assert.equal(store.get('visitor-id'), ids[0]);
});

test('track ignores unknown event types', async () => {
  track('bogus');
  await tick();
  assert.equal(calls.length, 0);
});

test('every known event type is accepted', async () => {
  for (const type of EVENT_TYPES) track(type, type === 'time_spent' ? 15000 : 0);
  await tick();
  assert.equal(calls.length, EVENT_TYPES.length);
});

test('new and existing database event allowlists match the client', () => {
  for (const file of ['schema.sql', 'migrations/202612030002_visit_time_and_sound.sql']) {
    const sql = readFileSync(new URL(`../supabase/${file}`, import.meta.url), 'utf8');
    const list = sql.match(/type\s+in\s*\(([\s\S]*?)\)/)[1];
    const types = [...list.matchAll(/'([a-z_]+)'/g)].map(match => match[1]);
    assert.deepEqual(types, [...EVENT_TYPES], file);
  }
});

test('timing events post an integer duration with keepalive', async () => {
  track('time_spent', 15000);
  await tick();
  assert.equal(calls.length, 1);
  assert.equal(JSON.parse(calls[0].init.body).duration_ms, 15000);
  assert.equal(calls[0].init.keepalive, true);
});

test('invalid durations and durations on interaction events are rejected', async () => {
  for (const duration of [0, -1, 1.5, '15000', NaN, Infinity, 2147483648]) track('time_spent', duration);
  track('music_toggle', 15000);
  await tick();
  assert.equal(calls.length, 0);
});

test('track does nothing once tracking is disabled', async () => {
  disableTracking();
  assert.equal(store.get('no-track'), '1');
  track('visit');
  await tick();
  assert.equal(calls.length, 0);
});

test('track swallows network failures', async () => {
  installStubs(async () => { throw new TypeError('offline'); });
  assert.doesNotThrow(() => track('visit'));
  await tick(); // an unhandled rejection here would fail the test process
});

test('track survives localStorage throwing (private mode)', async () => {
  globalThis.localStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.doesNotThrow(() => track('visit'));
  await tick();
});

test('request rejects with the HTTP status on a non-2xx answer', async () => {
  installStubs(async () => ({ ok: false, status: 401, text: async () => '{"message":"no"}' }));
  await assert.rejects(request('/rest/v1/rsvps'), (err) => err.status === 401);
});

test('request sends the bearer token only when given one', async () => {
  await request('/rest/v1/rsvps', { token: 'abc' });
  await request('/rest/v1/rsvps');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer abc');
  assert.equal(calls[1].init.headers.Authorization, undefined);
});

test('request parses JSON and returns null for an empty body', async () => {
  installStubs(async () => ({ ok: true, status: 200, text: async () => '[{"a":1}]' }));
  assert.deepEqual(await request('/x'), [{ a: 1 }]);
  installStubs(async () => ({ ok: true, status: 204, text: async () => '' }));
  assert.equal(await request('/x'), null);
});

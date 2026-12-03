// Live check of the Supabase security rules. Needs a deployed schema.sql.
//   SUPABASE_URL=… SUPABASE_KEY=<publishable key> ADMIN_EMAIL=… ADMIN_PASSWORD=… node supabase/rls-check.mjs
// Leaves one test row in `events` (admins cannot delete events). To clear it, run in the SQL editor:
//   delete from events where visitor_id = '00000000-0000-0000-0000-000000000000';
const { SUPABASE_URL, SUPABASE_KEY, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!SUPABASE_URL || !SUPABASE_KEY || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('Set SUPABASE_URL, SUPABASE_KEY, ADMIN_EMAIL and ADMIN_PASSWORD.');
  process.exit(2);
}

const NAME = '__rls_check__';
const TEST_VISITOR = '00000000-0000-0000-0000-000000000000';
let failures = 0;

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${SUPABASE_URL}${path}`, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json', Prefer: 'return=minimal' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  return { status: res.status, json };
}

function check(label, ok) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failures++;
}
const created = (r) => r.status === 201;
const rejected = (r) => r.status >= 400;
const noRows = (r) => r.status >= 400 || (Array.isArray(r.json) && r.json.length === 0);

// ---- anon: inserts ----
check('anon can insert a valid rsvp', created(await call('POST', '/rest/v1/rsvps', { body: { name: NAME, attending: true, guests: 2 } })));
const bad = {
  'empty name': { name: '', attending: true, guests: 1 },
  'whitespace-only name': { name: '   ', attending: true, guests: 1 },
  'name with surrounding spaces': { name: ` ${NAME} `, attending: true, guests: 1 },
  '81-char name': { name: 'x'.repeat(81), attending: true, guests: 1 },
  'attending with 0 guests': { name: NAME, attending: true, guests: 0 },
  'attending with 11 guests': { name: NAME, attending: true, guests: 11 },
  'declined with 3 guests': { name: NAME, attending: false, guests: 3 },
  'forged created_at': { name: NAME, attending: true, guests: 1, created_at: '2000-01-01T00:00:00Z' },
};
for (const [label, body] of Object.entries(bad)) {
  check(`anon cannot insert rsvp: ${label}`, rejected(await call('POST', '/rest/v1/rsvps', { body })));
}
check('anon can insert a visit event', created(await call('POST', '/rest/v1/events', { body: { visitor_id: TEST_VISITOR, type: 'visit' } })));
check('anon cannot insert an unknown event type', rejected(await call('POST', '/rest/v1/events', { body: { visitor_id: TEST_VISITOR, type: 'hack' } })));

// ---- anon: no reads, no deletes ----
check('anon cannot read rsvps', noRows(await call('GET', '/rest/v1/rsvps?select=*')));
check('anon cannot read events', noRows(await call('GET', '/rest/v1/events?select=*')));
check('anon cannot read event_summary', noRows(await call('GET', '/rest/v1/event_summary?select=*')));
await call('DELETE', `/rest/v1/rsvps?name=eq.${NAME}`);

// ---- admin ----
const login = await call('POST', '/auth/v1/token?grant_type=password', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
const token = login.json?.access_token;
check('admin can sign in', Boolean(token));
if (token) {
  const rows = await call('GET', `/rest/v1/rsvps?name=eq.${NAME}&select=id`, { token });
  check('admin can read rsvps (and the anon delete did not remove the row)', rows.status === 200 && rows.json.length >= 1);
  const summary = await call('GET', '/rest/v1/event_summary?select=*', { token });
  check('admin can read event_summary with a visit row', summary.status === 200 && summary.json.some((r) => r.type === 'visit'));
  const del = await call('DELETE', `/rest/v1/rsvps?name=eq.${NAME}`, { token });
  check('admin can delete test rsvps', del.status < 300);
  const left = await call('GET', `/rest/v1/rsvps?name=eq.${NAME}&select=id`, { token });
  check('test rsvps are gone', left.status === 200 && left.json.length === 0);
}

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exit(failures ? 1 : 0);

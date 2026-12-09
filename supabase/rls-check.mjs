// Live check of the Supabase security rules. Needs a deployed schema.sql.
//   SUPABASE_URL=… SUPABASE_KEY=<publishable key> ADMIN_EMAIL=… ADMIN_PASSWORD=… node supabase/rls-check.mjs
// Leaves one test row in `events` and a few in `rsvp_log` (both are append-only for the admin). To clear them:
//   delete from events where visitor_id = '00000000-0000-0000-0000-000000000000';
//   delete from rsvp_log where old_row ->> 'name' like '__rls_check__%';
const { SUPABASE_URL, SUPABASE_KEY, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!SUPABASE_URL || !SUPABASE_KEY || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('Set SUPABASE_URL, SUPABASE_KEY, ADMIN_EMAIL and ADMIN_PASSWORD.');
  process.exit(2);
}

const NAME = '__rls_check__';
const TEST_VISITOR = '00000000-0000-0000-0000-000000000000';
let failures = 0;

async function call(method, path, { token, body, returning = false } = {}) {
  const res = await fetch(`${SUPABASE_URL}${path}`, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json', Prefer: returning ? 'return=representation' : 'return=minimal' } : {}),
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
  'children (admin-only column)': { name: NAME, attending: true, guests: 1, children: 2 },
  'people names (admin-only column)': { name: NAME, attending: true, guests: 1, adult_names: ['Ana'] },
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
check('anon cannot read rsvp_log', noRows(await call('GET', '/rest/v1/rsvp_log?select=*')));
await call('DELETE', `/rest/v1/rsvps?name=eq.${NAME}`);
await call('PATCH', `/rest/v1/rsvps?name=eq.${NAME}`, { body: { guests: 9 } });

// ---- admin ----
const login = await call('POST', '/auth/v1/token?grant_type=password', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
const token = login.json?.access_token;
check('admin can sign in', Boolean(token));
if (token) {
  const rows = await call('GET', `/rest/v1/rsvps?name=eq.${NAME}&select=id`, { token });
  check('admin can read rsvps (and the anon delete did not remove the row)', rows.status === 200 && rows.json.length >= 1);
  const summary = await call('GET', '/rest/v1/event_summary?select=*', { token });
  check('admin can read event_summary with a visit row', summary.status === 200 && summary.json.some((r) => r.type === 'visit'));
  const [target] = rows.json ?? [];
  const before = await call('GET', `/rest/v1/rsvps?id=eq.${target?.id}&select=created_at,guests,children`, { token });
  check('the anon PATCH did not change the row', before.json?.[0]?.guests === 2);
  const edit = await call('PATCH', `/rest/v1/rsvps?id=eq.${target?.id}`, { token, returning: true, body: { name: `${NAME}edited`, guests: 3, children: 2 } });
  check('admin can edit name, guests and children', edit.status === 200 && edit.json?.[0]?.children === 2 && edit.json?.[0]?.guests === 3);
  check('an edit keeps the original created_at', edit.json?.[0]?.created_at === before.json?.[0]?.created_at);
  check('admin cannot change created_at', rejected(await call('PATCH', `/rest/v1/rsvps?id=eq.${target?.id}`, { token, body: { created_at: '2000-01-01T00:00:00Z' } })));
  check('admin cannot change the answer', rejected(await call('PATCH', `/rest/v1/rsvps?id=eq.${target?.id}`, { token, body: { attending: false } })));
  check('admin cannot set 11 children', rejected(await call('PATCH', `/rest/v1/rsvps?id=eq.${target?.id}`, { token, body: { children: 11 } })));
  const patchNames = (body) => call('PATCH', `/rest/v1/rsvps?id=eq.${target?.id}`, { token, returning: true, body });
  const named = await patchNames({ adult_names: ['Ana', 'Luis'], child_names: ['Leo'] });
  check('admin can save the names of the people', named.status === 200 && named.json?.[0]?.adult_names?.length === 2 && named.json?.[0]?.child_names?.[0] === 'Leo');
  check('admin cannot save more names than guests', rejected(await call('PATCH', `/rest/v1/rsvps?id=eq.${target?.id}`, { token, body: { adult_names: ['a', 'b', 'c', 'd'] } })));
  check('admin cannot save a blank name', rejected(await call('PATCH', `/rest/v1/rsvps?id=eq.${target?.id}`, { token, body: { adult_names: ['Ana', ' '] } })));
  check('lowering guests below the saved names is rejected unless the names shrink too',
    rejected(await call('PATCH', `/rest/v1/rsvps?id=eq.${target?.id}`, { token, body: { guests: 1 } }))
    && (await call('PATCH', `/rest/v1/rsvps?id=eq.${target?.id}`, { token, returning: true, body: { guests: 3, adult_names: ['Ana', 'Luis'] } })).status === 200);
  const logged = await call('GET', `/rest/v1/rsvp_log?rsvp_id=eq.${target?.id}&action=eq.edit&select=old_row,new_row`, { token });
  check('the edit is in rsvp_log with before and after', logged.status === 200 && logged.json.some((e) => e.old_row.guests === 2 && e.new_row.guests === 3));
  check('admin cannot write rsvp_log directly', rejected(await call('POST', '/rest/v1/rsvp_log', { token, body: { action: 'edit', rsvp_id: target?.id, old_row: {} } })));
  await call('DELETE', `/rest/v1/rsvp_log?rsvp_id=eq.${target?.id}`, { token });
  const kept = await call('GET', `/rest/v1/rsvp_log?rsvp_id=eq.${target?.id}&select=id`, { token });
  check('admin cannot delete rsvp_log entries', kept.status === 200 && kept.json.length >= 1);
  await call('PATCH', `/rest/v1/rsvps?id=eq.${target?.id}`, { token, body: { name: NAME } });
  const del = await call('DELETE', `/rest/v1/rsvps?name=eq.${NAME}`, { token });
  check('admin can delete test rsvps', del.status < 300);
  const left = await call('GET', `/rest/v1/rsvps?name=eq.${NAME}&select=id`, { token });
  check('test rsvps are gone', left.status === 200 && left.json.length === 0);
  const deleted = await call('GET', `/rest/v1/rsvp_log?rsvp_id=eq.${target?.id}&action=eq.delete&select=old_row`, { token });
  check('the deletion is in rsvp_log with a snapshot', deleted.status === 200 && deleted.json[0]?.old_row?.children === 2);
}

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exit(failures ? 1 : 0);

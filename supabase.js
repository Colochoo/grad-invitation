// Shared Supabase client for the invitation, /confirmar and /admin.
// Plain fetch against Supabase's REST/Auth endpoints: no dependency, no build step.
// The publishable key is meant to be public — Row Level Security (supabase/schema.sql) is the protection.
export const SUPABASE_URL = 'https://stvlbqrddumkqqtmbdbg.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_atkqmYowetY3fOCz8aMa7A_n5fsIpYQ';

export const EVENT_TYPES = Object.freeze([
  'visit', 'open_envelope', 'reach_end', 'music_toggle', 'click_confirmar', 'view_confirmar',
  'footer_like',
  'footer_sound_toggle', 'time_spent',
]);

/* Calls Supabase. Resolves the parsed JSON (null when empty); rejects with an Error carrying `.status`. */
export async function request(path, { method = 'GET', body, token, keepalive = false, prefer } = {}) {
  const headers = { apikey: SUPABASE_KEY };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${SUPABASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    keepalive,
  });
  const text = await res.text();
  if (!res.ok) {
    const error = new Error(`Supabase ${method} ${path} failed (${res.status})`);
    error.status = res.status;
    throw error;
  }
  return text ? JSON.parse(text) : null;
}

export async function insertRow(table, row, { keepalive = false } = {}) {
  await request(`/rest/v1/${table}`, { method: 'POST', body: row, keepalive, prefer: 'return=minimal' });
}

const NO_TRACK = 'no-track';
const VISITOR_ID = 'visitor-id';

/* The owner's browser stops counting as a visitor (set after logging into /admin). */
export function disableTracking() {
  try { localStorage.setItem(NO_TRACK, '1'); } catch { /* storage unavailable */ }
}

/* Fire-and-forget interaction event. Never throws and never rejects: stats must not break the invitation. */
export function track(type, durationMs = 0) {
  try {
    if (!EVENT_TYPES.includes(type)) return;
    if (type === 'time_spent') {
      if (!Number.isInteger(durationMs) || durationMs <= 0 || durationMs > 2147483647) return;
    } else if (durationMs !== 0) return;
    if (localStorage.getItem(NO_TRACK) === '1') return;
    let visitorId = localStorage.getItem(VISITOR_ID);
    if (!visitorId) {
      visitorId = crypto.randomUUID();
      localStorage.setItem(VISITOR_ID, visitorId);
    }
    const row = { visitor_id: visitorId, type };
    if (type === 'time_spent') row.duration_ms = durationMs;
    insertRow('events', row, { keepalive: true }).catch(() => {});
  } catch { /* storage or crypto unavailable: skip silently */ }
}

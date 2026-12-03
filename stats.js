// Pure helpers that turn Supabase rows into the numbers shown on /admin.
import { EVENT_TYPES } from './supabase.js';

export function summarizeRsvps(rows) {
  let parties = 0, headcount = 0, declined = 0;
  for (const row of rows) {
    if (row.attending) { parties++; headcount += row.guests; } else declined++;
  }
  return { parties, headcount, declined };
}

/* One row per event type, in a fixed order, zero-filled; counts arrive from the API as numbers or strings. */
export function funnelRows(summary) {
  return EVENT_TYPES.map((type) => {
    const found = summary.find((row) => row.type === type);
    return { type, visitors: Number(found?.visitors ?? 0), total: Number(found?.total ?? 0) };
  });
}

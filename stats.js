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
  return EVENT_TYPES.filter(type => type !== 'time_spent').map((type) => {
    const found = summary.find((row) => row.type === type);
    return { type, visitors: Number(found?.visitors ?? 0), total: Number(found?.total ?? 0) };
  });
}

/* Count only people with timing data, so historical visits do not dilute the average. */
export function averageVisitMinutes(summary) {
  const timing = summary.find(row => row.type === 'time_spent');
  const people = Number(timing?.visitors ?? 0);
  const milliseconds = Number(timing?.duration_ms ?? 0);
  if (!Number.isFinite(people) || !Number.isFinite(milliseconds) || people <= 0 || milliseconds <= 0) return null;
  return milliseconds / people / 60000;
}

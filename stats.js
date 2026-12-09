// Pure helpers that turn Supabase rows into the numbers shown on /admin.
import { EVENT_TYPES } from './supabase.js';

/* Children under 14 come on top of `guests`, so the expected headcount adds both. */
export function summarizeRsvps(rows) {
  let parties = 0, headcount = 0, children = 0, declined = 0;
  for (const row of rows) {
    if (!row.attending) { declined++; continue; }
    const kids = Number(row.children ?? 0) || 0;
    parties++;
    children += kids;
    headcount += Number(row.guests) + kids;
  }
  return { parties, headcount, children, declined };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* "Sí · 3 personas · 1 niño" — the short description of a response used in the log and the delete dialog. */
export function describeRsvp(row) {
  if (!row.attending) return 'No asistirá';
  const parts = ['Sí', plural(Number(row.guests), 'persona', 'personas')];
  const kids = Number(row.children ?? 0);
  if (kids > 0) parts.push(plural(kids, 'niño', 'niños'));
  return parts.join(' · ');
}

/* One admin log entry → what changed, in Spanish. Deletes describe the removed response. */
export function describeLogEntry(entry) {
  const before = entry.old_row ?? {};
  if (entry.action === 'delete') {
    return { action: 'delete', name: before.name, changes: [describeRsvp(before)] };
  }
  const after = entry.new_row ?? {};
  const changes = [];
  if (before.name !== after.name) changes.push(`Nombre «${before.name}» → «${after.name}»`);
  if (Number(before.guests) !== Number(after.guests)) changes.push(`Personas ${before.guests} → ${after.guests}`);
  const kidsBefore = Number(before.children ?? 0), kidsAfter = Number(after.children ?? 0);
  if (kidsBefore !== kidsAfter) changes.push(`Niños ${kidsBefore} → ${kidsAfter}`);
  const people = (row) => [...(row.adult_names ?? []), ...(row.child_names ?? [])];
  const was = people(before), now = people(after);
  const added = now.filter((n) => !was.includes(n)), removed = was.filter((n) => !now.includes(n));
  if (added.length || removed.length) {
    changes.push(`Nombres: ${[...added.map((n) => `+ ${n}`), ...removed.map((n) => `− ${n}`)].join(', ')}`);
  }
  return { action: 'edit', name: after.name, changes };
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

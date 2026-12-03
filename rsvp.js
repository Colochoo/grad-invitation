// Validates the /confirmar form and builds the `rsvps` row (mirrors the database constraints in supabase/schema.sql).
export const MAX_NAME = 80;
export const MAX_GUESTS = 10;

export function validateRsvp({ name, attending, guests }) {
  const cleanName = String(name ?? '').trim();
  if (!cleanName) return { ok: false, error: 'Escribe el nombre del invitado o de tu familia.' };
  if ([...cleanName].length > MAX_NAME) return { ok: false, error: `El nombre es muy largo (máximo ${MAX_NAME} letras).` };
  if (typeof attending !== 'boolean') return { ok: false, error: 'Elige si podrás asistir o no.' };
  if (!attending) return { ok: true, row: { name: cleanName, attending: false, guests: 0 } };

  const count = Number(guests);
  if (!Number.isInteger(count) || count < 1 || count > MAX_GUESTS) {
    return { ok: false, error: `Indica cuántas personas asistirán (de 1 a ${MAX_GUESTS}).` };
  }
  return { ok: true, row: { name: cleanName, attending: true, guests: count } };
}

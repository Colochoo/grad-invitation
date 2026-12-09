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

export const MAX_CHILDREN = 10;

/* Names of the people in a response, as typed in the admin's slots. Blank slots are dropped;
   the lists can never be longer than the counts (mirrors rsvps_people_names). */
function cleanNames(list) { return (list ?? []).map((n) => String(n ?? '').trim()).filter(Boolean); }

export function validatePeopleNames({ adults, children, guests, childrenCount }) {
  const adult_names = cleanNames(adults), child_names = cleanNames(children);
  if ([...adult_names, ...child_names].some((n) => [...n].length > MAX_NAME)) {
    return { ok: false, error: `Un nombre es muy largo (máximo ${MAX_NAME} letras).` };
  }
  if (adult_names.length > guests || child_names.length > childrenCount) {
    return { ok: false, error: 'Hay más nombres que personas en esta respuesta.' };
  }
  return { ok: true, row: { adult_names, child_names } };
}

/* Admin edit of an existing response (mirrors rsvps_guests_match / rsvps_children_match).
   Returns only the editable columns: the answer and the original date never change.
   If the new counts are lower than the saved names, the surplus names are dropped from the same
   update (the database would reject the edit otherwise): `adult_names` / `child_names` appear only then. */
export function validateRsvpEdit({ name, attending, guests, children, adultNames = [], childNames = [] }) {
  const base = validateRsvp({ name, attending, guests });
  if (!base.ok) return base;
  const row = { name: base.row.name, guests: base.row.guests, children: 0 };
  if (attending) {
    const kids = String(children ?? '').trim() === '' ? NaN : Number(children);
    if (!Number.isInteger(kids) || kids < 0 || kids > MAX_CHILDREN) {
      return { ok: false, error: `Indica cuántos niños menores de 14 asistirán (de 0 a ${MAX_CHILDREN}).` };
    }
    row.children = kids;
  }
  if (adultNames.length > row.guests) row.adult_names = adultNames.slice(0, row.guests);
  if (childNames.length > row.children) row.child_names = childNames.slice(0, row.children);
  return { ok: true, row };
}

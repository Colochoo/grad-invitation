// Pure helper for the owner's "Administradores" screen. Mirrors the admins_email_valid check in supabase/schema.sql.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* Trim and lower-case an email typed by the owner; the database stores admin emails exactly like this. */
export function normalizeAdminEmail(raw) {
  const email = String(raw ?? '').trim().toLowerCase();
  if (!email) return { ok: false, error: 'Escribe el correo de la persona.' };
  if (email.length > 254 || !EMAIL.test(email)) return { ok: false, error: 'Escribe un correo válido, por ejemplo nombre@correo.com.' };
  return { ok: true, email };
}

-- RSVP + visit stats schema for the graduation invitation.
-- Run once in the Supabase SQL editor (safe to re-run).
-- BEFORE running: replace ADMIN_EMAIL_HERE (one place, in is_admin below) with the
-- admin login email. Never commit the real email back into this file.
-- Existing installations: apply migrations/202612030002_visit_time_and_sound.sql for all analytics additions.

-- ---------- Tables ----------
create table if not exists public.rsvps (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name       text    not null check (name = btrim(name) and char_length(name) between 1 and 80),
  attending  boolean not null,
  guests     int     not null,
  constraint rsvps_guests_match check (
    (attending and guests between 1 and 10) or (not attending and guests = 0)
  )
);

create table if not exists public.events (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  visitor_id uuid not null,
  type       text not null check (type in (
    'visit', 'open_envelope', 'reach_end', 'music_toggle', 'click_confirmar', 'view_confirmar', 'footer_like',
    'footer_sound_toggle', 'time_spent'
  )),
  duration_ms integer not null default 0,
  constraint events_duration_check check (
    (type = 'time_spent' and duration_ms > 0) or (type <> 'time_spent' and duration_ms = 0)
  )
);

-- ---------- Admin check ----------
create or replace function public.is_admin() returns boolean
language sql stable as $$
  select coalesce((auth.jwt() ->> 'email') = 'ADMIN_EMAIL_HERE', false)
$$;

-- ---------- Stats view (aggregated server-side; PostgREST caps responses at 1000 rows) ----------
create or replace view public.event_summary with (security_invoker = true) as
  select type, count(*) as total, count(distinct visitor_id) as visitors, sum(duration_ms) as duration_ms
  from public.events
  group by type;

-- ---------- Privileges (Supabase grants broadly by default, so start from zero) ----------
alter table public.rsvps  enable row level security;
alter table public.events enable row level security;

revoke all on public.rsvps, public.events, public.event_summary from anon, authenticated;

grant insert (name, attending, guests) on public.rsvps  to anon;
grant insert (visitor_id, type, duration_ms) on public.events to anon;
grant select, delete on public.rsvps   to authenticated;
grant select on public.events, public.event_summary to authenticated;

-- ---------- Row Level Security policies ----------
drop policy if exists "guests can add an rsvp"   on public.rsvps;
drop policy if exists "visitors can add an event" on public.events;
drop policy if exists "admin reads rsvps"   on public.rsvps;
drop policy if exists "admin deletes rsvps" on public.rsvps;
drop policy if exists "admin reads events"  on public.events;

create policy "guests can add an rsvp"    on public.rsvps  for insert to anon with check (true);
create policy "visitors can add an event" on public.events for insert to anon with check (true);
create policy "admin reads rsvps"   on public.rsvps  for select to authenticated using (public.is_admin());
create policy "admin deletes rsvps" on public.rsvps  for delete to authenticated using (public.is_admin());
create policy "admin reads events"  on public.events for select to authenticated using (public.is_admin());

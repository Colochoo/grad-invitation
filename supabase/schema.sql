-- RSVP + visit stats schema for the graduation invitation.
-- Run once in the Supabase SQL editor (safe to re-run).
-- BEFORE running: replace ADMIN_EMAIL_HERE (one place, in is_admin below) with the
-- admin login email. Never commit the real email back into this file.
-- Existing installations: apply migrations/202612030002_visit_time_and_sound.sql for all analytics additions,
-- then migrations/202612080001_rsvp_children_and_log.sql for children, admin edits and the change log,
-- then migrations/202612080002_rsvp_people_names.sql for the names of the people in each response.

-- ---------- Tables ----------
create or replace function public.valid_people_names(names text[]) returns boolean
language sql immutable as $$
  select names is not null and coalesce(
    bool_and(n is not null and n = btrim(n) and char_length(n) between 1 and 80), true)
  from unnest(names) as n
$$;

create table if not exists public.rsvps (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name       text    not null check (name = btrim(name) and char_length(name) between 1 and 80),
  attending  boolean not null,
  guests     int     not null,
  children   int     not null default 0,   -- under 14, on top of guests; set by the admin only
  adult_names text[] not null default '{}',  -- names of the 14+ people, written by the admin (at most `guests`)
  child_names text[] not null default '{}',  -- names of the children, written by the admin (at most `children`)
  constraint rsvps_guests_match check (
    (attending and guests between 1 and 10) or (not attending and guests = 0)
  ),
  constraint rsvps_children_match check (
    (attending and children between 0 and 10) or (not attending and children = 0)
  ),
  constraint rsvps_people_names check (
    public.valid_people_names(adult_names) and public.valid_people_names(child_names)
    and coalesce(cardinality(adult_names), 0) <= guests
    and coalesce(cardinality(child_names), 0) <= children
  )
);

-- Append-only history of admin edits and deletions (written by the trigger below).
create table if not exists public.rsvp_log (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  action     text not null check (action in ('edit', 'delete')),
  rsvp_id    uuid not null,          -- no foreign key: delete entries must outlive the response
  actor      text,
  old_row    jsonb not null,
  new_row    jsonb,
  constraint rsvp_log_new_row check ((action = 'edit') = (new_row is not null))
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

-- ---------- Change log trigger ----------
create or replace function public.log_rsvp_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.rsvp_log (action, rsvp_id, actor, old_row, new_row)
  values (
    case tg_op when 'UPDATE' then 'edit' else 'delete' end,
    old.id,
    auth.jwt() ->> 'email',
    to_jsonb(old),
    case tg_op when 'UPDATE' then to_jsonb(new) end
  );
  return null;
end $$;
revoke all on function public.log_rsvp_change() from public, anon, authenticated;

drop trigger if exists rsvps_log_edit on public.rsvps;
drop trigger if exists rsvps_log_delete on public.rsvps;
create trigger rsvps_log_edit after update on public.rsvps
  for each row when (old.* is distinct from new.*) execute function public.log_rsvp_change();
create trigger rsvps_log_delete after delete on public.rsvps
  for each row execute function public.log_rsvp_change();

-- ---------- Stats view (aggregated server-side; PostgREST caps responses at 1000 rows) ----------
create or replace view public.event_summary with (security_invoker = true) as
  select type, count(*) as total, count(distinct visitor_id) as visitors, sum(duration_ms) as duration_ms
  from public.events
  group by type;

-- ---------- Privileges (Supabase grants broadly by default, so start from zero) ----------
alter table public.rsvps  enable row level security;
alter table public.events enable row level security;
alter table public.rsvp_log enable row level security;

revoke all on public.rsvps, public.events, public.event_summary, public.rsvp_log from anon, authenticated;

grant insert (name, attending, guests) on public.rsvps  to anon;
grant insert (visitor_id, type, duration_ms) on public.events to anon;
grant select, delete on public.rsvps   to authenticated;
grant update (name, guests, children, adult_names, child_names) on public.rsvps to authenticated;  -- created_at is never editable
grant select on public.rsvp_log to authenticated;
grant select on public.events, public.event_summary to authenticated;

-- ---------- Row Level Security policies ----------
drop policy if exists "guests can add an rsvp"   on public.rsvps;
drop policy if exists "visitors can add an event" on public.events;
drop policy if exists "admin reads rsvps"   on public.rsvps;
drop policy if exists "admin deletes rsvps" on public.rsvps;
drop policy if exists "admin updates rsvps" on public.rsvps;
drop policy if exists "admin reads rsvp log" on public.rsvp_log;
drop policy if exists "admin reads events"  on public.events;

create policy "guests can add an rsvp"    on public.rsvps  for insert to anon with check (true);
create policy "visitors can add an event" on public.events for insert to anon with check (true);
create policy "admin reads rsvps"   on public.rsvps  for select to authenticated using (public.is_admin());
create policy "admin deletes rsvps" on public.rsvps  for delete to authenticated using (public.is_admin());
create policy "admin updates rsvps" on public.rsvps  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin reads rsvp log" on public.rsvp_log for select to authenticated using (public.is_admin());
create policy "admin reads events"  on public.events for select to authenticated using (public.is_admin());

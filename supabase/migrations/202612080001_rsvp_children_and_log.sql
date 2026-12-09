-- Apply in the existing project's Supabase SQL editor BEFORE deploying the updated /admin page.
-- Adds: rsvps.children (admin-only count of children under 14, on top of `guests`),
--       admin edits of name/guests/children (created_at can never change),
--       an append-only rsvp_log that records every edit and deletion.
begin;

-- ---------- Children under 14 (admin-only; guests cannot set it: anon insert grant is unchanged) ----------
alter table public.rsvps add column if not exists children int not null default 0;
alter table public.rsvps drop constraint if exists rsvps_children_match;
alter table public.rsvps add constraint rsvps_children_match check (
  (attending and children between 0 and 10) or (not attending and children = 0)
);

-- ---------- Admin edits: only these columns, so created_at / id / attending stay untouched ----------
grant update (name, guests, children) on public.rsvps to authenticated;
drop policy if exists "admin updates rsvps" on public.rsvps;
create policy "admin updates rsvps" on public.rsvps for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- Change log (written only by the trigger below; read-only for the admin) ----------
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
alter table public.rsvp_log enable row level security;
revoke all on public.rsvp_log from anon, authenticated;
grant select on public.rsvp_log to authenticated;
drop policy if exists "admin reads rsvp log" on public.rsvp_log;
create policy "admin reads rsvp log" on public.rsvp_log for select to authenticated using (public.is_admin());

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

notify pgrst, 'reload schema';

commit;

-- Apply in the Supabase SQL editor BEFORE deploying the updated /admin page (after the 202612080* migrations).
-- BEFORE running: replace OWNER_EMAIL_HERE (one place, below) with the login email of the owner,
-- i.e. the account that used to be hard-coded in is_admin(). Never commit the real email back into this file;
-- an unreplaced placeholder is rejected by the email check, so the whole migration rolls back.
-- Adds: public.admins (who may use /admin), a single owner who adds and removes admins from the panel,
--       and is_admin() / is_owner() reading that table instead of one hard-coded email.
-- The people you add still need an account (Supabase > Authentication > Users); this only grants them access.
begin;

create table if not exists public.admins (
  email      text primary key
             constraint admins_email_valid check (
               email = lower(btrim(email)) and char_length(email) <= 254 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  is_owner   boolean not null default false,
  added_by   text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);
create unique index if not exists admins_single_owner on public.admins ((true)) where is_owner;

insert into public.admins (email, is_owner) values ('cesar@colochoo.com', true)
  on conflict (email) do update set is_owner = true;

-- security definer: the table is owner-only to read, but every admin must be able to ask "am I an admin?"
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where email = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where is_owner and email = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;
revoke all on function public.is_admin(), public.is_owner() from public, anon;
grant execute on function public.is_admin(), public.is_owner() to authenticated;

alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
grant select, delete on public.admins to authenticated;
grant insert (email) on public.admins to authenticated;  -- is_owner can never be set from the panel

drop policy if exists "owner reads admins" on public.admins;
drop policy if exists "owner adds admins" on public.admins;
drop policy if exists "owner removes admins" on public.admins;
create policy "owner reads admins"   on public.admins for select to authenticated using (public.is_owner());
create policy "owner adds admins"    on public.admins for insert to authenticated with check (public.is_owner());
create policy "owner removes admins" on public.admins for delete to authenticated using (public.is_owner() and not is_owner);

notify pgrst, 'reload schema';

commit;

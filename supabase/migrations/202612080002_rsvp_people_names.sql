-- Apply in the Supabase SQL editor AFTER 202612080001_rsvp_children_and_log.sql and BEFORE deploying the updated /admin.
-- Adds: the names of the people in each response (admin-only), one list for the 14+ and one for the children.
-- Edits go through the existing log trigger, so name changes are recorded in rsvp_log too.
begin;

create or replace function public.valid_people_names(names text[]) returns boolean
language sql immutable as $$
  select names is not null and coalesce(
    bool_and(n is not null and n = btrim(n) and char_length(n) between 1 and 80), true)
  from unnest(names) as n
$$;

alter table public.rsvps add column if not exists adult_names text[] not null default '{}';
alter table public.rsvps add column if not exists child_names text[] not null default '{}';
alter table public.rsvps drop constraint if exists rsvps_people_names;
alter table public.rsvps add constraint rsvps_people_names check (
  public.valid_people_names(adult_names) and public.valid_people_names(child_names)
  and coalesce(cardinality(adult_names), 0) <= guests
  and coalesce(cardinality(child_names), 0) <= children
);

-- Admin edits: created_at / id / attending stay uneditable. Guests' insert grant is unchanged.
grant update (name, guests, children, adult_names, child_names) on public.rsvps to authenticated;

notify pgrst, 'reload schema';

commit;

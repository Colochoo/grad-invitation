-- Apply in the existing project's Supabase SQL editor before publishing the updated invitation.
-- This also enables footer likes if migration 202612030001 has not been applied.
begin;

alter table public.events add column if not exists duration_ms integer not null default 0;
alter table public.events drop constraint if exists events_type_check;
alter table public.events add constraint events_type_check check (type in (
  'visit', 'open_envelope', 'reach_end', 'music_toggle', 'click_confirmar', 'view_confirmar', 'footer_like',
  'footer_sound_toggle', 'time_spent'
));
alter table public.events drop constraint if exists events_duration_check;
alter table public.events add constraint events_duration_check check (
  (type = 'time_spent' and duration_ms > 0) or (type <> 'time_spent' and duration_ms = 0)
);

-- Append the duration column to preserve the existing view's names, types, grants, and RLS behavior.
create or replace view public.event_summary with (security_invoker = true) as
  select type, count(*) as total, count(distinct visitor_id) as visitors, sum(duration_ms) as duration_ms
  from public.events
  group by type;

grant insert (duration_ms) on public.events to anon;
notify pgrst, 'reload schema';

commit;

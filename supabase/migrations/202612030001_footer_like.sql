-- Run in the existing project's Supabase SQL editor before publishing the updated invitation.
-- Extends the event allowlist; preserves existing events, grants, policies, and summary view.
begin;

alter table public.events drop constraint if exists events_type_check;
alter table public.events add constraint events_type_check check (type in (
  'visit', 'open_envelope', 'reach_end', 'music_toggle', 'click_confirmar', 'view_confirmar', 'footer_like'
));

commit;

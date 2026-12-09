-- One-time analytics reset before sharing the invitation.
-- Run manually in this project's Supabase SQL editor; this is not a migration.
-- Removes all recorded visits, interactions, and accumulated visit time.
-- Preserves RSVP responses, accounts, schema, and access policies.
-- New visitor activity continues to be recorded normally after the reset.

begin;

delete from public.events;

-- The summary view derives its counters directly from events; no separate reset is needed.
select count(*) as remaining_analytics_events from public.events;

commit;

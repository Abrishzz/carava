-- 0011_profile_preferences.sql
-- Persist account preferences (currently the settings/privacy switches).

alter table public.profiles
  add column preferences jsonb not null default '{}'::jsonb;

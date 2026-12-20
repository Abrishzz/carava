-- 0007_service_legacy_ids.sql
-- Keeps seeded marketplace service URLs stable while the catalog moves to
-- Supabase.

alter table public.services add column legacy_demo_id text unique;

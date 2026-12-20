-- 0006_worker_availability_days.sql
-- Structured weekly availability for the worker profile workspace.

alter table public.workers
  add column availability_days text[] not null default '{}';

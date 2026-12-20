-- 0005_jobs_ownership_and_worker_loop.sql
-- Job ownership for customer-posted roles, legacy demo ids for seeded
-- catalog rows, worker-only applications, and applicant counters.

alter table public.jobs add column owner_id uuid references public.profiles (id) on delete set null;
update public.jobs set owner_id = business_id where owner_id is null;
alter table public.jobs add column legacy_demo_id text unique;

-- Jobs: readable when approved, owned, or admin-visible.
drop policy jobs_public_read on public.jobs;
create policy jobs_public_read on public.jobs
  for select to anon, authenticated
  using (moderation_status = 'approved' or owner_id = auth.uid() or business_id = auth.uid() or public.is_admin());

drop policy jobs_business_insert on public.jobs;
create policy jobs_owner_insert on public.jobs
  for insert to authenticated
  with check (owner_id = auth.uid() and moderation_status = 'pending');

drop policy jobs_business_update on public.jobs;
create policy jobs_owner_update on public.jobs
  for update to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());

-- Applications: workers apply, job owners and admins manage stages.
drop policy applications_select_involved on public.applications;
create policy applications_select_involved on public.applications
  for select to authenticated
  using (worker_id = auth.uid()
    or exists (select 1 from public.jobs j where j.id = job_id and (j.owner_id = auth.uid() or j.business_id = auth.uid()))
    or public.is_admin());

drop policy applications_worker_insert on public.applications;
create policy applications_worker_insert on public.applications
  for insert to authenticated
  with check (
    worker_id = auth.uid()
    and stage = 'submitted'
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'worker')
    and exists (select 1 from public.jobs j where j.id = job_id and j.moderation_status = 'approved')
  );

drop policy applications_employer_update on public.applications;
create policy applications_employer_update on public.applications
  for update to authenticated
  using (exists (select 1 from public.jobs j where j.id = job_id and (j.owner_id = auth.uid() or j.business_id = auth.uid())) or public.is_admin())
  with check (exists (select 1 from public.jobs j where j.id = job_id and (j.owner_id = auth.uid() or j.business_id = auth.uid())) or public.is_admin());

create or replace function public.sync_job_applicants_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target uuid := coalesce(new.job_id, old.job_id);
begin
  update public.jobs
  set applicants_count = (select count(*) from public.applications where job_id = target)
  where id = target;
  return null;
end;
$$;

create trigger applications_sync_count
  after insert or delete on public.applications
  for each row execute function public.sync_job_applicants_count();

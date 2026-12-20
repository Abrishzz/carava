-- 0018_business_team_and_assignments.sql
-- Team roles, team roster, and worker assignments for business workspaces.

create type public.team_status as enum ('invited', 'active', 'removed');

create table public.business_team_roles (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '',
  created_at timestamptz not null default now(),
  unique (business_id, name)
);

create table public.business_team_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  phone text,
  role_id uuid references public.business_team_roles (id) on delete set null,
  member_id uuid references public.profiles (id) on delete set null,
  status public.team_status not null default 'invited',
  created_at timestamptz not null default now()
);

create table public.worker_assignments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.profiles (id) on delete cascade,
  worker_id uuid references public.profiles (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete set null,
  title text not null default '',
  status text not null default 'Active' check (status in ('Active', 'Completed', 'Cancelled')),
  created_at timestamptz not null default now()
);

alter table public.business_team_roles enable row level security;
alter table public.business_team_members enable row level security;
alter table public.worker_assignments enable row level security;

create policy team_roles_owner_all on public.business_team_roles
  for all to authenticated using (business_id = auth.uid() or public.is_admin())
  with check (business_id = auth.uid() or public.is_admin());

create policy team_members_select_involved on public.business_team_members
  for select to authenticated using (business_id = auth.uid() or member_id = auth.uid() or public.is_admin());
create policy team_members_owner_write on public.business_team_members
  for insert to authenticated with check (business_id = auth.uid());
create policy team_members_owner_update on public.business_team_members
  for update to authenticated using (business_id = auth.uid() or public.is_admin())
  with check (business_id = auth.uid() or public.is_admin());
create policy team_members_owner_delete on public.business_team_members
  for delete to authenticated using (business_id = auth.uid());

create policy assignments_select_involved on public.worker_assignments
  for select to authenticated using (business_id = auth.uid() or worker_id = auth.uid() or public.is_admin());
create policy assignments_business_insert on public.worker_assignments
  for insert to authenticated with check (business_id = auth.uid());
create policy assignments_business_update on public.worker_assignments
  for update to authenticated using (business_id = auth.uid() or public.is_admin())
  with check (business_id = auth.uid() or public.is_admin());
create policy assignments_business_delete on public.worker_assignments
  for delete to authenticated using (business_id = auth.uid());

grant select, insert, update, delete on public.business_team_roles, public.business_team_members, public.worker_assignments to authenticated;

-- 0010_support_and_reports.sql
-- Public contact messages and profile reports, reviewable by admins.

create type public.support_status as enum ('pending', 'in_review', 'resolved');

create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  name text not null default '' check (char_length(name) <= 120),
  email text not null default '' check (char_length(email) <= 200),
  subject text not null default 'Contact' check (char_length(subject) <= 200),
  body text not null check (char_length(body) between 1 and 4000),
  status public.support_status not null default 'pending',
  handled_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table public.profile_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  reported_profile_id uuid references public.profiles (id) on delete set null,
  reported_name text not null default '' check (char_length(reported_name) <= 200),
  reason text not null check (char_length(reason) between 1 and 1000),
  status public.support_status not null default 'pending',
  handled_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

alter table public.support_requests enable row level security;
alter table public.profile_reports enable row level security;

create policy support_requests_insert_public on public.support_requests
  for insert to anon, authenticated
  with check (status = 'pending' and handled_by is null and resolved_at is null);
create policy support_requests_admin_read on public.support_requests
  for select to authenticated using (public.is_admin());
create policy support_requests_admin_update on public.support_requests
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy profile_reports_insert_public on public.profile_reports
  for insert to anon, authenticated
  with check (status = 'pending' and handled_by is null and resolved_at is null);
create policy profile_reports_admin_read on public.profile_reports
  for select to authenticated using (public.is_admin());
create policy profile_reports_admin_update on public.profile_reports
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

grant insert on public.support_requests, public.profile_reports to anon, authenticated;
grant select, update on public.support_requests, public.profile_reports to authenticated;

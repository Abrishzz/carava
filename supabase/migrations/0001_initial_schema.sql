-- 0001_initial_schema.sql
-- Core identity, marketplace, booking, messaging, review, payment, and audit
-- tables for the Supabase backend, with row level security.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('customer', 'worker', 'business', 'admin');
create type public.account_status as enum ('active', 'pending', 'suspended');
create type public.verification_status as enum ('pending', 'verified', 'rejected', 'suspended');
create type public.booking_status as enum ('requested', 'confirmed', 'in_progress', 'completion_submitted', 'completed', 'cancelled', 'reschedule_requested');
create type public.application_stage as enum ('submitted', 'review', 'shortlisted', 'interview', 'selected', 'declined');
create type public.moderation_status as enum ('pending', 'approved', 'rejected');
create type public.review_status as enum ('published', 'flagged', 'removed');
create type public.dispute_status as enum ('open', 'in_review', 'resolved');
create type public.payment_status as enum ('pending', 'completed', 'refunded');
create type public.invitation_status as enum ('pending', 'accepted', 'declined', 'withdrawn');

-- ---------------------------------------------------------------------------
-- Shared helper functions
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Identity
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  phone text unique,
  full_name text not null default '',
  role public.user_role not null default 'customer',
  status public.account_status not null default 'active',
  neighborhood text,
  locale text not null default 'am' check (locale in ('am', 'om', 'en')),
  avatar_path text,
  headline text,
  about text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Every Supabase auth user gets a profile. The role is taken from signup
-- metadata but can never become admin through metadata.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  requested_role public.user_role := 'customer';
begin
  if metadata ->> 'account_type' in ('worker', 'business') then
    requested_role := (metadata ->> 'account_type')::public.user_role;
  end if;

  insert into public.profiles (id, phone, full_name, role)
  values (
    new.id,
    nullif(coalesce(metadata ->> 'phone', new.phone), ''),
    coalesce(metadata ->> 'full_name', ''),
    requested_role
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users may edit their own profile, but never their role, status, or phone.
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.is_admin() then
    new.role := old.role;
    new.status := old.status;
    new.phone := old.phone;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Public marketplace profiles
-- ---------------------------------------------------------------------------
create table public.workers (
  id uuid primary key references public.profiles (id) on delete cascade,
  display_name text not null default '',
  headline text not null default '',
  category text,
  location text,
  hourly_rate_minor integer not null default 0 check (hourly_rate_minor >= 0),
  experience_years integer not null default 0 check (experience_years >= 0),
  verified boolean not null default false,
  available boolean not null default true,
  languages text[] not null default '{}',
  skills text[] not null default '{}',
  about text not null default '',
  initials text not null default '',
  rating numeric(3, 2) not null default 0 check (rating between 0 and 5),
  review_count integer not null default 0,
  joined_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key references public.profiles (id) on delete cascade,
  name text not null default '',
  industry text,
  neighborhood text,
  verified boolean not null default false,
  description text not null default '',
  website text,
  created_at timestamptz not null default now()
);

create table public.categories (
  id text primary key,
  name text not null,
  description text not null default '',
  icon text,
  parent_id text references public.categories (id) on delete cascade,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  category text not null,
  description text not null default '',
  price_minor integer not null default 0 check (price_minor >= 0),
  unit text not null default 'hour',
  rating numeric(3, 2) not null default 0 check (rating between 0 and 5),
  location text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.worker_portfolio (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  category text,
  neighborhood text,
  summary text not null default '',
  file_path text,
  created_at timestamptz not null default now()
);

create table public.worker_credentials (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  issuer text,
  year text,
  status public.verification_status not null default 'pending',
  file_path text,
  created_at timestamptz not null default now()
);

create table public.verification_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('worker', 'business')),
  status public.verification_status not null default 'pending',
  documents text[] not null default '{}',
  note text,
  reviewed_by uuid references public.profiles (id) on delete set null,
  review_reason text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Jobs and applications
-- ---------------------------------------------------------------------------
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.profiles (id) on delete set null,
  title text not null,
  company text not null default '',
  category text not null,
  location text,
  employment_type text,
  salary_text text,
  description text not null default '',
  moderation_status public.moderation_status not null default 'pending',
  moderation_reason text,
  approved_at timestamptz,
  approved_by uuid references public.profiles (id) on delete set null,
  applicants_count integer not null default 0,
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger jobs_set_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

create or replace function public.protect_job_moderation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.is_admin() then
    new.moderation_status := old.moderation_status;
    new.moderation_reason := old.moderation_reason;
    new.approved_at := old.approved_at;
    new.approved_by := old.approved_by;
    new.verified := old.verified;
  end if;
  return new;
end;
$$;

create trigger jobs_protect_moderation
  before update on public.jobs
  for each row execute function public.protect_job_moderation();

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  worker_id uuid not null references public.profiles (id) on delete cascade,
  employer text not null default '',
  stage public.application_stage not null default 'submitted',
  cover_note text,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_id, worker_id)
);

create trigger applications_set_updated_at
  before update on public.applications
  for each row execute function public.set_updated_at();

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.profiles (id) on delete cascade,
  business_id uuid references public.profiles (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete set null,
  title text not null,
  message text not null default '',
  status public.invitation_status not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id) on delete restrict,
  worker_id uuid references public.profiles (id) on delete set null,
  service_id uuid references public.services (id) on delete set null,
  service_title text not null default '',
  details text,
  scheduled_date date,
  schedule text,
  completion_evidence text,
  status public.booking_status not null default 'requested',
  amount_minor integer not null default 0 check (amount_minor >= 0),
  currency char(3) not null default 'ETB',
  cancelled_by uuid references public.profiles (id) on delete set null,
  cancellation_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

create table public.booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  from_status public.booking_status,
  to_status public.booking_status not null,
  note text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Messaging, notifications, reviews, disputes
-- ---------------------------------------------------------------------------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  subject text not null default '',
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null default '',
  kind text not null default 'info',
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings (id) on delete set null,
  author_id uuid not null references public.profiles (id) on delete cascade,
  worker_id uuid not null references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  body text not null default '',
  status public.review_status not null default 'published',
  created_at timestamptz not null default now()
);

create or replace function public.recalculate_worker_rating()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target uuid := coalesce(new.worker_id, old.worker_id);
begin
  update public.workers w
  set rating = coalesce(stats.avg_rating, 0),
      review_count = coalesce(stats.review_count, 0)
  from (
    select round(avg(rating)::numeric, 2) as avg_rating, count(*) as review_count
    from public.reviews
    where worker_id = target and status = 'published'
  ) stats
  where w.id = target;
  return null;
end;
$$;

create trigger reviews_recalculate_rating
  after insert or update or delete on public.reviews
  for each row execute function public.recalculate_worker_rating();

create table public.disputes (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings (id) on delete set null,
  opened_by uuid not null references public.profiles (id) on delete cascade,
  subject text not null,
  details text,
  status public.dispute_status not null default 'open',
  resolution text,
  resolved_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Money (mock ledger) and audit
-- ---------------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings (id) on delete set null,
  payer_id uuid references public.profiles (id) on delete set null,
  payee_id uuid references public.profiles (id) on delete set null,
  amount_minor integer not null check (amount_minor >= 0),
  currency char(3) not null default 'ETB',
  status public.payment_status not null default 'pending',
  provider text not null default 'mock',
  provider_reference text,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.saved_workers (
  customer_id uuid not null references public.profiles (id) on delete cascade,
  worker_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, worker_id)
);

create table public.platform_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index profiles_role_idx on public.profiles (role);
create index workers_category_idx on public.workers (category);
create index workers_available_idx on public.workers (available);
create index services_provider_idx on public.services (provider_id);
create index jobs_business_idx on public.jobs (business_id);
create index jobs_moderation_idx on public.jobs (moderation_status);
create index applications_job_idx on public.applications (job_id);
create index applications_worker_idx on public.applications (worker_id);
create index invitations_worker_idx on public.invitations (worker_id);
create index bookings_customer_idx on public.bookings (customer_id);
create index bookings_worker_idx on public.bookings (worker_id);
create index bookings_status_idx on public.bookings (status);
create index booking_events_booking_idx on public.booking_events (booking_id);
create index messages_recipient_idx on public.messages (recipient_id, read);
create index notifications_user_idx on public.notifications (user_id, read);
create index reviews_worker_idx on public.reviews (worker_id);
create index disputes_booking_idx on public.disputes (booking_id);
create index payments_booking_idx on public.payments (booking_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- Role helpers (security definer avoids recursive RLS on profiles)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.current_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create trigger profiles_protect_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- ---------------------------------------------------------------------------
-- Booking state machine
-- ---------------------------------------------------------------------------
create or replace function public.transition_booking(
  p_booking_id uuid,
  p_next_status public.booking_status,
  p_note text default null
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  before_row public.bookings;
  after_row public.bookings;
  actor uuid := auth.uid();
  actor_role public.user_role;
  allowed boolean := false;
  counterpart uuid;
begin
  if actor is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;

  select * into before_row from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;
  if before_row.status = p_next_status then
    raise exception 'Booking is already %', p_next_status using errcode = '22023';
  end if;

  select role into actor_role from public.profiles where id = actor;

  if actor_role = 'admin' then
    allowed := true;
  elsif before_row.customer_id = actor then
    allowed := (before_row.status = 'requested' and p_next_status = 'cancelled')
      or (before_row.status = 'confirmed' and p_next_status in ('cancelled', 'reschedule_requested'))
      or (before_row.status = 'completion_submitted' and p_next_status = 'completed')
      or (before_row.status = 'reschedule_requested' and p_next_status = 'cancelled');
  elsif before_row.worker_id = actor then
    allowed := (before_row.status = 'requested' and p_next_status in ('confirmed', 'cancelled'))
      or (before_row.status = 'confirmed' and p_next_status in ('in_progress', 'reschedule_requested'))
      or (before_row.status = 'in_progress' and p_next_status = 'completion_submitted')
      or (before_row.status = 'reschedule_requested' and p_next_status in ('confirmed', 'cancelled'));
  end if;

  if not allowed then
    raise exception 'You cannot move this booking from % to %', before_row.status, p_next_status using errcode = '42501';
  end if;

  update public.bookings
  set status = p_next_status,
      cancellation_reason = case when p_next_status = 'cancelled' then coalesce(p_note, cancellation_reason) else cancellation_reason end,
      cancelled_by = case when p_next_status = 'cancelled' then actor else cancelled_by end
  where id = p_booking_id
  returning * into after_row;

  insert into public.booking_events (booking_id, actor_id, from_status, to_status, note)
  values (p_booking_id, actor, before_row.status, p_next_status, p_note);

  if actor_role = 'admin' then
    insert into public.notifications (user_id, title, body, kind)
    select participant, 'Booking update', 'Booking moved to ' || p_next_status, 'booking'
    from unnest(array[before_row.customer_id, before_row.worker_id]) participant
    where participant is not null and participant <> actor;
  else
    counterpart := case when before_row.customer_id = actor then before_row.worker_id else before_row.customer_id end;
    if counterpart is not null then
      insert into public.notifications (user_id, title, body, kind)
      values (counterpart, 'Booking update', 'Booking moved to ' || p_next_status, 'booking');
    end if;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, reason, metadata)
  values (actor, 'booking.transition', 'booking', p_booking_id::text, p_note,
          jsonb_build_object('from', before_row.status, 'to', p_next_status));

  return after_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.workers enable row level security;
alter table public.businesses enable row level security;
alter table public.categories enable row level security;
alter table public.services enable row level security;
alter table public.worker_portfolio enable row level security;
alter table public.worker_credentials enable row level security;
alter table public.verification_requests enable row level security;
alter table public.jobs enable row level security;
alter table public.applications enable row level security;
alter table public.invitations enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_events enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.reviews enable row level security;
alter table public.disputes enable row level security;
alter table public.payments enable row level security;
alter table public.audit_logs enable row level security;
alter table public.saved_workers enable row level security;
alter table public.platform_settings enable row level security;

-- Profiles: private identity data.
create policy profiles_select_own_or_admin on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());
create policy profiles_update_own_or_admin on public.profiles
  for update to authenticated using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());
create policy profiles_insert_admin on public.profiles
  for insert to authenticated with check (public.is_admin());
create policy profiles_delete_admin on public.profiles
  for delete to authenticated using (public.is_admin());

-- Public marketplace profile rows.
create policy workers_public_read on public.workers for select to anon, authenticated using (true);
create policy workers_owner_write on public.workers for insert to authenticated with check (id = auth.uid());
create policy workers_owner_update on public.workers for update to authenticated using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());
create policy workers_admin_delete on public.workers for delete to authenticated using (public.is_admin());

create policy businesses_public_read on public.businesses for select to anon, authenticated using (true);
create policy businesses_owner_write on public.businesses for insert to authenticated with check (id = auth.uid());
create policy businesses_owner_update on public.businesses for update to authenticated using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());
create policy businesses_admin_delete on public.businesses for delete to authenticated using (public.is_admin());

create policy categories_public_read on public.categories for select to anon, authenticated using (active or public.is_admin());
create policy categories_admin_write on public.categories for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy services_public_read on public.services for select to anon, authenticated using (active or provider_id = auth.uid() or public.is_admin());
create policy services_owner_insert on public.services for insert to authenticated with check (provider_id = auth.uid());
create policy services_owner_update on public.services for update to authenticated using (provider_id = auth.uid() or public.is_admin()) with check (provider_id = auth.uid() or public.is_admin());
create policy services_owner_delete on public.services for delete to authenticated using (provider_id = auth.uid() or public.is_admin());

create policy portfolio_public_read on public.worker_portfolio for select to anon, authenticated using (true);
create policy portfolio_owner_write on public.worker_portfolio for insert to authenticated with check (worker_id = auth.uid());
create policy portfolio_owner_update on public.worker_portfolio for update to authenticated using (worker_id = auth.uid() or public.is_admin()) with check (worker_id = auth.uid() or public.is_admin());
create policy portfolio_owner_delete on public.worker_portfolio for delete to authenticated using (worker_id = auth.uid() or public.is_admin());

create policy credentials_public_read on public.worker_credentials for select to anon, authenticated using (true);
create policy credentials_owner_write on public.worker_credentials for insert to authenticated with check (worker_id = auth.uid());
create policy credentials_owner_update on public.worker_credentials for update to authenticated using (worker_id = auth.uid() or public.is_admin()) with check (worker_id = auth.uid() or public.is_admin());
create policy credentials_owner_delete on public.worker_credentials for delete to authenticated using (worker_id = auth.uid() or public.is_admin());

create policy verification_select_own_or_admin on public.verification_requests for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy verification_insert_own on public.verification_requests for insert to authenticated with check (user_id = auth.uid() and status = 'pending');
create policy verification_admin_update on public.verification_requests for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Jobs.
create policy jobs_public_read on public.jobs
  for select to anon, authenticated
  using (moderation_status = 'approved' or business_id = auth.uid() or public.is_admin());
create policy jobs_business_insert on public.jobs
  for insert to authenticated
  with check (business_id = auth.uid() and moderation_status = 'pending');
create policy jobs_business_update on public.jobs
  for update to authenticated
  using (business_id = auth.uid() or public.is_admin())
  with check (business_id = auth.uid() or public.is_admin());
create policy jobs_admin_delete on public.jobs
  for delete to authenticated using (public.is_admin());

-- Applications.
create policy applications_select_involved on public.applications
  for select to authenticated
  using (worker_id = auth.uid()
    or exists (select 1 from public.jobs j where j.id = job_id and j.business_id = auth.uid())
    or public.is_admin());
create policy applications_worker_insert on public.applications
  for insert to authenticated
  with check (worker_id = auth.uid() and stage = 'submitted');
create policy applications_employer_update on public.applications
  for update to authenticated
  using (exists (select 1 from public.jobs j where j.id = job_id and j.business_id = auth.uid()) or public.is_admin())
  with check (exists (select 1 from public.jobs j where j.id = job_id and j.business_id = auth.uid()) or public.is_admin());
create policy applications_admin_delete on public.applications
  for delete to authenticated using (public.is_admin());

-- Invitations.
create policy invitations_select_involved on public.invitations
  for select to authenticated
  using (worker_id = auth.uid() or business_id = auth.uid() or public.is_admin());
create policy invitations_business_insert on public.invitations
  for insert to authenticated with check (business_id = auth.uid());
create policy invitations_update_involved on public.invitations
  for update to authenticated
  using (worker_id = auth.uid() or business_id = auth.uid() or public.is_admin())
  with check (worker_id = auth.uid() or business_id = auth.uid() or public.is_admin());

-- Bookings: reads are scoped; status changes go through transition_booking.
create policy bookings_select_involved on public.bookings
  for select to authenticated
  using (customer_id = auth.uid() or worker_id = auth.uid() or public.is_admin());
create policy bookings_customer_insert on public.bookings
  for insert to authenticated with check (customer_id = auth.uid());
create policy bookings_admin_update on public.bookings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy booking_events_select_involved on public.booking_events
  for select to authenticated
  using (exists (
    select 1 from public.bookings b
    where b.id = booking_id and (b.customer_id = auth.uid() or b.worker_id = auth.uid() or public.is_admin())
  ));

-- Messages and notifications.
create policy messages_select_involved on public.messages
  for select to authenticated using (sender_id = auth.uid() or recipient_id = auth.uid() or public.is_admin());
create policy messages_sender_insert on public.messages
  for insert to authenticated with check (sender_id = auth.uid());
create policy messages_recipient_update on public.messages
  for update to authenticated using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
create policy messages_sender_delete on public.messages
  for delete to authenticated using (sender_id = auth.uid() or public.is_admin());

create policy notifications_select_own_or_admin on public.notifications
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy notifications_update_own on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_admin_insert on public.notifications
  for insert to authenticated with check (public.is_admin());

-- Reviews.
create policy reviews_public_read on public.reviews
  for select to anon, authenticated using (status = 'published' or author_id = auth.uid() or worker_id = auth.uid() or public.is_admin());
create policy reviews_author_insert on public.reviews
  for insert to authenticated
  with check (author_id = auth.uid() and exists (
    select 1 from public.bookings b where b.id = booking_id and b.customer_id = auth.uid()
  ));
create policy reviews_author_update on public.reviews
  for update to authenticated using (author_id = auth.uid() or public.is_admin()) with check (author_id = auth.uid() or public.is_admin());

-- Disputes.
create policy disputes_select_involved on public.disputes
  for select to authenticated
  using (opened_by = auth.uid() or public.is_admin()
    or exists (select 1 from public.bookings b where b.id = booking_id and (b.customer_id = auth.uid() or b.worker_id = auth.uid())));
create policy disputes_opener_insert on public.disputes
  for insert to authenticated with check (opened_by = auth.uid());
create policy disputes_admin_update on public.disputes
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Payments are written by the server (service role) only.
create policy payments_select_involved on public.payments
  for select to authenticated using (payer_id = auth.uid() or payee_id = auth.uid() or public.is_admin());

-- Audit logs are admin-readable, server-written.
create policy audit_logs_admin_read on public.audit_logs
  for select to authenticated using (public.is_admin());

-- Saved workers.
create policy saved_workers_own on public.saved_workers
  for all to authenticated using (customer_id = auth.uid()) with check (customer_id = auth.uid());

-- Platform settings.
create policy platform_settings_admin_read on public.platform_settings
  for select to authenticated using (public.is_admin());
create policy platform_settings_admin_write on public.platform_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Privileges (RLS remains the gate)
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.categories, public.workers, public.businesses, public.services,
  public.jobs, public.worker_portfolio, public.worker_credentials, public.reviews to anon;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.transition_booking(uuid, public.booking_status, text) to authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.current_role() to anon, authenticated;

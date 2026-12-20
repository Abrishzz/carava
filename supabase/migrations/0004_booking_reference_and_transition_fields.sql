-- 0004_booking_reference_and_transition_fields.sql
-- Human-readable booking references, participant name snapshots, demo-id
-- mapping for seeded marketplace workers, and richer transition inputs.

alter table public.bookings
  add column reference text,
  add column worker_name text not null default '',
  add column customer_name text not null default '';

update public.bookings
set reference = 'BK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
where reference is null;

update public.bookings b
set worker_name = coalesce((select full_name from public.profiles p where p.id = b.worker_id), b.worker_name),
    customer_name = coalesce((select full_name from public.profiles p where p.id = b.customer_id), b.customer_name);

alter table public.bookings alter column reference set not null;
alter table public.bookings alter column reference set default ('BK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)));
alter table public.bookings add constraint bookings_reference_key unique (reference);

-- Bridges seeded demo marketplace records to real auth-backed rows.
alter table public.workers add column legacy_demo_id text unique;

-- transition_booking gains schedule/details/evidence inputs. The old 3-arg
-- signature is replaced (not overloaded) to avoid ambiguity.
drop function if exists public.transition_booking(uuid, public.booking_status, text);

create or replace function public.transition_booking(
  p_booking_id uuid,
  p_next_status public.booking_status,
  p_note text default null,
  p_scheduled_date date default null,
  p_schedule text default null,
  p_details text default null,
  p_completion_evidence text default null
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
  if before_row.status = p_next_status
     and p_scheduled_date is null and p_schedule is null and p_details is null and p_completion_evidence is null then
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
      scheduled_date = coalesce(p_scheduled_date, scheduled_date),
      schedule = coalesce(p_schedule, schedule),
      details = coalesce(p_details, details),
      completion_evidence = coalesce(p_completion_evidence, completion_evidence),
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

grant execute on function public.transition_booking(uuid, public.booking_status, text, date, text, text, text) to authenticated;

-- 0008_booking_messages.sql
-- Messages can belong to a booking conversation.

alter table public.messages
  add column booking_id uuid references public.bookings (id) on delete cascade;

create index messages_booking_idx on public.messages (booking_id, created_at);

-- A message tied to a booking may only be sent between that booking's
-- customer and worker.
drop policy messages_sender_insert on public.messages;
create policy messages_sender_insert on public.messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and (
      booking_id is null
      or exists (
        select 1 from public.bookings b
        where b.id = booking_id
          and (b.customer_id = auth.uid() or b.worker_id = auth.uid())
          and (b.customer_id = recipient_id or b.worker_id = recipient_id)
      )
    )
  );

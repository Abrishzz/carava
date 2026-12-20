-- 0012_mock_payments.sql
-- One mock ledger entry per completed booking.

create unique index payments_booking_unique on public.payments (booking_id);

create or replace function public.create_booking_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    insert into public.payments (booking_id, payer_id, payee_id, amount_minor, currency, status, provider)
    values (new.id, new.customer_id, new.worker_id, new.amount_minor, new.currency, 'pending', 'mock')
    on conflict (booking_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger bookings_create_payment
  after update of status on public.bookings
  for each row execute function public.create_booking_payment();

-- 0017_admin_finance_disputes_settings.sql
-- Audited admin actions for the mock ledger, disputes, and platform settings.

create or replace function public.admin_set_payment_status(
  p_payment_id uuid,
  p_status public.payment_status,
  p_reason text
)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.payments;
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  if p_status not in ('completed', 'refunded') then
    raise exception 'Decision must be completed or refunded' using errcode = '22023';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'A reason is required' using errcode = '22023';
  end if;

  update public.payments set status = p_status where id = p_payment_id returning * into result;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, reason, metadata)
  values (auth.uid(), 'payment.review', 'payment', p_payment_id::text, trim(p_reason), jsonb_build_object('status', p_status));

  insert into public.notifications (user_id, title, body, kind)
  select participant, 'Payment ' || p_status, trim(p_reason), 'payment'
  from unnest(array[result.payer_id, result.payee_id]) participant
  where participant is not null;

  return result;
end;
$$;

create or replace function public.admin_resolve_dispute(
  p_dispute_id uuid,
  p_status public.dispute_status,
  p_resolution text
)
returns public.disputes
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.disputes;
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  if p_resolution is null or char_length(trim(p_resolution)) < 3 then
    raise exception 'A resolution is required' using errcode = '22023';
  end if;

  update public.disputes
  set status = p_status,
      resolution = trim(p_resolution),
      resolved_by = case when p_status = 'resolved' then auth.uid() else resolved_by end,
      resolved_at = case when p_status = 'resolved' then now() else resolved_at end
  where id = p_dispute_id
  returning * into result;
  if not found then
    raise exception 'Dispute not found' using errcode = 'P0002';
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, reason, metadata)
  values (auth.uid(), 'dispute.review', 'dispute', p_dispute_id::text, trim(p_resolution), jsonb_build_object('status', p_status));

  insert into public.notifications (user_id, title, body, kind)
  values (result.opened_by, 'Dispute ' || p_status, trim(p_resolution), 'dispute');

  return result;
end;
$$;

create or replace function public.admin_update_platform_setting(
  p_key text,
  p_value jsonb,
  p_reason text
)
returns public.platform_settings
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.platform_settings;
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'A reason is required' using errcode = '22023';
  end if;

  insert into public.platform_settings (key, value, updated_by, updated_at)
  values (p_key, p_value, auth.uid(), now())
  on conflict (key) do update
    set value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at
  returning * into result;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, reason, metadata)
  values (auth.uid(), 'settings.update', 'platform_setting', p_key, trim(p_reason), jsonb_build_object('value', p_value));

  return result;
end;
$$;

grant execute on function public.admin_set_payment_status(uuid, public.payment_status, text) to authenticated;
grant execute on function public.admin_resolve_dispute(uuid, public.dispute_status, text) to authenticated;
grant execute on function public.admin_update_platform_setting(text, jsonb, text) to authenticated;

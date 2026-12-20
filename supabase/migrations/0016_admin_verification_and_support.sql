-- 0016_admin_verification_and_support.sql
-- Audited admin decisions for verification requests, support messages, and
-- profile reports.

create or replace function public.admin_review_verification(
  p_request_id uuid,
  p_status public.verification_status,
  p_reason text
)
returns public.verification_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.verification_requests;
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  if p_status not in ('verified', 'rejected') then
    raise exception 'Decision must be verified or rejected' using errcode = '22023';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'A reason is required' using errcode = '22023';
  end if;

  update public.verification_requests
  set status = p_status, reviewed_by = auth.uid(), review_reason = trim(p_reason), reviewed_at = now()
  where id = p_request_id
  returning * into result;
  if not found then
    raise exception 'Verification request not found' using errcode = 'P0002';
  end if;

  if result.kind = 'worker' then
    update public.workers set verified = (p_status = 'verified') where id = result.user_id;
  else
    update public.businesses set verified = (p_status = 'verified') where id = result.user_id;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, reason, metadata)
  values (auth.uid(), 'verification.review', 'verification_request', p_request_id::text, trim(p_reason),
          jsonb_build_object('status', p_status, 'kind', result.kind));

  insert into public.notifications (user_id, title, body, kind)
  values (result.user_id, 'Verification ' || p_status, trim(p_reason), 'verification');

  return result;
end;
$$;

create or replace function public.admin_update_support(
  p_kind text,
  p_id uuid,
  p_status public.support_status,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_user uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  if p_kind not in ('support', 'report') then
    raise exception 'Unknown queue' using errcode = '22023';
  end if;
  if p_note is null or char_length(trim(p_note)) < 3 then
    raise exception 'A note is required' using errcode = '22023';
  end if;

  if p_kind = 'support' then
    update public.support_requests
    set status = p_status, handled_by = auth.uid(),
        resolved_at = case when p_status = 'resolved' then now() else null end
    where id = p_id
    returning user_id into target_user;
  else
    update public.profile_reports
    set status = p_status, handled_by = auth.uid(),
        resolved_at = case when p_status = 'resolved' then now() else null end
    where id = p_id
    returning reporter_id into target_user;
  end if;
  if not found then
    raise exception 'Queue record not found' using errcode = 'P0002';
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, reason, metadata)
  values (auth.uid(), 'support.update', p_kind, p_id::text, trim(p_note), jsonb_build_object('status', p_status));

  if target_user is not null then
    insert into public.notifications (user_id, title, body, kind)
    values (target_user, 'Support update', trim(p_note), 'support');
  end if;
end;
$$;

grant execute on function public.admin_review_verification(uuid, public.verification_status, text) to authenticated;
grant execute on function public.admin_update_support(text, uuid, public.support_status, text) to authenticated;

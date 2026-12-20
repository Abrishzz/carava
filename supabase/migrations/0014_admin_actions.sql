-- 0014_admin_actions.sql
-- Reasoned, audited admin mutations.

create or replace function public.admin_set_job_moderation(
  p_job_id uuid,
  p_status public.moderation_status,
  p_reason text
)
returns public.jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.jobs;
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'A reason is required' using errcode = '22023';
  end if;

  update public.jobs
  set moderation_status = p_status,
      moderation_reason = trim(p_reason),
      approved_at = case when p_status = 'approved' then now() else null end,
      approved_by = case when p_status = 'approved' then auth.uid() else null end
  where id = p_job_id
  returning * into result;

  if not found then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, reason, metadata)
  values (auth.uid(), 'job.moderate', 'job', p_job_id::text, trim(p_reason), jsonb_build_object('status', p_status));

  if result.owner_id is not null then
    insert into public.notifications (user_id, title, body, kind)
    values (result.owner_id, 'Job post ' || p_status, trim(p_reason), 'job');
  end if;

  return result;
end;
$$;

create or replace function public.admin_set_user_status(
  p_user_id uuid,
  p_status public.account_status,
  p_reason text
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot change your own account status' using errcode = '22023';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'A reason is required' using errcode = '22023';
  end if;

  update public.profiles set status = p_status where id = p_user_id returning * into result;
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, reason, metadata)
  values (auth.uid(), 'user.status', 'profile', p_user_id::text, trim(p_reason), jsonb_build_object('status', p_status));

  insert into public.notifications (user_id, title, body, kind)
  values (p_user_id, 'Account ' || p_status, trim(p_reason), 'account');

  return result;
end;
$$;

grant execute on function public.admin_set_job_moderation(uuid, public.moderation_status, text) to authenticated;
grant execute on function public.admin_set_user_status(uuid, public.account_status, text) to authenticated;

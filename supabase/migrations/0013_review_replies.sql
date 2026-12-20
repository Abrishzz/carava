-- 0013_review_replies.sql
-- Workers can reply to reviews they received.

alter table public.reviews
  add column reply text,
  add column replied_at timestamptz;

create or replace function public.reply_to_review(p_review_id uuid, p_reply text)
returns public.reviews
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.reviews;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  if p_reply is null or char_length(trim(p_reply)) = 0 then
    raise exception 'A reply is required' using errcode = '22023';
  end if;

  select * into result from public.reviews where id = p_review_id;
  if not found then
    raise exception 'Review not found' using errcode = 'P0002';
  end if;
  if result.worker_id <> auth.uid() and not public.is_admin() then
    raise exception 'Only the reviewed worker can reply' using errcode = '42501';
  end if;

  update public.reviews
  set reply = trim(p_reply), replied_at = now()
  where id = p_review_id
  returning * into result;
  return result;
end;
$$;

grant execute on function public.reply_to_review(uuid, text) to authenticated;

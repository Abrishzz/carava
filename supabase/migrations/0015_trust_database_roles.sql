-- 0015_trust_database_roles.sql
-- Direct database connections (migrations, seeds) are already trusted; the
-- profile guard should only constrain end-user API requests.

create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_user::text in ('postgres', 'supabase_admin', 'service_role') then
    return new;
  end if;
  if coalesce(auth.role(), '') <> 'service_role' and not public.is_admin() then
    new.role := old.role;
    new.status := old.status;
    new.phone := old.phone;
  end if;
  return new;
end;
$$;

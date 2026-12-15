create or replace function public.current_app_role()
returns public.app_role language sql stable security definer set search_path = '' as $$
  select role from public.profiles
  where id = (select auth.uid()) and approval_status = 'approved';
$$;

create or replace function public.set_user_access(target_user uuid, assigned_role public.app_role, assigned_status public.approval_state)
returns void language plpgsql security definer set search_path = '' as $$
declare
  prior_role public.app_role;
  prior_status public.approval_state;
  other_admins bigint;
begin
  if (select auth.uid()) is null or public.current_app_role() <> 'super_admin' then
    raise exception 'Super administrator permission is required';
  end if;
  select role, approval_status into prior_role, prior_status
  from public.profiles where id = target_user for update;
  if not found then
    raise exception 'User profile not found';
  end if;
  if assigned_role = 'student' and assigned_status not in ('approved', 'suspended') then
    raise exception 'Student account status must be approved or suspended';
  end if;
  if prior_role = 'super_admin' and (assigned_role <> 'super_admin' or assigned_status <> 'approved') then
    select count(*) into other_admins from public.profiles
    where role = 'super_admin' and approval_status = 'approved' and id <> target_user;
    if other_admins = 0 then
      raise exception 'The platform must retain an active super administrator';
    end if;
  end if;

  update public.profiles set role = assigned_role, approval_status = assigned_status where id = target_user;
  insert into public.audit_logs (actor_id, action, target_type, target_id, details)
  values ((select auth.uid()), 'user.access_changed', 'profile', target_user::text,
    jsonb_build_object('previous_role', prior_role, 'previous_status', prior_status, 'role', assigned_role, 'approval_status', assigned_status));
end;
$$;

revoke all on function public.set_user_access(uuid, public.app_role, public.approval_state) from public, anon;
grant execute on function public.set_user_access(uuid, public.app_role, public.approval_state) to authenticated;

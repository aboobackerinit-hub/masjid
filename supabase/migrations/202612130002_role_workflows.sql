create function public.submit_course_for_approval(course_uuid uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  course_row public.courses%rowtype;
begin
  if (select auth.uid()) is null or public.current_app_role() <> 'tutor' then
    raise exception 'Only tutors can submit courses';
  end if;
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.approval_status = 'approved') then
    raise exception 'Tutor account is not approved';
  end if;

  select * into course_row from public.courses where id = course_uuid and tutor_id = (select auth.uid()) for update;
  if not found or course_row.state not in ('draft', 'rejected') then
    raise exception 'Course cannot be submitted';
  end if;
  if length(trim(course_row.title)) < 3 or length(trim(course_row.summary)) < 12 then
    raise exception 'Add a course title and a useful summary before submitting';
  end if;
  if not exists (select 1 from public.course_modules m join public.lessons l on l.module_id = m.id where m.course_id = course_row.id) then
    raise exception 'Add at least one module and lesson before submitting';
  end if;

  update public.courses set state = 'pending_approval' where id = course_row.id;
  insert into public.audit_logs (actor_id, action, target_type, target_id)
  values ((select auth.uid()), 'course.submitted', 'course', course_row.id::text);
end;
$$;

create function public.review_course(course_uuid uuid, decision text, feedback text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  course_row public.courses%rowtype;
  clean_feedback text := left(trim(coalesce(feedback, '')), 1000);
begin
  if (select auth.uid()) is null or not (
    public.current_app_role() = 'super_admin' or public.has_manager_permission('courses.approve')
  ) then
    raise exception 'Course review permission is required';
  end if;
  if decision not in ('approve', 'reject') then
    raise exception 'Review decision is invalid';
  end if;

  select * into course_row from public.courses where id = course_uuid for update;
  if not found or course_row.state <> 'pending_approval' then
    raise exception 'Course is not awaiting review';
  end if;
  if decision = 'approve' and not exists (
    select 1 from public.course_modules m join public.lessons l on l.module_id = m.id where m.course_id = course_row.id
  ) then
    raise exception 'Course needs at least one lesson before publishing';
  end if;

  update public.courses
  set state = case when decision = 'approve' then 'published'::public.course_state else 'rejected'::public.course_state end,
      published_at = case when decision = 'approve' then now() else null end
  where id = course_row.id;
  insert into public.audit_logs (actor_id, action, target_type, target_id, details)
  values ((select auth.uid()), 'course.reviewed', 'course', course_row.id::text,
    jsonb_build_object('decision', decision, 'feedback', clean_feedback));
end;
$$;

create function public.set_user_access(target_user uuid, assigned_role public.app_role, assigned_status public.approval_state)
returns void language plpgsql security definer set search_path = '' as $$
declare
  prior_role public.app_role;
  other_admins bigint;
begin
  if (select auth.uid()) is null or public.current_app_role() <> 'super_admin' then
    raise exception 'Super administrator permission is required';
  end if;
  select role into prior_role from public.profiles where id = target_user for update;
  if not found then
    raise exception 'User profile not found';
  end if;
  if assigned_role = 'student' and assigned_status not in ('approved', 'suspended') then
    raise exception 'Student account status must be approved or suspended';
  end if;
  if prior_role = 'super_admin' and assigned_role <> 'super_admin' then
    select count(*) into other_admins from public.profiles where role = 'super_admin' and id <> target_user and approval_status = 'approved';
    if other_admins = 0 then
      raise exception 'The platform must retain an active super administrator';
    end if;
  end if;

  update public.profiles set role = assigned_role, approval_status = assigned_status where id = target_user;
  insert into public.audit_logs (actor_id, action, target_type, target_id, details)
  values ((select auth.uid()), 'user.access_changed', 'profile', target_user::text,
    jsonb_build_object('previous_role', prior_role, 'role', assigned_role, 'approval_status', assigned_status));
end;
$$;

create function public.set_manager_permission(target_user uuid, permission_name text, enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  allowed_permissions constant text[] := array['users.read', 'courses.read', 'courses.approve', 'enrollments.read', 'payments.read', 'support.read'];
begin
  if (select auth.uid()) is null or public.current_app_role() <> 'super_admin' then
    raise exception 'Super administrator permission is required';
  end if;
  if not permission_name = any(allowed_permissions) then
    raise exception 'Permission is not recognized';
  end if;
  if not exists (select 1 from public.profiles where id = target_user and role = 'manager') then
    raise exception 'The selected user is not a manager';
  end if;

  if enabled then
    insert into public.manager_permissions (manager_id, permission, granted_by)
    values (target_user, permission_name, (select auth.uid()))
    on conflict (manager_id, permission) do update set granted_by = excluded.granted_by;
  else
    delete from public.manager_permissions where manager_id = target_user and permission = permission_name;
  end if;
  insert into public.audit_logs (actor_id, action, target_type, target_id, details)
  values ((select auth.uid()), 'manager.permission_changed', 'profile', target_user::text,
    jsonb_build_object('permission', permission_name, 'enabled', enabled));
end;
$$;

revoke all on function public.submit_course_for_approval(uuid) from public, anon;
revoke all on function public.review_course(uuid, text, text) from public, anon;
revoke all on function public.set_user_access(uuid, public.app_role, public.approval_state) from public, anon;
revoke all on function public.set_manager_permission(uuid, text, boolean) from public, anon;
grant execute on function public.submit_course_for_approval(uuid) to authenticated;
grant execute on function public.review_course(uuid, text, text) to authenticated;
grant execute on function public.set_user_access(uuid, public.app_role, public.approval_state) to authenticated;
grant execute on function public.set_manager_permission(uuid, text, boolean) to authenticated;

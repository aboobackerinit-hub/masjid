create extension if not exists pgcrypto;

create type public.app_role as enum ('student', 'tutor', 'mentor', 'manager', 'super_admin');
create type public.approval_state as enum ('pending', 'approved', 'rejected', 'suspended');
create type public.course_state as enum ('draft', 'pending_approval', 'published', 'rejected', 'suspended');
create type public.enrollment_state as enum ('active', 'completed', 'expired', 'refunded');
create type public.payment_state as enum ('pending', 'authorized', 'paid', 'failed', 'refunded');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  avatar_url text,
  role public.app_role not null default 'student',
  approval_status public.approval_state not null default 'approved',
  notification_preferences jsonb not null default '{"in_app": true, "email": true, "push": false}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.manager_permissions (
  manager_id uuid not null references public.profiles(id) on delete cascade,
  permission text not null,
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (manager_id, permission)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text,
  created_at timestamptz not null default now()
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  tutor_id uuid not null references public.profiles(id) on delete restrict,
  category_id uuid references public.categories(id) on delete set null,
  title text not null,
  slug text not null unique,
  summary text not null default '',
  description text not null default '',
  level text not null default 'All levels',
  language text not null default 'English',
  price_inr numeric(10,2) not null default 0 check (price_inr >= 0),
  access_duration_days integer check (access_duration_days is null or access_duration_days > 0),
  thumbnail_url text,
  state public.course_state not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.course_modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  description text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (course_id, sort_order)
);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.course_modules(id) on delete cascade,
  title text not null,
  summary text not null default '',
  video_resource_key text,
  pdf_resource_key text,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  is_preview boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (module_id, sort_order)
);

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  state public.enrollment_state not null default 'active',
  progress_percent numeric(5,2) not null default 0 check (progress_percent between 0 and 100),
  last_lesson_id uuid references public.lessons(id) on delete set null,
  enrolled_at timestamptz not null default now(),
  expires_at timestamptz,
  completed_at timestamptz,
  unique (student_id, course_id)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  course_id uuid not null references public.courses(id) on delete restrict,
  provider text not null default 'razorpay',
  provider_order_id text unique,
  provider_payment_id text unique,
  amount_inr numeric(10,2) not null check (amount_inr > 0),
  currency char(3) not null default 'INR',
  state public.payment_state not null default 'pending',
  receipt text not null unique default encode(gen_random_bytes(12), 'hex'),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  email text not null,
  subject text not null,
  message text not null,
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  created_at timestamptz not null default now()
);

create index courses_public_catalog_idx on public.courses (state, category_id, created_at desc);
create index courses_tutor_idx on public.courses (tutor_id, state);
create index modules_course_sort_idx on public.course_modules (course_id, sort_order);
create index lessons_module_sort_idx on public.lessons (module_id, sort_order);
create index enrollments_student_idx on public.enrollments (student_id, state, enrolled_at desc);
create index enrollments_course_idx on public.enrollments (course_id, state);
create index payments_student_idx on public.payments (student_id, created_at desc);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index support_tickets_status_idx on public.support_tickets (status, created_at desc);

create function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger courses_set_updated_at before update on public.courses
for each row execute function public.set_updated_at();

create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, role, approval_status)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), 'student', 'approved');
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create function public.current_app_role()
returns public.app_role language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = (select auth.uid());
$$;

create function public.has_manager_permission(required_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.manager_permissions mp
    where mp.manager_id = (select auth.uid())
      and mp.permission = required_permission
      and public.current_app_role() = 'manager'
  );
$$;

alter table public.profiles enable row level security;
alter table public.manager_permissions enable row level security;
alter table public.categories enable row level security;
alter table public.courses enable row level security;
alter table public.course_modules enable row level security;
alter table public.lessons enable row level security;
alter table public.enrollments enable row level security;
alter table public.payments enable row level security;
alter table public.audit_logs enable row level security;
alter table public.support_tickets enable row level security;

create policy "profiles are visible to their owner" on public.profiles
for select to authenticated using (id = (select auth.uid()));
create policy "administrators can read profiles" on public.profiles
for select to authenticated using (public.current_app_role() = 'super_admin');
create policy "managers can read profiles with permission" on public.profiles
for select to authenticated using (public.has_manager_permission('users.read'));
create policy "owners can update profile fields" on public.profiles
for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "administrators can update profiles" on public.profiles
for update to authenticated using (public.current_app_role() = 'super_admin') with check (public.current_app_role() = 'super_admin');

create policy "managers can read own permissions" on public.manager_permissions
for select to authenticated using (manager_id = (select auth.uid()));
create policy "administrators manage manager permissions" on public.manager_permissions
for all to authenticated using (public.current_app_role() = 'super_admin') with check (public.current_app_role() = 'super_admin');

create policy "categories are public" on public.categories
for select to anon, authenticated using (true);
create policy "administrators manage categories" on public.categories
for all to authenticated using (public.current_app_role() = 'super_admin') with check (public.current_app_role() = 'super_admin');

create policy "published courses are public" on public.courses
for select to anon, authenticated using (state = 'published');
create policy "tutors can read own courses" on public.courses
for select to authenticated using (tutor_id = (select auth.uid()));
create policy "authorized staff can read all courses" on public.courses
for select to authenticated using (
  public.current_app_role() = 'super_admin' or public.has_manager_permission('courses.read')
  or public.has_manager_permission('courses.approve')
);
create policy "approved tutors can create drafts" on public.courses
for insert to authenticated with check (
  tutor_id = (select auth.uid()) and state = 'draft'
  and public.current_app_role() = 'tutor'
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.approval_status = 'approved')
);
create policy "tutors can edit own unpublished courses" on public.courses
for update to authenticated using (
  tutor_id = (select auth.uid()) and state in ('draft', 'rejected')
) with check (tutor_id = (select auth.uid()) and state in ('draft', 'rejected'));

create policy "modules visible for accessible courses" on public.course_modules
for select to anon, authenticated using (
  exists (
    select 1 from public.courses c where c.id = course_id and c.state = 'published'
    and (c.price_inr = 0 or exists (
      select 1 from public.enrollments e where e.course_id = c.id
      and e.student_id = (select auth.uid()) and e.state = 'active'
      and (e.expires_at is null or e.expires_at > now())
    ) or c.tutor_id = (select auth.uid()))
  )
);
create policy "tutors manage own course modules" on public.course_modules
for all to authenticated using (
  exists (select 1 from public.courses c where c.id = course_id and c.tutor_id = (select auth.uid()) and c.state in ('draft', 'rejected'))
) with check (
  exists (select 1 from public.courses c where c.id = course_id and c.tutor_id = (select auth.uid()) and c.state in ('draft', 'rejected'))
);

create policy "lessons visible for previews or accessible courses" on public.lessons
for select to anon, authenticated using (
  exists (
    select 1 from public.course_modules m join public.courses c on c.id = m.course_id
    where m.id = module_id and c.state = 'published'
    and (is_preview or c.price_inr = 0 or exists (
      select 1 from public.enrollments e where e.course_id = c.id
      and e.student_id = (select auth.uid()) and e.state = 'active'
      and (e.expires_at is null or e.expires_at > now())
    ) or c.tutor_id = (select auth.uid()))
  )
);
create policy "tutors manage own lessons" on public.lessons
for all to authenticated using (
  exists (select 1 from public.course_modules m join public.courses c on c.id = m.course_id
    where m.id = module_id and c.tutor_id = (select auth.uid()) and c.state in ('draft', 'rejected'))
) with check (
  exists (select 1 from public.course_modules m join public.courses c on c.id = m.course_id
    where m.id = module_id and c.tutor_id = (select auth.uid()) and c.state in ('draft', 'rejected'))
);

create policy "students read their enrollments" on public.enrollments
for select to authenticated using (student_id = (select auth.uid()));
create policy "tutors read enrollments for own courses" on public.enrollments
for select to authenticated using (
  exists (select 1 from public.courses c where c.id = course_id and c.tutor_id = (select auth.uid()))
);
create policy "staff read enrollments with permission" on public.enrollments
for select to authenticated using (
  public.current_app_role() = 'super_admin' or public.has_manager_permission('enrollments.read')
);
create policy "students enroll in free published courses" on public.enrollments
for insert to authenticated with check (
  student_id = (select auth.uid()) and state = 'active'
  and exists (select 1 from public.courses c where c.id = course_id and c.state = 'published' and c.price_inr = 0)
);

create policy "students read own payments" on public.payments
for select to authenticated using (student_id = (select auth.uid()));
create policy "staff read payments with permission" on public.payments
for select to authenticated using (
  public.current_app_role() = 'super_admin' or public.has_manager_permission('payments.read')
);
create policy "students create pending payments" on public.payments
for insert to authenticated with check (
  student_id = (select auth.uid()) and state = 'pending'
  and exists (select 1 from public.courses c where c.id = course_id and c.state = 'published' and c.price_inr = amount_inr)
);

create policy "administrators read audit logs" on public.audit_logs
for select to authenticated using (public.current_app_role() = 'super_admin');
create policy "users create support tickets" on public.support_tickets
for insert to authenticated with check (user_id = (select auth.uid()));
create policy "staff read support tickets with permission" on public.support_tickets
for select to authenticated using (
  public.current_app_role() = 'super_admin' or public.has_manager_permission('support.read')
);

grant usage on schema public to anon, authenticated;
grant select on public.categories, public.courses, public.course_modules, public.lessons to anon, authenticated;
grant select on public.profiles, public.manager_permissions, public.enrollments, public.payments, public.support_tickets to authenticated;
grant insert on public.enrollments, public.payments, public.support_tickets to authenticated;
grant update (full_name, avatar_url, notification_preferences) on public.profiles to authenticated;
grant insert on public.courses, public.course_modules, public.lessons to authenticated;
grant update (title, summary, description, category_id, level, language, price_inr, access_duration_days, thumbnail_url) on public.courses to authenticated;
grant update on public.course_modules, public.lessons to authenticated;
grant select on public.audit_logs to authenticated;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.has_manager_permission(text) to authenticated;

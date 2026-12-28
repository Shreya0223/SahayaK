-- ============================================================================
-- SahayaK — security hardening migration
-- Apply AFTER docs/supabase/security.sql, phase1_intelligence.sql,
-- phase2_accountability.sql and phase3_ecosystem.sql.
--
-- This file is written against the schema defined in those four files.
-- It is idempotent (drops and recreates policies, functions and triggers) and
-- never deletes existing rows.
-- ============================================================================

begin;

-- Phase 7.6: emergency reports start unverified until staff/responders confirm.
alter table public.emergency_incidents
  add column if not exists verified boolean not null default false;

-- ---------------------------------------------------------------------------
-- a. Project lead helper
-- ---------------------------------------------------------------------------
create or replace function public.is_project_lead(p_project uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.project_members pm
    where pm.project_id = p_project
      and pm.user_id = auth.uid()
      and pm.status = 'active'
      and pm.member_role = 'lead'
  );
$$;

revoke all on function public.is_project_lead(uuid) from public;
grant execute on function public.is_project_lead(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- b. Profile creation trigger; no client-side profile inserts
-- ---------------------------------------------------------------------------
drop policy if exists profiles_insert_self on public.profiles;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 120), ''),
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'name', '')), 120), ''),
    'New user'
  );

  insert into public.profiles (id, full_name, role)
  values (new.id, v_name, 'citizen'::public.app_role)
  on conflict (id) do nothing;

  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- c. Admin-only role change RPC
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_role(
  p_user uuid,
  p_role public.app_role,
  p_verified public.verification_status default null
)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'only administrators can change roles' using errcode = '42501';
  end if;
  if p_user is null or p_role is null then
    raise exception 'user and role are required';
  end if;

  update public.profiles
     set role = p_role,
         verified = coalesce(p_verified, verified)
   where id = p_user;

  if not found then
    raise exception 'profile not found';
  end if;

  perform public.log_event(
    'profile.role_set',
    'profile',
    p_user::text,
    jsonb_build_object('role', p_role, 'verified', p_verified)
  );
end $$;

revoke all on function public.admin_set_role(uuid, public.app_role, public.verification_status) from public;
grant execute on function public.admin_set_role(uuid, public.app_role, public.verification_status) to authenticated;

-- ---------------------------------------------------------------------------
-- d. Role requests for expert roles (faculty / industry)
-- ---------------------------------------------------------------------------
create table if not exists public.role_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  requested_role public.app_role not null
    check (requested_role in ('faculty', 'industry')),
  evidence_url text check (char_length(evidence_url) <= 500),
  note text check (char_length(note) <= 1000),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.role_requests enable row level security;
create index if not exists role_requests_user_idx
  on public.role_requests(user_id, created_at desc);
create index if not exists role_requests_pending_idx
  on public.role_requests(status, created_at desc);

revoke all on public.role_requests from anon;
grant select, insert on public.role_requests to authenticated;

drop policy if exists role_requests_select on public.role_requests;
create policy role_requests_select on public.role_requests
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists role_requests_insert on public.role_requests;
create policy role_requests_insert on public.role_requests
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and decided_by is null
    and decided_at is null
    and public.consume_rate_limit('role_request', 3, interval '1 day')
  );

create or replace function public.decide_role_request(
  p_request uuid,
  p_approve boolean,
  p_note text default null
)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_req public.role_requests%rowtype;
begin
  if not public.is_admin() then
    raise exception 'only administrators can decide role requests' using errcode = '42501';
  end if;

  select * into v_req from public.role_requests where id = p_request for update;
  if v_req.id is null then
    raise exception 'role request not found';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'this role request has already been decided';
  end if;

  update public.role_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = auth.uid(),
         decided_at = now()
   where id = p_request;

  if p_approve then
    update public.profiles
       set role = v_req.requested_role,
           verified = 'verified'
     where id = v_req.user_id;
  end if;

  perform public.log_event(
    case when p_approve then 'role_request.approved' else 'role_request.rejected' end,
    'role_request',
    p_request::text,
    jsonb_build_object(
      'user_id', v_req.user_id,
      'requested_role', v_req.requested_role,
      'note', nullif(left(coalesce(p_note, ''), 1000), '')
    )
  );
end $$;

revoke all on function public.decide_role_request(uuid, boolean, text) from public;
grant execute on function public.decide_role_request(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- e. Solution verification insert policy (forced server-controlled fields)
-- ---------------------------------------------------------------------------
drop policy if exists verifications_insert on public.solution_verifications;
create policy verifications_insert on public.solution_verifications
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and review_note is null
    and public.consume_rate_limit('solution_verification', 5, interval '1 day')
    and exists (
      select 1
      from public.projects p
      join public.problems pr on pr.id = p.problem_id
      where p.id = solution_verifications.project_id
        and pr.id = solution_verifications.problem_id
        and (
          public.is_project_member(p.id)
          or pr.reporter_id = auth.uid()
          or public.current_role() in ('citizen', 'farmer', 'health_worker')
        )
    )
  );

-- ---------------------------------------------------------------------------
-- f. Anonymous read removal, column protection, views
-- ---------------------------------------------------------------------------
revoke select on public.problems, public.profiles, public.feedback, public.organisations from anon;

drop policy if exists problems_select on public.problems;
create policy problems_select on public.problems
  for select to authenticated
  using (
    reporter_id = auth.uid()
    or public.is_admin()
    or public.is_problem_team(id)
    or (not hidden and not sensitive)
  );

-- Hide private/verification columns from API readers. Table-level SELECT is
-- replaced by an explicit column grant so the column revoke is effective.
revoke select on public.profiles from authenticated;
grant select (
  id, full_name, role, organisation_id, title, district, state, skills, expertise,
  domains, verified, onboarded, created_at, updated_at
) on public.profiles to authenticated;

revoke select on public.organisations from authenticated;
grant select (
  id, name, kind, district, state, verified, verified_by, verified_at, created_at
) on public.organisations to authenticated;

drop policy if exists feedback_select on public.feedback;
create policy feedback_select on public.feedback
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_staff()
    or public.is_project_member(project_id)
  );

alter view public.emergency_dashboard set (security_invoker = true);
alter view public.problem_map_points set (security_invoker = true);

create or replace view public.problems_public
with (security_invoker = true) as
select
  p.id, p.tracking_id, p.title, p.description, p.domain, p.category,
  p.location_text, p.status, p.urgency, p.people_affected, p.priority,
  p.ai_summary, p.sensitive, p.created_at, p.updated_at,
  (p.reporter_id = auth.uid()) as is_mine
from public.problems p
where not p.hidden
  and not p.sensitive;

revoke all on public.problems_public from public;
grant select on public.problems_public to authenticated;

-- ---------------------------------------------------------------------------
-- g. Fix shadowed-column policies on project membership, tasks, reviews,
--    feasibility reports
-- ---------------------------------------------------------------------------
drop policy if exists project_members_select on public.project_members;
create policy project_members_select on public.project_members
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_staff()
    or public.is_project_member(project_id)
  );

drop policy if exists project_members_manage on public.project_members;
create policy project_members_manage on public.project_members
  for all to authenticated
  using (public.is_staff() or public.is_project_lead(project_id))
  with check (public.is_staff() or public.is_project_lead(project_id));

drop policy if exists tasks_select on public.tasks;
drop policy if exists tasks_write on public.tasks;
create policy tasks_rw on public.tasks
  for all to authenticated
  using (public.is_staff() or public.is_project_member(project_id))
  with check (public.is_staff() or public.is_project_member(project_id));

drop policy if exists reviews_select on public.expert_reviews;
create policy reviews_select on public.expert_reviews
  for select to authenticated
  using (public.is_staff() or public.is_project_member(project_id));

drop policy if exists feasibility_reports_insert on public.feasibility_reports;
create policy feasibility_reports_insert on public.feasibility_reports
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.current_role() <> 'admin'
    and public.is_project_member(feasibility_reports.project_id)
    and exists (
      select 1 from public.projects pr
      where pr.id = feasibility_reports.project_id
        and pr.problem_id = feasibility_reports.problem_id
    )
  );

-- ---------------------------------------------------------------------------
-- h. RPC: set solution status (staff, reporter or project lead)
-- ---------------------------------------------------------------------------
create or replace function public.set_solution_status(
  p_project uuid,
  p_status text
)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_reporter uuid;
begin
  if p_status not in ('Solved', 'Partially Solved', 'Needs Improvement') then
    raise exception 'invalid solution status';
  end if;

  select p.reporter_id into v_reporter
    from public.projects pr
    join public.problems p on p.id = pr.problem_id
   where pr.id = p_project;
  if not found then
    raise exception 'project not found';
  end if;

  if not (
    public.is_staff()
    or v_reporter = auth.uid()
    or public.is_project_lead(p_project)
  ) then
    raise exception 'not allowed to set the solution status for this project' using errcode = '42501';
  end if;

  update public.projects
     set solution_status = p_status
   where id = p_project;

  perform public.log_event(
    'solution.status',
    'project',
    p_project::text,
    jsonb_build_object('status', p_status)
  );
end $$;

revoke all on function public.set_solution_status(uuid, text) from public;
grant execute on function public.set_solution_status(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- i. Problem submission policy
-- ---------------------------------------------------------------------------
drop policy if exists problems_insert on public.problems;
create policy problems_insert on public.problems
  for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and public.current_role() in ('citizen', 'farmer', 'health_worker', 'student', 'faculty', 'industry')
    and public.consume_rate_limit('problem_submit', 3, interval '10 minutes')
  );

-- ---------------------------------------------------------------------------
-- j. Force server-controlled problem fields for non-admin callers
-- ---------------------------------------------------------------------------
create or replace function public.problems_enforce_server_fields()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  -- Service-role jobs run without a JWT; admins are trusted.
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.status = 'Under Review'::public.problem_status;
    new.priority = null;
    new.hidden = false;
    new.ai_flags = '{}'::jsonb;
    new.ai_summary = null;
    new.merged_into = null;
    new.merged_at = null;
    new.sensitive = (new.domain = 'health');
    return new;
  end if;

  if new.status is distinct from old.status
     or new.priority is distinct from old.priority
     or new.sensitive is distinct from old.sensitive
     or new.hidden is distinct from old.hidden
     or new.ai_summary is distinct from old.ai_summary
     or new.ai_flags is distinct from old.ai_flags
     or new.tracking_id is distinct from old.tracking_id
     or new.reporter_id is distinct from old.reporter_id
     or new.merged_into is distinct from old.merged_into
     or new.merged_at is distinct from old.merged_at
     or new.district is distinct from old.district then
    raise exception 'these fields are controlled by SahayaK staff' using errcode = '42501';
  end if;

  return new;
end $$;

drop trigger if exists problems_enforce_server_fields on public.problems;
create trigger problems_enforce_server_fields
  before insert or update on public.problems
  for each row execute function public.problems_enforce_server_fields();

-- ---------------------------------------------------------------------------
-- k. Emergency incident insert policy
-- ---------------------------------------------------------------------------
drop policy if exists emergency_incidents_insert on public.emergency_incidents;
create policy emergency_incidents_insert on public.emergency_incidents
  for insert to authenticated
  with check (
    exists (
      select 1 from public.problems p
      where p.id = problem_id and p.reporter_id = auth.uid()
    )
    and status = 'reported'
    and public.consume_rate_limit('emergency_report', 5, interval '1 hour')
  );

-- ---------------------------------------------------------------------------
-- l. Marketplace application insert policy
-- ---------------------------------------------------------------------------
drop policy if exists applications_insert on public.marketplace_applications;
create policy applications_insert on public.marketplace_applications
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.current_role() <> 'admin'
    and role = public.current_role()
    and status = 'pending'
    and admin_note is null
    and decided_by is null
    and decided_at is null
    and public.is_marketplace_open(problem_id)
    and public.consume_rate_limit('marketplace_application', 5, interval '1 day')
  );

-- ---------------------------------------------------------------------------
-- m. Sliding-window rate limit across all buckets in the window
-- ---------------------------------------------------------------------------
create or replace function public.consume_rate_limit(
  p_action text,
  p_limit integer,
  p_window interval default interval '1 minute'
)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_bucket timestamptz := date_trunc('minute', now());
  v_total integer;
begin
  if auth.uid() is null then
    return false;
  end if;

  delete from public.rate_limits
   where user_id = auth.uid()
     and window_start < now() - interval '2 days';

  insert into public.rate_limits(user_id, action, window_start, count)
  values (auth.uid(), p_action, v_bucket, 1)
  on conflict (user_id, action, window_start)
  do update set count = public.rate_limits.count + 1;

  select coalesce(sum(count), 0) into v_total
    from public.rate_limits
   where user_id = auth.uid()
     and action = p_action
     and window_start > now() - p_window;

  return v_total <= p_limit;
end $$;

revoke all on function public.consume_rate_limit(text, integer, interval) from public;
grant execute on function public.consume_rate_limit(text, integer, interval) to authenticated;

-- ---------------------------------------------------------------------------
-- n. Consent insert policy (authenticated only)
-- ---------------------------------------------------------------------------
drop policy if exists consent_insert on public.consent_events;
create policy consent_insert on public.consent_events
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.consume_rate_limit('consent_event', 30, interval '1 hour')
  );

-- ---------------------------------------------------------------------------
-- o. Problem media insert scan guard + scoped storage read policy
-- ---------------------------------------------------------------------------
drop policy if exists media_insert on public.problem_media;
create policy media_insert on public.problem_media
  for insert to authenticated
  with check (
    uploader_id = auth.uid()
    and scan_status = 'pending'
    and split_part(object_path, '/', 1) = auth.uid()::text
    and exists (
      select 1 from public.problems p
      where p.id = problem_id
        and (p.reporter_id = auth.uid() or public.is_problem_team(p.id))
    )
    and public.consume_rate_limit('media_upload', 40, interval '1 hour')
  );

create or replace function public.problem_media_guard_scan()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null
     and not public.is_admin()
     and new.scan_status is distinct from old.scan_status then
    raise exception 'scan_status is controlled by the server' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists problem_media_guard_scan on public.problem_media;
create trigger problem_media_guard_scan
  before update on public.problem_media
  for each row execute function public.problem_media_guard_scan();

drop policy if exists "storage_media_select_own" on storage.objects;
drop policy if exists "storage_media_select_scoped" on storage.objects;
create policy "storage_media_select_scoped" on storage.objects
  for select to authenticated
  using (
    bucket_id in ('problem-media', 'problem-docs', 'avatars')
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
      or exists (
        select 1
        from public.problem_media m
        join public.problems p on p.id = m.problem_id
        where m.object_path = name
          and (p.reporter_id = auth.uid() or public.is_problem_team(p.id))
      )
    )
  );

-- ---------------------------------------------------------------------------
-- p. Audit log writer is server-side only
-- ---------------------------------------------------------------------------
revoke execute on function public.log_event(text, text, text, jsonb) from authenticated, anon, public;

-- ---------------------------------------------------------------------------
-- q. Tighten deletion, grievance, withdrawal and feedback policies
-- ---------------------------------------------------------------------------
drop policy if exists deletion_update on public.deletion_requests;
create policy deletion_update on public.deletion_requests
  for update to authenticated
  using (public.is_admin() or (user_id = auth.uid() and status = 'pending'))
  with check (
    public.is_admin()
    or (user_id = auth.uid() and status = 'cancelled')
  );

drop policy if exists grievances_insert on public.grievances;
create policy grievances_insert on public.grievances
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'open'
    and resolution_note is null
    and resolved_at is null
    and public.consume_rate_limit('grievance', 5, interval '1 hour')
  );

drop policy if exists applications_withdraw on public.marketplace_applications;
create policy applications_withdraw on public.marketplace_applications
  for update to authenticated
  using (user_id = auth.uid() and status = 'pending')
  with check (
    user_id = auth.uid()
    and status = 'withdrawn'
    and admin_note is null
    and decided_by is null
    and decided_at is null
  );

drop policy if exists feedback_insert on public.feedback;
create policy feedback_insert on public.feedback
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.consume_rate_limit('feedback', 10, interval '1 hour')
    and exists (
      select 1 from public.projects pr
      where pr.id = feedback.project_id
        and pr.validation_status = 'Validated'
    )
  );

-- ---------------------------------------------------------------------------
-- r. Legacy public.users guard (only if the table exists)
-- ---------------------------------------------------------------------------
do $$
declare
  pol record;
  has_id boolean;
begin
  if to_regclass('public.users') is not null then
    for pol in
      select policyname from pg_policies
       where schemaname = 'public' and tablename = 'users'
    loop
      execute format('drop policy if exists %I on public.users', pol.policyname);
    end loop;

    execute 'alter table public.users enable row level security';
    execute 'revoke select on public.users from anon';

    select exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'users' and column_name = 'id'
    ) into has_id;

    if has_id then
      execute 'create policy users_select_self_or_admin on public.users for select to authenticated using (id::text = auth.uid()::text or public.is_admin())';
    else
      execute 'create policy users_select_self_or_admin on public.users for select to authenticated using (public.is_admin())';
    end if;
  end if;
end $$;

commit;

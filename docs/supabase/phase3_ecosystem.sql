-- ============================================================================
-- SahayaK — Phase 3: innovation & impact ecosystem
--
-- Apply AFTER docs/supabase/security.sql, phase1_intelligence.sql and
-- phase2_accountability.sql.
--
-- Adds:
--   1. Feasibility reports + expert/admin reviews (AI is advisory, never final)
--   2. Marketplace applications (interest, proposals, collaboration) + admin decisions
--   3. Disaster-response incidents, responders, assignments and help offers
--   4. Deny-by-default RLS, scoped RPCs, notifications, audit logging, realtime
--
-- Privacy:
--   * Emergency locations remain district-level (problems.location_text).
--   * Contact details stay in problem_private; they are never exposed by the
--     emergency views or the realtime payload.
--   * Help offers are readable by their owner, admins, and responders assigned
--     to the incident — not by the whole public.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 0. Shared helpers
-- ---------------------------------------------------------------------------
create or replace function public.is_project_member(p_project uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.project_members pm
    where pm.project_id = $1 and pm.user_id = auth.uid() and pm.status = 'active'
  );
$$;
revoke all on function public.is_project_member(uuid) from public;
grant execute on function public.is_project_member(uuid) to authenticated;

create or replace function public.is_emergency_responder(p_problem uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.emergency_assignments a
    where a.problem_id = $1 and a.user_id = auth.uid()
  );
$$;
revoke all on function public.is_emergency_responder(uuid) from public;
grant execute on function public.is_emergency_responder(uuid) to authenticated;

-- The challenge must be approved/active before it appears in the marketplace.
create or replace function public.is_marketplace_open(p_problem uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.problems p
    where p.id = $1
      and coalesce(p.hidden, false) = false
      and p.status in ('Matched','In Progress','Expert Review','Validating','Solved')
  );
$$;
revoke all on function public.is_marketplace_open(uuid) from public;
grant execute on function public.is_marketplace_open(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Feasibility reports (immutable snapshots) + reviews
-- ---------------------------------------------------------------------------
create table if not exists public.feasibility_reports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  problem_id uuid not null references public.problems(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  input jsonb not null check (jsonb_typeof(input) = 'object'),
  scores jsonb not null check (jsonb_typeof(scores) = 'object'),
  overall smallint not null check (overall between 0 and 100),
  verdict text not null check (char_length(verdict) between 5 and 300),
  recommendations text[] not null default '{}',
  risk_notes text[] not null default '{}',
  engine text not null default 'sahayak-feasibility-v1',
  created_at timestamptz not null default now()
);
alter table public.feasibility_reports enable row level security;

create index if not exists feasibility_project_idx
  on public.feasibility_reports(project_id, created_at desc);

create table if not exists public.feasibility_reviews (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.feasibility_reports(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  decision text not null check (decision in ('endorsed','concerns','changes')),
  note text not null check (char_length(note) between 10 and 1000),
  created_at timestamptz not null default now()
);
alter table public.feasibility_reviews enable row level security;

create index if not exists feasibility_reviews_report_idx
  on public.feasibility_reviews(report_id, created_at);

-- read: project team, problem reporter, staff (all reviewers)
drop policy if exists feasibility_reports_select on public.feasibility_reports;
create policy feasibility_reports_select on public.feasibility_reports for select
  using (
    public.is_staff()
    or public.is_project_member(project_id)
    or exists (select 1 from public.problems p where p.id = problem_id and p.reporter_id = auth.uid())
  );

-- insert: only the people responsible for the proposal, and only for their project
drop policy if exists feasibility_reports_insert on public.feasibility_reports;
create policy feasibility_reports_insert on public.feasibility_reports for insert
  with check (
    created_by = auth.uid()
    and public.current_role() <> 'admin'
    and public.is_project_member(project_id)
    and exists (select 1 from public.projects pr where pr.id = project_id and pr.problem_id = problem_id)
  );

-- reports are immutable; no update/delete policy (rerun creates a new snapshot)

drop policy if exists feasibility_reviews_select on public.feasibility_reviews;
create policy feasibility_reviews_select on public.feasibility_reviews for select
  using (
    public.is_staff()
    or exists (
      select 1 from public.feasibility_reports r
      where r.id = report_id
        and (public.is_project_member(r.project_id)
          or exists (select 1 from public.problems p where p.id = r.problem_id and p.reporter_id = auth.uid()))
    )
  );

-- direct inserts are limited to staff; the RPC additionally blocks self-review
drop policy if exists feasibility_reviews_insert on public.feasibility_reviews;
create policy feasibility_reviews_insert on public.feasibility_reviews for insert
  with check (reviewer_id = auth.uid() and public.is_staff());

-- ---------------------------------------------------------------------------
-- 2. Marketplace applications
-- ---------------------------------------------------------------------------
create table if not exists public.marketplace_applications (
  id uuid primary key default gen_random_uuid(),
  problem_id uuid not null references public.problems(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  org_name text not null check (char_length(org_name) between 2 and 120),
  role public.app_role not null,
  kind text not null check (kind in ('interest','proposal','collaboration')),
  message text not null check (char_length(message) between 20 and 2000),
  proposal_title text check (char_length(proposal_title) <= 140),
  proposal_summary text check (char_length(proposal_summary) <= 2000),
  budget text check (char_length(budget) <= 60),
  timeline text check (char_length(timeline) <= 60),
  status text not null default 'pending'
    check (status in ('pending','accepted','declined','withdrawn')),
  admin_note text check (char_length(admin_note) <= 1000),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint proposal_fields_present check (
    kind <> 'proposal'
    or (proposal_title is not null and char_length(proposal_title) >= 6
        and proposal_summary is not null and char_length(proposal_summary) >= 40)
  )
);
alter table public.marketplace_applications enable row level security;

create index if not exists applications_problem_idx
  on public.marketplace_applications(problem_id, status, created_at desc);
create index if not exists applications_user_idx
  on public.marketplace_applications(user_id, created_at desc);
create unique index if not exists applications_one_active_idx
  on public.marketplace_applications(problem_id, user_id)
  where status in ('pending','accepted');

drop policy if exists applications_select on public.marketplace_applications;
create policy applications_select on public.marketplace_applications for select
  using (
    user_id = auth.uid()
    or public.is_admin()
    or exists (select 1 from public.problems p where p.id = problem_id and p.reporter_id = auth.uid())
    or (public.is_staff() and status <> 'withdrawn')
  );

drop policy if exists applications_insert on public.marketplace_applications;
create policy applications_insert on public.marketplace_applications for insert
  with check (
    user_id = auth.uid()
    and public.current_role() <> 'admin'
    and role = public.current_role()
    and status = 'pending'
    and public.is_marketplace_open(problem_id)
  );

-- applicant may withdraw a pending row; admins decide through the RPC
drop policy if exists applications_withdraw on public.marketplace_applications;
create policy applications_withdraw on public.marketplace_applications for update
  using (user_id = auth.uid() and status = 'pending')
  with check (user_id = auth.uid() and status = 'withdrawn');

-- ---------------------------------------------------------------------------
-- 3. Disaster response
-- ---------------------------------------------------------------------------
create table if not exists public.emergency_incidents (
  problem_id uuid primary key references public.problems(id) on delete cascade,
  hazard text not null check (hazard in ('flood','storm','landslide','fire','drought','other')),
  severity text not null check (severity in ('critical','high','medium')),
  people_at_risk integer not null check (people_at_risk between 1 and 1000000),
  needs text[] not null default '{}',
  status text not null default 'reported'
    check (status in ('reported','responding','help-arrived','closed')),
  safe_point text check (char_length(safe_point) <= 120),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.emergency_incidents enable row level security;

create index if not exists emergency_status_idx
  on public.emergency_incidents(status, severity, updated_at desc);

drop policy if exists emergency_incidents_select on public.emergency_incidents;
create policy emergency_incidents_select on public.emergency_incidents for select
  using (true);  -- coarse public coordination data only (no contacts/coordinates)

drop policy if exists emergency_incidents_insert on public.emergency_incidents;
create policy emergency_incidents_insert on public.emergency_incidents for insert
  with check (
    exists (select 1 from public.problems p where p.id = problem_id and p.reporter_id = auth.uid())
    and status = 'reported'
  );

-- status updates: reporter, an assigned responder, or an admin
drop policy if exists emergency_incidents_update on public.emergency_incidents;
create policy emergency_incidents_update on public.emergency_incidents for update
  using (
    public.is_admin()
    or exists (select 1 from public.problems p where p.id = problem_id and p.reporter_id = auth.uid())
    or public.is_emergency_responder(problem_id)
  )
  with check (
    public.is_admin()
    or exists (select 1 from public.problems p where p.id = problem_id and p.reporter_id = auth.uid())
    or public.is_emergency_responder(problem_id)
  );

create table if not exists public.emergency_assignments (
  id uuid primary key default gen_random_uuid(),
  problem_id uuid not null references public.problems(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (char_length(role) between 2 and 120),
  assigned_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (problem_id, user_id)
);
alter table public.emergency_assignments enable row level security;
create index if not exists emergency_assignments_user_idx
  on public.emergency_assignments(user_id, created_at desc);

drop policy if exists emergency_assignments_select on public.emergency_assignments;
create policy emergency_assignments_select on public.emergency_assignments for select
  using (auth.uid() is not null);  -- authenticated coordination only

drop policy if exists emergency_assignments_admin_insert on public.emergency_assignments;
create policy emergency_assignments_admin_insert on public.emergency_assignments for insert
  with check (public.is_admin() and assigned_by = auth.uid());

drop policy if exists emergency_assignments_admin_delete on public.emergency_assignments;
create policy emergency_assignments_admin_delete on public.emergency_assignments for delete
  using (public.is_admin());

create table if not exists public.emergency_offers (
  id uuid primary key default gen_random_uuid(),
  problem_id uuid references public.problems(id) on delete set null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('volunteer','resources','transport','medical','shelter','coordination')),
  details text not null check (char_length(details) between 10 and 1000),
  status text not null default 'open' check (status in ('open','assigned','fulfilled')),
  created_at timestamptz not null default now()
);
alter table public.emergency_offers enable row level security;
create index if not exists emergency_offers_status_idx
  on public.emergency_offers(status, created_at desc);

drop policy if exists emergency_offers_select on public.emergency_offers;
create policy emergency_offers_select on public.emergency_offers for select
  using (
    user_id = auth.uid()
    or public.is_admin()
    or (problem_id is not null and public.is_emergency_responder(problem_id))
  );

drop policy if exists emergency_offers_insert on public.emergency_offers;
create policy emergency_offers_insert on public.emergency_offers for insert
  with check (
    user_id = auth.uid()
    and status = 'open'
    and (problem_id is null or exists (select 1 from public.emergency_incidents e where e.problem_id = problem_id))
  );

drop policy if exists emergency_offers_admin_update on public.emergency_offers;
create policy emergency_offers_admin_update on public.emergency_offers for update
  using (public.is_admin()) with check (public.is_admin());

-- Public dashboard view: joins only non-sensitive columns.
create or replace view public.emergency_dashboard as
  select
    p.id, p.tracking_id, p.title, p.description, p.domain, p.location_text,
    p.urgency, p.status as problem_status, p.created_at,
    e.hazard, e.severity, e.people_at_risk, e.needs, e.status as emergency_status,
    e.safe_point, e.updated_at,
    (select count(*) from public.emergency_assignments a where a.problem_id = p.id) as responder_count,
    (select count(*) from public.emergency_offers o where o.problem_id = p.id and o.status = 'open') as open_offers
  from public.problems p
  join public.emergency_incidents e on e.problem_id = p.id
  where coalesce(p.hidden, false) = false;
grant select on public.emergency_dashboard to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. RPC: feasibility review (human review required, never self-review)
-- ---------------------------------------------------------------------------
create or replace function public.review_feasibility(
  p_report uuid,
  p_decision text,
  p_note text
) returns void
language plpgsql security definer set search_path = public as $$
declare v_report public.feasibility_reports; v_name text;
begin
  if not public.is_staff() then
    raise exception 'only faculty or administrators can review feasibility assessments' using errcode = '42501';
  end if;
  if p_decision not in ('endorsed','concerns','changes') then
    raise exception 'invalid review decision';
  end if;
  if char_length(coalesce(p_note,'')) < 10 then
    raise exception 'a review note of at least 10 characters is required';
  end if;

  select * into v_report from public.feasibility_reports where id = p_report;
  if not found then raise exception 'report not found'; end if;
  if v_report.created_by = auth.uid() then
    raise exception 'you cannot review your own feasibility assessment' using errcode = '42501';
  end if;

  insert into public.feasibility_reviews(report_id, reviewer_id, decision, note)
  values (p_report, auth.uid(), p_decision, p_note);

  select full_name into v_name from public.profiles where id = auth.uid();
  insert into public.notifications(user_id, type, text, link)
  values (v_report.created_by, 'expert',
    v_name || ' reviewed the feasibility assessment: ' || p_decision || '. ' || left(p_note, 140),
    '/project/' || v_report.project_id::text);

  perform public.log_event('feasibility.reviewed', 'feasibility_report', p_report::text,
    jsonb_build_object('decision', p_decision, 'reviewer', auth.uid()));
end $$;
revoke all on function public.review_feasibility(uuid, text, text) from public;
grant execute on function public.review_feasibility(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. RPC: marketplace decision
-- ---------------------------------------------------------------------------
create or replace function public.decide_marketplace_application(
  p_application uuid,
  p_decision text,
  p_note text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare v_app public.marketplace_applications; v_problem public.problems;
begin
  if not public.is_admin() then
    raise exception 'only administrators can manage marketplace applications' using errcode = '42501';
  end if;
  if p_decision not in ('accepted','declined') then raise exception 'invalid decision'; end if;
  if p_decision = 'declined' and char_length(coalesce(p_note,'')) < 10 then
    raise exception 'a short reason is required when declining';
  end if;

  select * into v_app from public.marketplace_applications where id = p_application for update;
  if not found then raise exception 'application not found'; end if;
  if v_app.status <> 'pending' then raise exception 'application already decided'; end if;

  update public.marketplace_applications
     set status = p_decision, admin_note = nullif(p_note,''), decided_by = auth.uid(), decided_at = now()
   where id = p_application;

  select * into v_problem from public.problems where id = v_app.problem_id;
  insert into public.notifications(user_id, type, text, link)
  values (v_app.user_id, 'match',
    'Your ' || v_app.kind || ' for "' || left(v_problem.title, 90) || '" was ' || p_decision || '.',
    '/marketplace');

  perform public.log_event('marketplace.' || p_decision, 'marketplace_application', p_application::text,
    jsonb_build_object('problem', v_app.problem_id, 'org', v_app.org_name, 'note', p_note));
end $$;
revoke all on function public.decide_marketplace_application(uuid, text, text) from public;
grant execute on function public.decide_marketplace_application(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. RPCs: emergency coordination
-- ---------------------------------------------------------------------------
create or replace function public.update_emergency_status(
  p_problem uuid,
  p_status text
) returns void
language plpgsql security definer set search_path = public as $$
declare v_incident public.emergency_incidents; v_reporter uuid; v_title text;
begin
  if p_status not in ('reported','responding','help-arrived','closed') then
    raise exception 'invalid emergency status';
  end if;

  select e.*, p.reporter_id, p.title into v_incident, v_reporter, v_title
  from public.emergency_incidents e join public.problems p on p.id = e.problem_id
  where e.problem_id = p_problem;
  if not found then raise exception 'emergency incident not found'; end if;

  if not (public.is_admin() or v_reporter = auth.uid() or public.is_emergency_responder(p_problem)) then
    raise exception 'not allowed to update this incident' using errcode = '42501';
  end if;

  update public.emergency_incidents
     set status = p_status, updated_at = now(), updated_by = auth.uid()
   where problem_id = p_problem;

  if v_reporter <> auth.uid() then
    insert into public.notifications(user_id, type, text, link)
    values (v_reporter, 'system',
      'Emergency status updated to ' || p_status || ': "' || left(v_title, 90) || '"', '/emergency');
  end if;

  perform public.log_event('emergency.status', 'problem', p_problem::text,
    jsonb_build_object('status', p_status));
end $$;
revoke all on function public.update_emergency_status(uuid, text) from public;
grant execute on function public.update_emergency_status(uuid, text) to authenticated;

create or replace function public.assign_emergency_responder(
  p_problem uuid,
  p_user uuid,
  p_role text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare v_title text; v_role text;
begin
  if not public.is_admin() then
    raise exception 'only administrators can assign responders' using errcode = '42501';
  end if;
  if not exists (select 1 from public.emergency_incidents where problem_id = p_problem) then
    raise exception 'emergency incident not found';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'responder not found';
  end if;

  select coalesce(nullif(p_role,''), coalesce(title, 'Response partner'))
    into v_role from public.profiles where id = p_user;
  select title into v_title from public.problems where id = p_problem;

  insert into public.emergency_assignments(problem_id, user_id, role, assigned_by)
  values (p_problem, p_user, v_role, auth.uid())
  on conflict (problem_id, user_id) do nothing;

  insert into public.notifications(user_id, type, text, link)
  values (p_user, 'system',
    'You were assigned to an emergency: "' || left(v_title, 90) || '"', '/emergency');

  perform public.log_event('emergency.assigned', 'problem', p_problem::text,
    jsonb_build_object('user', p_user, 'role', v_role));
end $$;
revoke all on function public.assign_emergency_responder(uuid, uuid, text) from public;
grant execute on function public.assign_emergency_responder(uuid, uuid, text) to authenticated;

create or replace function public.create_emergency_incident(
  p_problem uuid,
  p_hazard text,
  p_severity text,
  p_people integer,
  p_needs text[],
  p_safe_point text default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.problems where id = p_problem and reporter_id = auth.uid()) then
    raise exception 'only the reporter can open an emergency for this challenge' using errcode = '42501';
  end if;
  if p_hazard not in ('flood','storm','landslide','fire','drought','other') then
    raise exception 'invalid hazard';
  end if;
  if p_severity not in ('critical','high','medium') then raise exception 'invalid severity'; end if;

  insert into public.emergency_incidents(problem_id, hazard, severity, people_at_risk, needs, safe_point)
  values (p_problem, p_hazard, p_severity, greatest(1, p_people), coalesce(p_needs,'{}'), p_safe_point);

  perform public.log_event('emergency.created', 'problem', p_problem::text,
    jsonb_build_object('hazard', p_hazard, 'severity', p_severity));
end $$;
revoke all on function public.create_emergency_incident(uuid, text, text, integer, text[], text) from public;
grant execute on function public.create_emergency_incident(uuid, text, text, integer, text[], text) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Realtime (incidents + applications) — RLS still applies to every row
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.emergency_incidents;
    exception when duplicate_object then null; end;
    begin
      alter publication supabase_realtime add table public.emergency_assignments;
    exception when duplicate_object then null; end;
    begin
      alter publication supabase_realtime add table public.marketplace_applications;
    exception when duplicate_object then null; end;
  end if;
end $$;

commit;

-- ============================================================================
-- Operational notes
--   * Feasibility reports are append-only. Re-running creates a new snapshot;
--     expert reviews are separate rows and are never edited in place.
--   * The AI/score engine runs in the client today (src/lib/feasibility.ts).
--     Move it behind a server function for production and store only the
--     structured result here; never let an AI score change a problem's status.
--   * Emergency contact data stays in problem_private. The public view exposes
--     district-level fields only.
-- ============================================================================

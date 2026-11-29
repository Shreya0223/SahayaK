-- ============================================================================
-- SahayaK — Phase 2: smart reporting & community accountability
--
-- Apply AFTER docs/supabase/security.sql and docs/supabase/phase1_intelligence.sql.
-- Adds: solution verification (evidence + admin review), SLA policies,
-- escalations, escalation history and secure evidence storage.
--
-- Principles
--   * A solution is never verified automatically: an admin must approve after
--     at least one evidence file is attached.
--   * Evidence lives in a private bucket; only the uploader, the reporter of
--     the challenge, project members and admins can read it.
--   * Escalations are created by a server-side scan (service role) or the
--     admin-only refresh RPC, and every action is appended to history.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 0. Policy row (deadlines are configurable, auditable, never hard-coded)
-- ---------------------------------------------------------------------------
create table if not exists public.escalation_policies (
  id smallint primary key default 1 check (id = 1),
  response_hours integer not null default 48 check (response_hours between 1 and 720),
  critical_days integer not null default 3 check (critical_days between 1 and 90),
  high_days integer not null default 5 check (high_days between 1 and 90),
  medium_days integer not null default 7 check (medium_days between 1 and 120),
  low_days integer not null default 10 check (low_days between 1 and 180),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
alter table public.escalation_policies enable row level security;

insert into public.escalation_policies (id) values (1) on conflict (id) do nothing;

drop policy if exists escalation_policies_read on public.escalation_policies;
create policy escalation_policies_read on public.escalation_policies
  for select using (true);

drop policy if exists escalation_policies_admin_write on public.escalation_policies;
create policy escalation_policies_admin_write on public.escalation_policies
  for update using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- 1. Solution verification (citizen evidence → admin decision)
-- ---------------------------------------------------------------------------
create table if not exists public.solution_verifications (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  problem_id uuid not null references public.problems(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  comment text not null check (char_length(comment) between 20 and 1500),
  status text not null default 'pending'
    check (status in ('pending','approved','rejected')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 1000),
  created_at timestamptz not null default now(),
  unique (project_id, user_id)
);
alter table public.solution_verifications enable row level security;

create index if not exists verifications_pending_idx
  on public.solution_verifications(status, created_at desc);
create index if not exists verifications_problem_idx
  on public.solution_verifications(problem_id, status);

create table if not exists public.verification_evidence (
  id uuid primary key default gen_random_uuid(),
  verification_id uuid not null references public.solution_verifications(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id),
  bucket text not null default 'verification-evidence'
    check (bucket = 'verification-evidence'),
  object_path text not null,
  file_name text not null check (char_length(file_name) <= 255),
  mime_type text not null check (mime_type ~ '^(image|application|text)/'),
  byte_size bigint not null check (byte_size between 1 and 10485760),
  scan_status text not null default 'pending'
    check (scan_status in ('pending','clean','rejected')),
  created_at timestamptz not null default now(),
  unique (bucket, object_path)
);
alter table public.verification_evidence enable row level security;

create index if not exists verification_evidence_verification_idx
  on public.verification_evidence(verification_id);

-- readable: own submission, reporter of the challenge, project members, admins
drop policy if exists verifications_select on public.solution_verifications;
create policy verifications_select on public.solution_verifications for select
  using (
    user_id = auth.uid()
    or public.is_admin()
    or exists (select 1 from public.problems p where p.id = problem_id and p.reporter_id = auth.uid())
    or public.is_problem_team(problem_id)
    or status = 'approved'
  );

-- community roles and the reporter submit their own; one row per project/user
drop policy if exists verifications_insert on public.solution_verifications;
create policy verifications_insert on public.solution_verifications for insert
  with check (
    user_id = auth.uid()
    and public.current_role() in ('citizen','farmer','health_worker','student','faculty','industry')
    and public.consume_rate_limit('solution_verification', 5, interval '1 day')
    and exists (
      select 1 from public.projects p
      join public.problems pr on pr.id = p.problem_id
      where p.id = project_id
        and pr.id = problem_id
        and (public.is_problem_team(problem_id) or pr.reporter_id = auth.uid()
             or public.current_role() in ('citizen','farmer','health_worker'))
    )
  );

-- Only an admin may change status/review fields (RPC below enforces evidence).
drop policy if exists verifications_admin_update on public.solution_verifications;
create policy verifications_admin_update on public.solution_verifications for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists evidence_select on public.verification_evidence;
create policy evidence_select on public.verification_evidence for select
  using (
    uploader_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.solution_verifications v
      join public.problems p on p.id = v.problem_id
      where v.id = verification_id
        and (p.reporter_id = auth.uid() or public.is_problem_team(v.problem_id))
    )
  );

drop policy if exists evidence_insert_own on public.verification_evidence;
create policy evidence_insert_own on public.verification_evidence for insert
  with check (
    uploader_id = auth.uid()
    and exists (
      select 1 from public.solution_verifications v
      where v.id = verification_id and v.user_id = auth.uid() and v.status = 'pending'
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Escalations + transparent history
-- ---------------------------------------------------------------------------
create table if not exists public.escalations (
  id uuid primary key default gen_random_uuid(),
  problem_id uuid not null references public.problems(id) on delete cascade,
  reason text not null check (char_length(reason) <= 300),
  level smallint not null default 1 check (level between 1 and 2),
  due_at timestamptz not null,
  status text not null default 'open'
    check (status in ('open','acknowledged','resolved')),
  assigned_to uuid references public.profiles(id),
  resolution_note text check (char_length(resolution_note) <= 500),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.escalations enable row level security;

create index if not exists escalations_open_idx
  on public.escalations(status, due_at)
  where status <> 'resolved';
create index if not exists escalations_problem_idx
  on public.escalations(problem_id, created_at desc);

create table if not exists public.escalation_events (
  id bigint generated always as identity primary key,
  escalation_id uuid not null references public.escalations(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  actor_name text not null check (char_length(actor_name) <= 120),
  action text not null check (char_length(action) <= 120),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
alter table public.escalation_events enable row level security;

create index if not exists escalation_events_escalation_idx
  on public.escalation_events(escalation_id, created_at);

drop policy if exists escalations_select on public.escalations;
create policy escalations_select on public.escalations for select
  using (
    public.is_admin()
    or assigned_to = auth.uid()
    or exists (select 1 from public.problems p where p.id = problem_id and p.reporter_id = auth.uid())
  );

-- No direct client writes: all transitions go through the RPCs below.
drop policy if exists escalations_deny_write on public.escalations;
create policy escalations_deny_write on public.escalations for all using (false) with check (false);

drop policy if exists escalation_events_select on public.escalation_events;
create policy escalation_events_select on public.escalation_events for select
  using (
    exists (
      select 1 from public.escalations e
      where e.id = escalation_id
        and (public.is_admin() or e.assigned_to = auth.uid()
             or exists (select 1 from public.problems p where p.id = e.problem_id and p.reporter_id = auth.uid()))
    )
  );

-- ---------------------------------------------------------------------------
-- 3. RPC: scan deadlines and raise escalations (admin or service role)
-- ---------------------------------------------------------------------------
create or replace function public.refresh_escalations()
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_policy public.escalation_policies%rowtype;
  v_problem public.problems%rowtype;
  v_days integer;
  v_due timestamptz;
  v_response_due timestamptz;
  v_created integer := 0;
  v_reason text;
  v_esc uuid;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'only administrators can run escalation scans' using errcode = '42501';
  end if;

  select * into v_policy from public.escalation_policies where id = 1;

  for v_problem in
    select * from public.problems
     where merged_into is null
       and hidden = false
       and status not in ('Solved','Needs Improvement')
  loop
    if exists (select 1 from public.escalations e where e.problem_id = v_problem.id and e.status <> 'resolved') then
      continue;
    end if;

    v_days := case
      when v_problem.priority = 'critical' or v_problem.urgency = 'critical' then v_policy.critical_days
      when v_problem.priority = 'high' or v_problem.urgency = 'high' then v_policy.high_days
      when v_problem.priority = 'low' or v_problem.urgency = 'low' then v_policy.low_days
      else v_policy.medium_days
    end;
    v_due := v_problem.created_at + (v_days || ' days')::interval;
    v_response_due := v_problem.created_at + (v_policy.response_hours || ' hours')::interval;

    if now() <= v_due and not (now() > v_response_due and v_problem.status in ('Submitted','Under Review')) then
      continue;
    end if;

    v_reason := case
      when now() > v_response_due and v_problem.status in ('Submitted','Under Review')
        then 'No review response within ' || v_policy.response_hours || ' hours of submission'
      else 'Resolution overdue against the ' || v_days || '-day commitment'
    end;

    insert into public.escalations(problem_id, reason, level, due_at)
    values (
      v_problem.id, v_reason,
      case when now() > v_due + (v_days || ' days')::interval then 2 else 1 end,
      v_due
    ) returning id into v_esc;

    insert into public.escalation_events(escalation_id, actor_id, actor_name, action, note)
    values (v_esc, auth.uid(), 'SahayaK SLA monitor', 'Escalation raised', v_reason);

    insert into public.notifications(user_id, type, text, link)
    select id, 'system',
      'Escalated: "' || left(v_problem.title, 90) || '" — ' || v_reason,
      '/admin'
    from public.profiles where role = 'admin';

    insert into public.notifications(user_id, type, text, link)
    values (
      v_problem.reporter_id, 'system',
      'Your challenge "' || left(v_problem.title, 90) || '" is overdue and was escalated to administrators.',
      '/problem/' || v_problem.id::text
    );

    perform public.log_event('escalation.raised', 'problem', v_problem.id::text,
      jsonb_build_object('reason', v_reason, 'due_at', v_due));
    v_created := v_created + 1;
  end loop;

  return v_created;
end $$;

revoke all on function public.refresh_escalations() from public;
grant execute on function public.refresh_escalations() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. RPC: acknowledge / resolve / reassign
-- ---------------------------------------------------------------------------
create or replace function public.acknowledge_escalation(p_escalation uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if not public.is_admin() then
    raise exception 'only administrators can acknowledge escalations' using errcode = '42501';
  end if;
  select full_name into v_name from public.profiles where id = auth.uid();
  update public.escalations set status = 'acknowledged'
   where id = p_escalation and status = 'open';
  insert into public.escalation_events(escalation_id, actor_id, actor_name, action)
  values (p_escalation, auth.uid(), coalesce(v_name,'Administrator'), 'Acknowledged by administrator');
  perform public.log_event('escalation.acknowledged', 'escalation', p_escalation::text, '{}'::jsonb);
end $$;

create or replace function public.resolve_escalation(p_escalation uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare v_name text; v_reporter uuid; v_problem uuid;
begin
  if not public.is_admin() then
    raise exception 'only administrators can resolve escalations' using errcode = '42501';
  end if;
  select full_name into v_name from public.profiles where id = auth.uid();
  select problem_id into v_problem from public.escalations where id = p_escalation;
  update public.escalations
     set status = 'resolved', resolved_at = now(), resolution_note = nullif(left(coalesce(p_note,''),500),'')
   where id = p_escalation and status <> 'resolved';
  insert into public.escalation_events(escalation_id, actor_id, actor_name, action, note)
  values (p_escalation, auth.uid(), coalesce(v_name,'Administrator'), 'Escalation resolved', nullif(left(coalesce(p_note,''),500),''));
  select reporter_id into v_reporter from public.problems where id = v_problem;
  if v_reporter is not null then
    insert into public.notifications(user_id, type, text, link)
    values (v_reporter, 'system', 'The delay on your challenge has been resolved by an administrator.', '/problem/' || v_problem::text);
  end if;
  perform public.log_event('escalation.resolved', 'escalation', p_escalation::text, jsonb_build_object('note', p_note));
end $$;

create or replace function public.reassign_escalation(p_escalation uuid, p_user uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare v_name text; v_target text;
begin
  if not public.is_admin() then
    raise exception 'only administrators can reassign escalations' using errcode = '42501';
  end if;
  select full_name into v_name from public.profiles where id = auth.uid();
  select full_name into v_target from public.profiles where id = p_user;
  if v_target is null then raise exception 'assignee not found'; end if;
  update public.escalations set assigned_to = p_user
   where id = p_escalation and status <> 'resolved';
  insert into public.escalation_events(escalation_id, actor_id, actor_name, action, note)
  values (p_escalation, auth.uid(), coalesce(v_name,'Administrator'),
          'Reassigned to ' || v_target, nullif(left(coalesce(p_note,''),500),''));
  insert into public.notifications(user_id, type, text, link)
  values (p_user, 'system', 'You were assigned an overdue challenge for accountability review.', '/admin');
  perform public.log_event('escalation.reassigned', 'escalation', p_escalation::text,
    jsonb_build_object('assignee', p_user));
end $$;

revoke all on function public.acknowledge_escalation(uuid) from public;
revoke all on function public.resolve_escalation(uuid, text) from public;
revoke all on function public.reassign_escalation(uuid, uuid, text) from public;
grant execute on function public.acknowledge_escalation(uuid) to authenticated;
grant execute on function public.resolve_escalation(uuid, text) to authenticated;
grant execute on function public.reassign_escalation(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. RPC: admin review of a verification — evidence is mandatory
-- ---------------------------------------------------------------------------
create or replace function public.review_solution_verification(
  p_verification uuid,
  p_approve boolean,
  p_note text default null
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v public.solution_verifications%rowtype;
  v_evidence integer;
  v_name text;
begin
  if not public.is_admin() then
    raise exception 'only administrators can review verifications' using errcode = '42501';
  end if;

  select * into v from public.solution_verifications where id = p_verification for update;
  if v.id is null then raise exception 'verification not found'; end if;
  if v.status <> 'pending' then raise exception 'this verification has already been reviewed'; end if;
  if v.user_id = auth.uid() then raise exception 'you cannot review your own verification'; end if;

  select count(*) into v_evidence
    from public.verification_evidence
   where verification_id = p_verification and scan_status <> 'rejected';

  if p_approve and v_evidence = 0 then
    raise exception 'cannot verify without at least one evidence file';
  end if;
  if p_approve and (v.answers->>'implemented') = 'No' then
    raise exception 'cannot verify a solution the citizen reports as not implemented';
  end if;
  if (not p_approve) and char_length(coalesce(p_note,'')) < 10 then
    raise exception 'a rejection needs a short reason for the citizen';
  end if;

  update public.solution_verifications
     set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         review_note = nullif(left(coalesce(p_note,''),1000),'')
   where id = p_verification;

  select full_name into v_name from public.profiles where id = auth.uid();

  insert into public.notifications(user_id, type, text, link)
  values (
    v.user_id, 'validation',
    case when p_approve
      then 'Your verification was approved — the solution is now community verified.'
      else 'Your verification was not accepted: ' || left(coalesce(p_note,''), 150)
    end,
    '/project/' || v.project_id::text
  );

  insert into public.notifications(user_id, type, text, link)
  select reporter_id, 'validation',
    case when p_approve then 'A solution for your challenge is now community verified.'
         else 'A verification submission for your challenge was reviewed and not accepted.' end,
    '/problem/' || v.problem_id::text
  from public.problems where id = v.problem_id;

  perform public.log_event(
    case when p_approve then 'verification.approved' else 'verification.rejected' end,
    'solution_verification', p_verification::text,
    jsonb_build_object('project', v.project_id, 'evidence', v_evidence, 'reviewer', v_name)
  );
end $$;

revoke all on function public.review_solution_verification(uuid, boolean, text) from public;
grant execute on function public.review_solution_verification(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Private evidence storage (never public)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('verification-evidence', 'verification-evidence', false)
on conflict (id) do nothing;

drop policy if exists "verification_evidence_upload_own" on storage.objects;
create policy "verification_evidence_upload_own" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'verification-evidence'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "verification_evidence_read_scoped" on storage.objects;
create policy "verification_evidence_read_scoped" on storage.objects for select to authenticated
  using (
    bucket_id = 'verification-evidence'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
      or exists (
        select 1
        from public.verification_evidence ve
        join public.solution_verifications v on v.id = ve.verification_id
        join public.problems p on p.id = v.problem_id
        where ve.object_path = name
          and (p.reporter_id = auth.uid() or public.is_problem_team(v.problem_id))
      )
    )
  );

drop policy if exists "verification_evidence_deny_anon" on storage.objects;
create policy "verification_evidence_deny_anon" on storage.objects for all to anon
  using (false) with check (false);

-- ---------------------------------------------------------------------------
-- 7. Verification checks (run manually)
-- ---------------------------------------------------------------------------
-- select count(*) from public.solution_verifications where status = 'pending';
-- select count(*) from public.escalations where status <> 'resolved';
-- select public.refresh_escalations();          -- as an admin
-- select * from public.escalation_events order by created_at desc limit 10;
-- As a non-admin: select public.review_solution_verification('<id>', true); -- 42501

commit;

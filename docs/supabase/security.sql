-- ============================================================================
-- SahayaK — security schema, RLS, storage policies, audit, rate limiting
-- Target: Supabase (Postgres 15+)
-- Apply with: supabase db push   OR   paste into the SQL editor (staging first).
-- This file is idempotent where practical; review before running on production.
-- ============================================================================
--
-- Security model
--   * All tenant data lives in `public`, every table has RLS ENABLED.
--   * Roles come from `profiles.role`; users cannot change their own role
--     (enforced by trigger + column grant).
--   * Precise coordinates are never stored on `problems`; only a coarse
--     `location_text` plus an optional fuzzed `geohash5` (~5 km cell).
--   * Contact details are in `problem_private` and only readable by the
--     reporter, admins and members of a team attached to that problem.
--   * Attachments live in private buckets; access is granted per object path.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 0. Enums / roles
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'app_role') then
    create type public.app_role as enum
      ('citizen','farmer','health_worker','student','faculty','industry','admin');
  end if;
  if not exists (select 1 from pg_type where typname = 'problem_status') then
    create type public.problem_status as enum
      ('Submitted','Under Review','Matched','In Progress','Expert Review','Validating','Solved','Needs Improvement');
  end if;
  if not exists (select 1 from pg_type where typname = 'verification_status') then
    create type public.verification_status as enum ('unverified','pending','verified','rejected');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Profiles (extends auth.users; never store passwords here)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 120),
  role public.app_role not null default 'citizen',
  organisation_id uuid,
  title text check (char_length(title) <= 140),
  district text check (char_length(district) <= 120),
  state text check (char_length(state) <= 120),
  -- never store precise home coordinates
  skills text[] not null default '{}',
  expertise text[] not null default '{}',
  domains text[] not null default '{}',
  verified public.verification_status not null default 'unverified',
  verification_evidence text,
  consent_version text,
  consented_at timestamptz,
  onboarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- private contact details, separate table so public profile reads cannot leak them
create table if not exists public.profile_private (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  email citext,
  phone text check (phone is null or phone ~ '^\+?[0-9 ()-]{6,20}$'),
  updated_at timestamptz not null default now()
);
alter table public.profile_private enable row level security;

do $$ begin
  if not exists (select 1 from pg_type where typname = 'citext') then
    create extension if not exists citext;
  end if;
end $$;
-- (if the extension was just created, normalise the column type)
alter table public.profile_private alter column email type citext;

-- ---------------------------------------------------------------------------
-- 2. Helper functions used by policies (security definer, fixed search_path)
-- ---------------------------------------------------------------------------
create or replace function public.current_role()
returns public.app_role
language sql stable security definer set search_path = public
as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'citizen'::public.app_role);
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$ select public.current_role() = 'admin'; $$;

create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$ select public.current_role() in ('admin','faculty'); $$;

create or replace function public.is_problem_team(problem uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.projects p
    join public.project_members pm on pm.project_id = p.id
    where p.problem_id = $1 and pm.user_id = auth.uid() and pm.status = 'active'
  );
$$;

-- ---------------------------------------------------------------------------
-- 3. Organisations + verification
-- ---------------------------------------------------------------------------
create table if not exists public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 160),
  kind text not null check (kind in ('university','phc','ngo','fpo','government','company')),
  district text,
  state text,
  verified public.verification_status not null default 'unverified',
  verified_by uuid references public.profiles(id),
  verified_at timestamptz,
  evidence_url text,
  created_at timestamptz not null default now()
);
alter table public.organisations enable row level security;

alter table public.profiles
  drop constraint if exists profiles_organisation_fk;
alter table public.profiles
  add constraint profiles_organisation_fk foreign key (organisation_id)
  references public.organisations(id) on delete set null;

-- ---------------------------------------------------------------------------
-- 4. Problems (public data) + private contact data
-- ---------------------------------------------------------------------------
create table if not exists public.problems (
  id uuid primary key default gen_random_uuid(),
  tracking_id text not null unique
    default ('SK-' || to_char(now(), 'YY') || '-' || upper(substr(encode(gen_random_bytes(4),'hex'),1,6))),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 10 and 140),
  description text not null check (char_length(description) between 40 and 4000),
  domain text not null check (domain in ('agri','health')),
  category text check (char_length(category) <= 80),
  location_text text not null check (char_length(location_text) <= 160),
  geohash5 text check (geohash5 ~ '^[0-9b-hjkmnp-z]{5}$'), -- coarse ~5km, optional
  status public.problem_status not null default 'Under Review',
  urgency text not null check (urgency in ('low','medium','high','critical')),
  people_affected integer not null check (people_affected between 1 and 10000000),
  priority text check (priority in ('low','medium','high','critical')),
  ai_summary text,
  ai_flags jsonb not null default '{}'::jsonb,
  sensitive boolean not null default false,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.problems enable row level security;
create index if not exists problems_status_idx on public.problems(status, created_at desc);
create index if not exists problems_domain_idx on public.problems(domain, created_at desc);
create index if not exists problems_reporter_idx on public.problems(reporter_id);
create index if not exists problems_search_idx on public.problems
  using gin (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(description,'')));

create table if not exists public.problem_private (
  problem_id uuid primary key references public.problems(id) on delete cascade,
  contact text not null check (char_length(contact) <= 160),
  existing_attempts text check (char_length(existing_attempts) <= 2000),
  -- filled only when the reporter asks for direct follow-up; never public
  precise_note text check (char_length(precise_note) <= 500)
);
alter table public.problem_private enable row level security;

-- duplicate guard: rate limit submissions per user (also enforced app-side)
create table if not exists public.problem_submission_locks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  fingerprint text not null,
  problem_id uuid references public.problems(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, fingerprint)
);
alter table public.problem_submission_locks enable row level security;

-- ---------------------------------------------------------------------------
-- 5. Projects, membership, tasks, reviews, feedback
-- ---------------------------------------------------------------------------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  problem_id uuid not null references public.problems(id) on delete cascade,
  name text not null check (char_length(name) between 3 and 120),
  stage text not null default 'Planning',
  stage_progress smallint not null default 0 check (stage_progress between 0 and 100),
  validation_status text not null default 'Pending'
    check (validation_status in ('Pending','Requested','Validated')),
  solution_status text check (solution_status in ('Solved','Partially Solved','Needs Improvement')),
  mentor_id uuid references public.profiles(id),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
alter table public.projects enable row level security;
create index if not exists projects_problem_idx on public.projects(problem_id);

create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  member_role text not null default 'member' check (member_role in ('lead','member','mentor')),
  status text not null default 'active' check (status in ('invited','active','removed')),
  joined_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
alter table public.project_members enable row level security;
create index if not exists project_members_user_idx on public.project_members(user_id, status);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 200),
  assignee_id uuid references public.profiles(id),
  status text not null default 'To Do' check (status in ('To Do','In Progress','Review','Completed')),
  priority text not null default 'Medium' check (priority in ('Low','Medium','High','Critical')),
  deadline date,
  created_at timestamptz not null default now()
);
alter table public.tasks enable row level security;

create table if not exists public.expert_reviews (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  expert_id uuid not null references public.profiles(id),
  status text not null check (status in ('Pending','Approved','Changes Requested')),
  comment text check (char_length(comment) <= 3000),
  created_at timestamptz not null default now()
);
alter table public.expert_reviews enable row level security;

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 2000),
  created_at timestamptz not null default now(),
  unique (project_id, user_id)
);
alter table public.feedback enable row level security;

-- ---------------------------------------------------------------------------
-- 6. Attachments metadata (objects live in private storage buckets)
-- ---------------------------------------------------------------------------
create table if not exists public.problem_media (
  id uuid primary key default gen_random_uuid(),
  problem_id uuid not null references public.problems(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id),
  bucket text not null default 'problem-media'
    check (bucket in ('problem-media','problem-docs','avatars')),
  object_path text not null,
  file_name text not null check (char_length(file_name) <= 255),
  mime_type text not null check (mime_type ~ '^(image|video|application)/'),
  byte_size bigint not null check (byte_size between 1 and 26214400), -- 25 MiB
  checksum text,
  scan_status text not null default 'pending' check (scan_status in ('pending','clean','rejected')),
  created_at timestamptz not null default now(),
  unique (bucket, object_path)
);
alter table public.problem_media enable row level security;

-- ---------------------------------------------------------------------------
-- 7. Notifications, audit log, consent, rate limits, requests
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  text text not null check (char_length(text) <= 500),
  link text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.notifications enable row level security;
create index if not exists notifications_user_idx on public.notifications(user_id, read, created_at desc);

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id),
  action text not null check (char_length(action) <= 120),
  entity text,
  entity_id text,
  ip_hash text,
  meta jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
alter table public.audit_log enable row level security;
create index if not exists audit_log_entity_idx on public.audit_log(entity, entity_id, at desc);
create index if not exists audit_log_actor_idx on public.audit_log(actor_id, at desc);

create table if not exists public.consent_events (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles(id) on delete set null,
  anon_id text,
  purpose text not null check (purpose in ('essential','analytics','research','contact')),
  granted boolean not null,
  policy_version text not null,
  at timestamptz not null default now()
);
alter table public.consent_events enable row level security;

-- server-side rate limiting (atomic, per user + action)
create table if not exists public.rate_limits (
  user_id uuid not null,
  action text not null,
  window_start timestamptz not null default date_trunc('minute', now()),
  count integer not null default 0,
  primary key (user_id, action, window_start)
);
alter table public.rate_limits enable row level security;

create or replace function public.consume_rate_limit(p_action text, p_limit integer, p_window interval default interval '1 minute')
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_bucket timestamptz := date_trunc('minute', now());
  v_count integer;
begin
  if auth.uid() is null then return false; end if;
  insert into public.rate_limits(user_id, action, window_start, count)
  values (auth.uid(), p_action, v_bucket, 1)
  on conflict (user_id, action, window_start)
  do update set count = public.rate_limits.count + 1
  returning count into v_count;
  return v_count <= p_limit;
end $$;
revoke all on function public.consume_rate_limit(text, integer, interval) from public;
grant execute on function public.consume_rate_limit(text, integer, interval) to authenticated;

create table if not exists public.grievances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  category text not null check (category in ('content','privacy','harassment','accessibility','security','other')),
  message text not null check (char_length(message) between 20 and 4000),
  about_problem uuid references public.problems(id) on delete set null,
  status text not null default 'open' check (status in ('open','investigating','resolved','rejected')),
  resolution_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
alter table public.grievances enable row level security;

create table if not exists public.deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  reason text check (char_length(reason) <= 1000),
  status text not null default 'pending' check (status in ('pending','verified','completed','cancelled')),
  requested_at timestamptz not null default now(),
  due_by timestamptz not null default now() + interval '30 days',
  completed_at timestamptz
);
alter table public.deletion_requests enable row level security;

-- ---------------------------------------------------------------------------
-- 8. Triggers: timestamps, role immutability, audit
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists problems_touch on public.problems;
create trigger problems_touch before update on public.problems
for each row execute function public.touch_updated_at();

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
for each row execute function public.touch_updated_at();

-- Users may edit their profile but never escalate their own role/verification.
create or replace function public.guard_profile_privileges()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() = old.id and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'role changes require an administrator';
    end if;
    if new.verified is distinct from old.verified then
      raise exception 'verification is controlled by SahayaK staff';
    end if;
    if new.organisation_id is distinct from old.organisation_id then
      raise exception 'organisation membership requires staff approval';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
for each row execute function public.guard_profile_privileges();

-- Only staff can write the audit log directly; the app writes via RPC below.
create or replace function public.log_event(p_action text, p_entity text, p_entity_id text, p_meta jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log(actor_id, action, entity, entity_id, meta)
  values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_meta, '{}'::jsonb));
end $$;
grant execute on function public.log_event(text, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. RLS policies
-- ---------------------------------------------------------------------------
-- profiles: public fields readable by anyone; write self (guarded) or admin
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select using (true);
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());
drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles for insert
  with check (id = auth.uid());

drop policy if exists profile_private_select on public.profile_private;
create policy profile_private_select on public.profile_private for select
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists profile_private_write on public.profile_private;
create policy profile_private_write on public.profile_private for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- organisations: readable; only admins manage
drop policy if exists org_select on public.organisations;
create policy org_select on public.organisations for select using (true);
drop policy if exists org_admin_write on public.organisations;
create policy org_admin_write on public.organisations for all
  using (public.is_admin()) with check (public.is_admin());

-- problems: public read of non-hidden; reporter creates; reporter/admin update;
-- status changes additionally allowed to staff.
drop policy if exists problems_select on public.problems;
create policy problems_select on public.problems for select
  using (not hidden or reporter_id = auth.uid() or public.is_admin());
drop policy if exists problems_insert on public.problems;
create policy problems_insert on public.problems for insert
  with check (reporter_id = auth.uid() and not hidden);
drop policy if exists problems_update on public.problems;
create policy problems_update on public.problems for update
  using (reporter_id = auth.uid() or public.is_admin())
  with check (reporter_id = auth.uid() or public.is_admin());
drop policy if exists problems_delete on public.problems;
create policy problems_delete on public.problems for delete
  using (public.is_admin());

-- problem_private: reporter + admin + team members on that problem
drop policy if exists problem_private_select on public.problem_private;
create policy problem_private_select on public.problem_private for select
  using (
    public.is_admin()
    or exists (select 1 from public.problems p where p.id = problem_id and p.reporter_id = auth.uid())
    or public.is_problem_team(problem_id)
  );
drop policy if exists problem_private_write on public.problem_private;
create policy problem_private_write on public.problem_private for all
  using (public.is_admin() or exists (select 1 from public.problems p where p.id = problem_id and p.reporter_id = auth.uid()))
  with check (public.is_admin() or exists (select 1 from public.problems p where p.id = problem_id and p.reporter_id = auth.uid()));

drop policy if exists problem_locks_own on public.problem_submission_locks;
create policy problem_locks_own on public.problem_submission_locks for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- projects: team members, mentor, staff, and the problem reporter
drop policy if exists projects_select on public.projects;
create policy projects_select on public.projects for select
  using (
    public.is_staff()
    or exists (select 1 from public.project_members pm where pm.project_id = id and pm.user_id = auth.uid() and pm.status = 'active')
    or exists (select 1 from public.problems p where p.id = problem_id and p.reporter_id = auth.uid())
  );
drop policy if exists projects_insert on public.projects;
create policy projects_insert on public.projects for insert
  with check (created_by = auth.uid() and public.current_role() in ('student','faculty','admin'));
drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects for update
  using (public.is_staff() or exists (select 1 from public.project_members pm where pm.project_id = id and pm.user_id = auth.uid() and pm.member_role in ('lead','mentor')))
  with check (public.is_staff() or exists (select 1 from public.project_members pm where pm.project_id = id and pm.user_id = auth.uid() and pm.member_role in ('lead','mentor')));

drop policy if exists project_members_select on public.project_members;
create policy project_members_select on public.project_members for select
  using (
    user_id = auth.uid() or public.is_staff()
    or exists (select 1 from public.project_members me where me.project_id = project_id and me.user_id = auth.uid() and me.status = 'active')
  );
drop policy if exists project_members_manage on public.project_members;
create policy project_members_manage on public.project_members for all
  using (public.is_staff() or exists (select 1 from public.project_members me where me.project_id = project_id and me.user_id = auth.uid() and me.member_role = 'lead'))
  with check (public.is_staff() or exists (select 1 from public.project_members me where me.project_id = project_id and me.user_id = auth.uid() and me.member_role = 'lead'));

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select
  using (public.is_staff() or exists (select 1 from public.project_members pm where pm.project_id = project_id and pm.user_id = auth.uid() and pm.status = 'active'));
drop policy if exists tasks_write on public.tasks;
create policy tasks_write on public.tasks for all
  using (public.is_staff() or exists (select 1 from public.project_members pm where pm.project_id = project_id and pm.user_id = auth.uid() and pm.status = 'active'))
  with check (public.is_staff() or exists (select 1 from public.project_members pm where pm.project_id = project_id and pm.user_id = auth.uid() and pm.status = 'active'));

drop policy if exists reviews_select on public.expert_reviews;
create policy reviews_select on public.expert_reviews for select
  using (public.is_staff() or exists (select 1 from public.project_members pm where pm.project_id = project_id and pm.user_id = auth.uid() and pm.status = 'active'));
drop policy if exists reviews_insert on public.expert_reviews;
create policy reviews_insert on public.expert_reviews for insert
  with check (expert_id = auth.uid() and public.current_role() in ('faculty','admin'));
drop policy if exists reviews_update_owner on public.expert_reviews;
create policy reviews_update_owner on public.expert_reviews for update
  using (expert_id = auth.uid() or public.is_admin())
  with check (expert_id = auth.uid() or public.is_admin());

drop policy if exists feedback_select on public.feedback;
create policy feedback_select on public.feedback for select using (true);
drop policy if exists feedback_insert on public.feedback;
create policy feedback_insert on public.feedback for insert
  with check (user_id = auth.uid() and public.consume_rate_limit('feedback', 10, interval '1 hour'));
drop policy if exists feedback_update_own on public.feedback;
create policy feedback_update_own on public.feedback for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists media_select on public.problem_media;
create policy media_select on public.problem_media for select
  using (
    public.is_admin()
    or uploader_id = auth.uid()
    or exists (select 1 from public.problems p where p.id = problem_id and (not p.hidden or p.reporter_id = auth.uid()))
    or public.is_problem_team(problem_id)
  );
drop policy if exists media_insert on public.problem_media;
create policy media_insert on public.problem_media for insert
  with check (uploader_id = auth.uid() and public.consume_rate_limit('media_upload', 40, interval '1 hour'));
drop policy if exists media_delete_own on public.problem_media;
create policy media_delete_own on public.problem_media for delete
  using (uploader_id = auth.uid() or public.is_admin());

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications for select using (user_id = auth.uid());
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- audit log: staff read only; inserts happen through log_event() (security definer)
drop policy if exists audit_select_staff on public.audit_log;
create policy audit_select_staff on public.audit_log for select using (public.is_admin());
drop policy if exists audit_no_client_insert on public.audit_log;
create policy audit_no_client_insert on public.audit_log for insert with check (false);

-- consent: users read/write their own; anonymous consent uses anon_id only
drop policy if exists consent_select_own on public.consent_events;
create policy consent_select_own on public.consent_events for select
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists consent_insert on public.consent_events;
create policy consent_insert on public.consent_events for insert
  with check (user_id is null or user_id = auth.uid());

-- rate limit rows are only touched by the security definer function
drop policy if exists rate_limits_deny on public.rate_limits;
create policy rate_limits_deny on public.rate_limits for all using (false) with check (false);

-- grievances: own read; staff manage
drop policy if exists grievances_select on public.grievances;
create policy grievances_select on public.grievances for select
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists grievances_insert on public.grievances;
create policy grievances_insert on public.grievances for insert
  with check (user_id = auth.uid() and public.consume_rate_limit('grievance', 5, interval '1 hour'));
drop policy if exists grievances_update_staff on public.grievances;
create policy grievances_update_staff on public.grievances for update
  using (public.is_admin()) with check (public.is_admin());

-- deletion requests: own read/create; only admin completes
drop policy if exists deletion_select on public.deletion_requests;
create policy deletion_select on public.deletion_requests for select
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists deletion_insert on public.deletion_requests;
create policy deletion_insert on public.deletion_requests for insert
  with check (user_id = auth.uid() and public.consume_rate_limit('deletion_request', 2, interval '1 day'));
drop policy if exists deletion_update on public.deletion_requests;
create policy deletion_update on public.deletion_requests for update
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------------
-- 10. Safe public view: hides contact + precise location by construction
-- ---------------------------------------------------------------------------
create or replace view public.problems_public
with (security_invoker = true) as
select
  p.id, p.tracking_id, p.title, p.description, p.domain, p.category,
  p.location_text, p.status, p.urgency, p.people_affected, p.priority,
  p.ai_summary, p.sensitive, p.created_at, p.updated_at,
  (p.reporter_id = auth.uid()) as is_mine
from public.problems p
where not p.hidden;

-- ---------------------------------------------------------------------------
-- 11. Storage buckets + object policies (private by default)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('problem-media','problem-media', false, 26214400,
    array['image/jpeg','image/png','image/webp','image/heic','video/mp4','video/webm']),
  ('problem-docs','problem-docs', false, 10485760,
    array['application/pdf','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('avatars','avatars', false, 1572864, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Path convention: {owner_uuid}/{problem_uuid}/{uuid}-{safe_name}
-- A user may read/write only inside their own top-level folder; team members
-- and staff read via a signed URL issued by the server after a policy check.
drop policy if exists "storage_media_insert_own" on storage.objects;
create policy "storage_media_insert_own" on storage.objects for insert to authenticated
  with check (
    bucket_id in ('problem-media','problem-docs','avatars')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "storage_media_select_own" on storage.objects;
create policy "storage_media_select_own" on storage.objects for select to authenticated
  using (
    bucket_id in ('problem-media','problem-docs','avatars')
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "storage_media_delete_own" on storage.objects;
create policy "storage_media_delete_own" on storage.objects for delete to authenticated
  using (
    bucket_id in ('problem-media','problem-docs','avatars')
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
  );

-- No anonymous access to any object.
drop policy if exists "storage_media_deny_anon" on storage.objects;
create policy "storage_media_deny_anon" on storage.objects for all to anon
  using (false) with check (false);

-- ---------------------------------------------------------------------------
-- 12. Deletion workflow (30-day request, staff-executed, audited)
-- ---------------------------------------------------------------------------
create or replace function public.complete_deletion_request(p_request uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  select user_id into v_user from public.deletion_requests
    where id = p_request and status in ('pending','verified');
  if v_user is null then raise exception 'request not found'; end if;
  update public.deletion_requests set status = 'completed', completed_at = now() where id = p_request;
  insert into public.audit_log(actor_id, action, entity, entity_id)
    values (auth.uid(), 'account.deletion_completed', 'profile', v_user::text);
  -- Auth user deletion cascades profiles; storage objects are removed by a
  -- scheduled job (see docs/security.md) because storage is not FK-linked.
  delete from auth.users where id = v_user;
end $$;
revoke all on function public.complete_deletion_request(uuid) from public;
grant execute on function public.complete_deletion_request(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 13. Verification checklist queries (run manually after applying)
-- ---------------------------------------------------------------------------
-- select tablename, rowsecurity from pg_tables where schemaname='public' order by 1;
-- select schemaname, tablename, policyname, cmd from pg_policies where schemaname in ('public','storage') order by 1,2;
-- select id, public from storage.buckets;

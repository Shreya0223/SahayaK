-- ============================================================================
-- SahayaK — performance indexes migration
-- Apply AFTER docs/supabase/security.sql, phase1_intelligence.sql,
-- phase2_accountability.sql, phase3_ecosystem.sql and security_hardening.sql.
--
-- Rules followed:
--   * Additive only: no table, column, policy, grant or function is changed.
--   * Every index is `if not exists`, so rerunning this file is safe.
--   * RLS still filters rows; these indexes only make allowed lookups faster.
--   * No duplicate indexes: any column set already covered by a primary key,
--     unique constraint or earlier index is skipped.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Problems
-- Existing: problems_status_idx(status, created_at desc),
--           problems_domain_idx(domain, created_at desc),
--           problems_reporter_idx(reporter_id), problems_district_idx(district),
--           problems_merged_idx(merged_into), problems_search_idx (GIN).
-- Query pattern: public Discover feed filters out hidden, sensitive and merged
-- rows, then orders by newest first. A partial index keeps that path small.
-- ---------------------------------------------------------------------------
create index if not exists problems_public_feed_idx
  on public.problems(created_at desc)
  where not hidden and not sensitive and merged_into is null;

-- Admin queue: unreviewed / active challenges by status, newest first, only
-- rows that are not archived by a merge.
create index if not exists problems_open_status_idx
  on public.problems(status, created_at desc)
  where merged_into is null;

-- Duplicate/related lookups frequently also filter by domain + urgency.
create index if not exists problems_domain_status_idx
  on public.problems(domain, status, created_at desc)
  where merged_into is null;

-- ---------------------------------------------------------------------------
-- 2. Profiles and organisations
-- profiles.organisation_id has a foreign key but no index (slow joins and
-- organisation-level deletions). The role/verified pair supports admin filters.
-- ---------------------------------------------------------------------------
create index if not exists profiles_organisation_idx
  on public.profiles(organisation_id)
  where organisation_id is not null;

create index if not exists profiles_role_verified_idx
  on public.profiles(role, verified);

create index if not exists organisations_verified_idx
  on public.organisations(verified, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. Projects, membership, tasks, reviews, feedback
-- projects_problem_idx(problem_id) exists; add mentor and open-validation paths.
-- ---------------------------------------------------------------------------
create index if not exists projects_mentor_idx
  on public.projects(mentor_id)
  where mentor_id is not null;

create index if not exists projects_validation_idx
  on public.projects(validation_status, created_at desc);

-- tasks had no secondary index: project board and "my tasks" both filter on it.
create index if not exists tasks_project_status_idx
  on public.tasks(project_id, status, created_at desc);

create index if not exists tasks_assignee_status_idx
  on public.tasks(assignee_id, status)
  where assignee_id is not null;

create index if not exists expert_reviews_project_idx
  on public.expert_reviews(project_id, created_at desc);

create index if not exists expert_reviews_expert_idx
  on public.expert_reviews(expert_id, status, created_at desc);

-- feedback has unique(project_id, user_id); ratings are listed newest first.
create index if not exists feedback_project_created_idx
  on public.feedback(project_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 4. Attachments
-- Listing a problem's media and finding objects that still need scanning.
-- ---------------------------------------------------------------------------
create index if not exists problem_media_problem_idx
  on public.problem_media(problem_id, created_at desc);

create index if not exists problem_media_pending_idx
  on public.problem_media(created_at)
  where scan_status = 'pending';

-- ---------------------------------------------------------------------------
-- 5. Notifications, grievances, deletion requests, consent, audit
-- notifications_user_idx(user_id, read, created_at desc) already serves the
-- inbox; this partial index keeps the unread badge count cheap.
-- ---------------------------------------------------------------------------
create index if not exists notifications_unread_idx
  on public.notifications(user_id, created_at desc)
  where not read;

create index if not exists grievances_status_idx
  on public.grievances(status, created_at desc);

create index if not exists grievances_user_idx
  on public.grievances(user_id, created_at desc)
  where user_id is not null;

create index if not exists deletion_requests_pending_idx
  on public.deletion_requests(due_by)
  where status = 'pending';

create index if not exists deletion_requests_user_idx
  on public.deletion_requests(user_id, requested_at desc);

create index if not exists consent_events_user_idx
  on public.consent_events(user_id, at desc)
  where user_id is not null;

create index if not exists audit_log_recent_idx
  on public.audit_log(at desc);

-- ---------------------------------------------------------------------------
-- 6. Intelligence: duplicate candidates and merges
-- problem_duplicate_candidates has unique(problem_id, candidate_id); the
-- reverse lookup (which problems point at a candidate) needs its own index.
-- ---------------------------------------------------------------------------
create index if not exists duplicate_candidates_candidate_idx
  on public.problem_duplicate_candidates(candidate_id);

-- ---------------------------------------------------------------------------
-- 7. Accountability: escalations and verifications
-- Existing: escalations_open_idx, escalations_problem_idx,
-- verifications_pending_idx, verifications_problem_idx.
-- Add verifier lookups ("my verifications") and review ordering.
-- ---------------------------------------------------------------------------
create index if not exists verifications_user_idx
  on public.solution_verifications(user_id, created_at desc);
-- Project lookups already use the unique(project_id, user_id) constraint index.

-- ---------------------------------------------------------------------------
-- 8. Ecosystem: marketplace, feasibility, emergency
-- Existing: applications_problem_idx, applications_user_idx,
-- applications_one_active_idx (partial unique), feasibility_project_idx,
-- emergency_status_idx, emergency_assignments_user_idx, emergency_offers_status_idx.
-- ---------------------------------------------------------------------------
-- Admin queue: pending applications oldest first.
create index if not exists applications_pending_idx
  on public.marketplace_applications(created_at)
  where status = 'pending';

create index if not exists feasibility_reports_problem_idx
  on public.feasibility_reports(problem_id, created_at desc);

create index if not exists feasibility_reviews_reviewer_idx
  on public.feasibility_reviews(reviewer_id, created_at desc);

create index if not exists emergency_offers_problem_idx
  on public.emergency_offers(problem_id, created_at desc)
  where problem_id is not null;

-- ---------------------------------------------------------------------------
-- 9. Rate limits
-- consume_rate_limit() deletes old windows by user_id + window_start.
-- The primary key is (user_id, action, window_start); add a window-only index
-- for the table-wide cleanup path.
-- ---------------------------------------------------------------------------
create index if not exists rate_limits_window_idx
  on public.rate_limits(window_start);

-- Refresh planner statistics for the tables whose indexes were added.
analyze public.problems;
analyze public.profiles;
analyze public.tasks;
analyze public.expert_reviews;
analyze public.feedback;
analyze public.problem_media;
analyze public.notifications;
analyze public.grievances;
analyze public.deletion_requests;
analyze public.marketplace_applications;
analyze public.emergency_offers;

commit;

-- ============================================================================
-- Verification (run manually after applying):
--
--   -- Public feed: expect an Index Scan on problems_public_feed_idx
--   explain (analyze, buffers)
--   select id, tracking_id, title, domain, category, status, urgency,
--          location_text, created_at
--   from public.problems
--   where not hidden and not sensitive and merged_into is null
--   order by created_at desc
--   limit 20;
--
--   -- Project board tasks: expect Index Scan on tasks_project_status_idx
--   explain (analyze, buffers)
--   select id, title, status, priority, deadline
--   from public.tasks
--   where project_id = '<project-uuid>'
--   order by created_at desc;
--
--   -- Unread notification count: expect Index Only Scan on notifications_unread_idx
--   explain (analyze, buffers)
--   select count(*) from public.notifications
--   where user_id = auth.uid() and not read;
-- ============================================================================

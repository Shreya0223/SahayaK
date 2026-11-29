-- ============================================================================
-- SahayaK — Phase 1: AI intelligence & smart challenge management
--
-- Apply AFTER docs/supabase/security.sql (it builds on profiles, problems,
-- problem_private, notifications, audit_log and the helper functions
-- public.is_admin() / public.log_event()).
--
-- What this migration adds
--   1. Duplicate candidates + human-reviewed merges (never automatic).
--   2. Expert-match suggestions with admin approval and member interest.
--   3. Coarse district-only geography for the public heatmap.
--
-- Security model
--   * AI output is written as *suggestions*; only an admin can merge reports
--     or approve a match. Members only ever see approved matches for themselves.
--   * A merge never deletes a report: the absorbed report keeps its row,
--     tracking_id, reporter_id and timestamps, and the primary row stores a
--     copy of the preserved report metadata.
--   * No exact coordinates are added. problems already stores location_text and
--     an optional geohash5 (~5 km cell); the map snaps to the district centroid
--     client-side.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 0. Extend problems with merge pointers and a coarse district column
-- ---------------------------------------------------------------------------
alter table public.problems
  add column if not exists district text;
alter table public.problems
  add column if not exists merged_into uuid references public.problems(id) on delete set null;
alter table public.problems
  add column if not exists merged_at timestamptz;

create index if not exists problems_district_idx on public.problems(district)
  where merged_into is null and not hidden;
create index if not exists problems_merged_idx on public.problems(merged_into)
  where merged_into is not null;

-- Backfill district from location_text for existing rows (best-effort, no
-- precise data: first comma segment only).
update public.problems
   set district = nullif(trim(split_part(location_text, ',', 1)), '')
 where district is null;

comment on column public.problems.district is
  'Coarse district used by the heatmap. Never a street, house or coordinate.';

-- ---------------------------------------------------------------------------
-- 1. Duplicate candidates (AI output, admin-reviewed)
-- ---------------------------------------------------------------------------
create table if not exists public.problem_duplicate_candidates (
  id uuid primary key default gen_random_uuid(),
  problem_id uuid not null references public.problems(id) on delete cascade,
  candidate_id uuid not null references public.problems(id) on delete cascade,
  similarity smallint not null check (similarity between 0 and 100),
  reasons jsonb not null default '[]'::jsonb check (jsonb_typeof(reasons) = 'array'),
  review_status text not null default 'pending'
    check (review_status in ('pending','merged','dismissed')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (problem_id, candidate_id),
  check (problem_id <> candidate_id)
);
alter table public.problem_duplicate_candidates enable row level security;
create index if not exists duplicate_candidates_pending_idx
  on public.problem_duplicate_candidates(review_status, similarity desc);

-- Only admins read the candidate queue; AI jobs write with the service role.
drop policy if exists duplicate_candidates_admin_select on public.problem_duplicate_candidates;
create policy duplicate_candidates_admin_select on public.problem_duplicate_candidates
  for select using (public.is_admin());

drop policy if exists duplicate_candidates_admin_insert on public.problem_duplicate_candidates;
create policy duplicate_candidates_admin_insert on public.problem_duplicate_candidates
  for insert with check (public.is_admin());

drop policy if exists duplicate_candidates_admin_update on public.problem_duplicate_candidates;
create policy duplicate_candidates_admin_update on public.problem_duplicate_candidates
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists duplicate_candidates_admin_delete on public.problem_duplicate_candidates;
create policy duplicate_candidates_admin_delete on public.problem_duplicate_candidates
  for delete using (public.is_admin());

-- ---------------------------------------------------------------------------
-- 2. Merge ledger (audit-friendly, human identity preserved)
-- ---------------------------------------------------------------------------
create table if not exists public.problem_merges (
  id uuid primary key default gen_random_uuid(),
  primary_problem_id uuid not null references public.problems(id) on delete cascade,
  duplicate_problem_id uuid not null unique references public.problems(id) on delete cascade,
  merged_by uuid not null references public.profiles(id),
  note text check (char_length(note) <= 500),
  preserved_reports jsonb not null default '[]'::jsonb,
  merged_at timestamptz not null default now(),
  check (primary_problem_id <> duplicate_problem_id)
);
alter table public.problem_merges enable row level security;
create index if not exists problem_merges_primary_idx
  on public.problem_merges(primary_problem_id);

drop policy if exists problem_merges_admin_select on public.problem_merges;
create policy problem_merges_admin_select on public.problem_merges
  for select using (public.is_admin());

-- No client writes: merging goes through public.merge_problem_reports().
drop policy if exists problem_merges_deny_write on public.problem_merges;
create policy problem_merges_deny_write on public.problem_merges
  for all using (false) with check (false);

-- Guard the merge columns against non-admin updates (RLS lets a reporter edit
-- their own problem row, which must never be able to fake a merge).
create or replace function public.problems_guard_intelligence()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Service-role maintenance jobs run without a JWT; authenticated admins pass.
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.merged_into is distinct from old.merged_into
     or new.merged_at is distinct from old.merged_at
     or new.district is distinct from old.district then
    raise exception 'merge fields are controlled by SahayaK staff';
  end if;
  return new;
end $$;

drop trigger if exists problems_guard_intelligence_trg on public.problems;
create trigger problems_guard_intelligence_trg
  before update on public.problems
  for each row execute function public.problems_guard_intelligence();

-- ---------------------------------------------------------------------------
-- 3. Expert matches
-- ---------------------------------------------------------------------------
create table if not exists public.expert_matches (
  id uuid primary key default gen_random_uuid(),
  problem_id uuid not null references public.problems(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  score smallint not null check (score between 0 and 100),
  reasons jsonb not null default '[]'::jsonb check (jsonb_typeof(reasons) = 'array'),
  role_fit text check (char_length(role_fit) <= 80),
  status text not null default 'suggested'
    check (status in ('suggested','approved','rejected','interested')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  interest_note text check (char_length(interest_note) <= 500),
  interested_at timestamptz,
  created_at timestamptz not null default now(),
  unique (problem_id, user_id)
);
alter table public.expert_matches enable row level security;

create index if not exists expert_matches_user_idx
  on public.expert_matches(user_id, status);
create index if not exists expert_matches_problem_idx
  on public.expert_matches(problem_id, status);
create index if not exists expert_matches_review_idx
  on public.expert_matches(status, score desc);

-- A member sees only their own approved/interested matches; a reporter sees
-- approved/interested matches on their own challenge; admins see everything.
drop policy if exists expert_matches_select on public.expert_matches;
create policy expert_matches_select on public.expert_matches for select
  using (
    public.is_admin()
    or (user_id = auth.uid() and status in ('approved','interested'))
    or (
      status in ('approved','interested')
      and exists (
        select 1 from public.problems p
        where p.id = problem_id and p.reporter_id = auth.uid()
      )
    )
  );

-- Suggestions/approvals are admin-only. The member's interest update is
-- funnelled through public.express_match_interest().
drop policy if exists expert_matches_admin_write on public.expert_matches;
create policy expert_matches_admin_write on public.expert_matches
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists expert_matches_deny_client_insert on public.expert_matches;
create policy expert_matches_deny_client_insert on public.expert_matches
  for insert with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- 4. RPC: merge two reports (admin only, never automatic)
-- ---------------------------------------------------------------------------
create or replace function public.merge_problem_reports(
  p_primary uuid,
  p_duplicate uuid,
  p_note text default null
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_primary public.problems%rowtype;
  v_duplicate public.problems%rowtype;
  v_reporter uuid;
  v_preserved jsonb;
begin
  if not public.is_admin() then
    raise exception 'only administrators can merge reports' using errcode = '42501';
  end if;
  if p_primary = p_duplicate then
    raise exception 'pick two different reports';
  end if;

  select * into v_primary from public.problems where id = p_primary for update;
  select * into v_duplicate from public.problems where id = p_duplicate for update;
  if v_primary.id is null or v_duplicate.id is null then
    raise exception 'report not found';
  end if;
  if v_primary.merged_into is not null or v_duplicate.merged_into is not null then
    raise exception 'one of these reports is already merged';
  end if;

  v_reporter := v_duplicate.reporter_id;

  -- Preserve the absorbed report's identity before hiding it.
  v_preserved := jsonb_build_array(jsonb_build_object(
    'problem_id', v_duplicate.id,
    'tracking_id', v_duplicate.tracking_id,
    'reporter_id', v_duplicate.reporter_id,
    'location_text', v_duplicate.location_text,
    'created_at', v_duplicate.created_at
  ));

  insert into public.problem_merges(
    primary_problem_id, duplicate_problem_id, merged_by, note, preserved_reports
  ) values (
    p_primary, p_duplicate, auth.uid(), nullif(left(coalesce(p_note,''), 500), ''), v_preserved
  );

  update public.problems
     set hidden = true,
         merged_into = p_primary,
         merged_at = now()
   where id = p_duplicate;

  -- Keep the primary visible and record that it absorbed another report.
  update public.problems
     set ai_flags = coalesce(ai_flags, '{}'::jsonb)
                    || jsonb_build_object('merged_reports',
                         coalesce(ai_flags->'merged_reports', '[]'::jsonb) || v_preserved)
   where id = p_primary;

  update public.problem_duplicate_candidates
     set review_status = 'merged', reviewed_by = auth.uid(), reviewed_at = now()
   where (problem_id = p_primary and candidate_id = p_duplicate)
      or (problem_id = p_duplicate and candidate_id = p_primary);

  insert into public.notifications(user_id, type, text, link)
  values (
    v_reporter,
    'system',
    'Your report ' || v_duplicate.tracking_id ||
      ' was linked to ' || v_primary.tracking_id ||
      ' after admin review. Your tracking ID and details are preserved.',
    '/problem/' || p_primary::text
  );

  perform public.log_event(
    'problem.merge',
    'problem',
    p_duplicate::text,
    jsonb_build_object('primary', p_primary, 'duplicate', p_duplicate,
                       'duplicate_tracking_id', v_duplicate.tracking_id,
                       'primary_tracking_id', v_primary.tracking_id)
  );
end $$;

revoke all on function public.merge_problem_reports(uuid, uuid, text) from public;
grant execute on function public.merge_problem_reports(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. RPC: dismiss a duplicate suggestion (admin)
-- ---------------------------------------------------------------------------
create or replace function public.dismiss_duplicate_candidate(p_candidate uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'only administrators can review duplicates' using errcode = '42501';
  end if;
  update public.problem_duplicate_candidates
     set review_status = 'dismissed', reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_candidate and review_status = 'pending';
  perform public.log_event('duplicate.dismiss', 'problem_duplicate', p_candidate::text, '{}'::jsonb);
end $$;

revoke all on function public.dismiss_duplicate_candidate(uuid) from public;
grant execute on function public.dismiss_duplicate_candidate(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. RPC: review an expert match (admin)
-- ---------------------------------------------------------------------------
create or replace function public.review_expert_match(p_match uuid, p_approve boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_match public.expert_matches%rowtype;
  v_problem public.problems%rowtype;
begin
  if not public.is_admin() then
    raise exception 'only administrators can review matches' using errcode = '42501';
  end if;

  select * into v_match from public.expert_matches where id = p_match for update;
  if v_match.id is null then raise exception 'match not found'; end if;
  if v_match.status <> 'suggested' then
    raise exception 'this match has already been reviewed';
  end if;

  update public.expert_matches
     set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_by = auth.uid(),
         reviewed_at = now()
   where id = p_match;

  if p_approve then
    select * into v_problem from public.problems where id = v_match.problem_id;
    insert into public.notifications(user_id, type, text, link)
    values (
      v_match.user_id,
      'match',
      'You were recommended for "' || left(v_problem.title, 90) ||
        '" (' || v_match.score || '% match). Review it and express interest.',
      '/matches'
    );
  end if;

  perform public.log_event(
    case when p_approve then 'match.approved' else 'match.rejected' end,
    'expert_match', p_match::text,
    jsonb_build_object('problem', v_match.problem_id, 'user', v_match.user_id, 'score', v_match.score)
  );
end $$;

revoke all on function public.review_expert_match(uuid, boolean) from public;
grant execute on function public.review_expert_match(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. RPC: member expresses interest (own approved match only)
-- ---------------------------------------------------------------------------
create or replace function public.express_match_interest(p_match uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_match public.expert_matches%rowtype;
  v_problem public.problems%rowtype;
  v_name text;
  v_admin uuid;
begin
  select * into v_match from public.expert_matches where id = p_match for update;
  if v_match.id is null then raise exception 'match not found'; end if;
  if v_match.user_id <> auth.uid() then
    raise exception 'this match is not assigned to you' using errcode = '42501';
  end if;
  if v_match.status <> 'approved' then
    raise exception 'this match is still awaiting admin approval';
  end if;

  update public.expert_matches
     set status = 'interested',
         interest_note = nullif(left(coalesce(p_note,''), 500), ''),
         interested_at = now()
   where id = p_match;

  select * into v_problem from public.problems where id = v_match.problem_id;
  select coalesce(nullif(trim(p.full_name), ''), 'A member') into v_name
    from public.profiles p where p.id = auth.uid();

  insert into public.notifications(user_id, type, text, link)
  values (
    v_problem.reporter_id,
    'match',
    v_name || ' offered to help solve your challenge: "' || left(v_problem.title, 90) || '"',
    '/problem/' || v_problem.id::text
  );

  for v_admin in select id from public.profiles where role = 'admin' loop
    insert into public.notifications(user_id, type, text, link)
    values (
      v_admin, 'match',
      v_name || ' expressed interest in "' || left(v_problem.title, 90) || '"',
      '/admin'
    );
  end loop;

  perform public.log_event(
    'match.interest', 'expert_match', p_match::text,
    jsonb_build_object('problem', v_match.problem_id, 'user', auth.uid())
  );
end $$;

revoke all on function public.express_match_interest(uuid, text) from public;
grant execute on function public.express_match_interest(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Public map view — district-level only, no contact or private fields
-- ---------------------------------------------------------------------------
create or replace view public.problem_map_points
with (security_invoker = true) as
select
  p.id,
  p.tracking_id,
  p.title,
  p.domain,
  p.category,
  p.status,
  p.urgency,
  p.priority,
  p.district,
  p.people_affected,
  p.created_at
from public.problems p
where not p.hidden
  and p.merged_into is null;

comment on view public.problem_map_points is
  'Public heatmap feed: district-level only. No coordinates, contact data or reporter identity.';

grant select on public.problem_map_points to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 9. Verification queries (run manually after applying)
-- ---------------------------------------------------------------------------
-- select count(*) as pending_duplicates from public.problem_duplicate_candidates where review_status = 'pending';
-- select count(*) as awaiting_review from public.expert_matches where status = 'suggested';
-- select id, tracking_id, merged_into from public.problems where merged_into is not null;
-- select * from public.problem_map_points limit 5;
--
-- RLS spot checks (run as an authenticated non-admin):
--   select * from public.expert_matches;  -- only own approved/interested rows
--   select * from public.problem_duplicate_candidates; -- 0 rows
--   select public.merge_problem_reports('<a>','<b>');  -- raises 42501

commit;

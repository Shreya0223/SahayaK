# SahayaK Phase 1 — AI intelligence & smart challenge management

Three connected capabilities, all built on the existing SahayaK data model and
branding. AI output is always a **suggestion**; a person approves it.

| Capability | Where users see it | Human decision |
| --- | --- | --- |
| Duplicate detection | Report a challenge → review step; Admin → Intelligence review | Citizen confirms it is distinct; admin merges or dismisses |
| Expert matching | Admin → Intelligence review; `/matches` | Admin approves a suggestion before the member is notified |
| Geographic heatmap | `/map` | Coarse district data only; no approval needed |

## 1. Duplicate detection

- `findDuplicateCandidates()` (`src/data/store.ts`) scores title + description
  tokens, category, domain and **district-level** location. Every hit carries
  `reasons` (shared terms, same category, same district) so the flag is
  explainable.
- The submission review step shows up to three existing challenges with their
  tracking IDs, locations and match reasons. Similarity **never blocks** a
  submission: the user confirms "this is a distinct problem" and the existing
  submit guard/rate limit still apply.
- Admin console → **Intelligence review → Duplicate reports** lists pairs above
  the threshold. Merging:
  - keeps the absorbed report row, its `tracking_id`, reporter and timestamps;
  - stores a copy of those details on the primary report (`mergedReports`);
  - hides the duplicate from discovery;
  - notifies the duplicate's reporter, preserving their tracking ID;
  - writes an audit entry with both tracking IDs.
- Server counterpart: `docs/supabase/phase1_intelligence.sql` —
  `problem_duplicate_candidates`, `problem_merges`,
  `merge_problem_reports()` (admin-only `security definer`).

## 2. Expert matching

- `expertCandidatesFor()` ranks students, faculty/researchers and industry
  experts by required skills, expertise, interests, domain, verification and
  district. Each candidate returns a score and plain-language `reasons`.
- Admins run **Suggest matches for analysed challenges**, then approve or
  dismiss each suggestion. Only approved matches are visible to members, and
  the member must explicitly express interest (with an optional note).
- Interested members notify admins and the reporter; reporters see the offer on
  `/matches`. Nothing creates a project or assigns work automatically.
- Server counterpart: `expert_matches`, `review_expert_match()`,
  `express_match_interest()` with RLS that shows a member only their own
  approved/interested rows.

## 3. Heatmap

- Leaflet + OpenStreetMap (`src/pages/ChallengeMap.tsx`). Markers are
  `circleMarker`s: colour = category, size/ring = priority (critical → low).
- Filters: domain, district, category, status. "Recurring challenge areas"
  counts districts with 2+ active reports; clicking one filters the map.
- Privacy: `src/lib/geo.ts` snaps each report to a district centroid with at
  most ±0.03° deterministic jitter (~3 km). Exact coordinates, house numbers
  and PIN codes are stripped at submission by `stripPreciseLocation()`. Public
  map data is exposed server-side as `problem_map_points` (no contact fields).

## Applying the database migration

1. Apply `docs/supabase/security.sql` first (base schema, RLS, storage).
2. Apply `docs/supabase/phase1_intelligence.sql` in the same project.
3. Verify with the queries at the bottom of the migration (admin sees pending
   duplicates/matches; non-admin sees no candidate queue; merge RPC raises
   `42501` for non-admins).
4. The AI worker (server-side, service role) writes candidate rows and match
   suggestions; admins act through the RPCs above.

## Current runtime note

The SPA still runs on its existing Zustand/localStorage data layer, so the three
features work end-to-end locally against that real app state (no dummy
fixtures). The SQL adds the production persistence, RLS and RPCs for the same
flows; wiring the client to Supabase tables requires the project env
(`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) and applying the two migrations.

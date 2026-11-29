# Phase 3 — Innovation & impact ecosystem

Three connected features built on the existing SahayaK challenge flow. They follow the
same pattern as Phases 1–2: working local demo behaviour backed by a production SQL
migration (`docs/supabase/phase3_ecosystem.sql`).

## 1. Solution feasibility checker

Route: **Project workspace → Feasibility tab** (`src/ui/FeasibilityPanel.tsx`).

- The project team, the reporter, faculty or an admin enters the proposal: cost, team
  size, timeline, technical readiness, resources, skills, expected reach and risks.
- `src/lib/feasibility.ts` scores six dimensions deterministically (cost, resources &
  expertise, technical, time, impact, risk), produces a weighted advisory score, a
  verdict, recommendations and risk notes.
- Reports are immutable snapshots: rerunning the assessment keeps history.
- Faculty/admins add a review (`endorsed`, `concerns`, `changes`) with a mandatory note.
  Self-review is blocked in both the store and the SQL RPC.
- The UI states everywhere that the AI score is advisory and never a final decision.

## 2. Problem-to-innovation marketplace

Route: **`/marketplace`** (`src/pages/Marketplace.tsx`).

- Lists approved challenges (visible, not merged, status Matched / In Progress / Expert
  Review / Validating / Solved). Search plus domain, category, district and expertise
  filters, with loading, empty and error/toast states.
- Institutions can express interest, submit a solution proposal (title, summary, budget,
  timeline) or request collaboration. One active application per institution/challenge.
- Applicants track status (pending / accepted / declined / withdrawn), see admin notes
  and can withdraw pending applications.
- Admins review all applications, accept partnerships or decline with a required reason;
  the applicant and challenge reporter are notified. Admin shortcuts live on
  `/admin`.

## 3. Disaster response mode

Route: **`/emergency`** (`src/pages/Emergency.tsx`).

- Prominent disclaimer plus one-tap helplines (112, 108, 1070): SahayaK supports, and
  does not replace, official emergency services.
- Report floods, storms, landslides, fire, drought or other emergencies with hazard,
  severity, people at risk, needs, a coarse safe point and a responder contact.
- Leaflet map using district-level, jittered coordinates (`coarsePoint`), filters for
  district, hazard, severity and status, and a severity-sorted incident list.
- Status lifecycle `reported → responding → help-arrived → closed`, limited to the
  reporter, an assigned responder or an admin. Cross-tab updates rehydrate the store
  and status ages refresh every 15 seconds.
- Admins assign verified partner organisations; volunteers and resources are offered
  globally or per incident. Contact details stay in `problem_private`; the page and
  the SQL view expose only coarse public data.

## Applying the migration

Run after the earlier migrations:

```text
docs/supabase/security.sql
docs/supabase/phase1_intelligence.sql
docs/supabase/phase2_accountability.sql
docs/supabase/phase3_ecosystem.sql
```

Then set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The migration adds RLS to
every table, append-only feasibility reports, scoped RPCs for reviews/decisions/emergency
status, notifications, audit logging and realtime publication for incidents and
applications. The demo continues to work locally without Supabase; nothing is written to
production until the migration is applied and the client is wired to these tables.

## Roles

| Action | Citizen / farmer | Student | Faculty | Industry / NGO | Admin |
| --- | --- | --- | --- | --- | --- |
| Generate feasibility report | reporter only | project team | project team | project team | yes |
| Review feasibility | – | – | yes (not own) | – | yes (not own) |
| Apply to a challenge | yes | yes | yes | yes | – |
| Decide applications | – | – | – | – | yes |
| Report emergency | yes | yes | yes | yes | yes |
| Update emergency status | reporter | reporter/assigned | reporter/assigned | reporter/assigned | yes |
| Assign responders | – | – | – | – | yes |

## Tests

`src/lib/ecosystem.test.ts` covers deterministic scoring, report permissions and
self-review blocking, application validation/duplicates/withdrawal, admin-only decisions,
notifications, emergency creation/privacy, responder permissions and help offers.

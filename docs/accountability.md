# SahayaK Phase 2 — smart reporting & community accountability

Three workflows that build on the existing report wizard, project workspace,
admin console and Supabase schema. Nothing is auto-approved: speech is editable,
verification needs evidence + an admin, and escalations are visible with history.

| Feature | Citizen-facing | Admin-facing |
| --- | --- | --- |
| Voice reporting | “Speak your problem” in report step 1 (English/Hindi), editable transcript | — |
| Community verification | Validation tab on the project: ratings, questions, photo evidence, status + history | Verification queue in admin console |
| Escalation | Reporter sees escalation notifications | Overdue list, SLA editor, reassign/acknowledge/resolve + history |

## 1. Voice reporting

- `src/lib/speech.ts` wraps the browser SpeechRecognition API (Chrome/Edge/
  Android Chrome). No audio is uploaded; only the transcript is used.
- `src/ui/VoiceInput.tsx` offers start/stop, English (India) / हिंदी, live
  interim text, and appends final phrases to the **editable** description.
- Failures are handled by code: permission denied, no microphone, no speech,
  network failure, unsupported browser and insecure origin each show an
  actionable message plus “type instead”. Manual text entry is always present.
- A suggestion button can use the first spoken sentence as the title; the
  citizen can edit both fields before submitting.
- The server stores no audio; transcripts go through the existing sanitisation
  and PII checks before the problem is saved.

## 2. Community verification

- Statuses: **Implemented** (solution shipped, no review yet) → **Awaiting
  Verification** (evidence submitted) → **Community Verified** (admin approved).
  Derived from real submissions by `verificationStateFor()`.
- Citizens (community roles, reporter, project team) answer: was it implemented,
  does it solve the problem, is it easy to use; add 1–5 satisfaction, a written
  account and photos/documents via the existing private upload pipeline.
- One verification per citizen per project. Duplicates and rejected resubmits
  are blocked with clear messages.
- Admin approval requires at least one evidence file, a rating, and the citizen
  not answering “not implemented”. Rejections require a reason. Every decision
  names the reviewer and timestamp and stays in the public verification history.
- Server: `solution_verifications`, `verification_evidence`, private
  `verification-evidence` bucket and `review_solution_verification()` RPC.

## 3. Automated escalation

- Deadlines come from `SlaConfig` (default: 48 h first response; critical 3 d,
  high 5 d, medium 7 d, low 10 d). Admins edit them in the admin console; changes
  are audited and apply to the next scan.
- `refreshEscalations()` runs on admin sign-in and on the admin dashboard. For
  every active challenge past its response/resolution deadline it creates one
  escalation (level 2 when more than double the commitment), notifies every
  admin, the project mentor and the reporter, and records history.
- Admin dashboard shows overdue challenges with days late, reason, level,
  assignee and the full history. Actions: acknowledge, reassign (admin or
  faculty), resolve with a note. All notify the reporter and are audited.
- Server: `escalation_policies` (single auditable row), `escalations`,
  `escalation_events`, plus `refresh_escalations()`, `acknowledge_escalation()`,
  `resolve_escalation()` and `reassign_escalation()`.
- `problems.createdAtISO` is stored for new submissions so SLA maths is exact;
  seed rows fall back to their display date.

## Applying the migration

1. Apply `docs/supabase/security.sql`, then `phase1_intelligence.sql`, then
   `phase2_accountability.sql`.
2. Verify as an admin:
   - `select public.refresh_escalations();` returns newly raised rows once.
   - Approving a verification with zero evidence raises an exception.
   - The private `verification-evidence` bucket is not publicly readable.
3. Run the evidence upload from the browser only after the bucket exists; the
   existing signed-URL uploader keeps files in the browser draft when storage is
   not configured and says so.

## Current runtime note

As in Phase 1, the SPA runs on its Zustand/localStorage data layer, so all three
workflows are functional locally with real app records (no fake submissions).
The SQL adds production tables, RLS enforcement, storage and RPCs. Applying the
migrations and configuring `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` is
required before these records persist to Supabase. Speech recognition depends on
the browser; unsupported browsers keep manual reporting fully available.

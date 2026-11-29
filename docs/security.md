# SahayaK security, privacy and reliability runbook

This document describes how to take the repository from the demo configuration to a
production deployment. Anything marked **PENDING CONFIG** requires access to the
Supabase project and cannot be completed from the frontend code.

---

## 1. Environment

| Variable | Where | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | build env | Project URL. Public. |
| `VITE_SUPABASE_ANON_KEY` | build env | **Publishable** (anon) key. Public by design; never put a service-role key in any `VITE_*` variable. |
| `VITE_GA_MEASUREMENT_ID` | build env | Optional, only loaded after analytics consent. |
| `SUPABASE_SERVICE_ROLE_KEY` | server/job only | Never in this repo, never in `VITE_*`. Used by the backup and deletion jobs. |

The client refuses to create a Supabase client without both variables unless the
existing demo project fallback is present. Demo OTP inbox keeps working when the
network is unavailable.

**PENDING CONFIG:** set the variables in Vercel (or your host) for each environment,
and rotate the publishable key if the current one has been shared publicly outside
the demo.

---

## 2. Database security

Apply `docs/supabase/security.sql` to a staging project first:

```bash
supabase link --project-ref <ref>
supabase db push                      # or paste the file in the SQL editor
```

What it enforces:

* RLS on every table. There is no table where a signed-in user can read another
  user's private data.
* `profiles.role` and `profiles.verified` are immutable for the user themselves
  (trigger `profiles_guard`); only admins can change them.
* Reporter contact details live in `problem_private`, readable only by the
  reporter, admins and active members of a project attached to that problem.
* Precise coordinates are not stored. `problems.location_text` is coarse
  (village / district); optional `geohash5` is a ~5 km cell.
* `problems_public` is a view with `security_invoker = true` used by public
  listings so private columns cannot be selected accidentally.
* `problem_media` metadata + private buckets; object paths must start with the
  uploader's UUID.
* Server-side atomic rate limiting through `consume_rate_limit(action, limit,
  window)` for feedback (10/h), media (40/h), grievances (5/h) and deletion
  requests (2/day).
* Audit log is insert-only for clients (`log_event` RPC, security definer) and
  select-only for admins.
* Deletion requests are 30-day, staff-executed, audited, and delete the
  `auth.users` row (cascades profile data).

### Verification queries

```sql
-- every table must have RLS
select tablename, rowsecurity from pg_tables
where schemaname = 'public' and not rowsecurity;

-- no policy should reference `true` for private tables
select tablename, policyname, cmd, qual from pg_policies
where schemaname = 'public' order by 1, 2;

-- storage buckets must be private
select id, public from storage.buckets;
```

Expected: first query returns zero rows, `storage.buckets.public` is `false` for all
three buckets.

---

## 3. Storage

Buckets: `problem-media` (images/video, 25 MiB), `problem-docs` (PDF/DOCX/TXT,
10 MiB), `avatars` (1.5 MiB). All private.

* Upload path: `{userId}/{problemId}/{uuid}-{safeName}`.
* The browser uploads directly to a **signed upload URL** obtained from Supabase;
  progress is real (XHR upload events).
* Reads use short-lived signed URLs issued after RLS allows the metadata row.
* **PENDING CONFIG:** enable a virus-scanning extension or an Edge Function that
  flips `problem_media.scan_status` to `clean`/`rejected`. The app never treats
  `pending` files as public.

---

## 4. Backups and recovery

Supabase Pro provides daily automatic backups. Configure in the dashboard:

1. **PITR** (point-in-time recovery) for production; retention ≥ 7 days.
2. Weekly `pg_dump` to an encrypted bucket in a different region:

```bash
pg_dump "$SUPABASE_DB_URL" --no-owner --format=custom \
  --file "sahayak-$(date +%F).dump"
age -r "$BACKUP_PUBLIC_KEY" -o "sahayak-$(date +%F).dump.age" "sahayak-$(date +%F).dump"
```

3. Storage objects are **not** included in database backups. Mirror the three
   buckets weekly with `supabase storage cp -r`.
4. Restore drill (quarterly, staging only):

```bash
pg_restore --clean --no-owner --dbname "$STAGING_DB_URL" sahayak-YYYY-MM-DD.dump
```

Record the restore duration and row counts in the ops log. **PENDING CONFIG:** the
bucket/age key and the schedule live outside this repository.

---

## 5. Error monitoring

The client keeps a bounded local error journal (`sahayak:errors`, 25 entries,
no PII, role only) and exposes it in the Admin console. Global
`error`/`unhandledrejection` handlers and the route error boundary write to it.
**PENDING CONFIG:** forward the same events to Sentry/GlitchTip by adding a DSN in
the host env — the hook is `reportError()` in `src/lib/monitoring.ts`.

---

## 6. Client-side protections (defence in depth, not a substitute for RLS)

* `sanitizeText` strips control characters and markup, enforces length limits.
* `stripPreciseLocation` removes coordinates / house numbers and warns the reporter.
* `containsPersonalData` flags phone/email/Aadhaar-like strings in free text.
* `withRetry` retries only transient failures (network, 408/425/429/5xx) with
  exponential backoff + jitter, abortable.
* `useSubmitGuard` blocks duplicate submissions and attaches an idempotency key.
* `clientRateLimit` mirrors the server limits so the UI fails fast; the server is
  authoritative.
* Drafts are stored locally and cleared after a successful submission.

---

## 7. Accessibility target (WCAG 2.2 AA)

* Skip link to `#main-content`; single `<main>` landmark.
* `html lang` switches with the language toggle (`en` / `hi`).
* Visible `:focus-visible` ring on all interactive elements; dialogs close on Esc
  and restore focus to the trigger.
* Form controls have programmatic labels; errors use `aria-invalid` +
  `aria-describedby` and are announced through `role="alert"`.
* Tables have captions and column scopes; the data table is keyboard operable.
* `prefers-reduced-motion` disables non-essential animation.
* Text contrast: body copy ≥ 4.5:1 (`text-pine-900/60` on cream), chips ≥ 4.5:1.
* **PENDING CONFIG:** run axe DevTools / Lighthouse and a screen-reader pass
  (NVDA + VoiceOver) on staging; automated checks cannot certify AA.

---

## 8. Test matrix (run per role)

| Flow | citizen | student | faculty | admin |
|---|---|---|---|---|
| Submit problem (rate-limited, duplicate-guarded) | ✅ | ❌ 403 | ❌ 403 | ❌ 403 |
| Read own private contact | ✅ | – | – | ✅ |
| Read others' contact | ❌ | ❌ | ❌ | ✅ |
| Upload media to own path | ✅ | – | – | ✅ |
| Read another user's object path | ❌ | ❌ | ❌ | ✅ |
| Change own role via API | ❌ trigger | ❌ | ❌ | ✅ |
| Create project | ❌ | ✅ | ✅ | ✅ |
| Submit expert review | ❌ | ❌ | ✅ | ✅ |
| Bulk route / archive problems | ❌ | ❌ | ❌ | ✅ |
| Complete deletion request | ❌ | ❌ | ❌ | ✅ |
| Read audit log | ❌ | ❌ | ❌ | ✅ |

**PENDING CONFIG:** execute this matrix against the staging project with two
accounts per role. Frontend-only checks are not sufficient evidence for RLS.

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity, AlertTriangle, BadgeCheck, CheckCircle2, Clock, Database, Eye, Flag, Lock,
  MapPin, Settings2, ShieldCheck, Trash2, UserX,
} from 'lucide-react'
import { useStore } from '@/data/store'
import type { GrievanceCategory } from '@/data/store'
import { SectionHeading, cx } from '@/ui/common'
import { useSeo } from '@/ui/useSeo'
import { openConsentManager } from '@/ui/ConsentManager'
import { VerifiedBadge } from '@/ui/VerifiedBadge'
import { POLICY_VERSION, clientRateLimit, containsPersonalData, formatWait, sanitizeMultiline } from '@/lib/security'
import { useSubmitGuard } from '@/lib/net'

const CATEGORIES: { id: GrievanceCategory; label: string; hint: string }[] = [
  { id: 'content', label: 'Harmful or false content', hint: 'Misleading problem data, spam or abusive posts' },
  { id: 'privacy', label: 'Privacy or data misuse', hint: 'Personal data exposed, precise location shown' },
  { id: 'harassment', label: 'Harassment or discrimination', hint: 'Behaviour towards a reporter, student or expert' },
  { id: 'accessibility', label: 'Accessibility barrier', hint: 'Something is unusable with a screen reader or keyboard' },
  { id: 'security', label: 'Security concern', hint: 'Suspicious account activity or a data breach' },
  { id: 'other', label: 'Something else', hint: 'Any other trust or safety issue' },
]

export default function Privacy() {
  useSeo({
    title: 'Privacy, trust & data rights',
    description: 'How SahayaK protects personal data, handles consent, verification, grievances and account deletion.',
    path: '/privacy',
  })
  const currentUser = useStore((s) => s.currentUser)
  const consent = useStore((s) => s.consent)
  const problems = useStore((s) => s.problems)
  const grievances = useStore((s) => s.grievances)
  const deletionRequests = useStore((s) => s.deletionRequests)
  const submitGrievance = useStore((s) => s.submitGrievance)
  const requestDataDeletion = useStore((s) => s.requestDataDeletion)
  const cancelDeletionRequest = useStore((s) => s.cancelDeletionRequest)
  const auditLog = useStore((s) => s.auditLog)
  const setToast = useStore((s) => s.setToast)
  const guard = useSubmitGuard<{ ok: boolean; message: string; id?: string }>()

  const [category, setCategory] = useState<GrievanceCategory>('content')
  const [message, setMessage] = useState('')
  const [aboutProblem, setAboutProblem] = useState('')
  const [grievanceError, setGrievanceError] = useState<string | null>(null)

  const [reason, setReason] = useState('')
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState(false)

  const myProblems = useMemo(
    () => problems.filter((p) => p.reporterId === currentUser?.id),
    [problems, currentUser],
  )
  const myGrievances = grievances.filter((g) => g.userId === currentUser?.id)
  const pendingDeletion = deletionRequests.find((d) => d.userId === currentUser?.id && d.status === 'pending')
  const myActivity = auditLog.filter((a) => a.actor === currentUser?.name).slice(0, 8)
  const piiFindings = containsPersonalData(message)

  const fileGrievance = async () => {
    setGrievanceError(null)
    if (!currentUser) { setGrievanceError('Sign in to file a grievance.'); return }
    if (sanitizeMultiline(message, 4000).length < 20) { setGrievanceError('Please describe the issue in at least 20 characters.'); return }
    const limit = clientRateLimit('grievance')
    if (!limit.allowed) { setGrievanceError(`Too many reports from this device. Try again in ${formatWait(limit.retryAfterMs)}.`); return }
    const result = await guard.run(async () => submitGrievance({ category, message, aboutProblem: aboutProblem || undefined }))
    if (!result) return
    if (!result.ok) { setGrievanceError(result.message); return }
    setMessage(''); setAboutProblem('')
    setToast(result.message, 'success')
  }

  const submitDeletion = async () => {
    setDeleteError(null)
    if (!currentUser) { setDeleteError('Sign in to request deletion.'); return }
    if (!deleteConfirm) { setDeleteError('Please confirm that you understand the 30-day deletion window.'); return }
    const limit = clientRateLimit('deletion_request')
    if (!limit.allowed) { setDeleteError(`A request was already made from this device. Try again in ${formatWait(limit.retryAfterMs)}.`); return }
    const result = await guard.run(async () => requestDataDeletion(reason))
    if (!result) return
    if (!result.ok) { setDeleteError(result.message); return }
    setReason(''); setDeleteConfirm(false)
    setToast(result.message, 'success')
  }

  return (
    <div className="container-p max-w-5xl py-8">
      <span className="chip border border-pine-700/20 bg-pine-100 px-3 py-1.5 text-pine-800">
        <ShieldCheck size={12} /> Trust centre · policy v{POLICY_VERSION}
      </span>
      <h1 className="mt-4 font-display text-2xl font-extrabold leading-tight tracking-tight text-pine-900 sm:text-3xl">Privacy, trust & your data rights</h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-pine-900/65">
        SahayaK connects real communities with students and experts. That only works if people trust how their
        information is handled. This page explains exactly what we store, what we never store, and how to exercise
        your rights.
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          { icon: MapPin, title: 'Coarse location only', body: 'Village or district. Coordinates, house numbers and PIN codes are stripped before saving.' },
          { icon: Lock, title: 'Contact details stay private', body: 'Shared only with admins and the active team working on your problem.' },
          { icon: Database, title: 'No patient identifiers', body: 'Healthcare submissions are workflow-only; personal health data is never requested.' },
        ].map(({ icon: Icon, title, body }) => (
          <div key={title} className="card p-4">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-pine-100 text-pine-800"><Icon size={16} /></span>
            <h2 className="mt-2 text-sm font-extrabold text-ink">{title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-pine-900/60">{body}</p>
          </div>
        ))}
      </div>

      {/* what we store */}
      <section className="mt-8" aria-labelledby="data-heading">
        <SectionHeading icon="📋" title="What we store and why" sub="Data minimisation is the default — if a feature does not need it, we do not keep it." />
        <div id="data-heading" className="card divide-y divide-pine-900/5">
          {[
            ['Account & profile', 'Name, role, district, skills/expertise (you choose them), verified email. Used for matching and access control.', 'Until you delete your account'],
            ['Problem reports', 'Title, description, domain, coarse location, urgency, people affected, optional attachments.', 'Retained while the problem is active + 24 months'],
            ['Private contact', 'Phone or email you provide for follow-up. Separated from the public problem record.', 'Until the problem closes or you ask us to delete it'],
            ['Activity & audit', 'Who changed what and when (status routing, reviews, moderation). Never private message content.', '24 months'],
            ['Consent records', 'Your analytics choice and policy version. Proves we honoured your choice.', '7 years (legal evidence)'],
          ].map(([title, body, retention]) => (
            <div key={title} className="grid gap-1 px-4 py-3 sm:grid-cols-[190px_1fr_150px] sm:items-start sm:gap-4">
              <div className="text-[13px] font-bold text-ink">{title}</div>
              <p className="text-xs leading-relaxed text-pine-900/65">{body}</p>
              <div className="text-[11px] font-semibold text-pine-900/45">{retention}</div>
            </div>
          ))}
        </div>
      </section>

      {/* consent */}
      <section className="mt-8" aria-labelledby="consent-heading">
        <SectionHeading icon="🍪" title="Consent & cookies" sub="Essential storage is required; analytics is opt-in and can be withdrawn anytime." />
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <h3 id="consent-heading" className="text-sm font-extrabold text-ink">Your current choice</h3>
            <p className="mt-0.5 text-xs text-pine-900/60">
              {consent
                ? `Analytics ${consent.analytics ? 'allowed' : 'declined'} · recorded ${new Date(consent.at).toLocaleDateString('en-IN')} · policy v${consent.version}`
                : 'No choice recorded yet — analytics stays off until you opt in.'}
            </p>
          </div>
          <button className="btn-secondary" onClick={openConsentManager}><Settings2 size={14} /> Manage preferences</button>
        </div>
      </section>

      {/* verification */}
      <section className="mt-8" aria-labelledby="verify-heading">
        <SectionHeading icon="✅" title="Verification indicators" sub="A badge always means a human checked evidence — it is never purchased or self-declared." />
        <div id="verify-heading" className="card grid gap-4 p-4 sm:grid-cols-3">
          <div>
            <VerifiedBadge status="verified" kind="organisation" />
            <p className="mt-1.5 text-[11px] leading-relaxed text-pine-900/60">Registration documents or a verifiable institutional email were reviewed by staff.</p>
          </div>
          <div>
            <VerifiedBadge status="verified" kind="expert" />
            <p className="mt-1.5 text-[11px] leading-relaxed text-pine-900/60">Professional credentials (e.g. NMC/ICAR registration) were checked before review privileges.</p>
          </div>
          <div>
            <VerifiedBadge status="pending" kind="organisation" />
            <p className="mt-1.5 text-[11px] leading-relaxed text-pine-900/60">Evidence submitted and under review. Pending organisations cannot approve clinical claims.</p>
          </div>
        </div>
      </section>

      {/* grievance */}
      <section className="mt-8" aria-labelledby="grievance-heading">
        <SectionHeading icon="🚩" title="Report a concern or grievance" sub="Content, privacy, harassment, accessibility or security — routed to the trust team, not the public feed." />
        <div className="card p-4">
          {!currentUser ? (
            <p className="text-sm text-pine-900/60">
              <Link to="/login" className="link">Sign in</Link> to file a grievance so we can update you on its outcome.
            </p>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); void fileGrievance() }} className="space-y-4">
              <fieldset>
                <legend className="label">What is this about?</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {CATEGORIES.map((c) => (
                    <label key={c.id} className={cx('flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 text-xs transition',
                      category === c.id ? 'border-pine-700 bg-pine-50' : 'border-pine-900/10 hover:border-pine-400')}>
                      <input type="radio" name="grievance-category" className="mt-0.5" checked={category === c.id} onChange={() => setCategory(c.id)} />
                      <span>
                        <span className="block font-bold text-ink">{c.label}</span>
                        <span className="block text-[11px] text-pine-900/55">{c.hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div>
                <label className="label" htmlFor="grievance-message">What happened?</label>
                <textarea id="grievance-message" className={cx('input min-h-24', grievanceError && 'border-rose-400')}
                  value={message} onChange={(e) => { setMessage(e.target.value); setGrievanceError(null) }}
                  maxLength={4000} aria-invalid={!!grievanceError}
                  aria-describedby={grievanceError ? 'grievance-error' : 'grievance-hint'}
                  placeholder="Be specific: what you saw, where, and when. Do not include other people's personal data." />
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span id="grievance-hint" className="text-pine-900/45">{message.length}/4000 · minimum 20 characters</span>
                  {piiFindings.length > 0 && (
                    <span className="flex items-center gap-1 font-semibold text-rose-700">
                      <AlertTriangle size={11} /> Looks like it contains {piiFindings.join(', ')} — please remove it
                    </span>
                  )}
                </div>
                {grievanceError && <p id="grievance-error" role="alert" className="mt-1 text-[11px] font-semibold text-rose-700">{grievanceError}</p>}
              </div>

              {myProblems.length > 0 && (
                <div>
                  <label className="label" htmlFor="grievance-problem">Related problem (optional)</label>
                  <select id="grievance-problem" className="input" value={aboutProblem} onChange={(e) => setAboutProblem(e.target.value)}>
                    <option value="">Not about a specific problem</option>
                    {myProblems.map((p) => <option key={p.id} value={p.id}>{p.trackingId ?? p.id} — {p.title.slice(0, 60)}</option>)}
                  </select>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-pine-900/45">We respond within 5 working days. Urgent safety issues are escalated same-day.</p>
                <button className="btn-primary" type="submit" disabled={guard.pending}>
                  <Flag size={14} /> {guard.pending ? 'Filing…' : 'File grievance'}
                </button>
              </div>
            </form>
          )}

          {myGrievances.length > 0 && (
            <div className="mt-5 border-t border-pine-900/10 pt-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-pine-900/50">Your previous reports</h3>
              <ul className="mt-2 space-y-2">
                {myGrievances.slice(0, 5).map((g) => (
                  <li key={g.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl bg-pine-900/[0.03] px-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12px] font-bold text-ink">{CATEGORIES.find((c) => c.id === g.category)?.label}</span>
                      <span className="block truncate text-[11px] text-pine-900/55">{g.message}</span>
                    </span>
                    <span className={cx('chip shrink-0', g.status === 'resolved' ? 'bg-pine-100 text-pine-800' : g.status === 'rejected' ? 'bg-rose-100 text-rose-700' : 'bg-peach-100 text-pine-900')}>
                      {g.status}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* deletion */}
      <section className="mt-8" aria-labelledby="delete-heading">
        <SectionHeading icon="🗑️" title="Delete your data" sub="A verified request removes your account, profile, contact details and personal drafts within 30 days." />
        <div id="delete-heading" className="card p-4">
          {!currentUser ? (
            <p className="text-sm text-pine-900/60"><Link to="/login" className="link">Sign in</Link> to request deletion.</p>
          ) : pendingDeletion ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Clock size={18} className="mt-0.5 shrink-0 text-peach-600" />
                <div>
                  <p className="text-sm font-bold text-ink">Deletion request in progress</p>
                  <p className="text-xs text-pine-900/60">
                    Requested {new Date(pendingDeletion.requestedAt).toLocaleDateString('en-IN')} · completes by{' '}
                    {new Date(pendingDeletion.dueBy).toLocaleDateString('en-IN')}. You can cancel until it is executed.
                  </p>
                </div>
              </div>
              <button className="btn-secondary" onClick={() => cancelDeletionRequest(pendingDeletion.id)}>Cancel request</button>
            </div>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); void submitDeletion() }} className="space-y-3">
              <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-[12px] leading-relaxed text-rose-800">
                <UserX size={16} className="mt-0.5 shrink-0" />
                <span>
                  This cannot be undone after the 30-day window. Problems you reported are anonymised, not deleted,
                  because teams may still be solving them. Audit records required by law are retained without your identity.
                </span>
              </div>
              <div>
                <label className="label" htmlFor="delete-reason">Reason (optional)</label>
                <textarea id="delete-reason" className="input min-h-16" maxLength={1000} value={reason}
                  onChange={(e) => setReason(e.target.value)} placeholder="Helps us understand what went wrong — never used to deny a lawful request." />
              </div>
              <label className="flex cursor-pointer items-start gap-2 text-xs text-pine-900/70">
                <input type="checkbox" className="mt-0.5" checked={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.checked)} />
                I understand my account and personal data will be deleted within 30 days.
              </label>
              {deleteError && <p role="alert" className="text-[11px] font-semibold text-rose-700">{deleteError}</p>}
              <button className="btn-danger" type="submit" disabled={guard.pending}>
                <Trash2 size={14} /> {guard.pending ? 'Submitting…' : 'Request deletion'}
              </button>
            </form>
          )}
        </div>
      </section>

      {/* activity */}
      <section className="mt-8" aria-labelledby="activity-heading">
        <SectionHeading icon="🕘" title="Your activity history" sub="Every status change, review and moderation action is recorded in the audit trail." />
        <div id="activity-heading" className="card p-4">
          {myActivity.length === 0 ? (
            <p className="text-sm text-pine-900/55">Nothing recorded yet for this account.</p>
          ) : (
            <ol className="space-y-2">
              {myActivity.map((a) => (
                <li key={a.id} className="flex items-start gap-2 text-xs">
                  <Activity size={13} className="mt-0.5 shrink-0 text-pine-600" />
                  <span className="min-w-0 flex-1 text-pine-900/70">{a.action}</span>
                  <span className="shrink-0 text-pine-900/40">{a.at}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-pine-900/45">
            <Eye size={11} /> Need a complete export? Email the trust team from your registered address.
          </p>
        </div>
      </section>

      <div className="mt-8 flex flex-wrap items-center gap-3 rounded-2xl border border-pine-700/20 bg-pine-100/60 p-4 text-xs text-pine-900/70">
        <BadgeCheck size={16} className="shrink-0 text-pine-700" />
        <span className="min-w-0 flex-1">
          Questions about this notice? Use the grievance form above, or see the security runbook in
          <code className="mx-1 rounded bg-paper px-1 py-0.5 text-[10px]">docs/security.md</code> for how access control and backups are verified.
        </span>
        <CheckCircle2 size={16} className="shrink-0 text-pine-600" />
      </div>
    </div>
  )
}

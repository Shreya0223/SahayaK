import { useMemo, useState } from 'react'
import { BadgeCheck, Camera, CheckCircle2, Clock, ShieldCheck, Star, XCircle } from 'lucide-react'
import { isCommunity, useStore, verificationStateFor } from '@/data/store'
import type { Project, VerificationAnswers, VerificationState } from '@/data/types'
import AttachmentField, { uploadAttachments } from './AttachmentField'
import type { PickedAttachment } from './AttachmentField'
import { cx } from './common'
import { VerifiedBadge } from './VerifiedBadge'

const STATE_TONE: Record<VerificationState, string> = {
  Implemented: 'bg-peach-100 text-pine-900',
  'Awaiting Verification': 'bg-royal-100 text-royal-800',
  'Community Verified': 'bg-pine-100 text-pine-800',
}

const STATE_ICON: Record<VerificationState, typeof Clock> = {
  Implemented: Clock,
  'Awaiting Verification': ShieldCheck,
  'Community Verified': BadgeCheck,
}

const DEFAULT_ANSWERS: VerificationAnswers = { implemented: 'Yes', solvesProblem: 'Yes', easyToUse: 'Partly' }

const QUESTIONS: { key: keyof VerificationAnswers; label: string; options: VerificationAnswers['implemented'][] }[] = [
  { key: 'implemented', label: 'Was the solution actually implemented where you live or work?', options: ['Yes', 'Partly', 'No'] },
  { key: 'solvesProblem', label: 'Does it solve the problem it was built for?', options: ['Yes', 'Partly', 'No'] },
  { key: 'easyToUse', label: 'Can people use it without extra help?', options: ['Yes', 'Partly', 'No'] },
]

export default function CommunityVerification({ project }: { project: Project }) {
  const currentUser = useStore((s) => s.currentUser)
  const users = useStore((s) => s.users)
  const problems = useStore((s) => s.problems)
  const verifications = useStore((s) => s.verifications)
  const submitVerification = useStore((s) => s.submitVerification)
  const reviewVerification = useStore((s) => s.reviewVerification)
  const [rating, setRating] = useState(4)
  const [answers, setAnswers] = useState<VerificationAnswers>(DEFAULT_ANSWERS)
  const [comment, setComment] = useState('')
  const [attachments, setAttachments] = useState<PickedAttachment[]>([])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notes, setNotes] = useState<Record<string, string>>({})

  const problem = problems.find((p) => p.id === project.problemId)
  const rows = useMemo(
    () => verifications.filter((v) => v.projectId === project.id),
    [verifications, project.id],
  )
  const implemented = project.solutionStatus === 'Solved' || project.stage === 'Deployment' || problem?.status === 'Solved'
  const state = verificationStateFor(project.problemId, verifications, implemented)
  const isAdmin = currentUser?.role === 'admin'
  const canVerify = !!currentUser && (
    isCommunity(currentUser.role) || project.team.includes(currentUser.id) || problem?.reporterId === currentUser.id
  )
  const myExisting = rows.find((v) => v.userId === currentUser?.id && v.status !== 'rejected')

  const submit = async () => {
    if (busy) return
    setBusy(true)
    try {
      // Upload evidence first so the admin reviews real, stored files when storage is configured.
      if (attachments.length) {
        const next = [...attachments]
        for (const item of attachments) {
          await uploadAttachments([item], project.problemId, (id, patch) => {
            const i = next.findIndex((a) => a.id === id)
            if (i >= 0) next[i] = { ...next[i], ...patch }
          })
        }
        setAttachments(next)
        const failed = next.filter((a) => a.status === 'failed')
        if (failed.length) {
          useStore.getState().setToast(`${failed.length} evidence file(s) failed to upload — retry or submit without them`, 'error')
          return
        }
        const evidence = next.map((a) => ({
          id: a.id, name: a.name, kind: a.kind, size: a.size, path: a.path,
        }))
        const res = submitVerification({ projectId: project.id, rating, answers, comment, evidence })
        useStore.getState().setToast(res.message, res.ok ? 'success' : 'error')
        if (res.ok) { setOpen(false); setComment(''); setAttachments([]); setRating(4); setAnswers(DEFAULT_ANSWERS) }
        return
      }
      const res = submitVerification({ projectId: project.id, rating, answers, comment, evidence: [] })
      useStore.getState().setToast(res.message, res.ok ? 'success' : 'error')
      if (res.ok) { setOpen(false); setComment(''); setRating(4); setAnswers(DEFAULT_ANSWERS) }
    } finally {
      setBusy(false)
    }
  }

  const review = async (id: string, decision: 'approved' | 'rejected') => {
    const res = await reviewVerification(id, decision, notes[id])
    useStore.getState().setToast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) setNotes((n) => ({ ...n, [id]: '' }))
  }

  const Icon = state ? STATE_ICON[state] : Clock

  return (
    <div className="card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-extrabold text-ink">
            <ShieldCheck size={16} className="text-pine-700" /> Community verification
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-pine-900/55">
            Citizens who used the solution answer verification questions, attach evidence and rate their satisfaction.
            An admin reviews every submission — verification is never automatic.
          </p>
        </div>
        {state && (
          <span className={cx('chip', STATE_TONE[state])}>
            <Icon size={12} /> {state}
          </span>
        )}
      </div>

      {state === 'Awaiting Verification' && (
        <p className="mt-3 rounded-xl bg-royal-50 px-3 py-2 text-[11px] font-semibold text-navy">
          Evidence has been submitted and is awaiting administrator review. The solution is not marked verified yet.
        </p>
      )}
      {state === 'Community Verified' && (
        <p className="mt-3 rounded-xl bg-pine-50 px-3 py-2 text-[11px] font-semibold text-pine-800">
          Verified by citizens with photo/document evidence, reviewed and approved by an administrator.
        </p>
      )}

      {/* history */}
      <div className="mt-4">
        <div className="text-[10px] font-extrabold uppercase tracking-widest text-pine-900/40">Transparent verification history</div>
        {rows.length === 0 ? (
          <p className="mt-1 text-[12px] text-pine-900/55">No verification submitted yet.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {rows.map((v) => {
              const u = users.find((x) => x.id === v.userId)
              return (
                <li key={v.id} className="rounded-xl border border-pine-900/10 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-ink">{u?.name ?? 'Community member'}</span>
                    <span className={cx('chip text-[10px]',
                      v.status === 'approved' ? 'bg-pine-100 text-pine-800'
                        : v.status === 'rejected' ? 'bg-rose-100 text-rose-700'
                          : 'bg-royal-100 text-royal-800')}>
                      {v.status === 'pending' ? 'Awaiting verification' : v.status === 'approved' ? 'Community verified' : 'Not verified'}
                    </span>
                    <span className="flex items-center gap-0.5" aria-label={`${v.rating} out of 5`}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} size={11} className={n <= v.rating ? 'fill-peach-300 text-peach-300' : 'text-pine-900/25'} />
                      ))}
                    </span>
                    <span className="ml-auto text-[10px] text-pine-900/45">{v.at}</span>
                  </div>
                  <p className="mt-1 text-[12px] text-pine-900/70">{v.comment}</p>
                  <div className="mt-1 flex flex-wrap gap-1 text-[10px] text-pine-900/55">
                    <span className="chip bg-pine-900/5">Implemented: {v.answers.implemented}</span>
                    <span className="chip bg-pine-900/5">Solves problem: {v.answers.solvesProblem}</span>
                    <span className="chip bg-pine-900/5">Easy to use: {v.answers.easyToUse}</span>
                    {v.evidence.length > 0
                      ? <span className="chip bg-pine-100 text-pine-800"><Camera size={10} /> {v.evidence.length} evidence file(s)</span>
                      : <span className="chip bg-peach-100 text-pine-900">No evidence attached</span>}
                  </div>
                  {v.evidence.length > 0 && (
                    <ul className="mt-1 flex flex-wrap gap-1 text-[10px] text-pine-900/50">
                      {v.evidence.map((e) => <li key={e.id} className="truncate">📎 {e.name}</li>)}
                    </ul>
                  )}
                  {v.reviewedBy && (
                    <p className="mt-1 text-[10px] text-pine-900/50">
                      Reviewed by {v.reviewedBy} · {v.reviewedAt}
                      {v.reviewNote ? ` — “${v.reviewNote}”` : ''}
                    </p>
                  )}
                  {/* admin review */}
                  {isAdmin && v.status === 'pending' && (
                    <div className="mt-2 rounded-lg bg-pine-900/[0.03] p-2">
                      <label htmlFor={`vr-${v.id}`} className="text-[10px] font-bold text-pine-900/60">
                        Review note {v.evidence.length === 0 ? '(approval blocked: no evidence)' : ''}
                      </label>
                      <textarea
                        id={`vr-${v.id}`} rows={2} className="input mt-1 w-full text-xs"
                        value={notes[v.id] ?? ''}
                        onChange={(e) => setNotes((n) => ({ ...n, [v.id]: e.target.value }))}
                        placeholder="What did you check? Required when rejecting."
                      />
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        <button className="btn-primary text-[11px]" onClick={() => void review(v.id, 'approved')}>
                          <CheckCircle2 size={12} /> Approve verification
                        </button>
                        <button className="btn-ghost text-[11px]" onClick={() => void review(v.id, 'rejected')}>
                          <XCircle size={12} /> Reject
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* citizen form */}
      {canVerify && !myExisting && !isAdmin && (
        <div className="mt-4">
          {!open ? (
            <button className="btn-primary text-xs" onClick={() => setOpen(true)}>
              <ShieldCheck size={13} /> Verify this solution
            </button>
          ) : (
            <div className="rounded-2xl border border-pine-200 bg-pine-50/40 p-4">
              <div className="text-sm font-extrabold text-pine-900">Your verification</div>
              <p className="mt-1 text-[11px] text-pine-900/55">
                Only submit if you have actually used the solution. Photos or documents are required for admin approval.
              </p>

              <div className="mt-3">
                <div className="text-[11px] font-bold text-pine-900/65">Satisfaction rating</div>
                <div className="mt-1 flex gap-1" role="radiogroup" aria-label="Satisfaction rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`}
                      onClick={() => setRating(n)}
                      className="rounded p-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-pine-700"
                    >
                      <Star size={20} className={n <= rating ? 'fill-peach-300 text-peach-300' : 'text-pine-900/25'} />
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 space-y-3">
                {QUESTIONS.map((q) => (
                  <fieldset key={q.key}>
                    <legend className="text-[11px] font-semibold text-pine-900/65">{q.label}</legend>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {q.options.map((opt) => (
                        <label key={opt} className={cx('cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-bold ring-1',
                          answers[q.key] === opt ? 'bg-pine-800 text-paper ring-pine-800' : 'bg-paper text-pine-900/60 ring-pine-900/10')}>
                          <input
                            type="radio" className="sr-only" name={`q-${q.key}`} value={opt}
                            checked={answers[q.key] === opt}
                            onChange={() => setAnswers((a) => ({ ...a, [q.key]: opt }))}
                          />
                          {opt}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>

              <label htmlFor="vf-comment" className="mt-3 block text-[11px] font-bold text-pine-900/65">
                What did you use, and what changed? (min 20 characters)
              </label>
              <textarea
                id="vf-comment" className="input mt-1 min-h-20 w-full" rows={3} maxLength={1500}
                value={comment} onChange={(e) => setComment(e.target.value)}
                placeholder="e.g. Used the alert every week for two months at my farm; spoilage dropped and the message was easy to understand."
              />

              <div className="mt-3">
                <div className="mb-1.5 text-[11px] font-bold text-pine-900/65">Supporting photographs or evidence</div>
                <AttachmentField
                  items={attachments}
                  onChange={setAttachments}
                  onError={(m) => useStore.getState().setToast(m, 'error')}
                />
                <p className="mt-1 text-[10px] text-pine-900/50">Evidence is required before an admin can approve verification.</p>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-primary text-xs" disabled={busy || comment.trim().length < 20} onClick={() => void submit()}>
                  {busy ? 'Submitting…' : 'Submit for admin review'}
                </button>
                <button className="btn-ghost text-xs" onClick={() => setOpen(false)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}

      {myExisting && (
        <p className="mt-3 flex items-center gap-2 text-[11px] font-semibold text-pine-900/60">
          <VerifiedBadge status="pending" kind="account" /> Your verification is recorded — {myExisting.status === 'approved' ? 'approved' : 'awaiting admin review'}.
        </p>
      )}

      {!canVerify && !isAdmin && (
        <p className="mt-3 text-[11px] text-pine-900/50">
          Verification is open to community members, the reporter and the project team who used the solution.
        </p>
      )}
    </div>
  )
}

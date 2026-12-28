import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Clock, History, RefreshCw, ShieldCheck, UserCog, XCircle } from 'lucide-react'
import { useStore } from '@/data/store'
import type { VerificationDecision } from '@/data/types'
import { SectionHeading, cx } from './common'

export default function AccountabilityReview() {
  const problems = useStore((s) => s.problems)
  const users = useStore((s) => s.users)
  const verifications = useStore((s) => s.verifications)
  const escalations = useStore((s) => s.escalations)
  const sla = useStore((s) => s.sla)
  const refreshEscalations = useStore((s) => s.refreshEscalations)
  const acknowledgeEscalation = useStore((s) => s.acknowledgeEscalation)
  const resolveEscalation = useStore((s) => s.resolveEscalation)
  const reassignEscalation = useStore((s) => s.reassignEscalation)
  const reviewVerification = useStore((s) => s.reviewVerification)
  const setSla = useStore((s) => s.setSla)

  const [draftSla, setDraftSla] = useState(sla)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [reassignTo, setReassignTo] = useState<Record<string, string>>({})

  useEffect(() => { setDraftSla(sla) }, [sla])
  useEffect(() => {
    // Scan once when an admin opens the dashboard; duplicates are prevented in the store.
    void refreshEscalations()
  }, [refreshEscalations])

  const openEscalations = useMemo(
    () => escalations.filter((e) => e.status !== 'resolved').sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    [escalations],
  )
  const pendingVerifications = verifications.filter((v) => v.status === 'pending')
  const resolved = escalations.filter((e) => e.status === 'resolved')
  const assignable = users.filter((u) => u.role === 'admin' || u.role === 'faculty')

  const daysLate = (dueAt: string) => Math.max(1, Math.ceil((Date.now() - Date.parse(dueAt)) / 86400000))

  const review = async (id: string, decision: VerificationDecision) => {
    if (decision === 'pending') return
    const res = await reviewVerification(id, decision, notes[id])
    useStore.getState().setToast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) setNotes((n) => ({ ...n, [id]: '' }))
  }

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-ink">
            <Clock size={16} className="text-pine-700" /> Accountability & verification
          </h2>
          <p className="mt-1 text-xs text-pine-900/55">
            Reply/resolution deadlines, overdue escalations and citizen verification evidence — all human-reviewed.
          </p>
        </div>
        <div className="flex gap-2 text-[11px] font-bold">
          <span className="chip bg-rose-100 text-rose-800">{openEscalations.length} overdue</span>
          <span className="chip bg-royal-100 text-royal-800">{pendingVerifications.length} verification(s)</span>
          <span className="chip bg-pine-100 text-pine-800">{resolved.length} resolved</span>
        </div>
      </div>

      {/* SLA configuration */}
      <div className="card mt-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-ink">Review & response deadlines</div>
          <span className="text-[10px] text-pine-900/45">Applies to the next escalation scan</span>
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {([
            ['responseHours', 'First response (hours)', 1, 720],
            ['criticalDays', 'Critical (days)', 1, 90],
            ['highDays', 'High (days)', 1, 90],
            ['mediumDays', 'Medium (days)', 1, 120],
            ['lowDays', 'Low (days)', 1, 180],
          ] as const).map(([key, label, min, max]) => (
            <label key={key} className="text-[10px] font-bold text-pine-900/55">
              {label}
              <input
                type="number" min={min} max={max} className="input mt-0.5 w-full py-1 text-xs"
                value={draftSla[key]}
                onChange={(e) => setDraftSla((d) => ({ ...d, [key]: Number(e.target.value) }))}
              />
            </label>
          ))}
          <div className="flex items-end gap-1.5">
            <button className="btn-primary w-full justify-center py-1.5 text-[11px]" onClick={() => setSla(draftSla)}>
              Save
            </button>
            <button
              className="btn-secondary px-2 py-1.5 text-[11px]"
              onClick={() => void refreshEscalations()}
              aria-label="Scan for overdue challenges now"
            >
              <RefreshCw size={12} />
            </button>
          </div>
        </div>
      </div>

      {/* escalations */}
      <div className="mt-4 space-y-2.5">
        {openEscalations.length === 0 && (
          <div className="card p-5 text-sm text-pine-900/55">
            No overdue challenges right now. The scan checks every active problem against the deadlines above.
          </div>
        )}
        {openEscalations.map((e) => {
          const p = problems.find((x) => x.id === e.problemId)
          const assigned = users.find((u) => u.id === e.assignedTo)
          return (
            <div key={e.id} className="card border-rose-200/70 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={cx('chip', e.level === 2 ? 'bg-rose-100 text-rose-800' : 'bg-peach-100 text-pine-900')}>
                      <AlertTriangle size={11} /> Level {e.level}
                    </span>
                    <span className="chip bg-pine-900/5 text-pine-900/60">{daysLate(e.dueAt)} days late</span>
                    <span className="chip bg-pine-900/5 text-pine-900/60">{e.status}</span>
                    {assigned && <span className="chip bg-royal-100 text-royal-800"><UserCog size={11} /> {assigned.name}</span>}
                  </div>
                  <Link to={p ? `/problem/${p.id}` : '/admin'} className="mt-1 block text-[13px] font-extrabold leading-snug text-ink hover:text-pine-700">
                    {p?.title ?? 'Challenge unavailable'}
                  </Link>
                  <p className="mt-0.5 text-[11px] text-pine-900/60">{e.reason}</p>
                  <p className="text-[10px] text-pine-900/45">Due {new Date(e.dueAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · raised {new Date(e.createdAt).toLocaleDateString('en-IN')}</p>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                {e.status === 'open' && (
                  <button className="btn-secondary text-[11px]" onClick={() => void acknowledgeEscalation(e.id)}>
                    <ShieldCheck size={12} /> Acknowledge
                  </button>
                )}
                <select
                  aria-label="Reassign escalation"
                  className="input w-auto py-1 text-[11px]"
                  value={reassignTo[e.id] ?? e.assignedTo ?? ''}
                  onChange={(ev) => setReassignTo((r) => ({ ...r, [e.id]: ev.target.value }))}
                >
                  <option value="">Reassign to…</option>
                  {assignable.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.role}</option>)}
                </select>
                <button
                  className="btn-ghost text-[11px]"
                  disabled={!reassignTo[e.id]}
                  onClick={() => void reassignEscalation(e.id, reassignTo[e.id], notes[e.id])}
                >
                  Assign
                </button>
                <button
                  className="btn-ghost text-[11px]"
                  onClick={() => void resolveEscalation(e.id, notes[e.id] || 'Resolved by administrator')}
                >
                  <CheckCircle2 size={12} /> Resolve
                </button>
              </div>

              <details className="mt-2">
                <summary className="flex cursor-pointer items-center gap-1 text-[10px] font-bold text-pine-900/50">
                  <History size={11} /> Escalation history ({e.history.length})
                </summary>
                <ol className="mt-1.5 space-y-1 border-l border-pine-900/10 pl-3 text-[10px] text-pine-900/60">
                  {e.history.map((h) => (
                    <li key={h.id}>
                      <b>{h.action}</b> · {h.actorName} · {h.at}
                      {h.note ? ` — ${h.note}` : ''}
                    </li>
                  ))}
                </ol>
              </details>
            </div>
          )
        })}
      </div>

      {/* verification review */}
      <div className="mt-6">
        <SectionHeading icon="🛡️" title="Community verification queue" sub="Approve only with evidence — otherwise mark and explain" />
        <div className="space-y-2.5">
          {pendingVerifications.length === 0 && (
            <div className="card p-5 text-sm text-pine-900/55">No verification submissions awaiting review.</div>
          )}
          {pendingVerifications.map((v) => {
            const u = users.find((x) => x.id === v.userId)
            const p = problems.find((x) => x.id === v.problemId)
            return (
              <div key={v.id} className="card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-extrabold text-ink">{u?.name ?? 'Community member'}</span>
                  <span className="chip bg-royal-100 text-royal-800">{v.rating}/5 satisfaction</span>
                  <span className={cx('chip', v.evidence.length ? 'bg-pine-100 text-pine-800' : 'bg-rose-100 text-rose-700')}>
                    {v.evidence.length ? `${v.evidence.length} evidence file(s)` : 'No evidence'}
                  </span>
                  <span className="ml-auto text-[10px] text-pine-900/45">{v.at}</span>
                </div>
                <Link to={p ? `/problem/${p.id}` : '/admin'} className="mt-1 block text-[12px] font-bold text-pine-800 hover:underline">
                  {p?.title ?? 'Challenge'}
                </Link>
                <p className="mt-1 text-[12px] text-pine-900/70">{v.comment}</p>
                <div className="mt-1 flex flex-wrap gap-1 text-[10px] text-pine-900/55">
                  <span className="chip bg-pine-900/5">Implemented: {v.answers.implemented}</span>
                  <span className="chip bg-pine-900/5">Solves: {v.answers.solvesProblem}</span>
                  <span className="chip bg-pine-900/5">Easy: {v.answers.easyToUse}</span>
                </div>
                {v.evidence.length > 0 && (
                  <ul className="mt-1 flex flex-wrap gap-2 text-[10px] text-pine-900/55">
                    {v.evidence.map((e) => <li key={e.id}>📎 {e.name}</li>)}
                  </ul>
                )}
                <textarea
                  className="input mt-2 w-full text-xs" rows={2}
                  aria-label="Review note"
                  value={notes[v.id] ?? ''}
                  onChange={(e) => setNotes((n) => ({ ...n, [v.id]: e.target.value }))}
                  placeholder="What evidence did you check? Required when rejecting."
                />
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <button className="btn-primary text-[11px]" onClick={() => void review(v.id, 'approved')}>
                    <CheckCircle2 size={12} /> Approve
                  </button>
                  <button className="btn-ghost text-[11px]" onClick={() => void review(v.id, 'rejected')}>
                    <XCircle size={12} /> Reject with reason
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

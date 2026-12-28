import { useMemo, useState } from 'react'
import { CheckCircle2, Clock, Gauge, Pencil, RefreshCw, ShieldAlert, Sparkles, Users, Wallet } from 'lucide-react'
import { useStore } from '@/data/store'
import { assessFeasibility } from '@/lib/feasibility'
import type { FeasibilityDecision, FeasibilityInput, Project, TechnicalReadiness } from '@/data/types'
import { Bar, cx } from './common'

const COST_STEPS = [
  { label: 'Under ₹25k', value: 15_000 },
  { label: '₹1 lakh', value: 100_000 },
  { label: '₹5 lakh', value: 500_000 },
  { label: '₹20 lakh', value: 2_000_000 },
  { label: '₹1 crore+', value: 10_000_000 },
]

const READINESS: { value: TechnicalReadiness; label: string; hint: string }[] = [
  { value: 'proven', label: 'Proven', hint: 'Used in similar conditions' },
  { value: 'prototype', label: 'Prototype', hint: 'Works in lab / limited field' },
  { value: 'research', label: 'Research', hint: 'Open technical questions' },
]

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

const SCORE_LABELS: { key: keyof ReturnType<typeof assessFeasibility>['scores']; label: string }[] = [
  { key: 'cost', label: 'Cost' },
  { key: 'resources', label: 'Resources & expertise' },
  { key: 'technical', label: 'Technical feasibility' },
  { key: 'time', label: 'Implementation time' },
  { key: 'impact', label: 'Community impact' },
  { key: 'risk', label: 'Risk profile' },
]

export default function FeasibilityPanel({ project }: { project: Project }) {
  const currentUser = useStore((s) => s.currentUser)
  const problems = useStore((s) => s.problems)
  const reports = useStore((s) => s.feasibilityReports)
  const saveFeasibility = useStore((s) => s.saveFeasibility)
  const reviewFeasibility = useStore((s) => s.reviewFeasibility)

  const problem = problems.find((p) => p.id === project.problemId)
  const prepopulate = useMemo<FeasibilityInput>(() => ({
    solutionTitle: project.name,
    summary: project.objective,
    estimatedCost: 500_000,
    teamSize: Math.max(1, project.team.length),
    months: 6,
    technicalReadiness: 'prototype',
    resources: [],
    skills: [],
    expectedReach: problem?.peopleAffected ?? 0,
    risks: [],
  }), [project.name, project.objective, project.team.length, problem?.peopleAffected])

  const latest = reports.find((r) => r.projectId === project.id)
  const [editing, setEditing] = useState(!latest)
  const [input, setInput] = useState<FeasibilityInput>(() => latest?.input ?? prepopulate)
  const [resourcesText, setResourcesText] = useState(() => (latest?.input.resources ?? []).join(', '))
  const [skillsText, setSkillsText] = useState(() => (latest?.input.skills ?? []).join(', '))
  const [risksText, setRisksText] = useState(() => (latest?.input.risks ?? []).join('\n'))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const canAssess = !!currentUser && (
    currentUser.role === 'admin' || currentUser.role === 'faculty'
    || project.team.includes(currentUser.id) || problem?.reporterId === currentUser.id
  )
  const canReview = !!currentUser && (currentUser.role === 'admin' || currentUser.role === 'faculty')
  const myReview = latest?.reviews.some((r) => r.reviewerId === currentUser?.id)

  const generate = () => {
    if (busy) return
    setBusy(true)
    // Keep the assessment honest: validate first, then persist synchronously.
    setTimeout(() => {
      const payload: FeasibilityInput = {
        ...input,
        resources: resourcesText.split(',').map((s) => s.trim()).filter(Boolean),
        skills: skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        risks: risksText.split('\n').map((s) => s.trim()).filter(Boolean),
      }
      const res = saveFeasibility(project.id, payload)
      useStore.getState().setToast(res.message, res.ok ? 'success' : 'error')
      if (res.ok) {
        setInput(payload)
        setEditing(false)
      }
      setBusy(false)
    }, 450)
  }

  const review = async (decision: FeasibilityDecision) => {
    if (!latest) return
    const res = await reviewFeasibility(latest.id, decision, note)
    useStore.getState().setToast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) setNote('')
  }

  const history = reports.filter((r) => r.projectId === project.id)

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-extrabold text-ink">
              <Gauge size={17} className="text-pine-700" /> AI solution feasibility check
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-pine-900/55">
              Analyse cost, resources, technical readiness, time, impact and risks. The result is a structured
              recommendation for the team and reviewers — never an automatic approval.
            </p>
          </div>
          <span className="chip bg-periwinkle text-navy"><Sparkles size={12} /> AI draft · human review required</span>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-secondary text-xs" onClick={() => setEditing((v) => !v)} disabled={!canAssess}>
            <Pencil size={13} /> {editing ? 'Hide proposal editor' : latest ? 'Edit / re-assess proposal' : 'Edit proposal'}
          </button>
          {latest && editing && (
            <button className="btn-primary text-xs" disabled={busy} onClick={generate}>
              <RefreshCw size={13} /> {busy ? 'Analysing…' : 'Re-run assessment'}
            </button>
          )}
        </div>

        {!canAssess && (
          <p className="mt-3 text-[11px] text-pine-900/55">Only the project team, reporter, faculty and admins can run assessments.</p>
        )}

        {editing && canAssess && (
          <div className="mt-4 space-y-3 rounded-2xl bg-pine-900/[0.025] p-4">
            <div>
              <label htmlFor="fz-title" className="label">Proposed solution</label>
              <input id="fz-title" className="input mt-1" maxLength={140} value={input.solutionTitle}
                onChange={(e) => setInput((i) => ({ ...i, solutionTitle: e.target.value }))} />
            </div>
            <div>
              <label htmlFor="fz-summary" className="label">How it works</label>
              <textarea id="fz-summary" rows={4} className="input mt-1" maxLength={2000} value={input.summary}
                onChange={(e) => setInput((i) => ({ ...i, summary: e.target.value }))}
                placeholder="What will be built, who runs it, and how it reaches the community?" />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="fz-cost" className="label">Estimated cost (₹)</label>
                <input id="fz-cost" type="number" min={0} step={5000} className="input mt-1"
                  value={input.estimatedCost}
                  onChange={(e) => setInput((i) => ({ ...i, estimatedCost: Number(e.target.value) }))} />
                <div className="mt-1 flex flex-wrap gap-1">
                  {COST_STEPS.map((c) => (
                    <button key={c.value} type="button" className="rounded-full bg-paper px-2 py-0.5 text-[9px] font-bold text-pine-900/60 ring-1 ring-pine-900/10 hover:bg-pine-50"
                      onClick={() => setInput((i) => ({ ...i, estimatedCost: c.value }))}>{c.label}</button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="fz-team" className="label">Team size</label>
                <input id="fz-team" type="number" min={1} max={100} className="input mt-1" value={input.teamSize}
                  onChange={(e) => setInput((i) => ({ ...i, teamSize: Number(e.target.value) }))} />
              </div>
              <div>
                <label htmlFor="fz-months" className="label">Time to implement (months)</label>
                <input id="fz-months" type="number" min={1} max={120} className="input mt-1" value={input.months}
                  onChange={(e) => setInput((i) => ({ ...i, months: Number(e.target.value) }))} />
              </div>
            </div>
            <fieldset>
              <legend className="label">Technical readiness</legend>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {READINESS.map((r) => (
                  <label key={r.value} className={cx('cursor-pointer rounded-xl px-3 py-1.5 text-[11px] font-bold ring-1',
                    input.technicalReadiness === r.value ? 'bg-pine-800 text-paper ring-pine-800' : 'bg-paper text-pine-900/60 ring-pine-900/10')}>
                    <input type="radio" name="readiness" className="sr-only" checked={input.technicalReadiness === r.value}
                      onChange={() => setInput((i) => ({ ...i, technicalReadiness: r.value }))} />
                    {r.label} <span className="font-normal opacity-70">· {r.hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="fz-resources" className="label">Resources available (comma separated)</label>
                <input id="fz-resources" className="input mt-1" value={resourcesText} onChange={(e) => setResourcesText(e.target.value)}
                  placeholder="Field sites, lab, van, sensors" />
              </div>
              <div>
                <label htmlFor="fz-skills" className="label">Skills on the team</label>
                <input id="fz-skills" className="input mt-1" value={skillsText} onChange={(e) => setSkillsText(e.target.value)}
                  placeholder="Machine learning, agronomy, fabrication" />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="fz-reach" className="label">Expected people reached</label>
                <input id="fz-reach" type="number" min={0} className="input mt-1" value={input.expectedReach}
                  onChange={(e) => setInput((i) => ({ ...i, expectedReach: Number(e.target.value) }))} />
              </div>
              <div>
                <label htmlFor="fz-risks" className="label">Implementation risks (one per line)</label>
                <textarea id="fz-risks" rows={3} className="input mt-1" value={risksText} onChange={(e) => setRisksText(e.target.value)}
                  placeholder="Monsoon damage to field sensors&#10;Limited local repair capacity" />
              </div>
            </div>
            <button className="btn-primary text-xs" disabled={busy} onClick={generate}>
              <Sparkles size={13} /> {busy ? 'Analysing…' : latest ? 'Re-run assessment' : 'Generate feasibility report'}
            </button>
          </div>
        )}
      </div>

      {!latest && !editing && (
        <div className="card p-6 text-sm text-pine-900/55">No feasibility report yet. Edit the proposal and generate one.</div>
      )}

      {latest && (
        <div className="card p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-pine-900/40">Feasibility report</div>
              <h3 className="mt-1 text-lg font-extrabold text-ink">{latest.input.solutionTitle}</h3>
              <p className="text-[11px] text-pine-900/50">
                {inr.format(latest.input.estimatedCost)} · {latest.input.months} month(s) · {latest.input.teamSize} people · {latest.input.technicalReadiness}
              </p>
            </div>
            <div className="text-right">
              <div className="text-3xl font-extrabold tabular-nums text-pine-800">{latest.overall}<span className="text-sm text-pine-900/40">/100</span></div>
              <div className="text-[10px] font-bold text-pine-900/50">advisory score</div>
            </div>
          </div>

          <div className={cx('mt-3 rounded-xl p-3 text-xs font-bold',
            latest.overall >= 76 ? 'bg-pine-50 text-pine-800'
              : latest.overall >= 60 ? 'bg-peach-50 text-pine-900'
                : 'bg-rose-50 text-rose-800')}>
            {latest.verdict}
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {SCORE_LABELS.map(({ key, label }) => (
              <div key={key}>
                <div className="flex items-center justify-between text-[11px] font-semibold text-pine-900/65">
                  <span>{label}</span><span className="tabular-nums">{latest.scores[key]}</span>
                </div>
                <div className="mt-1"><Bar value={latest.scores[key]} height="h-1.5"
                  color={latest.scores[key] >= 70 ? 'bg-pine-600' : latest.scores[key] >= 50 ? 'bg-peach-400' : 'bg-rose-400'} /></div>
              </div>
            ))}
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-pine-900/40">Recommendations</div>
              <ul className="mt-1.5 space-y-1.5 text-[12px] leading-relaxed text-pine-900/70">
                {latest.recommendations.map((r) => <li key={r}>• {r}</li>)}
              </ul>
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-pine-900/40">Risk notes</div>
              {latest.riskNotes.length === 0
                ? <p className="mt-1.5 text-[12px] text-pine-900/55">No risks recorded — add the real ones and re-assess.</p>
                : (
                  <ul className="mt-1.5 space-y-1.5 text-[12px] leading-relaxed text-pine-900/70">
                    {latest.riskNotes.map((r) => <li key={r} className="flex gap-1.5"><ShieldAlert size={12} className="mt-0.5 shrink-0 text-peach-500" />{r}</li>)}
                  </ul>
                )}
            </div>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            {[
              [Wallet, 'Cost', inr.format(latest.input.estimatedCost)],
              [Users, 'Team / resources', `${latest.input.teamSize} people · ${latest.input.resources.length} resources`],
              [Clock, 'Timeline', `${latest.input.months} month(s) · ${latest.input.expectedReach.toLocaleString('en-IN')} reached`],
            ].map(([Icon, label, value]) => {
              const I = Icon as typeof Wallet
              return (
                <div key={String(label)} className="rounded-xl bg-pine-900/[0.035] p-2.5">
                  <div className="flex items-center gap-1 text-[9px] font-bold uppercase text-pine-900/45"><I size={11} /> {label as string}</div>
                  <div className="mt-0.5 text-[12px] font-bold text-ink">{value as string}</div>
                </div>
              )
            })}
          </div>

          {/* expert review */}
          <div className="mt-5 border-t border-pine-900/10 pt-4">
            <div className="text-[10px] font-extrabold uppercase tracking-widest text-pine-900/40">Human review</div>
            <div className="mt-2 space-y-2">
              {latest.reviews.length === 0 && <p className="text-[12px] text-pine-900/50">No expert review yet — this assessment is an AI draft only.</p>}
              {latest.reviews.map((r) => (
                <div key={`${r.reviewerId}-${r.at}`} className="rounded-xl bg-pine-900/[0.03] p-2.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <CheckCircle2 size={12} className="text-pine-700" />
                    <b>{r.reviewerName}</b>
                    <span className={cx('chip text-[10px]',
                      r.decision === 'endorsed' ? 'bg-pine-100 text-pine-800'
                        : r.decision === 'concerns' ? 'bg-peach-100 text-pine-900' : 'bg-rose-100 text-rose-800')}>
                      {r.decision === 'endorsed' ? 'Endorsed' : r.decision === 'concerns' ? 'Concerns noted' : 'Changes required'}
                    </span>
                    <span className="text-pine-900/40">{r.at}</span>
                  </div>
                  <p className="mt-1 text-[12px] text-pine-900/70">{r.note}</p>
                </div>
              ))}
            </div>

            {canReview && !myReview && (
              <div className="mt-3 rounded-xl border border-royal-200 bg-royal-50/50 p-3">
                <label htmlFor="fz-review-note" className="text-[11px] font-bold text-navy">
                  Expert / admin review — the AI score is not a decision
                </label>
                <textarea id="fz-review-note" rows={2} className="input mt-1 w-full text-xs" value={note}
                  onChange={(e) => setNote(e.target.value)} placeholder="What did you verify? What risk or cost looks wrong?" />
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <button className="btn-primary text-[11px]" onClick={() => void review('endorsed')}>Endorse as a starting point</button>
                  <button className="btn-secondary text-[11px]" onClick={() => void review('concerns')}>Record concerns</button>
                  <button className="btn-ghost text-[11px]" onClick={() => void review('changes')}>Require changes</button>
                </div>
              </div>
            )}
            {canReview && myReview && <p className="mt-2 text-[11px] font-semibold text-pine-700">You have reviewed this assessment.</p>}
          </div>
        </div>
      )}

      {history.length > 1 && (
        <details className="card p-4">
          <summary className="cursor-pointer text-xs font-bold text-pine-900/60">Earlier assessments ({history.length - 1})</summary>
          <ul className="mt-2 space-y-1.5 text-[11px] text-pine-900/60">
            {history.slice(1).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-ink">{r.overall}/100</span>
                <span>{r.verdict}</span>
                <span className="text-pine-900/40">{new Date(r.at).toLocaleString('en-IN')}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <p className="text-[11px] leading-relaxed text-pine-900/45">
        AI recommendations are advisory. Funding, deployment and safety decisions require the project team, the community
        and a qualified expert — SahayaK never treats the score as final.
      </p>
    </div>
  )
}

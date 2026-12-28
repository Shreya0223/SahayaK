import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BrainCircuit, GitMerge, ShieldCheck, Sparkles, Users } from 'lucide-react'
import { useStore, findDuplicateCandidates } from '@/data/store'
import { cx } from './common'
import { useConfirm } from './ConfirmDialog'
import { VerifiedBadge } from './VerifiedBadge'
import type { ExpertMatch, Problem } from '@/data/types'

type Tab = 'duplicates' | 'matches' | 'history'

interface DuplicatePair {
  a: Problem
  b: Problem
  similarity: number
  reasons: string[]
}

const MATCH_LABEL: Record<ExpertMatch['status'], string> = {
  suggested: 'Awaiting review',
  approved: 'Approved',
  rejected: 'Rejected',
  interested: 'Expressed interest',
}

const MATCH_TONE: Record<ExpertMatch['status'], string> = {
  suggested: 'bg-peach-100 text-pine-900',
  approved: 'bg-pine-100 text-pine-800',
  rejected: 'bg-pine-900/5 text-pine-900/50',
  interested: 'bg-royal-100 text-royal-800',
}

export default function IntelligenceReview() {
  const problems = useStore((s) => s.problems)
  const users = useStore((s) => s.users)
  const matches = useStore((s) => s.matches)
  const mergeProblems = useStore((s) => s.mergeProblems)
  const generateMatches = useStore((s) => s.generateMatches)
  const approveMatch = useStore((s) => s.approveMatch)
  const rejectMatch = useStore((s) => s.rejectMatch)
  const confirm = useConfirm()
  const [tab, setTab] = useState<Tab>('duplicates')
  const [matchFilter, setMatchFilter] = useState<'all' | ExpertMatch['status']>('suggested')

  const active = useMemo(() => problems.filter((p) => !p.mergedInto), [problems])

  const pairs = useMemo<DuplicatePair[]>(() => {
    const seen = new Set<string>()
    const out: DuplicatePair[] = []
    for (const p of active) {
      const hits = findDuplicateCandidates(p, active, p.id)
      for (const h of hits) {
        const b = active.find((x) => x.id === h.id)
        if (!b) continue
        const key = [p.id, b.id].sort().join('|')
        if (seen.has(key)) continue
        seen.add(key)
        out.push({ a: p, b, similarity: h.similarity, reasons: h.reasons ?? [] })
      }
    }
    return out.sort((x, y) => y.similarity - x.similarity)
  }, [active])

  const analysed = useMemo(
    () => active.filter((p) => p.ai === 'done' && ['Under Review', 'Matched', 'In Progress', 'Expert Review'].includes(p.status)),
    [active],
  )

  const pending = matches.filter((m) => m.status === 'suggested').length
  const approved = matches.filter((m) => m.status === 'approved').length
  const interested = matches.filter((m) => m.status === 'interested').length
  const merged = useMemo(() => problems.filter((p) => p.mergedInto), [problems])

  const filteredMatches = useMemo(
    () => matches
      .filter((m) => matchFilter === 'all' || m.status === matchFilter)
      .sort((a, b) => b.score - a.score)
      .slice(0, 40),
    [matches, matchFilter],
  )

  const onMerge = async (primary: Problem, duplicate: Problem) => {
    const ok = await confirm({
      title: 'Merge these two reports?',
      body: `“${duplicate.title.slice(0, 80)}…” (${duplicate.trackingId ?? duplicate.id}) will be linked to “${primary.title.slice(0, 80)}…” (${primary.trackingId ?? primary.id}). Both tracking IDs, the citizen's name and their report stay preserved; nothing is deleted. The duplicate is hidden from discovery.`,
      confirmLabel: 'Merge reports',
      tone: 'danger',
    })
    if (!ok) return
    const result = await mergeProblems(primary.id, duplicate.id)
    useStore.getState().setToast(result.message, result.ok ? 'success' : 'error')
  }

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-ink">
            <BrainCircuit size={16} className="text-pine-700" /> Intelligence review
          </h2>
          <p className="mt-1 text-xs text-pine-900/55">
            AI suggests duplicates and expert matches. Nothing is rejected or merged without an admin decision.
          </p>
        </div>
        <div className="flex gap-2 text-[11px] font-bold">
          <span className="chip bg-peach-100 text-pine-900">{pairs.length} duplicate pair(s)</span>
          <span className="chip bg-pine-100 text-pine-800">{pending} matches to review</span>
          <span className="chip bg-pine-900/5 text-pine-900/60">{approved} approved</span>
          <span className="chip bg-royal-100 text-royal-800">{interested} interested</span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {([
          ['duplicates', 'Duplicate reports'],
          ['matches', 'Expert matching'],
          ['history', 'Merge history'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={cx(
              'rounded-full px-3 py-1.5 text-xs font-bold transition-colors',
              tab === id ? 'bg-pine-800 text-paper shadow-card' : 'bg-pine-900/5 text-pine-900/65 hover:bg-pine-100',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'duplicates' && (
        <div className="mt-4 space-y-3">
          {pairs.length === 0 && (
            <div className="card p-5 text-sm text-pine-900/55">
              No similar reports above the 45% threshold right now. New submissions are still checked individually.
            </div>
          )}
          {pairs.map(({ a, b, similarity, reasons }) => (
            <div key={`${a.id}|${b.id}`} className="card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="chip bg-peach-100 text-pine-900">{similarity}% similar</span>
                <div className="flex flex-wrap gap-1 text-[10px] text-pine-900/55">
                  {reasons.map((r) => <span key={r} className="chip bg-pine-900/5">{r}</span>)}
                </div>
              </div>
              <div className="mt-3 grid gap-2 md:grid-cols-2">
                {[a, b].map((p, i) => (
                  <div key={p.id} className="rounded-xl border border-pine-900/10 bg-paper p-3">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-pine-900/45">
                      {i === 0 ? 'Report A' : 'Report B'} · {p.trackingId ?? p.id}
                    </div>
                    <Link to={`/problem/${p.id}`} className="mt-1 block text-[13px] font-bold leading-snug text-ink hover:text-pine-700">
                      {p.title}
                    </Link>
                    <div className="mt-1 text-[11px] text-pine-900/55">
                      📍 {p.location} · {p.status}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-ghost text-xs" onClick={() => void onMerge(a, b)}>
                  <GitMerge size={13} /> Keep A, merge B
                </button>
                <button className="btn-ghost text-xs" onClick={() => void onMerge(b, a)}>
                  <GitMerge size={13} /> Keep B, merge A
                </button>
              </div>
              <p className="mt-2 text-[10px] text-pine-900/45">
                Merging links the reports; both tracking IDs and the citizen's information are preserved. It never deletes a submission.
              </p>
            </div>
          ))}
        </div>
      )}

      {tab === 'matches' && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(['suggested', 'approved', 'interested', 'rejected', 'all'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setMatchFilter(f)}
                  className={cx('rounded-full px-2.5 py-1 text-[11px] font-bold capitalize',
                    matchFilter === f ? 'bg-pine-800 text-paper' : 'bg-pine-900/5 text-pine-900/60 hover:bg-pine-100')}
                >
                  {f === 'all' ? 'All' : MATCH_LABEL[f]}
                </button>
              ))}
            </div>
            <button
              className="btn-primary text-xs"
              onClick={() => {
                const total = analysed.reduce((n, p) => n + generateMatches(p.id), 0)
                useStore.getState().setToast(
                  total ? `Expert matching produced ${total} new suggestion(s) for review` : 'No new suggestions — existing matches are up to date',
                  'success',
                )
              }}
            >
              <Sparkles size={13} /> Suggest matches for analysed challenges
            </button>
          </div>

          <div className="mt-3 space-y-2.5">
            {filteredMatches.length === 0 && (
              <div className="card p-5 text-sm text-pine-900/55">
                No matches in this state. Run “Suggest matches” to score students, faculty and industry experts against analysed challenges.
              </div>
            )}
            {filteredMatches.map((m) => {
              const p = problems.find((x) => x.id === m.problemId)
              const u = users.find((x) => x.id === m.userId)
              if (!p || !u) return null
              return (
                <div key={m.id} className="card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-extrabold text-ink">{u.avatar} {u.name}</span>
                        {u.verified && <VerifiedBadge status={u.verified} kind={u.role === 'faculty' ? 'expert' : 'organisation'} />}
                        <span className={cx('chip', MATCH_TONE[m.status])}>{MATCH_LABEL[m.status]}</span>
                        <span className="chip bg-pine-900/5 text-pine-900/60">{m.roleFit}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-pine-900/55">
                        {u.title}{u.institution ? ` · ${u.institution}` : ''}
                      </div>
                      <Link to={`/problem/${p.id}`} className="mt-1.5 block truncate text-[12px] font-bold text-pine-800 hover:underline">
                        {p.title}
                      </Link>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-extrabold tabular-nums text-pine-800">{m.score}%</div>
                      <div className="text-[9px] font-bold uppercase tracking-wide text-pine-900/40">match</div>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {m.reasons.map((r) => (
                      <span key={r} className="chip bg-pine-900/5 text-[10px] text-pine-900/65">{r}</span>
                    ))}
                  </div>
                  {m.status === 'interested' && m.interestNote && (
                    <p className="mt-2 rounded-xl bg-royal-50 p-2 text-[11px] text-navy">“{m.interestNote}”</p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {m.status === 'suggested' && (
                      <>
                        <button className="btn-primary text-xs" onClick={() => void approveMatch(m.id)}>
                          <ShieldCheck size={13} /> Approve & notify
                        </button>
                        <button className="btn-ghost text-xs" onClick={() => void rejectMatch(m.id)}>Dismiss</button>
                      </>
                    )}
                    {(m.status === 'approved' || m.status === 'interested') && (
                      <span className="text-[10px] text-pine-900/45">
                        {m.status === 'approved'
                          ? 'Awaiting the expert to express interest from their dashboard.'
                          : `Interest recorded${m.interestedAt ? ` ${m.interestedAt}` : ''}.`}
                        {m.reviewedBy ? ` Reviewed by ${m.reviewedBy}.` : ''}
                      </span>
                    )}
                    <Link to="/matches" className="ml-auto text-[11px] font-bold text-pine-700 hover:underline">
                      <Users size={11} className="mr-1 inline" />View matching hub
                    </Link>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="mt-4 space-y-2.5">
          {merged.length === 0 && (
            <div className="card p-5 text-sm text-pine-900/55">
              No merged reports yet. Merged reports keep their original tracking IDs and appear here with the report they were linked to.
            </div>
          )}
          {merged.map((p) => {
            const primary = problems.find((x) => x.id === p.mergedInto)
            return (
              <div key={p.id} className="card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="chip bg-pine-900/5 text-pine-900/60">{p.trackingId ?? p.id}</span>
                  <span className="text-pine-900/40">→</span>
                  <Link to={`/problem/${primary?.id}`} className="text-xs font-bold text-pine-800 hover:underline">
                    {primary?.trackingId ?? primary?.id ?? 'Unknown'} · {primary?.title.slice(0, 70)}
                  </Link>
                </div>
                <div className="mt-1 text-[11px] text-pine-900/55">
                  “{p.title.slice(0, 100)}…” · reported from {p.location} · {p.createdAt}
                </div>
                {primary && primary.mergedReports && primary.mergedReports.length > 0 && (
                  <div className="mt-2 text-[10px] text-pine-900/45">
                    Preserved citizen reports: {primary.mergedReports.map((r) => `${r.reporterName} (${r.trackingId ?? r.problemId})`).join(' · ')}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Compass, RotateCcw, Search, Users2, X } from 'lucide-react'
import { matchScoreFor, useStore } from '@/data/store'
import { EmptyState, FieldInfo, MatchRing, Skeleton } from '@/ui/common'
import { PriorityBadge } from '@/ui/PriorityBadge'
import { useDebouncedValue, usePageLoading, useThrottledCallback } from '@/lib/hooks'
import type { DomainId, ProblemStatus } from '@/data/types'

const STATUSES: (ProblemStatus | 'All')[] = ['All', 'Under Review', 'Matched', 'In Progress', 'Expert Review', 'Validating', 'Solved', 'Needs Improvement']

/* Pipeline progress for a problem: linked project stage if one exists,
   otherwise a status-based baseline so every card shows real momentum. */
export function problemProgress(p: { status: string; projectId?: string }, projectProgress?: number): number {
  if (p.projectId && projectProgress !== undefined) return projectProgress
  const base: Record<string, number> = {
    'Under Review': 10, 'Matched': 25, 'In Progress': 45, 'Expert Review': 65,
    'Validating': 80, 'Solved': 100, 'Needs Improvement': 70,
  }
  return base[p.status] ?? 10
}

export function ProblemCard({ p, matchPct }: { p: ReturnType<typeof useStore.getState>['problems'][number]; matchPct?: number }) {
  const cu = useStore((s) => s.currentUser)
  const saveProblem = useStore((s) => s.saveProblem)
  const projects = useStore((s) => s.projects)
  const community = useStore((s) => s.communities.find((c) => c.problemId === p.id))
  const saved = p.savedBy?.includes(cu?.id ?? '')
  const setToast = useStore((s) => s.setToast)
  const toggleSave = useThrottledCallback((id: string) => {
    saveProblem(id)
    setToast(saved ? 'Removed from saved problems' : 'Saved for later', 'success')
  }, 700)
  const linkedProject = projects.find((pr) => pr.problemId === p.id)
  const ringValue = matchPct ?? problemProgress(p, linkedProject?.stageProgress)
  const ringLabel = matchPct !== undefined ? `${ringValue}% match` : linkedProject ? `${p.status} · ${ringValue}% through the pipeline` : `${ringValue}% — pipeline stage: ${p.status}`
  return (
    <div className="card flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="chip bg-pine-900/5 text-pine-900/70">{p.domain === 'agri' ? '🌾 Agriculture' : '🏥 Healthcare'}</span>
            <span className="chip bg-pine-900 text-white">{p.status}</span>
            <PriorityBadge priority={p.analysis?.priority ?? p.urgency} />
          </div>
          <h3 className="mt-2 line-clamp-2 text-[15px] font-extrabold leading-snug text-ink">{p.title}</h3>
          <div className="mt-1 flex items-center gap-3 text-[11px] text-pine-900/55">
            <span>📍 {p.location}</span>
            <span>👥 {p.peopleAffected.toLocaleString('en-IN')} affected</span>
          </div>
          {community && (
            <Link
              to={`/community/${community.id}`}
              className="mt-2 flex items-center gap-1.5 rounded-full bg-gradient-to-r from-pine-50 to-royal-50 px-2.5 py-1 text-[11px] font-bold text-pine-800 ring-1 ring-pine-700/15 hover:from-pine-100 hover:to-royal-100"
              title={community.name}
            >
              <Users2 size={11} /> {community.memberIds.length}-member community active
            </Link>
          )}
        </div>
        <MatchRing value={ringValue} title={ringLabel} />
      </div>
      {p.analysis && (
        <div className="mt-3">
          <FieldInfo items={p.analysis.requiredSkills.slice(0, 4)} tone="sky" />
        </div>
      )}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-pine-900/5 pt-3">
        <span className="text-[11px] font-semibold text-pine-900/45">
          {p.projectId ? '🤝 Team working' : p.status === 'Under Review' ? '⏳ Awaiting admin validation' : '🔍 Open for matching'}
        </span>
        <div className="flex items-center gap-1.5">
          {cu?.role === 'student' && (
            <button className="btn-ghost px-2 py-1.5 text-xs" aria-pressed={saved}
              aria-label={saved ? 'Remove from saved' : 'Save problem'}
              onClick={() => toggleSave(p.id)}>{saved ? '★' : '☆'}</button>
          )}
          <Link to={`/problem/${p.id}`} className="btn-secondary px-3 py-1.5 text-xs">View Problem</Link>
        </div>
      </div>
    </div>
  )
}

export default function Discover() {
  const problems = useStore((s) => s.problems)
  const users = useStore((s) => s.users)
  const currentUser = useStore((s) => s.currentUser)
  const [q, setQ] = useState('')
  const debouncedQ = useDebouncedValue(q, 300)
  const [domain, setDomain] = useState<DomainId | 'all'>('all')
  const [status, setStatus] = useState<ProblemStatus | 'all'>('all')
  const [sort, setSort] = useState<'match' | 'priority' | 'recent'>('match')
  const loading = usePageLoading()
  const hasFilters = q !== '' || domain !== 'all' || status !== 'all'
  const resetFilters = () => { setQ(''); setDomain('all'); setStatus('all'); setSort('match') }

  const filtered = useMemo(() => {
    const cu = users.find((u) => u.id === currentUser?.id)
    let list = problems.filter((p) =>
      !p.hiddenFromDiscover &&
      (domain === 'all' || p.domain === domain) &&
      (status === 'all' || p.status === status) &&
      (debouncedQ === '' || `${p.title} ${p.description} ${p.location}`.toLowerCase().includes(debouncedQ.toLowerCase())))
    const prioRank: Record<string, number> = { 'Critical Priority': 3, 'High Priority': 2, 'Medium Priority': 1 }
    if (sort === 'match' && cu?.role === 'student') {
      list = [...list].sort((a, b) => matchScoreFor(cu, b) - matchScoreFor(cu, a))
    } else if (sort === 'priority') {
      list = [...list].sort((a, b) => (prioRank[b.analysis?.priority ?? ''] ?? 0) - (prioRank[a.analysis?.priority ?? ''] ?? 0))
    }
    return list
  }, [problems, users, currentUser, debouncedQ, domain, status, sort])

  return (
    <div className="container-p max-w-7xl py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-pine-700"><Compass size={13} /> Discover</div>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-ink">Problems waiting for solvers</h1>
          <p className="mt-1 text-sm text-pine-900/55">Every problem here was reported by a real community and validated by admins/experts before work begins.</p>
        </div>
      </div>

      {/* filters */}
      <div className="card mt-6 space-y-3 p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-pine-900/45" />
            <input className="input pl-9 pr-9" placeholder="Search problems, crops, equipment, locations…" value={q}
              onChange={(e) => setQ(e.target.value)} aria-label="Search problems" type="search" />
            {q !== debouncedQ && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-pine-900/35">…</span>}
            {q && q === debouncedQ && (
              <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-pine-900/40 hover:bg-pine-900/5"
                onClick={() => setQ('')} aria-label="Clear search"><X size={13} /></button>
            )}
          </div>
          <select className="input sm:w-44" value={domain} onChange={(e) => setDomain(e.target.value as DomainId | 'all')}>
            <option value="all">All domains</option>
            <option value="agri">🌾 Agriculture</option>
            <option value="health">🏥 Healthcare</option>
          </select>
          <select className="input sm:w-44" value={status} onChange={(e) => setStatus(e.target.value as ProblemStatus | 'all')}>
            <option value="all">All statuses</option>
            {STATUSES.slice(1).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className="input sm:w-40" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="match">Best match</option>
            <option value="priority">Highest priority</option>
            <option value="recent">Most recent</option>
          </select>
        </div>
      </div>

      {/* results */}
      {loading ? (
        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading problems">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="card space-y-3 p-5">
              <div className="flex gap-2"><Skeleton className="h-4 w-20" /><Skeleton className="h-4 w-24" /></div>
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
              <div className="flex gap-1.5 pt-2"><Skeleton className="h-5 w-16" /><Skeleton className="h-5 w-16" /><Skeleton className="h-5 w-16" /></div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-6">
          <EmptyState icon="🔍" title="No problems match your filters"
            sub={hasFilters ? 'Try a broader search or clear the filters.' : 'No problems are open for matching right now — check back soon.'}
            action={hasFilters ? <button className="btn-secondary" onClick={resetFilters}><RotateCcw size={14} /> Clear filters</button> : undefined} />
        </div>
      ) : (
        <>
          <p className="mt-4 text-xs font-semibold text-pine-900/45">{filtered.length} problem{filtered.length === 1 ? '' : 's'} · search updates as you type</p>
          <div className="mt-2 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((p) => (
              <ProblemCard key={p.id} p={p} matchPct={currentUser?.role === 'student'
                ? (() => { const s = matchScoreFor(users.find((u) => u.id === currentUser.id)!, p); return s > 0 ? s : undefined })()
                : undefined} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

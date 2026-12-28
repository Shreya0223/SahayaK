import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Archive, BrainCircuit, CheckCheck, Filter, RotateCcw, Search, ShieldCheck, Siren, Store, X } from 'lucide-react'
import { useStore } from '@/data/store'
import { Bar, EmptyState, SectionHeading, Skeleton, Stat, cx } from '@/ui/common'
import DataTable from '@/ui/DataTable'
import type { Column } from '@/ui/DataTable'
import { PriorityBadge } from '@/ui/PriorityBadge'
import { useConfirm } from '@/ui/ConfirmDialog'
import { useDebouncedValue, usePageLoading } from '@/lib/hooks'
import { clearErrorLog, getErrorLog } from '@/lib/monitoring'
import type { ErrorEntry } from '@/lib/monitoring'
import { VerifiedBadge } from '@/ui/VerifiedBadge'
import IntelligenceReview from '@/ui/IntelligenceReview'
import AccountabilityReview from '@/ui/AccountabilityReview'
import type { DomainId, Problem, ProblemStatus } from '@/data/types'

const COLUMNS: { s: ProblemStatus; tone: string }[] = [
  { s: 'Under Review', tone: 'bg-pine-900/5 text-pine-900/70' },
  { s: 'Matched', tone: 'bg-periwinkle text-navy' },
  { s: 'In Progress', tone: 'bg-peach-100 text-pine-900' },
  { s: 'Expert Review', tone: 'bg-royal-100 text-royal-800' },
  { s: 'Validating', tone: 'bg-peach-100 text-pine-900' },
  { s: 'Solved', tone: 'bg-pine-100 text-pine-800' },
]

const STATUS_OPTIONS: ProblemStatus[] = ['Under Review', 'Matched', 'In Progress', 'Expert Review', 'Validating', 'Solved', 'Needs Improvement', 'Submitted']

export default function AdminDashboard() {
  const problems = useStore((s) => s.problems)
  const applications = useStore((s) => s.applications)
  const projects = useStore((s) => s.projects)
  const users = useStore((s) => s.users)
  const feedbacks = useStore((s) => s.feedbacks)
  const auditLog = useStore((s) => s.auditLog)
  const bulkRouteProblems = useStore((s) => s.bulkRouteProblems)
  const bulkAnalyzeProblems = useStore((s) => s.bulkAnalyzeProblems)
  const removeProblems = useStore((s) => s.removeProblems)
  const confirm = useConfirm()
  const loading = usePageLoading()

  const [q, setQ] = useState('')
  const debouncedQ = useDebouncedValue(q, 300)
  const [domain, setDomain] = useState<DomainId | 'all'>('all')
  const [status, setStatus] = useState<ProblemStatus | 'all'>('all')
  const [priority, setPriority] = useState<'all' | 'critical' | 'high' | 'medium' | 'low'>('all')
  const [location, setLocation] = useState('all')
  const [onlyUnanalysed, setOnlyUnanalysed] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const grievances = useStore((s) => s.grievances)
  const deletionRequests = useStore((s) => s.deletionRequests)
  const setGrievanceStatus = useStore((s) => s.setGrievanceStatus)
  const [errors, setErrors] = useState<ErrorEntry[]>(() => getErrorLog())

  const locations = useMemo(
    () => [...new Set(problems.map((p) => p.location.split(',')[0].trim()))].sort(),
    [problems],
  )

  const filtered = useMemo(() => {
    const needle = debouncedQ.trim().toLowerCase()
    return problems.filter((p) => {
      if (domain !== 'all' && p.domain !== domain) return false
      if (status !== 'all' && p.status !== status) return false
      if (priority !== 'all') {
        const pr = (p.analysis?.priority ?? '').toLowerCase()
        if (!pr.includes(priority)) return false
      }
      if (location !== 'all' && p.location.split(',')[0].trim() !== location) return false
      if (onlyUnanalysed && p.ai === 'done') return false
      if (needle && !`${p.title} ${p.description} ${p.location}`.toLowerCase().includes(needle)) return false
      return true
    })
  }, [problems, domain, status, priority, location, onlyUnanalysed, debouncedQ])

  const filtersActive = q !== '' || domain !== 'all' || status !== 'all' || priority !== 'all' || location !== 'all' || onlyUnanalysed
  const reset = () => { setQ(''); setDomain('all'); setStatus('all'); setPriority('all'); setLocation('all'); setOnlyUnanalysed(false) }

  const byDomain = (d: string) => problems.filter((p) => p.domain === d).length
  const priorityCounts = ['Critical Priority', 'High Priority', 'Medium Priority'].map(
    (pr) => problems.filter((p) => p.analysis?.priority === pr).length,
  )
  const solvedProjects = projects.filter((p) => p.solutionStatus === 'Solved')
  const avgSat = feedbacks.length ? (feedbacks.reduce((a, f) => a + f.rating, 0) / feedbacks.length).toFixed(1) : '—'

  const archiveSelected = async () => {
    const ok = await confirm({
      title: `Archive ${selected.length} problem${selected.length === 1 ? '' : 's'}?`,
      body: 'They are hidden from the registry and their communities are archived. You can undo immediately from the toast.',
      confirmLabel: 'Archive problems', tone: 'danger', requireText: selected.length > 3 ? 'ARCHIVE' : undefined,
    })
    if (!ok) return
    removeProblems(selected)
    setSelected([])
  }

  const columns: Column<Problem>[] = [
    {
      key: 'title', header: 'Problem', sortValue: (p) => p.title,
      render: (p) => (
        <div className="min-w-0 max-w-[280px]">
          <Link to={`/problem/${p.id}`} className="line-clamp-1 font-bold text-ink hover:text-pine-700">{p.title}</Link>
          <div className="truncate text-[11px] text-pine-900/45">{p.domain === 'agri' ? '🌾' : '🏥'} {p.location}</div>
        </div>
      ),
    },
    { key: 'status', header: 'Status', sortValue: (p) => p.status, render: (p) => <span className="chip bg-pine-900/5 text-pine-900/70">{p.status}</span> },
    { key: 'priority', header: 'Priority', sortValue: (p) => p.analysis?.priority ?? '', render: (p) => <PriorityBadge priority={p.analysis?.priority} /> },
    { key: 'peopleAffected', header: 'Affected', sortValue: (p) => p.peopleAffected, render: (p) => <span className="tabular-nums">{p.peopleAffected.toLocaleString('en-IN')}</span> },
    {
      key: 'ai', header: 'AI', sortValue: (p) => p.ai,
      render: (p) => p.ai === 'done'
        ? <span className="chip bg-pine-100 text-pine-800">Analysed</span>
        : <span className="chip bg-peach-100 text-pine-900">Pending</span>,
    },
    { key: 'createdAt', header: 'Reported', sortValue: (p) => Date.parse(p.createdAt) || 0, render: (p) => <span className="whitespace-nowrap text-[11px]">{p.createdAt}</span> },
  ]

  return (
    <div className="container-p max-w-7xl py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-ink"><ShieldCheck size={13} /> Admin · Institution · Government</div>
          <h1 className="mt-1.5 font-display text-2xl font-extrabold leading-tight tracking-tight text-ink sm:text-3xl">Platform oversight</h1>
          <p className="mt-2 text-sm leading-relaxed text-pine-900/55">Monitor problems, validate routing, moderate content and measure real impact.</p>
        </div>
        <div className="chip bg-pine-900/5 px-3 py-1.5 text-pine-900/70">RBAC enforced · audit trail active</div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total problems" value={problems.length} sub="All reported on platform" />
        <Stat label="Active projects" value={projects.filter((p) => p.solutionStatus !== 'Solved').length} sub="Teams working now" tone="royal" />
        <Stat label="Validated solutions" value={solvedProjects.length} sub="Community-confirmed" tone="pine" />
        <Stat label="Avg satisfaction" value={avgSat} sub="From field feedback" tone="sun" />
      </div>

      {/* registry */}
      <div className="mt-8">
        <SectionHeading icon="🗃️" title="Problem registry" sub="Search, filter and act on many problems at once" />

        <div className="card p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-pine-900/45" />
              <input className="input pl-9" placeholder="Search title, description or location…" value={q}
                onChange={(e) => setQ(e.target.value)} aria-label="Search problems" />
              {q && (
                <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-pine-900/40 hover:bg-pine-900/5"
                  onClick={() => setQ('')} aria-label="Clear search"><X size={13} /></button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:w-auto">
              <select className="input py-2 text-xs" value={domain} onChange={(e) => setDomain(e.target.value as DomainId | 'all')} aria-label="Filter by domain">
                <option value="all">All domains</option>
                <option value="agri">🌾 Agriculture</option>
                <option value="health">🏥 Healthcare</option>
              </select>
              <select className="input py-2 text-xs" value={status} onChange={(e) => setStatus(e.target.value as ProblemStatus | 'all')} aria-label="Filter by status">
                <option value="all">All statuses</option>
                {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select className="input py-2 text-xs" value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)} aria-label="Filter by priority">
                <option value="all">All priorities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              <select className="input py-2 text-xs" value={location} onChange={(e) => setLocation(e.target.value)} aria-label="Filter by location">
                <option value="all">All locations</option>
                {locations.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 font-semibold text-pine-900/60">
              <input type="checkbox" checked={onlyUnanalysed} onChange={(e) => setOnlyUnanalysed(e.target.checked)} />
              Only un-analysed
            </label>
            <span className="text-pine-900/40"><Filter size={11} className="inline" /> {filtered.length} of {problems.length} shown</span>
            {filtersActive && (
              <button className="flex items-center gap-1 font-bold text-pine-700 hover:underline" onClick={reset}><RotateCcw size={11} /> Reset filters</button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="mt-3 space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : (
          <>
            {selected.length > 0 && (
              <div className="sticky top-14 z-20 mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-pine-700/20 bg-pine-800 px-3 py-2.5 text-paper shadow-pop lg:top-2">
                <span className="text-xs font-bold">{selected.length} selected</span>
                <span className="hidden flex-1 sm:block" />
                <button className="chip bg-paper/15 px-3 py-1.5 text-[11px] font-bold hover:bg-paper/25"
                  onClick={() => bulkRouteProblems(selected, 'Matched')}><CheckCheck size={12} /> Validate</button>
                <button className="chip bg-paper/15 px-3 py-1.5 text-[11px] font-bold hover:bg-paper/25"
                  onClick={() => bulkRouteProblems(selected, 'Under Review')}>Hold</button>
                <button className="chip bg-paper/15 px-3 py-1.5 text-[11px] font-bold hover:bg-paper/25"
                  onClick={() => bulkAnalyzeProblems(selected)}><BrainCircuit size={12} /> Run AI</button>
                <button className="chip bg-rose-600 px-3 py-1.5 text-[11px] font-bold hover:bg-rose-700"
                  onClick={archiveSelected}><Archive size={12} /> Archive</button>
                <button className="chip bg-paper/10 px-2 py-1.5 text-[11px]" onClick={() => setSelected([])} aria-label="Clear selection"><X size={12} /></button>
              </div>
            )}
            <div className="mt-3">
              <DataTable
                columns={columns} rows={filtered} getRowId={(p) => p.id}
                selectable selected={selected} onSelectedChange={setSelected} pageSize={8}
                caption="All problems on the platform"
                empty={<EmptyState icon="🔎" title="No problems match these filters" sub="Reset the filters to see the full registry."
                  action={<button className="btn-secondary" onClick={reset}>Reset filters</button>} />}
              />
            </div>
          </>
        )}
      </div>

      {/* problem pipeline */}
      <div className="mt-10">
        <SectionHeading icon="📋" title="Problem pipeline" sub="Validate, reroute or hold incoming problems" />
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
          {COLUMNS.map(({ s, tone }) => {
            const list = problems.filter((p) => p.status === s)
            return (
              <div key={s} className="rounded-2xl bg-pine-900/[0.04] p-2.5">
                <div className={cx('mb-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-extrabold', tone)}>{s} · {list.length}</div>
                <div className="space-y-2">
                  {list.map((p) => (
                    <div key={p.id} className="card p-3">
                      <Link to={`/problem/${p.id}`} className="line-clamp-2 text-[12px] font-bold leading-snug text-ink hover:text-pine-700">{p.title}</Link>
                      <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px] text-pine-900/45">
                        <span className="truncate">{p.domain === 'agri' ? '🌾' : '🏥'} {p.location.split(',')[0]}</span>
                        <PriorityBadge priority={p.analysis?.priority} withIcon={false} className="shrink-0 text-[9px]" />
                      </div>
                      {s === 'Under Review' && (
                        <div className="mt-2 flex gap-1">
                          <button className="btn-primary flex-1 px-1 py-1 text-[10px]" onClick={() => bulkRouteProblems([p.id], 'Matched')}>Validate</button>
                          <button className="btn-secondary flex-1 px-1 py-1 text-[10px]" onClick={() => bulkRouteProblems([p.id], 'Under Review')}>Hold</button>
                        </div>
                      )}
                    </div>
                  ))}
                  {list.length === 0 && <div className="rounded-xl border border-dashed border-pine-900/20 p-3 text-center text-[10px] text-pine-900/45">—</div>}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <div className="card p-5">
            <h2 className="text-sm font-extrabold text-ink">Problems by domain</h2>
            <div className="mt-3 space-y-3">
              {[
                ['🌾 Agriculture & Genetics', byDomain('agri')],
                ['🏥 Healthcare & Biotech', byDomain('health')],
              ].map(([l, v]) => (
                <div key={l as string}>
                  <div className="flex justify-between text-xs font-bold text-pine-900/70"><span>{l}</span><span>{v} · {Math.round(((v as number) / Math.max(1, problems.length)) * 100)}%</span></div>
                  <div className="mt-1"><Bar value={((v as number) / Math.max(1, problems.length)) * 100} color={l === '🌾 Agriculture & Genetics' ? 'bg-pine-600' : 'bg-royal-500'} /></div>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-5">
            <h2 className="text-sm font-extrabold text-ink">Priority distribution</h2>
            <div className="mt-3 flex h-40 items-end gap-6 px-4">
              {['Critical Priority', 'High Priority', 'Medium Priority'].map((pr, i) => (
                <div key={pr} className="flex flex-1 flex-col items-center gap-1.5">
                  <span className="text-xs font-extrabold text-ink">{priorityCounts[i]}</span>
                  <div className={cx('w-full rounded-t-lg', ['bg-rose-500', 'bg-peach-300', 'bg-peach-200'][i])}
                    style={{ height: `${Math.max(6, (priorityCounts[i] / Math.max(...priorityCounts, 1)) * 100)}%` }} />
                  <span className="text-center text-[9px] font-bold leading-tight text-pine-900/55">{pr.replace(' Priority', '')}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-5">
            <h2 className="text-sm font-extrabold text-ink">Problems by location</h2>
            <div className="mt-3 space-y-2">
              {locations.slice(0, 8).map((loc) => {
                const n = problems.filter((p) => p.location.split(',')[0].trim() === loc).length
                return (
                  <div key={loc} className="flex items-center gap-3">
                    <span className="w-24 truncate text-xs font-bold text-pine-900/70">📍 {loc}</span>
                    <div className="flex-1"><Bar value={(n / Math.max(1, problems.length)) * 100} height="h-1.5" color="bg-peach-300" /></div>
                    <span className="text-xs font-extrabold text-ink">{n}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card p-5">
            <h2 className="text-sm font-extrabold text-ink">Project monitoring</h2>
            <div className="mt-3 space-y-3">
              {projects.map((prj) => {
                const prob = problems.find((x) => x.id === prj.problemId)
                return (
                  <div key={prj.id} className="rounded-xl border border-pine-900/10 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link to={`/project/${prj.id}`} className="text-sm font-bold text-ink hover:text-pine-700">{prj.name}</Link>
                      <span className="chip bg-pine-900/5 text-pine-900/70">{prj.stage} · {prj.stageProgress}%</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-pine-900/55">
                      <span>{prob?.domain === 'agri' ? '🌾' : '🏥'} {prj.team.length} members</span>
                      <span>· Mentor: {users.find((u) => u.id === prj.mentorId)?.name ?? '—'}</span>
                      <span className={cx('chip', prj.validationStatus === 'Validated' ? 'bg-pine-100 text-pine-800' : prj.validationStatus === 'Requested' ? 'bg-peach-100 text-pine-900' : 'bg-pine-900/5 text-pine-900/55')}>
                        Expert: {prj.validationStatus}
                      </span>
                      {prj.solutionStatus && <span className="chip bg-periwinkle text-navy">Solution: {prj.solutionStatus}</span>}
                    </div>
                    <div className="mt-2"><Bar value={prj.stageProgress} height="h-1.5" /></div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-ink">Audit & moderation log</h2>
              <span className="chip bg-pine-900/5 text-pine-900/70">{auditLog.length} events</span>
            </div>
            <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
              {auditLog.map((a) => (
                <div key={a.id} className="rounded-lg bg-pine-900/[0.04] px-3 py-2 text-xs">
                  <span className="font-bold text-ink">{a.actor}</span> — {a.action}
                  <span className="ml-1 text-pine-900/45">· {a.at}</span>
                </div>
              ))}
            </div>
          </div>

          <IntelligenceReview />

          <AccountabilityReview />

          <div className="card p-5">
            <SectionHeading icon="🧩" title="Ecosystem management" sub="Marketplace partnerships and disaster coordination" />
            <div className="grid gap-2 sm:grid-cols-2">
              <Link to="/marketplace" className="flex items-center justify-between rounded-xl border border-pine-900/10 p-3 hover:bg-pine-50">
                <span className="flex items-center gap-2 text-xs font-bold text-ink"><Store size={14} className="text-pine-700" /> Marketplace applications</span>
                <span className="chip bg-peach-100 text-[10px] text-pine-900">{applications.filter((a) => a.status === 'pending').length} pending</span>
              </Link>
              <Link to="/emergency" className="flex items-center justify-between rounded-xl border border-rose-200 p-3 hover:bg-rose-50">
                <span className="flex items-center gap-2 text-xs font-bold text-ink"><Siren size={14} className="text-rose-700" /> Disaster response mode</span>
                <span className="chip bg-rose-100 text-[10px] text-rose-800">{problems.filter((p) => p.emergency && p.emergency.status !== 'closed').length} active</span>
              </Link>
            </div>
          </div>

          {/* trust, grievances and reliability */}
          <div className="card p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-ink">Trust & reliability</h2>
              <VerifiedBadge status="verified" kind="organisation" />
            </div>

            <div className="mt-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-extrabold uppercase tracking-wide text-pine-900/50">Open grievances</h3>
                <span className="chip bg-pine-900/5 text-pine-900/60">{grievances.filter((g) => g.status === 'open').length}</span>
              </div>
              <div className="mt-2 space-y-2">
                {grievances.slice(0, 4).map((g) => (
                  <div key={g.id} className="rounded-xl border border-pine-900/10 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-ink">{g.category} · {g.at}</span>
                      <span className={cx('chip text-[10px]', g.status === 'resolved' ? 'bg-pine-100 text-pine-800' : g.status === 'rejected' ? 'bg-rose-100 text-rose-700' : 'bg-peach-100 text-pine-900')}>{g.status}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-pine-900/65">{g.message}</p>
                    {g.status !== 'resolved' && g.status !== 'rejected' && (
                      <div className="mt-1.5 flex gap-1">
                        <button className="btn-secondary px-2 py-0.5 text-[10px]" onClick={() => setGrievanceStatus(g.id, 'investigating')}>Investigate</button>
                        <button className="btn-primary px-2 py-0.5 text-[10px]" onClick={() => setGrievanceStatus(g.id, 'resolved', 'Resolved by the trust team')}>Resolve</button>
                      </div>
                    )}
                  </div>
                ))}
                {grievances.length === 0 && <p className="text-xs text-pine-900/45">No grievances filed.</p>}
              </div>
            </div>

            <div className="mt-4 border-t border-pine-900/10 pt-3">
              <h3 className="text-[11px] font-extrabold uppercase tracking-wide text-pine-900/50">Data deletion requests</h3>
              {deletionRequests.length === 0 ? (
                <p className="mt-1 text-xs text-pine-900/45">None pending.</p>
              ) : deletionRequests.slice(0, 3).map((d) => (
                <div key={d.id} className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-pine-900/[0.03] px-2.5 py-1.5 text-[11px]">
                  <span className="text-pine-900/70">Due {new Date(d.dueBy).toLocaleDateString('en-IN')}</span>
                  <span className={cx('chip', d.status === 'completed' ? 'bg-pine-100 text-pine-800' : d.status === 'cancelled' ? 'bg-pine-900/5 text-pine-900/60' : 'bg-peach-100 text-pine-900')}>{d.status}</span>
                </div>
              ))}
              <p className="mt-2 text-[10px] leading-relaxed text-pine-900/45">
                Completion runs through the audited <code>complete_deletion_request</code> function in the database — never from the browser.
              </p>
            </div>

            <div className="mt-4 border-t border-pine-900/10 pt-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-extrabold uppercase tracking-wide text-pine-900/50">Client error journal</h3>
                <div className="flex gap-1">
                  <button className="btn-ghost px-2 py-0.5 text-[10px]" onClick={() => setErrors(getErrorLog())}>Refresh</button>
                  <button className="btn-ghost px-2 py-0.5 text-[10px]" onClick={() => { clearErrorLog(); setErrors([]) }}>Clear</button>
                </div>
              </div>
              {errors.length === 0 ? (
                <p className="mt-1 text-xs text-pine-900/45">No client errors recorded on this device.</p>
              ) : (
                <ul className="mt-1.5 space-y-1">
                  {errors.slice(0, 3).map((e) => (
                    <li key={e.id} className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[10px] text-rose-800">
                      <span className="font-bold">{e.context ?? 'error'}</span> · {e.message.slice(0, 90)}
                      <span className="block text-rose-700/60">{new Date(e.at).toLocaleString('en-IN')} · {e.route}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

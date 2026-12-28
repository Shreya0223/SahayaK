import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, Building2, CheckCircle2, Filter, Handshake, MapPin, Search, Send, Store, XCircle,
} from 'lucide-react'
import { useStore } from '@/data/store'
import { DISTRICTS, districtName } from '@/lib/geo'
import { useDebouncedValue, usePageLoading } from '@/lib/hooks'
import { EmptyState, SectionHeading, Skeleton, Stat, cx } from '@/ui/common'
import type { ApplicationKind, DomainId, MarketplaceApplication, Problem } from '@/data/types'

const APPROVED_STATUSES = ['Matched', 'In Progress', 'Expert Review', 'Validating', 'Solved']

const KIND_LABEL: Record<ApplicationKind, string> = {
  interest: 'Interest',
  proposal: 'Solution proposal',
  collaboration: 'Collaboration request',
}

const KIND_TONE: Record<ApplicationKind, string> = {
  interest: 'bg-periwinkle text-navy',
  proposal: 'bg-pine-100 text-pine-800',
  collaboration: 'bg-peach-100 text-pine-900',
}

const STATUS_TONE: Record<MarketplaceApplication['status'], string> = {
  pending: 'bg-peach-100 text-pine-900',
  accepted: 'bg-pine-100 text-pine-800',
  declined: 'bg-rose-100 text-rose-800',
  withdrawn: 'bg-pine-900/5 text-pine-900/50',
}

export default function Marketplace() {
  const problems = useStore((s) => s.problems)
  const users = useStore((s) => s.users)
  const currentUser = useStore((s) => s.currentUser)
  const applications = useStore((s) => s.applications)
  const applyToChallenge = useStore((s) => s.applyToChallenge)
  const decideApplication = useStore((s) => s.decideApplication)
  const withdrawApplication = useStore((s) => s.withdrawApplication)
  const loading = usePageLoading()

  const [q, setQ] = useState('')
  const debouncedQ = useDebouncedValue(q, 250)
  const [domain, setDomain] = useState<DomainId | 'all'>('all')
  const [district, setDistrict] = useState('all')
  const [expertise, setExpertise] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const [kind, setKind] = useState<ApplicationKind>('interest')
  const [orgName, setOrgName] = useState(currentUser?.institution ?? currentUser?.title ?? '')
  const [message, setMessage] = useState('')
  const [proposalTitle, setProposalTitle] = useState('')
  const [proposalSummary, setProposalSummary] = useState('')
  const [budget, setBudget] = useState('')
  const [timeline, setTimeline] = useState('')

  const approved = useMemo(
    () => problems.filter((p) => !p.hiddenFromDiscover && !p.mergedInto && !p.emergency && APPROVED_STATUSES.includes(p.status)),
    [problems],
  )

  const categories = useMemo(
    () => [...new Set(approved.map((p) => p.category ?? p.analysis?.category ?? 'Other'))].sort(),
    [approved],
  )
  const [category, setCategory] = useState('all')

  const filtered = useMemo(() => {
    const needle = debouncedQ.trim().toLowerCase()
    const exp = expertise.trim().toLowerCase()
    return approved.filter((p) => {
      if (domain !== 'all' && p.domain !== domain) return false
      if (district !== 'all' && districtName(p.location) !== district) return false
      if (category !== 'all' && (p.category ?? p.analysis?.category ?? 'Other') !== category) return false
      if (needle && !`${p.title} ${p.description} ${p.location} ${p.category ?? ''}`.toLowerCase().includes(needle)) return false
      if (exp) {
        const pool = [
          ...(p.analysis?.requiredSkills ?? []),
          ...(p.analysis?.knowledgeAreas ?? []),
          p.category ?? '',
        ].join(' ').toLowerCase()
        if (!pool.includes(exp)) return false
      }
      return true
    })
  }, [approved, domain, district, category, debouncedQ, expertise])

  const myApplications = applications.filter((a) => a.userId === currentUser?.id)
  const pendingAll = applications.filter((a) => a.status === 'pending')
  const acceptedAll = applications.filter((a) => a.status === 'accepted')
  const isAdmin = currentUser?.role === 'admin'

  const resetForm = () => {
    setKind('interest'); setMessage(''); setProposalTitle(''); setProposalSummary(''); setBudget(''); setTimeline('')
  }

  const submitApplication = (p: Problem) => {
    if (busy) return
    setBusy(true)
    const res = applyToChallenge({
      problemId: p.id, kind, orgName, message,
      proposalTitle: kind === 'proposal' ? proposalTitle : undefined,
      proposalSummary: kind === 'proposal' ? proposalSummary : undefined,
      budget, timeline,
    })
    useStore.getState().setToast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) { resetForm(); setOpenId(null) }
    setBusy(false)
  }

  const decide = async (id: string, status: 'accepted' | 'declined') => {
    const res = await decideApplication(id, status, notes[id])
    useStore.getState().setToast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) setNotes((n) => ({ ...n, [id]: '' }))
  }

  return (
    <div className="container-p max-w-7xl py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-navy">
            <Store size={13} /> Innovation marketplace
          </div>
          <h1 className="mt-1.5 font-display text-2xl font-extrabold leading-tight tracking-tight text-ink sm:text-3xl">Challenges looking for builders</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-pine-900/55">
            Approved societal challenges open to universities, students, startups, NGOs and industry. Express interest,
            propose a solution or request collaboration — admins review every partnership.
          </p>
        </div>
        <Link to="/discover" className="btn-secondary text-xs">Browse all challenges <ArrowRight size={13} /></Link>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Open challenges" value={approved.length} sub="Approved for partnership" tone="pine" />
        <Stat label="Pending applications" value={isAdmin ? pendingAll.length : myApplications.filter((a) => a.status === 'pending').length} sub={isAdmin ? 'Awaiting admin decision' : 'Your open requests'} tone="sun" />
        <Stat label="Partnerships accepted" value={acceptedAll.length} sub="Across institutions" tone="royal" />
        <Stat label="Organisations involved" value={new Set(applications.map((a) => a.orgName)).size} sub="Universities, NGOs, startups" />
      </div>

      <div className="card mt-6 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-pine-900/40" />
            <input
              className="input pl-8 text-xs" placeholder="Search challenges…" value={q}
              onChange={(e) => setQ(e.target.value)} aria-label="Search challenges"
            />
          </div>
          <select className="input w-auto text-xs" aria-label="Filter by domain" value={domain} onChange={(e) => setDomain(e.target.value as DomainId | 'all')}>
            <option value="all">All domains</option>
            <option value="agri">🌾 Agriculture</option>
            <option value="health">🏥 Healthcare</option>
          </select>
          <select className="input w-auto text-xs" aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="input w-auto text-xs" aria-label="Filter by district" value={district} onChange={(e) => setDistrict(e.target.value)}>
            <option value="all">All districts</option>
            {DISTRICTS.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
          </select>
          <div className="relative">
            <Filter size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-pine-900/40" />
            <input className="input w-40 pl-7 text-xs" placeholder="Expertise" aria-label="Filter by expertise"
              value={expertise} onChange={(e) => setExpertise(e.target.value)} />
          </div>
          <span className="ml-auto text-[11px] font-bold text-pine-900/45">{filtered.length} shown</span>
        </div>
      </div>

      {loading ? (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-48" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-4">
          <EmptyState icon="🏪" title="No approved challenges match" sub="Try clearing filters. Challenges appear here after admin validation opens them for partnership." />
        </div>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {filtered.map((p) => {
            const cat = p.category ?? p.analysis?.category ?? 'General'
            const isOpen = openId === p.id
            const already = myApplications.find((a) => a.problemId === p.id && ['pending', 'accepted'].includes(a.status))
            return (
              <div key={p.id} className="card p-5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="chip bg-pine-900/5 text-pine-900/65">{p.domain === 'agri' ? '🌾' : '🏥'} {cat}</span>
                  <span className="chip bg-pine-900/5 text-pine-900/60">{p.status}</span>
                  <span className="chip bg-pine-900/5 text-pine-900/55">📍 {p.location}</span>
                </div>
                <Link to={`/problem/${p.id}`} className="mt-2 block text-[15px] font-extrabold leading-snug text-ink hover:text-pine-700">
                  {p.title}
                </Link>
                <p className="mt-1.5 line-clamp-3 text-[12px] leading-relaxed text-pine-900/60">{p.description}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {(p.analysis?.requiredSkills ?? []).slice(0, 4).map((s) => (
                    <span key={s} className="chip bg-periwinkle text-[10px] text-navy">{s}</span>
                  ))}
                  <span className="chip bg-pine-900/5 text-[10px] text-pine-900/55">👥 {p.peopleAffected.toLocaleString('en-IN')}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className="btn-primary text-xs" onClick={() => setOpenId(isOpen ? null : p.id)}>
                    <Handshake size={13} /> {isOpen ? 'Close' : 'View & apply'}
                  </button>
                  {already && <span className={cx('chip', STATUS_TONE[already.status])}>{already.status}</span>}
                </div>

                {isOpen && (
                  <div className="mt-3 rounded-xl border border-pine-900/10 bg-pine-900/[0.02] p-3">
                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-pine-900/40">Requirements</div>
                    <div className="mt-1 text-[11px] leading-relaxed text-pine-900/65">
                      {p.analysis?.requiredSkills?.length ? p.analysis.requiredSkills.join(' · ') : 'No specific skills listed — describe what you bring.'}
                    </div>
                    <div className="mt-1 text-[11px] text-pine-900/55">
                      Impact: {p.analysis?.impactNote ?? `${p.peopleAffected.toLocaleString('en-IN')} people affected`} · Priority: {p.analysis?.priority ?? 'Under review'}
                    </div>

                    {!currentUser ? (
                      <Link to="/login" className="btn-primary mt-3 text-xs">Sign in to apply</Link>
                    ) : isAdmin ? (
                      <p className="mt-3 text-[11px] text-pine-900/55">Admins review applications below; applying is disabled for admin accounts.</p>
                    ) : already ? (
                      <p className="mt-3 text-[11px] font-semibold text-pine-700">
                        You already have a {already.status} application. Track it under “My applications”.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        <div className="flex flex-wrap gap-1">
                          {(['interest', 'proposal', 'collaboration'] as const).map((k) => (
                            <button key={k} type="button"
                              onClick={() => setKind(k)}
                              className={cx('rounded-full px-2.5 py-1 text-[10px] font-bold ring-1',
                                kind === k ? 'bg-pine-800 text-paper ring-pine-800' : 'bg-paper text-pine-900/60 ring-pine-900/10')}>
                              {KIND_LABEL[k]}
                            </button>
                          ))}
                        </div>
                        <input className="input text-xs" value={orgName} onChange={(e) => setOrgName(e.target.value)}
                          placeholder="Your organisation / institution" aria-label="Organisation name" maxLength={120} />
                        <textarea className="input min-h-16 text-xs" rows={3} value={message} onChange={(e) => setMessage(e.target.value)}
                          placeholder={kind === 'interest' ? 'Why this challenge fits your institution…' : kind === 'proposal' ? 'How you would approach it…' : 'Who you want to collaborate with and what you bring…'}
                          aria-label="Message" maxLength={2000} />
                        {kind === 'proposal' && (
                          <>
                            <input className="input text-xs" value={proposalTitle} onChange={(e) => setProposalTitle(e.target.value)}
                              placeholder="Proposal title" aria-label="Proposal title" maxLength={140} />
                            <textarea className="input min-h-16 text-xs" rows={3} value={proposalSummary} onChange={(e) => setProposalSummary(e.target.value)}
                              placeholder="Proposed solution, resources and expected outcome (min 40 characters)" aria-label="Proposal summary" maxLength={2000} />
                            <div className="grid gap-2 sm:grid-cols-2">
                              <input className="input text-xs" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="Indicative budget (optional)" aria-label="Budget" maxLength={60} />
                              <input className="input text-xs" value={timeline} onChange={(e) => setTimeline(e.target.value)} placeholder="Timeline (optional)" aria-label="Timeline" maxLength={60} />
                            </div>
                          </>
                        )}
                        <button className="btn-primary text-xs" disabled={busy || message.trim().length < 20} onClick={() => submitApplication(p)}>
                          <Send size={12} /> {busy ? 'Submitting…' : `Submit ${KIND_LABEL[kind].toLowerCase()}`}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* my applications */}
      {currentUser && !isAdmin && (
        <section className="mt-10">
          <SectionHeading icon="📨" title="My applications" sub="Partnership status, admin notes and progress" />
          <div className="space-y-2.5">
            {myApplications.length === 0 && <div className="card p-5 text-sm text-pine-900/55">You have not applied to a marketplace challenge yet.</div>}
            {myApplications.map((a) => {
              const p = problems.find((x) => x.id === a.problemId)
              return (
                <div key={a.id} className="card p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cx('chip', KIND_TONE[a.kind])}>{KIND_LABEL[a.kind]}</span>
                    <span className={cx('chip', STATUS_TONE[a.status])}>{a.status}</span>
                    <span className="text-[10px] text-pine-900/45">{a.at}</span>
                    {a.status === 'pending' && (
                      <button className="btn-ghost ml-auto text-[11px]" onClick={() => withdrawApplication(a.id)}>Withdraw</button>
                    )}
                  </div>
                  <Link to={`/problem/${a.problemId}`} className="mt-1 block text-[13px] font-bold text-pine-800 hover:underline">
                    {p?.title ?? 'Challenge'}
                  </Link>
                  <p className="mt-1 text-[12px] text-pine-900/65">{a.message}</p>
                  {a.kind === 'proposal' && a.proposalTitle && (
                    <div className="mt-1 rounded-lg bg-pine-900/[0.03] p-2 text-[11px] text-pine-900/65">
                      <b>{a.proposalTitle}</b> — {a.proposalSummary}
                      {(a.budget || a.timeline) && <div className="mt-0.5 text-pine-900/50">{[a.budget, a.timeline].filter(Boolean).join(' · ')}</div>}
                    </div>
                  )}
                  {a.adminNote && <p className="mt-1 text-[11px] font-semibold text-navy">Admin note: {a.adminNote}</p>}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* admin management */}
      {isAdmin && (
        <section className="mt-10">
          <SectionHeading icon="🛡️" title="Partnership applications" sub="Review interest, proposals and collaboration requests" />
          <div className="space-y-2.5">
            {applications.length === 0 && <div className="card p-5 text-sm text-pine-900/55">No applications yet. Institutions apply from the marketplace listing.</div>}
            {applications.slice(0, 30).map((a) => {
              const p = problems.find((x) => x.id === a.problemId)
              const u = users.find((x) => x.id === a.userId)
              return (
                <div key={a.id} className="card p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold text-ink"><Building2 size={12} className="mr-1 inline" />{a.orgName}</span>
                    <span className="chip bg-pine-900/5 text-[10px] text-pine-900/55">{u?.name}</span>
                    <span className={cx('chip', KIND_TONE[a.kind])}>{KIND_LABEL[a.kind]}</span>
                    <span className={cx('chip', STATUS_TONE[a.status])}>{a.status}</span>
                    <span className="ml-auto text-[10px] text-pine-900/45">{a.at}</span>
                  </div>
                  <Link to={`/problem/${a.problemId}`} className="mt-1 block text-[12px] font-bold text-pine-800 hover:underline">
                    {p?.title ?? 'Challenge'}
                  </Link>
                  <p className="mt-1 text-[12px] text-pine-900/65">{a.message}</p>
                  {a.kind === 'proposal' && a.proposalTitle && (
                    <div className="mt-1 rounded-lg bg-pine-900/[0.03] p-2 text-[11px] text-pine-900/65">
                      <b>{a.proposalTitle}</b> — {a.proposalSummary}
                      {(a.budget || a.timeline) && <div className="mt-0.5 text-pine-900/50">{[a.budget, a.timeline].filter(Boolean).join(' · ')}</div>}
                    </div>
                  )}
                  {a.status === 'pending' ? (
                    <div className="mt-2">
                      <textarea className="input w-full text-xs" rows={2} value={notes[a.id] ?? ''}
                        onChange={(e) => setNotes((n) => ({ ...n, [a.id]: e.target.value }))}
                        placeholder="Decision note (required when declining)" aria-label={`Decision note for ${a.orgName}`} />
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        <button className="btn-primary text-[11px]" onClick={() => void decide(a.id, 'accepted')}>
                          <CheckCircle2 size={12} /> Accept partnership
                        </button>
                        <button className="btn-ghost text-[11px]" onClick={() => void decide(a.id, 'declined')}>
                          <XCircle size={12} /> Decline with reason
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1 text-[10px] text-pine-900/45">
                      {a.decidedBy ? `Decided by ${a.decidedBy} · ${a.decidedAt}` : ''}{a.adminNote ? ` — ${a.adminNote}` : ''}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      <p className="mt-8 flex items-start gap-2 text-[11px] leading-relaxed text-pine-900/45">
        <MapPin size={12} className="mt-0.5 shrink-0" />
        Applications are visible to admins and the challenge reporter only. Personal contact details stay private; coordination happens through SahayaK.
      </p>
    </div>
  )
}

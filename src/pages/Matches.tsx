import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Lock, MapPin, ShieldCheck, Sparkles, Users } from 'lucide-react'
import { useStore } from '@/data/store'
import { SectionHeading, Stat, cx } from '@/ui/common'
import { VerifiedBadge } from '@/ui/VerifiedBadge'

export default function Matches() {
  const currentUser = useStore((s) => s.currentUser)
  const matches = useStore((s) => s.matches)
  const problems = useStore((s) => s.problems)
  const users = useStore((s) => s.users)
  const expressInterest = useStore((s) => s.expressInterest)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [openNote, setOpenNote] = useState<string | null>(null)

  const myMatches = useMemo(
    () => matches.filter((m) => m.userId === currentUser?.id && m.status !== 'rejected'),
    [matches, currentUser?.id],
  )
  const approvedForMe = myMatches.filter((m) => m.status === 'approved')
  const interestedMine = myMatches.filter((m) => m.status === 'interested')
  const myProblemIds = useMemo(
    () => new Set(problems.filter((p) => p.reporterId === currentUser?.id).map((p) => p.id)),
    [problems, currentUser?.id],
  )
  const interestedInMyProblems = matches.filter((m) => m.status === 'interested' && myProblemIds.has(m.problemId))
  const adminPending = matches.filter((m) => m.status === 'suggested')
  const eligible = !!currentUser && ['student', 'faculty', 'industry'].includes(currentUser.role)

  if (!currentUser) return null

  const submitInterest = async (matchId: string) => {
    const res = await expressInterest(matchId, notes[matchId])
    useStore.getState().setToast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) {
      setOpenNote(null)
      setNotes((n) => ({ ...n, [matchId]: '' }))
    }
  }

  return (
    <div className="container-p max-w-6xl py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-navy">
            <Sparkles size={13} /> AI expert matching · human approved
          </div>
          <h1 className="mt-1.5 font-display text-2xl font-extrabold leading-tight tracking-tight text-ink sm:text-3xl">Smart matching hub</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-pine-900/55">
            Matches are scored from required skills, expertise, interests and district — then reviewed by an admin before anyone is contacted.
          </p>
        </div>
        <div className="chip bg-pine-900/5 px-3 py-1.5 text-pine-900/65">
          <Lock size={12} className="mr-1 inline" /> Only approved matches are visible to members
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Approved for you" value={approvedForMe.length} sub="Waiting for your interest" tone="pine" />
        <Stat label="Interests you shared" value={interestedMine.length} sub="Admins & reporters notified" tone="royal" />
        <Stat label="Experts on your reports" value={interestedInMyProblems.length} sub="Offers to help your challenges" tone="sun" />
        <Stat label={currentUser.role === 'admin' ? 'Awaiting admin review' : 'Under review'} value={adminPending.length} sub="AI suggestions, not contacts" />
      </div>

      {eligible && (
        <section className="mt-8">
          <SectionHeading icon="🤝" title="Recommended challenges for you" sub="Matched on your skills, expertise, interests and district" />
          <div className="space-y-3">
            {approvedForMe.length === 0 && interestedMine.length === 0 && (
              <div className="card p-6">
                <div className="flex items-start gap-3">
                  <Sparkles size={18} className="mt-0.5 shrink-0 text-pine-700" />
                  <div>
                    <div className="text-sm font-extrabold text-ink">No approved matches yet</div>
                    <p className="mt-1 text-[13px] leading-relaxed text-pine-900/60">
                      Admins review AI suggestions before members are contacted. When a challenge matching your profile is approved, it appears here and you get a notification. You can still browse and join challenges directly.
                    </p>
                    <Link to="/discover" className="btn-ghost mt-3 text-xs">Explore challenges <ArrowRight size={13} /></Link>
                  </div>
                </div>
              </div>
            )}

            {approvedForMe.map((m) => {
              const p = problems.find((x) => x.id === m.problemId)
              if (!p) return null
              return (
                <div key={m.id} className="card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link to={`/problem/${p.id}`} className="text-base font-extrabold leading-snug text-ink hover:text-pine-700">
                        {p.title}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-pine-900/55">
                        <span className="chip bg-pine-100 text-pine-800">{m.roleFit}</span>
                        <span className="chip bg-pine-900/5 text-pine-900/60">📍 {p.location}</span>
                        <span className="chip bg-pine-900/5 text-pine-900/60">{p.status}</span>
                        <span className="chip bg-royal-100 text-royal-800">{m.score}% match</span>
                      </div>
                    </div>
                    <span className="chip bg-pine-100 text-pine-800"><ShieldCheck size={12} /> Admin approved</span>
                  </div>

                  <div className="mt-3 rounded-xl bg-pine-900/[0.03] p-3">
                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-pine-900/45">Why you were matched</div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {m.reasons.map((r) => <span key={r} className="chip bg-paper text-[11px] text-pine-900/65">{r}</span>)}
                    </div>
                  </div>

                  {openNote === m.id ? (
                    <div className="mt-3">
                      <label htmlFor={`note-${m.id}`} className="text-[11px] font-bold text-pine-900/60">
                        Add a short note (what you can contribute, availability)
                      </label>
                      <textarea
                        id={`note-${m.id}`}
                        rows={3}
                        maxLength={500}
                        value={notes[m.id] ?? ''}
                        onChange={(e) => setNotes((n) => ({ ...n, [m.id]: e.target.value }))}
                        className="input mt-1 w-full"
                        placeholder="e.g. I can build the image classifier and have 15 hrs/week this semester."
                      />
                      <div className="mt-2 flex gap-2">
                        <button className="btn-primary text-xs" onClick={() => void submitInterest(m.id)}>
                          <CheckCircle2 size={13} /> Send interest
                        </button>
                        <button className="btn-ghost text-xs" onClick={() => setOpenNote(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button className="btn-primary text-xs" onClick={() => setOpenNote(m.id)}>
                        <CheckCircle2 size={13} /> Express interest
                      </button>
                      <Link to={`/problem/${p.id}`} className="btn-ghost text-xs">View challenge <ArrowRight size={13} /></Link>
                    </div>
                  )}
                </div>
              )
            })}

            {interestedMine.map((m) => {
              const p = problems.find((x) => x.id === m.problemId)
              if (!p) return null
              return (
                <div key={m.id} className="card border-pine-200 bg-pine-50/40 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-extrabold text-ink"><CheckCircle2 size={15} className="mr-1 inline text-pine-700" /> Interest sent</div>
                      <Link to={`/problem/${p.id}`} className="mt-1 block text-[13px] font-bold text-pine-800 hover:underline">{p.title}</Link>
                      <div className="mt-1 text-[11px] text-pine-900/55">{p.location} · {p.status} · {m.score}% match</div>
                      {m.interestNote && <p className="mt-2 rounded-xl bg-paper p-2 text-[12px] text-pine-900/65">Your note: “{m.interestNote}”</p>}
                    </div>
                    <span className="chip bg-pine-100 text-pine-800">Awaiting team response</span>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {interestedInMyProblems.length > 0 && (
        <section className="mt-8">
          <SectionHeading icon="👥" title="Experts interested in your challenges" sub="They were approved by an admin and chose to offer help" />
          <div className="space-y-2.5">
            {interestedInMyProblems.map((m) => {
              const p = problems.find((x) => x.id === m.problemId)
              const u = users.find((x) => x.id === m.userId)
              if (!p || !u) return null
              return (
                <div key={m.id} className="card p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-ink">{u.avatar} {u.name}</span>
                    {u.verified && <VerifiedBadge status={u.verified} kind={u.role === 'faculty' ? 'expert' : 'organisation'} />}
                    <span className="chip bg-royal-100 text-royal-800">{m.score}% match</span>
                    <span className="chip bg-pine-900/5 text-pine-900/60">{m.roleFit}</span>
                  </div>
                  <div className="mt-1 text-[11px] text-pine-900/55">{u.title}{u.institution ? ` · ${u.institution}` : ''} · {u.location}</div>
                  <Link to={`/problem/${p.id}`} className="mt-1 block text-[12px] font-bold text-pine-800 hover:underline">{p.title}</Link>
                  {m.interestNote && <p className="mt-2 rounded-xl bg-pine-900/[0.04] p-2 text-[12px] text-pine-900/70">“{m.interestNote}”</p>}
                  <div className="mt-2 flex flex-wrap gap-1 text-[10px] text-pine-900/50">
                    {m.reasons.map((r) => <span key={r} className="chip bg-paper">{r}</span>)}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {currentUser.role === 'admin' && (
        <section className="mt-8">
          <SectionHeading icon="🛡️" title="Matching oversight" sub="Every AI suggestion passes through admin review" />
          <div className="card divide-y divide-pine-900/5">
            {matches.length === 0 && (
              <div className="p-5 text-sm text-pine-900/55">
                No matches generated yet. Open the admin console → Intelligence review → Suggest matches for analysed challenges.
              </div>
            )}
            {matches.slice(0, 12).map((m) => {
              const p = problems.find((x) => x.id === m.problemId)
              const u = users.find((x) => x.id === m.userId)
              return (
                <div key={m.id} className="flex flex-wrap items-center gap-2 p-3.5 text-xs">
                  <span className="min-w-0 flex-1 truncate font-bold text-ink">{u?.name ?? m.userId}</span>
                  <span className="min-w-0 flex-[1.5] truncate text-pine-900/55">{p?.title ?? '—'}</span>
                  <span className={cx('chip',
                    m.status === 'approved' ? 'bg-pine-100 text-pine-800'
                      : m.status === 'interested' ? 'bg-royal-100 text-royal-800'
                        : m.status === 'rejected' ? 'bg-pine-900/5 text-pine-900/45'
                          : 'bg-peach-100 text-pine-900')}>
                    {m.status}
                  </span>
                  <span className="tabular-nums font-bold text-pine-800">{m.score}%</span>
                </div>
              )
            })}
            <div className="p-3.5">
              <Link to="/admin" className="text-[11px] font-bold text-pine-700 hover:underline">
                <Users size={11} className="mr-1 inline" /> Review and approve in the admin console
              </Link>
            </div>
          </div>
        </section>
      )}

      <p className="mt-8 flex items-start gap-2 text-[11px] leading-relaxed text-pine-900/45">
        <MapPin size={12} className="mt-0.5 shrink-0" />
        Matching uses district-level location only. Exact addresses and coordinates are stripped before storage; the AI suggests, people decide.
      </p>
    </div>
  )
}

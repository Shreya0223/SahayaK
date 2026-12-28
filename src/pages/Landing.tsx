import { Link } from 'react-router-dom'
import {
  ArrowRight, BadgeCheck, BrainCircuit, Compass, FilePlus2, FlaskConical, HandHeart,
  HeartPulse, LineChart, MapPin, Puzzle, ShieldCheck, TrendingUp, UserRound, Users2, Wheat, Wrench,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useStore, ROLE_HOME } from '@/data/store'
import { DEMO_MODE } from '@/lib/flags'
import { Quote, Sparkline } from '@/ui/common'
import { LogoMark } from '@/ui/Logo'
import { LANGS, useT } from '@/i18n'
import { useSeo } from '@/ui/useSeo'

const JOURNEY: { icon: LucideIcon; key: string }[] = [
  { icon: UserRound, key: 'j.problem' },
  { icon: BrainCircuit, key: 'j.ai' },
  { icon: Puzzle, key: 'j.match' },
  { icon: Users2, key: 'j.collab' },
  { icon: Wrench, key: 'j.solution' },
  { icon: BadgeCheck, key: 'j.validation' },
  { icon: TrendingUp, key: 'j.impact' },
]

const PRINCIPLES: { icon: LucideIcon; t: string; d: string }[] = [
  { icon: BrainCircuit, t: 'AI Challenge Intelligence', d: 'Every submission is analyzed for category, priority, duplicates, required expertise and skills.' },
  { icon: Users2, t: 'Problem → Skills → People', d: 'Teams are complementary by skill, not appearance of diversity. The problem picks the branch mix.' },
  { icon: FlaskConical, t: 'Structured Workspace', d: 'Lifecycle, tasks, milestones, files, chat — plus domain Knowledge Ground communities.' },
  { icon: ShieldCheck, t: 'Expert Validation', d: 'Students build the technology; qualified experts remain responsible for domain validation.' },
  { icon: HandHeart, t: 'Community Testing', d: 'The reporting community field-tests every prototype. Build → Test → Feedback → Improve.' },
  { icon: LineChart, t: 'Real Impact Metrics', d: 'Technical success ≠ social impact. Adoption and satisfaction are tracked against the original problem.' },
]

export default function Landing() {
  useSeo({ title: 'Home', description: 'SahayaK connects citizens, students, experts and organisations to solve real societal problems across agriculture and healthcare.', path: '/' })
  const currentUser = useStore((s) => s.currentUser)
  const problems = useStore((s) => s.problems)
  const projects = useStore((s) => s.projects)
  const lang = useStore((s) => s.lang)
  const setLang = useStore((s) => s.setLang)
  const t = useT()

  return (
    <div className="min-h-screen bg-cream">
      {/* top bar (landing-local, mirrors app nav) */}
      <header className="sticky top-0 z-30 border-b border-pine-900/10 bg-cream/90 backdrop-blur">
        <div className="container-p flex h-16 items-center justify-between gap-3">
          <Link to="/" className="flex min-w-0 items-center gap-2.5">
            <LogoMark size={38} className="rounded-xl bg-paper p-0.5 ring-1 ring-pine-900/10" />
            <span className="min-w-0">
              <span className="block text-xl font-extrabold leading-none tracking-tight text-pine-800">SahayaK</span>
              <span className="mt-1 hidden items-center gap-1 text-xs font-medium text-pine-900/55 sm:flex">
                <MapPin size={12} aria-hidden /> Ranchi Rural Hub · Angara / Bundu
              </span>
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden items-center rounded-full bg-pine-900/5 p-0.5 sm:flex" role="group" aria-label="Language">
              {LANGS.map((l) => (
                <button key={l.id} onClick={() => setLang(l.id)} aria-pressed={lang === l.id}
                  className={`rounded-full px-2.5 py-1 text-xs font-bold transition-colors ${lang === l.id ? 'bg-pine-900 text-paper' : 'text-pine-800/70 hover:text-pine-900'}`}>
                  {l.label}
                </button>
              ))}
            </div>
            {currentUser
              ? <Link to={ROLE_HOME[currentUser.role]} className="btn-primary">My Dashboard</Link>
              : <Link to="/login" className="btn-primary">Sign in</Link>}
          </div>
        </div>
      </header>

      {/* hero */}
      <section className="border-b border-pine-900/5 bg-gradient-to-b from-pine-50/80 via-cream to-cream">
        <div className="container-p pb-14 pt-12 sm:pt-16">
          <div className="mx-auto max-w-4xl">
            <span className="chip border border-pine-700/20 bg-pine-100 px-3 py-1.5 text-pine-800">
              <ShieldCheck size={13} aria-hidden /> {problems.length * 43 + 4} {t('landing.badge')}
            </span>
            <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-pine-900 sm:text-5xl lg:text-6xl">
              <span>{t('landing.h1a')}</span><br />
              <span className="text-pine-700">{t('landing.h1b')}</span><br />
              <span className="text-navy">{t('landing.h1c')}</span>
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-relaxed text-pine-900/65 sm:text-lg">
              {t('landing.sub')}
            </p>

            {/* field coverage card */}
            <div className="card mt-10 p-5 sm:p-6">
              <div className="flex items-center gap-3.5">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-pine-900/10 bg-pine-50 text-pine-700">
                  <ShieldCheck size={22} aria-hidden />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold uppercase tracking-[0.12em] text-pine-900/50">{t('landing.coverage')}</div>
                  <div className="text-xl font-extrabold text-pine-900">42 {t('landing.panchayats')}</div>
                </div>
              </div>
              <div className="mt-4 rounded-2xl bg-pine-900/[0.04] px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-pine-900/60">{t('landing.prototypes')}</span>
                  <span className="flex items-center gap-1.5 text-sm font-extrabold text-pine-700">
                    <TrendingUp size={15} aria-hidden /> +{projects.length * 4 + 6} {t('landing.thisMonth')}
                  </span>
                </div>
                <div className="mt-2">
                  <Sparkline />
                </div>
              </div>
            </div>

            {/* CTAs */}
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              <Link to="/report" className="btn-primary justify-center py-3.5 text-base">
                <FilePlus2 size={18} aria-hidden /> {t('landing.cta1')}
              </Link>
              <Link to="/discover" className="btn-royal justify-center py-3.5 text-base">
                <Compass size={18} aria-hidden /> {t('landing.cta2')}
              </Link>
            </div>
            <p className="mt-4 text-center text-sm leading-relaxed text-pine-900/55">
              {t('landing.newHere')} <Link to="/knowledge" className="link">{t('landing.explore')}</Link> — {t('landing.or')}{' '}
              {DEMO_MODE
                ? <Link to="/" className="link">open the app</Link>
                : <Link to="/login" className="link">{t('landing.signInAs')}</Link>} {t('landing.walk')}
            </p>
          </div>
        </div>
      </section>

      {/* journey */}
      <section className="border-b border-pine-900/10 bg-paper py-14">
        <div className="container-p">
          <h2 className="text-center font-display text-2xl font-extrabold tracking-tight text-pine-900 sm:text-3xl">
            {t('landing.journeyTitle')}
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-center text-sm leading-relaxed text-pine-900/55">
            {t('landing.journeySub')}
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-x-1 gap-y-4">
            {JOURNEY.map((j, i) => {
              const Icon = j.icon
              return (
                <div key={j.key} className="flex items-center">
                  <div className="flex w-20 flex-col items-center gap-2 sm:w-28">
                    <span className="grid h-12 w-12 place-items-center rounded-2xl border border-pine-900/10 bg-cream text-pine-700 shadow-card">
                      <Icon size={20} aria-hidden />
                    </span>
                    <span className="text-center text-xs font-bold leading-tight text-pine-900">{t(j.key)}</span>
                  </div>
                  {i < JOURNEY.length - 1 && <ArrowRight size={14} className="mb-6 shrink-0 text-pine-900/25" aria-hidden />}
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* focus areas */}
      <section className="container-p py-14">
        <div className="grid gap-4 lg:grid-cols-2">
          {[
            { icon: Wheat, title: t('landing.agri'), to: '/discover', cta: t('landing.cta1'), tone: 'bg-pine-50 text-pine-700' },
            { icon: HeartPulse, title: t('landing.health'), to: '/discover', cta: t('landing.cta2'), tone: 'bg-royal-50 text-navy' },
          ].map((c) => {
            const Icon = c.icon
            return (
              <div key={c.title} className="card card-hover p-6 sm:p-7">
                <span className={`grid h-12 w-12 place-items-center rounded-2xl ${c.tone}`}>
                  <Icon size={22} aria-hidden />
                </span>
                <h3 className="mt-4 font-display text-xl font-extrabold text-pine-900">{c.title}</h3>
                <Link to={c.to} className="link mt-4 inline-flex items-center gap-1 text-sm">
                  {c.cta} <ArrowRight size={13} aria-hidden />
                </Link>
              </div>
            )
          })}
        </div>
      </section>

      {/* principles */}
      <section className="border-y border-pine-900/10 bg-pine-900 py-14 text-paper">
        <div className="container-p">
          <h2 className="text-center font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{t('landing.different')}</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PRINCIPLES.map((f) => {
              const Icon = f.icon
              return (
                <div key={f.t} className="rounded-2xl bg-pine-800/60 p-5 ring-1 ring-paper/10">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-paper/10 text-paper">
                    <Icon size={19} aria-hidden />
                  </div>
                  <h3 className="mt-3 font-extrabold">{f.t}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-paper/75">{f.d}</p>
                </div>
              )
            })}
          </div>
          <Quote dark className="mx-auto mt-8 max-w-3xl text-center">
            Students contribute the technology, research and prototypes — qualified experts validate every domain decision.
          </Quote>
        </div>
      </section>

      {/* final CTA */}
      <section className="container-p py-14">
        <div className="card mx-auto max-w-3xl p-6 text-center sm:p-8">
          <h2 className="font-display text-2xl font-extrabold tracking-tight text-pine-900 sm:text-3xl">
            A real problem. The right knowledge. The right people.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-pine-900/55">Walk the complete journey in under three minutes — no setup required.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to={DEMO_MODE ? '/' : '/login'} className="btn-primary px-6 text-[15px]">Start the demo <ArrowRight size={16} aria-hidden /></Link>
            <Link to="/impact" className="btn-secondary px-6 text-[15px]">See live impact</Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-pine-900/10 bg-paper py-6">
        <div className="container-p flex flex-wrap items-center justify-between gap-2 text-xs text-pine-900/55">
          <span className="flex items-center gap-1.5 font-semibold text-pine-800"><LogoMark size={18} /> SahayaK — Collaborative Innovation Ecosystem</span>
          <span>Healthcare data protected · Hindi / English ready</span>
        </div>
      </footer>
    </div>
  )
}

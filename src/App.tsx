import { Suspense, lazy, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import type { ReactElement } from 'react'
import { Link, NavLink, Navigate, Outlet, Route, Routes, useNavigate } from 'react-router-dom'
import {
  Award, Bell, ChevronDown, Compass, FilePlus2, Grid3x3, Headset, Home, LayoutDashboard,
  LogOut, MessagesSquare, MapPin, Target, Users, Eye, Layers, Briefcase, Wrench, UserRound,
  Search, PanelLeftClose, CheckCircle2, TriangleAlert, Undo2, Gift, Store, Siren, Loader2, X,
} from 'lucide-react'
import { useStore, ROLE_HOME, ROLE_LABEL } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { DEMO_MODE } from '@/lib/flags'
import { Avatar, cx } from '@/ui/common'
import { LogoMark } from '@/ui/Logo'
import { ScrollProgress, BackToTop } from '@/ui/ScrollWidgets'
import PortfolioModal from '@/ui/PortfolioModal'
import HomeDockHost from '@/ui/HomeDock'
import Sidebar from '@/ui/Sidebar'
import CommandPalette from '@/ui/CommandPalette'
import ShortcutsHelp from '@/ui/ShortcutsHelp'
import ErrorBoundary from '@/ui/ErrorBoundary'
import { ConfirmProvider } from '@/ui/ConfirmDialog'
import NetworkBanner from '@/ui/NetworkBanner'
import ConsentManager, { openConsentManager } from '@/ui/ConsentManager'
import { installGlobalErrorHandlers } from '@/lib/monitoring'
import { LANGS, useT } from '@/i18n'

/* Above-the-fold pages stay in the main bundle; every other route loads on demand. */
import Landing from '@/pages/Landing'
import Login from '@/pages/Login'
import HomePage from '@/pages/Home'
import AiAdvisor from '@/ui/AiAdvisor'
import CookieConsent from '@/ui/CookieConsent'
import Analytics from '@/ui/Analytics'

const Onboarding = lazy(() => import('@/pages/Onboarding'))
const ReportProblem = lazy(() => import('@/pages/ReportProblem'))
const ProblemDetail = lazy(() => import('@/pages/ProblemDetail'))
const Discover = lazy(() => import('@/pages/Discover'))
const StudentDashboard = lazy(() => import('@/pages/StudentDashboard'))
const CommunityDashboard = lazy(() => import('@/pages/CommunityDashboard'))
const ProjectWorkspace = lazy(() => import('@/pages/ProjectWorkspace'))
const ExpertConsole = lazy(() => import('@/pages/ExpertConsole'))
const IndustryConsole = lazy(() => import('@/pages/IndustryConsole'))
const AdminDashboard = lazy(() => import('@/pages/AdminDashboard'))
const KnowledgeGround = lazy(() => import('@/pages/KnowledgeGround'))
const Marketplace = lazy(() => import('@/pages/Marketplace'))
/* Heavy map pages pull Leaflet in their own chunk. */
const Emergency = lazy(() => import('@/pages/Emergency'))
const MyProjects = lazy(() => import('@/pages/MyProjects'))
const Teams = lazy(() => import('@/pages/Teams'))
const Impact = lazy(() => import('@/pages/Impact'))
const Notifications = lazy(() => import('@/pages/Notifications'))
const Profile = lazy(() => import('@/pages/Profile'))
const Blueprints = lazy(() => import('@/pages/Blueprints'))
const ChallengeMap = lazy(() => import('@/pages/ChallengeMap'))
const Matches = lazy(() => import('@/pages/Matches'))
const Grants = lazy(() => import('@/pages/Grants'))
const WorkspaceHub = lazy(() => import('@/pages/WorkspaceHub'))
const ProblemCommunityPage = lazy(() => import('@/pages/ProblemCommunityPage'))
const VoiceHelpline = lazy(() => import('@/pages/VoiceHelpline'))
const About = lazy(() => import('@/pages/About'))
const Contact = lazy(() => import('@/pages/Contact'))
const Partners = lazy(() => import('@/pages/Partners'))
const NotFound = lazy(() => import('@/pages/NotFound'))
const SubmissionSuccess = lazy(() => import('@/pages/SubmissionSuccess'))
const Referrals = lazy(() => import('@/pages/Referrals'))
const Privacy = lazy(() => import('@/pages/Privacy'))


const NAV = [
  { to: '/', key: 'nav.home', icon: Home },
  { to: '/report', key: 'nav.report', icon: FilePlus2 },
  { to: '/my-projects', key: 'nav.projects', icon: LayoutDashboard },
  { to: '/blueprints', key: 'nav.blueprints', icon: Layers, fallback: 'Blueprints' },
  { to: '/grants', key: 'nav.grants', icon: Briefcase, fallback: 'Grants' },
  { to: '/workspace', key: 'nav.workspace', icon: Wrench, fallback: 'Workspace' },
]

const MORE_LINKS = [
  { to: '/discover', key: 'nav.discover', icon: Compass },
  { to: '/marketplace', key: 'Marketplace', icon: Store, fallback: 'Marketplace' },
  { to: '/map', key: 'Challenge map', icon: MapPin, fallback: 'Challenge map' },
  { to: '/matches', key: 'Smart matching', icon: Target, fallback: 'Smart matching' },
  { to: '/emergency', key: 'Emergency mode', icon: Siren, fallback: 'Emergency mode' },
  { to: '/knowledge', key: 'nav.knowledge', icon: MessagesSquare },
  { to: '/helpline', key: 'nav.helpline', icon: Headset, fallback: 'Voice Helpline' },
  { to: '/teams', key: 'nav.teams', icon: Users },
  { to: '/impact', key: 'nav.impact', icon: Target },
  { to: '/referrals', key: 'nav.referrals', icon: Gift },
]

function TopNav() {
  const currentUser = useStore((s) => s.currentUser)
  const notifications = useStore((s) => s.notifications)
  const markAllRead = useStore((s) => s.markAllRead)
  const markRead = useStore((s) => s.markRead)
  const logout = useStore((s) => s.logout)
  const demoLogin = useStore((s) => s.demoLogin)
  const { signOut: authSignOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const t = useT()
  const lang = useStore((s) => s.lang)
  const setLang = useStore((s) => s.setLang)
  const [notifOpen, setNotifOpen] = useState(false)
  const [roleOpen, setRoleOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const unread = currentUser ? notifications.filter((n) => n.userId === currentUser.id && !n.read).length : 0
  const mine = currentUser ? notifications.filter((n) => n.userId === currentUser.id) : []
  const isMoreRoute = MORE_LINKS.some((l) => l.to === location.pathname) || ['/profile'].includes(location.pathname)

  return (
    <header className="sticky top-0 z-40 border-b border-pine-900/10 bg-cream/95 backdrop-blur">
      {/* row 1: brand, hub, lang, bell, avatar */}
      <div className="container-p flex h-14 items-center gap-3">
        <Link to="/" className="flex items-center gap-2.5">
          <LogoMark size={38} className="rounded-xl bg-paper p-0.5 ring-1 ring-pine-900/10" />
          <span>
            <span className="flex items-center gap-1.5">
              <span className="text-lg font-extrabold tracking-tight text-pine-800">SahayaK</span>
            </span>
          </span>
        </Link>
        <span className="hidden items-center gap-1 rounded-full bg-pine-900/5 px-2.5 py-1 text-xs font-semibold text-pine-800 md:inline-flex">
          <MapPin size={12} aria-hidden /> {t('hub')}
        </span>
        <button
          onClick={() => window.dispatchEvent(new Event('sahayak:command'))}
          className="hidden items-center gap-2 rounded-full border border-pine-900/15 bg-paper px-3 py-1.5 text-xs font-semibold text-pine-900/45 transition hover:border-pine-400 hover:text-pine-800 sm:flex lg:hidden xl:flex"
          aria-label="Open command palette"
        >
          <Search size={13} /> Search
          <kbd className="rounded border border-pine-900/15 px-1 text-[10px]">⌘K</kbd>
        </button>
        <button
          onClick={() => window.dispatchEvent(new Event('sahayak:sidebar-toggle'))}
          className="hidden rounded-full p-2 text-pine-900/50 hover:bg-pine-100/70 hover:text-pine-800 lg:block"
          aria-label="Toggle sidebar" title="Collapse / expand sidebar  ( [ )"
        >
          <PanelLeftClose size={17} />
        </button>

        <div className="ml-auto flex items-center gap-2">
          <AiAdvisor />
          <div className="hidden items-center rounded-full bg-pine-900/5 p-0.5 sm:flex" role="group" aria-label="Language">
            {LANGS.map((l) => (
              <button
                key={l.id}
                onClick={() => setLang(l.id)}
                aria-pressed={lang === l.id}
                className={cx('rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors',
                  lang === l.id ? 'bg-pine-900 text-paper' : 'text-pine-800/70 hover:text-pine-900')}
              >
                {l.label}
              </button>
            ))}
          </div>
          {currentUser && (
            <div className="relative">
              <button className="relative grid h-9 w-9 place-items-center rounded-full hover:bg-pine-100/70" onClick={() => setNotifOpen((v) => !v)} aria-label="Notifications">
                <Bell size={17} />
                {unread > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-600 ring-2 ring-cream" />}
              </button>
              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 top-11 z-40 w-80 max-w-[calc(100vw-1.5rem)] animate-fade-up overflow-hidden rounded-2xl border border-pine-900/10 bg-paper shadow-pop sm:w-96">
                    <div className="flex items-center justify-between border-b border-pine-900/10 px-4 py-3">
                      <span className="text-sm font-bold">{t('notif.title')}</span>
                      <button className="text-xs font-semibold text-pine-700 hover:underline" onClick={markAllRead}>{t('notif.markAll')}</button>
                    </div>
                    <div className="max-h-96 overflow-y-auto">
                      {mine.length === 0 && <div className="px-4 py-8 text-center text-sm text-pine-900/40">{t('notif.none')}</div>}
                      {mine.slice(0, 12).map((n) => (
                        <button
                          key={n.id}
                          className={cx('flex w-full items-start gap-3 border-b border-pine-900/5 px-4 py-3 text-left hover:bg-pine-50', !n.read && 'bg-pine-50/70')}
                          onClick={() => { markRead(n.id); setNotifOpen(false); if (n.link) navigate(n.link) }}
                        >
                          <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-pine-900/20' : 'bg-pine-700')} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-medium leading-snug text-ink">{n.text}</span>
                            <span className="mt-0.5 block text-[11px] text-pine-900/40">{n.at}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                    <Link to="/notifications" onClick={() => setNotifOpen(false)} className="block bg-pine-50 px-4 py-2.5 text-center text-xs font-bold text-pine-800 hover:bg-pine-100">
                      {t('notif.viewAll')}
                    </Link>
                  </div>
                </>
              )}
            </div>
          )}
          {currentUser ? (
            <div className="relative">
              <button
                onClick={() => setRoleOpen((v) => !v)}
                className="flex items-center gap-2 rounded-full border border-pine-900/10 bg-paper py-1 pl-1 pr-3 transition hover:bg-pine-50"
                aria-label="Account menu"
              >
                <span className="relative">
                  <Avatar user={currentUser} size={30} />
                  <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-pine-600 ring-2 ring-cream" />
                </span>
                <span className="hidden max-w-[120px] truncate text-[13px] font-bold text-ink sm:block">{currentUser.name}</span>
                <ChevronDown size={13} className={cx('text-pine-900/40 transition-transform', roleOpen && 'rotate-180')} />
              </button>
              {roleOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setRoleOpen(false)} />
                  <div className="absolute right-0 top-11 z-40 w-72 max-w-[calc(100vw-1.5rem)] animate-fade-up overflow-hidden rounded-2xl border border-pine-900/10 bg-paper shadow-pop">
                    <div className="border-b border-pine-900/10 px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <Avatar user={currentUser} size={42} />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-ink">{currentUser.name}</div>
                          <div className="truncate text-[11px] text-pine-900/50">{currentUser.email ?? currentUser.location}</div>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="chip bg-pine-100 text-[10px] font-bold uppercase tracking-wide text-pine-800">
                          {ROLE_LABEL[currentUser.role]} account active
                        </span>
                        {currentUser.emailVerified && (
                          <span className="chip bg-pine-50 text-[10px] font-bold text-pine-700" title="Email verified">
                            ✓ Email verified
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="border-b border-pine-900/10 p-2">
                      <Link to="/profile" onClick={() => setRoleOpen(false)} className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold text-pine-900/80 hover:bg-pine-50">
                        <UserRound size={15} className="text-pine-700" /> {t('profile.settings')}
                      </Link>
                      <button
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-semibold text-pine-900/80 hover:bg-pine-50"
                        onClick={() => {
                          setRoleOpen(false)
                          window.dispatchEvent(new CustomEvent('sahayak:portfolio', { detail: currentUser.id }))
                        }}
                      >
                        <Award size={15} className="text-pine-700" /> {t('portfolio.entry')}
                      </button>
                    </div>
                    {DEMO_MODE && (
                      <div className="border-b border-pine-900/10 p-2">
                        <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wide text-pine-900/45">{t('viewAs')}</div>
                        <div className="grid grid-cols-2 gap-1">
                          {(['farmer', 'citizen', 'health_worker', 'student', 'faculty', 'industry', 'admin'] as const).map((r) => (
                            <button
                              key={r}
                              onClick={() => { demoLogin(r); setRoleOpen(false); navigate(ROLE_HOME[r]) }}
                              className={cx('rounded-lg px-2.5 py-1.5 text-left text-[12px] font-semibold transition',
                                currentUser.role === r ? 'bg-pine-800 text-paper' : 'text-pine-900/75 hover:bg-pine-50')}
                            >
                              {ROLE_LABEL[r]}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {!DEMO_MODE && (
                      <div className="p-2">
                        <button
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-bold text-rose-700 hover:bg-rose-50"
                          onClick={() => { void authSignOut(); logout(); setRoleOpen(false); navigate('/') }}
                        >
                          <LogOut size={15} /> {t('auth.signout')}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <Link to="/login" className="btn-primary min-h-[36px] whitespace-nowrap px-4 text-[13px]">
              <UserRound size={14} /> Login
            </Link>
          )}
        </div>
      </div>

      {/* row 2: pill nav + More Pages (desktop) / hamburger (mobile) */}
      <nav className="border-t border-pine-900/5 bg-cream/80 lg:hidden">
        <div className="container-p flex items-center gap-1 py-1.5">
          {/* mobile hamburger */}
          <button
            onClick={() => {
              if (currentUser) window.dispatchEvent(new Event('sahayak:sidebar-mobile'))
              else setMobileOpen((v) => !v)
            }}
            className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-semibold text-pine-900/70 hover:bg-pine-100/70 md:hidden"
            aria-label="Open navigation"
          >
            <Grid3x3 size={14} /> Menu
          </button>
          <div className="hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto md:flex">
            {NAV.map(({ to, key, icon: Icon, fallback }) => (
              <NavLink
                key={to} to={to} end={to === '/'}
                className={({ isActive }) =>
                  cx('flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold transition-colors',
                    isActive ? 'bg-pine-800 text-paper shadow-card' : 'text-pine-900/70 hover:bg-pine-100/70')}
              >
                <Icon size={14} className="shrink-0" />
                {t(key) === key ? fallback : t(key)}
              </NavLink>
            ))}
          </div>
          <div className="relative shrink-0">
            <button
              onClick={() => setMoreOpen((v) => !v)}
              className={cx('hidden shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold transition-colors md:flex',
                moreOpen || isMoreRoute ? 'bg-pine-800 text-paper shadow-card' : 'text-pine-900/70 hover:bg-pine-100/70')}
            >
              <Grid3x3 size={14} /> {t('nav.more')} <ChevronDown size={13} className={cx('transition-transform', moreOpen && 'rotate-180')} />
            </button>
            {moreOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setMoreOpen(false)} />
                <div className="absolute right-0 top-11 z-40 w-56 animate-fade-up overflow-hidden rounded-2xl border border-pine-900/10 bg-paper shadow-pop">
                  {MORE_LINKS.map(({ to, key, icon: Icon }) => (
                    <NavLink
                      key={to} to={to}
                      className={({ isActive }) =>
                        cx('flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-semibold',
                          isActive ? 'bg-pine-50 text-pine-900' : 'text-pine-900/70 hover:bg-pine-50')}
                      >
                        <Icon size={15} className="text-pine-700" /> {t(key)}
                      </NavLink>
                    ))}
                  {currentUser && (
                    <>
                      <div className="mx-3 border-t border-pine-900/10" />
                      <NavLink to={ROLE_HOME[currentUser.role]} className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-semibold text-pine-900/70 hover:bg-pine-50">
                        <LayoutDashboard size={15} className="text-pine-700" /> {t('nav.dashboard')}
                      </NavLink>
                      <NavLink to="/profile" className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-semibold text-pine-900/70 hover:bg-pine-50">
                        <Eye size={15} className="text-pine-700" /> {t('profile.settings')}
                      </NavLink>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        {!currentUser && mobileOpen && (
          <div className="border-t border-pine-900/5 bg-cream/95 px-3 py-2 md:hidden">
            <div className="flex flex-col gap-1">
              {[...NAV, ...MORE_LINKS].map(({ to, key, icon: Icon, fallback }) => (
                <NavLink
                  key={to} to={to} end={to === '/'}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cx('flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold',
                      isActive ? 'bg-pine-800 text-paper' : 'text-pine-900/70 hover:bg-pine-100/70')}
                >
                  <Icon size={14} /> {t(key) === key ? (fallback ?? key) : t(key)}
                </NavLink>
              ))}
              <Link to="/about" onClick={() => setMobileOpen(false)} className="flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold text-pine-900/70 hover:bg-pine-100/70">About</Link>
              <Link to="/contact" onClick={() => setMobileOpen(false)} className="flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold text-pine-900/70 hover:bg-pine-100/70">Contact</Link>
              <Link to="/partners" onClick={() => setMobileOpen(false)} className="flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold text-pine-900/70 hover:bg-pine-100/70">Partners</Link>
            </div>
          </div>
        )}
      </nav>

    </header>
  )
}

function Shell({ children }: { children?: ReactElement }) {
  const t = useT()
  const location = useLocation()
  return (
    <div className="flex min-h-screen bg-cream">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopNav />
        <main id="main-content" className="flex-1" tabIndex={-1}>
          <HomeDockHost>
            {/* Keyed so a crash on one route never sticks after navigating away. */}
            <ErrorBoundary key={location.pathname}>
              <Suspense fallback={<RouteLoader />}>
                <div className="animate-fade-in">{children ?? <Outlet />}</div>
              </Suspense>
            </ErrorBoundary>
          </HomeDockHost>
        </main>
        <footer className="border-t border-pine-900/10 bg-paper py-6">
          <div className="container-p flex flex-col gap-4 text-xs text-pine-900/55 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-center gap-1.5 font-semibold text-pine-800"><LogoMark size={16} /> SahayaK · {t('hub')}</span>
            <nav className="flex flex-wrap gap-x-4 gap-y-2 font-semibold">
              <Link to="/about" className="hover:text-pine-800">About</Link>
              <Link to="/discover" className="hover:text-pine-800">Explore Challenges</Link>
              <Link to="/report" className="hover:text-pine-800">Report a Challenge</Link>
              <Link to="/partners" className="hover:text-pine-800">Partners</Link>
              <Link to="/contact" className="hover:text-pine-800">Contact</Link>
              <Link to="/impact" className="hover:text-pine-800">Impact</Link>
              <Link to="/referrals" className="hover:text-pine-800">Referrals</Link>
              <Link to="/privacy" className="hover:text-pine-800">{t('privacy.link')}</Link>
              <button onClick={openConsentManager} className="hover:text-pine-800">{t('privacy.choices')}</button>
            </nav>
            <span>{t('foot.privacy')}</span>
          </div>
        </footer>
        <CookieConsent />
        <ConsentManager />
        <Analytics />
      </div>
    </div>
  )
}

/* Signed-in users get the in-app home inside the app shell; visitors see the marketing landing. */
function HomeOrLanding() {
  const currentUser = useStore((s) => s.currentUser)
  return currentUser ? <Shell><HomePage /></Shell> : <Landing />
}

/* Quiet hold while the Supabase session is restored, so guarded routes never flash blank. */
function RouteLoader() {
  return (
    <div className="grid min-h-[60vh] place-items-center px-4" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-3 text-pine-900/50">
        <Loader2 size={26} className="animate-spin text-pine-700" aria-hidden />
        <span className="text-xs font-semibold">Checking your session…</span>
      </div>
    </div>
  )
}

function RequireAuth({ children }: { children: ReactElement }) {
  const currentUser = useStore((s) => s.currentUser)
  const { loading: authLoading } = useAuth()
  if (authLoading) return <RouteLoader />
  if (!currentUser) return <Navigate to={DEMO_MODE ? '/' : '/login'} replace />
  return children
}

// UI only — RLS is the enforcement layer.
function RequireRole({ roles, children }: { roles: string[]; children: ReactElement }) {
  const currentUser = useStore((s) => s.currentUser)
  const { loading: authLoading } = useAuth()
  if (authLoading) return <RouteLoader />
  if (!currentUser) return <Navigate to={DEMO_MODE ? '/' : '/login'} replace />
  if (!roles.includes(currentUser.role)) return <Navigate to={ROLE_HOME[currentUser.role]} replace />
  return children
}

// UI only — RLS is the enforcement layer.
function RequireVerified({ children }: { children: ReactElement }) {
  const currentUser = useStore((s) => s.currentUser)
  const { loading: authLoading } = useAuth()
  if (authLoading) return <RouteLoader />
  if (!currentUser) return <Navigate to={DEMO_MODE ? '/' : '/login'} replace />
  if (!currentUser.verified) {
    return (
      <div className="container-p max-w-xl py-16 text-center">
        <div className="card p-6 sm:p-8">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink">Your expert access is pending verification.</h1>
          <p className="mt-2 text-sm leading-relaxed text-pine-900/60">
            An administrator must verify your credentials before this workspace opens. You will get a notification when it is done.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link to="/" className="btn-primary">Go home</Link>
            <Link to="/profile" className="btn-secondary">Open profile</Link>
          </div>
        </div>
      </div>
    )
  }
  return children
}

export default function App() {
  const [portfolioUser, setPortfolioUser] = useState<string | null>(null)
  const lang = useStore((s) => s.lang)
  const currentUser = useStore((s) => s.currentUser)
  const refreshEscalations = useStore((s) => s.refreshEscalations)

  useEffect(() => { installGlobalErrorHandlers() }, [])
  // Demo builds open straight into a seeded account — no login screen.
  useEffect(() => {
    if (DEMO_MODE && !currentUser) useStore.getState().demoLogin('admin')
  }, [currentUser])
  // Admins get overdue challenges escalated as soon as they sign in.
  useEffect(() => {
    if (currentUser?.role === 'admin') void refreshEscalations()
  }, [currentUser?.id, currentUser?.role, refreshEscalations])
  // Screen readers and translation tools need the document language to match.
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  // Account menu requests the portfolio through a custom event so the modal
  // lives above every route, including the landing and auth pages.
  useEffect(() => {
    const open = (e: Event) => setPortfolioUser((e as CustomEvent<string>).detail)
    window.addEventListener('sahayak:portfolio', open)
    return () => window.removeEventListener('sahayak:portfolio', open)
  }, [])
  return (
    <ConfirmProvider>
      {portfolioUser && <PortfolioModal userId={portfolioUser} onClose={() => setPortfolioUser(null)} />}
      <ScrollProgress />
      <BackToTop />
      <CommandPalette />
      <ShortcutsHelp />
      <NetworkBanner />
      <Routes>
        <Route path="/" element={<HomeOrLanding />} />
        <Route path="/landing" element={<Landing />} />
        <Route path="/auth" element={<Navigate to={DEMO_MODE ? '/' : '/login'} replace />} />
        <Route path="/login" element={DEMO_MODE ? <Navigate to="/" replace /> : <Login />} />
        <Route element={<Shell />}>
          <Route path="/onboarding" element={<RequireAuth><Onboarding /></RequireAuth>} />
          <Route path="/report" element={<ReportProblem />} />
          <Route path="/problem/:id" element={<ProblemDetail />} />
          <Route path="/community/:id" element={<RequireAuth><ProblemCommunityPage /></RequireAuth>} />
          <Route path="/discover" element={<Discover />} />
          <Route path="/marketplace" element={<Marketplace />} />
          <Route path="/emergency" element={<Emergency />} />
          <Route path="/map" element={<ChallengeMap />} />
          <Route path="/matches" element={<RequireAuth><Matches /></RequireAuth>} />
          <Route path="/project/:id" element={<RequireAuth><ProjectWorkspace /></RequireAuth>} />
          <Route path="/knowledge" element={<RequireAuth><KnowledgeGround /></RequireAuth>} />
          <Route path="/helpline" element={<VoiceHelpline />} />
          <Route path="/my-projects" element={<RequireAuth><MyProjects /></RequireAuth>} />
          <Route path="/teams" element={<RequireAuth><Teams /></RequireAuth>} />
          <Route path="/impact" element={<Impact />} />
          <Route path="/blueprints" element={<Blueprints />} />
          <Route path="/grants" element={<Grants />} />
          <Route path="/workspace" element={<RequireAuth><WorkspaceHub /></RequireAuth>} />
          <Route path="/notifications" element={<RequireAuth><Notifications /></RequireAuth>} />
          <Route path="/profile" element={<RequireAuth><Profile /></RequireAuth>} />
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/partners" element={<Partners />} />
          <Route path="/referrals" element={<Referrals />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/submission-success/:id" element={<SubmissionSuccess />} />
          <Route path="/404" element={<NotFound />} />
          <Route path="/student" element={<RequireRole roles={['student']}><StudentDashboard /></RequireRole>} />
          <Route path="/community" element={<RequireRole roles={['citizen', 'farmer', 'health_worker']}><CommunityDashboard /></RequireRole>} />
          <Route path="/review" element={<RequireRole roles={['faculty', 'admin']}><RequireVerified><ExpertConsole /></RequireVerified></RequireRole>} />
          <Route path="/industry" element={<RequireRole roles={['industry']}><RequireVerified><IndustryConsole /></RequireVerified></RequireRole>} />
          <Route path="/admin" element={<RequireRole roles={['admin']}><AdminDashboard /></RequireRole>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      <ToastHost />
    </ConfirmProvider>
  )
}

function ToastHost() {
  const toast = useStore((s) => s.toast)
  const tone = useStore((s) => s.toastTone)
  const setToast = useStore((s) => s.setToast)
  const recentlyRemoved = useStore((s) => s.recentlyRemoved)
  const undoRemove = useStore((s) => s.undoRemove)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), tone === 'error' ? 7000 : 4500)
    return () => clearTimeout(t)
  }, [toast, tone, setToast])
  if (!toast) return null
  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-5 z-[100] flex justify-center" role="status" aria-live="polite">
      <div className="pointer-events-auto flex max-w-xl animate-fade-up items-start gap-3 rounded-2xl bg-pine-900 px-4 py-3 text-sm font-semibold leading-snug text-paper shadow-pop">
        {tone === 'success' && <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-pine-200" aria-hidden />}
        {tone === 'error' && <TriangleAlert size={17} className="mt-0.5 shrink-0 text-peach-200" aria-hidden />}
        <span className="min-w-0 flex-1 break-words">{toast}</span>
        {recentlyRemoved.length > 0 && tone === 'info' && toast.includes('undo') && (
          <button onClick={undoRemove} className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-paper/15 px-2.5 py-1 text-xs font-bold hover:bg-paper/25">
            <Undo2 size={12} aria-hidden /> Undo
          </button>
        )}
        <button onClick={() => setToast(null)} className="shrink-0 rounded-full p-0.5 text-paper/70 hover:bg-paper/10 hover:text-paper" aria-label="Dismiss">
          <X size={16} />
        </button>
      </div>
    </div>
  )
}

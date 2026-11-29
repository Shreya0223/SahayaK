import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import {
  Bell, BookOpen, ChevronDown, ChevronsLeft, ChevronsRight, Compass, FilePlus2,
  Home, Info, LayoutDashboard, LifeBuoy, Search, ShieldCheck, Siren, Sparkles, Target,
  Users, Wrench, X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useStore } from '@/data/store'
import type { Role } from '@/data/types'
import { LogoMark } from './Logo'
import { Avatar, cx } from './common'

const STORAGE_KEY = 'sahayak:sidebar-collapsed'

type NavChild = { to: string; label: string; end?: boolean }
type NavItem = {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  roles?: Role[]
  children?: NavChild[]
}

const NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: Home, end: true },
  {
    to: '/report', label: 'Report a Challenge', icon: FilePlus2,
    roles: ['citizen', 'farmer', 'health_worker', 'student', 'faculty', 'industry'],
  },
  {
    to: '/discover', label: 'Explore', icon: Compass,
    children: [
      { to: '/discover', label: 'Challenges', end: true },
      { to: '/marketplace', label: 'Marketplace' },
      { to: '/grants', label: 'Grants & Opportunities' },
    ],
  },
  { to: '/my-projects', label: 'Projects', icon: LayoutDashboard },
  {
    to: '/workspace', label: 'Workspace', icon: Wrench,
    children: [
      { to: '/teams', label: 'Teams' },
      { to: '/workspace?tab=Tasks', label: 'Tasks' },
      { to: '/workspace?tab=Overview', label: 'Collaboration' },
      { to: '/knowledge?kind=Discussion', label: 'Discussions' },
    ],
  },
  {
    to: '/knowledge', label: 'Knowledge Hub', icon: BookOpen,
    children: [
      { to: '/blueprints', label: 'Blueprints' },
      { to: '/knowledge', label: 'Guides', end: true },
      { to: '/knowledge?kind=Resource', label: 'Resources' },
    ],
  },
  { to: '/emergency', label: 'Emergency Response', icon: Siren },
  { to: '/impact', label: 'Impact Dashboard', icon: Target },
  {
    to: '/helpline', label: 'Help & Support', icon: LifeBuoy,
    children: [
      { to: '/helpline', label: 'Voice Helpline', end: true },
      { to: '/contact', label: 'Contact' },
    ],
  },
  {
    to: '/about', label: 'About SahayaK', icon: Info,
    children: [
      { to: '/about', label: 'About', end: true },
      { to: '/partners', label: 'Partners' },
    ],
  },
]

const ROW = 'group flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-semibold transition-colors'
const ROW_ACTIVE = 'bg-pine-800 text-paper shadow-card'
const ROW_IDLE = 'text-pine-900/65 hover:bg-pine-100/70 hover:text-pine-900'

const SUB_ROW = 'block truncate rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold transition-colors'
const SUB_ACTIVE = 'bg-pine-100 text-pine-900'
const SUB_IDLE = 'text-pine-900/55 hover:bg-pine-100/60 hover:text-pine-900'

export default function Sidebar() {
  const currentUser = useStore((s) => s.currentUser)
  const notifications = useStore((s) => s.notifications)
  const location = useLocation()
  const { pathname } = location
  const current = pathname + location.search

  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEY) === '1' } catch { return false }
  })
  const [mobileOpen, setMobileOpen] = useState(false)
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})

  useEffect(() => {
    const toggle = () => setCollapsed((v) => !v)
    const openDrawer = () => setMobileOpen(true)
    window.addEventListener('sahayak:sidebar-toggle', toggle)
    window.addEventListener('sahayak:sidebar-mobile', openDrawer)
    return () => {
      window.removeEventListener('sahayak:sidebar-toggle', toggle)
      window.removeEventListener('sahayak:sidebar-mobile', openDrawer)
    }
  }, [])

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0') } catch { /* ignore */ }
  }, [collapsed])

  // Close the mobile drawer whenever the route changes.
  useEffect(() => { setMobileOpen(false) }, [pathname, location.search])

  if (!currentUser) return null

  const unread = notifications.filter((n) => n.userId === currentUser.id && !n.read).length
  // The role dashboard doubles as that role's console, so it is a single, role-aware entry.
  const roleEntry =
    currentUser.role === 'admin' ? { to: '/admin', label: 'Admin console', icon: ShieldCheck }
      : currentUser.role === 'faculty' ? { to: '/review', label: 'Expert console', icon: ShieldCheck }
        : currentUser.role === 'industry' ? { to: '/industry', label: 'Industry console', icon: ShieldCheck }
          : currentUser.role === 'student' ? { to: '/student', label: 'Student dashboard', icon: Sparkles }
            : { to: '/community', label: 'Community dashboard', icon: Users }

  const visible = NAV.filter((n) => !n.roles || n.roles.includes(currentUser.role))

  const matches = (to: string, end?: boolean) => {
    if (to.includes('?')) return current === to
    return end ? pathname === to : pathname === to || pathname.startsWith(`${to}/`)
  }

  const isGroupOpen = (item: NavItem) =>
    openGroups[item.label] ?? !!item.children?.some((c) => matches(c.to, c.end))

  const closeDrawer = () => setMobileOpen(false)

  return (
    <>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-pine-900/40 backdrop-blur-sm lg:hidden" onClick={closeDrawer} aria-hidden="true" />
      )}

      <aside
        className={cx(
          'z-50 flex-col border-r border-pine-900/10 bg-paper/95 backdrop-blur transition-transform lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:shrink-0 lg:translate-x-0',
          'fixed inset-y-0 left-0 w-[272px] max-w-[86vw] shadow-pop lg:max-w-none lg:shadow-none',
          collapsed ? 'lg:w-[68px]' : 'lg:w-60',
          mobileOpen ? 'flex translate-x-0' : 'hidden lg:flex',
        )}
        aria-label="Primary navigation"
      >
        <div className={cx('flex h-14 shrink-0 items-center gap-2 border-b border-pine-900/10 px-3', collapsed && 'lg:justify-center lg:px-2')}>
          <Link to="/" onClick={closeDrawer} className="flex items-center gap-2">
            <LogoMark size={30} />
            <span className={cx('text-[15px] font-extrabold tracking-tight text-pine-800', collapsed && 'lg:hidden')}>SahayaK</span>
          </Link>
          <button
            className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-pine-900/45 hover:bg-pine-900/5 lg:hidden"
            onClick={closeDrawer} aria-label="Close navigation"
          >
            <X size={16} />
          </button>
          <button
            className="ml-auto hidden rounded-lg p-1.5 text-pine-900/40 hover:bg-pine-900/5 lg:grid"
            onClick={() => setCollapsed(true)} aria-label="Collapse sidebar"
          >
            <ChevronsLeft size={15} />
          </button>
        </div>

        {collapsed && (
          <button className="mx-auto mt-2 hidden rounded-lg p-1.5 text-pine-900/40 hover:bg-pine-900/5 lg:grid" onClick={() => setCollapsed(false)}
            aria-label="Expand sidebar"><ChevronsRight size={15} /></button>
        )}

        <button
          onClick={() => { closeDrawer(); window.dispatchEvent(new Event('sahayak:command')) }}
          className={cx('mx-2 mt-3 flex shrink-0 items-center gap-2 rounded-xl border border-pine-900/15 bg-cream/70 px-2.5 py-2 text-[12px] font-semibold text-pine-900/50 hover:border-pine-400 hover:text-pine-800',
            collapsed && 'lg:justify-center')}
          aria-label="Open command palette"
        >
          <Search size={14} />
          <span className={cx('flex flex-1 items-center gap-2', collapsed && 'lg:hidden')}>
            <span className="flex-1 text-left">Search…</span>
            <kbd className="rounded border border-pine-900/15 px-1 text-[10px]">⌘K</kbd>
          </span>
        </button>

        <nav className="mt-2 flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
          {visible.map((item) => {
            const Icon = item.icon
            const active = matches(item.to, item.end)
            const childActive = !!item.children?.some((c) => matches(c.to, c.end))
            const opened = isGroupOpen(item)
            return (
              <div key={item.label}>
                <div className="flex items-center gap-0.5">
                  <NavLink
                    to={item.to} end={item.end}
                    title={collapsed ? item.label : undefined}
                    onClick={closeDrawer}
                    className={cx(ROW,
                      active ? ROW_ACTIVE : childActive && !active ? 'bg-pine-100/60 text-pine-900' : ROW_IDLE,
                      collapsed && 'lg:justify-center lg:px-2')}
                  >
                    <Icon size={16} className="shrink-0" />
                    <span className={cx('truncate', collapsed && 'lg:hidden')}>{item.label}</span>
                  </NavLink>
                  {item.children && (
                    <button
                      onClick={() => setOpenGroups((m) => ({ ...m, [item.label]: !opened }))}
                      aria-expanded={opened}
                      aria-label={`${opened ? 'Collapse' : 'Expand'} ${item.label}`}
                      className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-lg text-pine-900/35 transition-colors hover:bg-pine-900/5 hover:text-pine-800',
                        collapsed && 'lg:hidden')}
                    >
                      <ChevronDown size={14} className={cx('transition-transform', opened && 'rotate-180')} />
                    </button>
                  )}
                </div>
                {item.children && opened && (
                  <div className={cx('ml-4 mt-0.5 space-y-0.5 border-l border-pine-900/10 pl-2', collapsed && 'lg:hidden')}>
                    {item.children.map((child) => {
                      const childIsActive = matches(child.to, child.end)
                      return (
                        <NavLink
                          key={child.to} to={child.to} end={child.end}
                          onClick={closeDrawer}
                          className={cx(SUB_ROW, childIsActive ? SUB_ACTIVE : SUB_IDLE)}
                        >
                          {child.label}
                        </NavLink>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}

          <div className="my-2 border-t border-pine-900/10" />

          <NavLink to={roleEntry.to} title={collapsed ? roleEntry.label : undefined} onClick={closeDrawer}
            className={cx(ROW, matches(roleEntry.to) ? ROW_ACTIVE : ROW_IDLE, collapsed && 'lg:justify-center lg:px-2')}>
            <roleEntry.icon size={16} className="shrink-0" />
            <span className={cx('truncate', collapsed && 'lg:hidden')}>{roleEntry.label}</span>
          </NavLink>

          <NavLink to="/notifications" title={collapsed ? 'Notifications' : undefined} onClick={closeDrawer}
            className={cx(ROW, matches('/notifications') ? ROW_ACTIVE : ROW_IDLE, collapsed && 'lg:justify-center lg:px-2')}>
            <span className="relative grid shrink-0 place-items-center">
              <Bell size={16} />
              {unread > 0 && <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-rose-600" />}
            </span>
            <span className={cx('flex flex-1 items-center gap-2', collapsed && 'lg:hidden')}>
              <span className="truncate">Notifications</span>
              {unread > 0 && <span className="chip bg-rose-100 text-[10px] text-rose-700">{unread}</span>}
            </span>
          </NavLink>
        </nav>

        <Link to="/profile" onClick={closeDrawer}
          className={cx('flex shrink-0 items-center gap-2.5 border-t border-pine-900/10 p-3 hover:bg-pine-50', collapsed && 'lg:justify-center')}>
          <Avatar user={currentUser} size={30} />
          <span className={cx('min-w-0', collapsed && 'lg:hidden')}>
            <span className="block truncate text-[12px] font-bold text-ink">{currentUser.name}</span>
            <span className="block truncate text-[10px] text-pine-900/45">{currentUser.title}</span>
          </span>
        </Link>
      </aside>
    </>
  )
}

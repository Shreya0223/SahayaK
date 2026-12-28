import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight, Briefcase, Compass, FilePlus2, Home, Layers, LayoutDashboard, MessagesSquare,
  Search, Target, Users, Wrench, CornerDownLeft, Gift, ShieldCheck, Command, MapPin, Sparkles, Store, Siren,
} from 'lucide-react'
import { useStore } from '@/data/store'
import { cx } from './common'

interface Item {
  id: string
  group: string
  label: string
  hint?: string
  icon: ReactNode
  run: () => void
  keywords?: string
}

function score(text: string, query: string): number {
  if (!query) return 1
  const t = text.toLowerCase()
  const q = query.toLowerCase()
  if (t.includes(q)) return 100 - t.indexOf(q)
  // Loose subsequence matching is only useful for very short queries;
  // with 3+ characters it adds too much noise.
  if (q.length > 2) return 0
  let ti = 0
  let gaps = 0
  for (const ch of q) {
    const found = t.indexOf(ch, ti)
    if (found === -1) return 0
    gaps += found - ti
    ti = found + 1
  }
  return Math.max(1, 40 - gaps)
}

export default function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  const problems = useStore((s) => s.problems)
  const projects = useStore((s) => s.projects)
  const users = useStore((s) => s.users)
  const currentUser = useStore((s) => s.currentUser)

  const go = useCallback((to: string) => { setOpen(false); navigate(to) }, [navigate])

  const items = useMemo<Item[]>(() => {
    const pages: Item[] = [
      { id: 'home', group: 'Pages', label: 'Home', icon: <Home size={15} />, run: () => go(currentUser ? '/' : '/landing') },
      { id: 'report', group: 'Pages', label: 'Report a challenge', icon: <FilePlus2 size={15} />, run: () => go('/report'), keywords: 'new problem submit' },
      { id: 'discover', group: 'Pages', label: 'Explore challenges', icon: <Compass size={15} />, run: () => go('/discover'), keywords: 'problems browse' },
      { id: 'map', group: 'Pages', label: 'Challenge heatmap', icon: <MapPin size={15} />, run: () => go('/map'), keywords: 'map district location geo heatmap' },
      { id: 'matches', group: 'Pages', label: 'Smart matching hub', icon: <Sparkles size={15} />, run: () => go('/matches'), keywords: 'experts mentors ai match interest' },
      { id: 'marketplace', group: 'Pages', label: 'Innovation marketplace', icon: <Store size={15} />, run: () => go('/marketplace'), keywords: 'challenges universities startups ngo proposals partnerships' },
      { id: 'emergency', group: 'Pages', label: 'Disaster response mode', icon: <Siren size={15} />, run: () => go('/emergency'), keywords: 'flood storm disaster emergency relief volunteers' },
      { id: 'projects', group: 'Pages', label: 'My projects', icon: <LayoutDashboard size={15} />, run: () => go('/my-projects') },
      { id: 'workspace', group: 'Pages', label: 'Workspace', icon: <Wrench size={15} />, run: () => go('/workspace') },
      { id: 'teams', group: 'Pages', label: 'Teams', icon: <Users size={15} />, run: () => go('/teams') },
      { id: 'knowledge', group: 'Pages', label: 'Knowledge Ground', icon: <MessagesSquare size={15} />, run: () => go('/knowledge') },
      { id: 'blueprints', group: 'Pages', label: 'Blueprints', icon: <Layers size={15} />, run: () => go('/blueprints') },
      { id: 'grants', group: 'Pages', label: 'Grants', icon: <Briefcase size={15} />, run: () => go('/grants') },
      { id: 'impact', group: 'Pages', label: 'Impact dashboard', icon: <Target size={15} />, run: () => go('/impact') },
      { id: 'referrals', group: 'Pages', label: 'Referral programme', icon: <Gift size={15} />, run: () => go('/referrals') },
      { id: 'notifications', group: 'Pages', label: 'Notifications', icon: <ShieldCheck size={15} />, run: () => go('/notifications') },
      { id: 'privacy', group: 'Pages', label: 'Privacy & trust centre', icon: <ShieldCheck size={15} />, run: () => go('/privacy'), keywords: 'consent deletion grievance data rights' },
    ]
    const problemItems: Item[] = problems.filter((p) => !p.hiddenFromDiscover).slice(0, 60).map((p) => ({
      id: `p-${p.id}`,
      group: 'Problems',
      label: p.title,
      hint: `${p.status} · ${p.location}`,
      icon: <span aria-hidden>{p.domain === 'agri' ? '🌾' : '🏥'}</span>,
      run: () => go(`/problem/${p.id}`),
      keywords: `${p.description} ${p.location}`,
    }))
    const projectItems: Item[] = currentUser ? projects.slice(0, 40).map((prj) => ({
      id: `prj-${prj.id}`,
      group: 'Projects',
      label: prj.name,
      hint: `${prj.stage} · ${prj.stageProgress}%`,
      icon: <Wrench size={15} />,
      run: () => go(`/project/${prj.id}`),
    })) : []
    const people: Item[] = currentUser ? users.slice(0, 60).map((u) => ({
      id: `u-${u.id}`,
      group: 'People',
      label: u.name,
      hint: `${u.title}${u.location ? ` · ${u.location}` : ''}`,
      icon: <span aria-hidden>{u.avatar}</span>,
      run: () => {
        window.dispatchEvent(new CustomEvent('sahayak:portfolio', { detail: u.id }))
        setOpen(false)
      },
    })) : []
    return [...pages, ...problemItems, ...projectItems, ...people]
  }, [go, problems, projects, users, currentUser])

  const results = useMemo(() => {
    const q = query.trim()
    const scored = items
      .map((it) => ({ it, s: score(`${it.label} ${it.hint ?? ''} ${it.keywords ?? ''}`, q) }))
      .filter(({ s }) => s > 0)
      .sort((a, b) => b.s - a.s)
    const seen = new Set<string>()
    const out: Item[] = []
    for (const { it } of scored) {
      const key = `${it.group}:${it.label}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push(it)
      if (out.length >= 24) break
    }
    return out
  }, [items, query])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((v) => !v)
        setQuery('')
        setActive(0)
      }
      if (e.key === 'Escape') setOpen(false)
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('sahayak:command', onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('sahayak:command', onOpen)
    }
  }, [])

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 20)
  }, [open])

  useEffect(() => { setActive(0) }, [query])

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [active])

  if (!open) return null

  const grouped = results.reduce<Record<string, Item[]>>((acc, it) => {
    ;(acc[it.group] ||= []).push(it)
    return acc
  }, {})

  let flatIndex = -1

  return (
    <div className="fixed inset-0 z-[95] flex items-start justify-center bg-pine-950/40 p-4 pt-[10vh] backdrop-blur-sm"
      role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
      <div role="dialog" aria-modal="true" aria-label="Command palette"
        className="w-full max-w-xl animate-fade-up overflow-hidden rounded-2xl border border-pine-900/15 bg-paper shadow-pop">
        <div className="flex items-center gap-2 border-b border-pine-900/10 px-4 py-3">
          <Search size={16} className="text-pine-900/45" />
          <input
            ref={inputRef}
            className="w-full bg-transparent text-sm font-medium text-ink placeholder:text-pine-900/35 focus:outline-none"
            placeholder="Search pages, problems, projects, people…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(results.length - 1, i + 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
              if (e.key === 'Enter' && results[active]) { e.preventDefault(); results[active].run() }
            }}
            aria-label="Command palette search"
            aria-activedescendant={results[active] ? `cmd-${results[active].id}` : undefined}
            role="combobox" aria-expanded="true" aria-controls="cmd-list"
          />
          <kbd className="hidden rounded-md border border-pine-900/15 px-1.5 py-0.5 text-[10px] font-bold text-pine-900/40 sm:block">ESC</kbd>
        </div>

        <div ref={listRef} id="cmd-list" role="listbox" className="max-h-[55vh] overflow-y-auto py-1.5">
          {results.length === 0 && (
            <div className="px-4 py-10 text-center text-sm text-pine-900/45">
              No matches for “{query}”. Try a problem title, person or page.
            </div>
          )}
          {Object.entries(grouped).map(([group, list]) => (
            <div key={group}>
              <div className="px-4 pb-1 pt-2 text-[10px] font-extrabold uppercase tracking-widest text-pine-900/35">{group}</div>
              {list.map((it) => {
                flatIndex += 1
                const idx = flatIndex
                return (
                  <button
                    key={it.id} id={`cmd-${it.id}`} data-index={idx} role="option" aria-selected={idx === active}
                    onMouseMove={() => setActive(idx)}
                    onClick={() => it.run()}
                    className={cx('flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm',
                      idx === active ? 'bg-pine-100/80 text-pine-900' : 'text-pine-900/75 hover:bg-pine-50')}
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center">{it.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{it.label}</span>
                      {it.hint && <span className="block truncate text-[11px] text-pine-900/45">{it.hint}</span>}
                    </span>
                    {idx === active && <CornerDownLeft size={13} className="shrink-0 text-pine-900/40" />}
                  </button>
                )
              })}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-pine-900/10 bg-pine-900/[0.03] px-4 py-2 text-[11px] text-pine-900/45">
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1"><ArrowRight size={11} /> navigate</span>
            <span className="flex items-center gap-1"><CornerDownLeft size={11} /> open</span>
          </span>
          <span className="flex items-center gap-1"><Command size={11} /> K to toggle</span>
        </div>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Keyboard, X } from 'lucide-react'
import { isTypingTarget } from '@/lib/hooks'

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['⌘', 'K'], label: 'Open command palette' },
  { keys: ['?'], label: 'Show this shortcut sheet' },
  { keys: ['g', 'h'], label: 'Go home' },
  { keys: ['g', 'd'], label: 'Go to Explore challenges' },
  { keys: ['g', 'p'], label: 'Go to My projects' },
  { keys: ['g', 'n'], label: 'Go to Notifications' },
  { keys: ['n'], label: 'Report a new challenge' },
  { keys: ['/'], label: 'Focus search (command palette)' },
  { keys: ['['], label: 'Collapse / expand sidebar' },
  { keys: ['Esc'], label: 'Close dialogs' },
]

export default function ShortcutsHelp() {
  const [open, setOpen] = useState(false)
  const gRef = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const navigate = useNavigate()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) {
        if (e.key === 'Escape') setOpen(false)
        return
      }
      if (e.key === '?') { e.preventDefault(); setOpen((v) => !v); return }
      if (e.key === '/') { e.preventDefault(); window.dispatchEvent(new Event('sahayak:command')); return }
      if (e.key === '[') { e.preventDefault(); window.dispatchEvent(new Event('sahayak:sidebar-toggle')); return }
      if (e.key === 'n') { e.preventDefault(); navigate('/report'); return }
      if (e.key === 'g') {
        gRef.current = true
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => { gRef.current = false }, 900)
        return
      }
      if (gRef.current) {
        const map: Record<string, string> = { h: '/', d: '/discover', p: '/my-projects', n: '/notifications' }
        if (map[e.key]) { e.preventDefault(); navigate(map[e.key]) }
        gRef.current = false
      }
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [navigate])

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 hidden h-10 w-10 place-items-center rounded-full border border-pine-900/10 bg-paper text-pine-900/50 shadow-card transition hover:text-pine-800 md:grid"
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts (?)"
      >
        <Keyboard size={17} />
      </button>
      {open && (
        <div className="fixed inset-0 z-[92] grid place-items-center bg-pine-950/45 p-4 backdrop-blur-sm"
          role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
          <div role="dialog" aria-modal="true" aria-labelledby="shortcuts-title"
            className="w-full max-w-md animate-fade-up rounded-2xl border border-pine-900/10 bg-paper p-5 shadow-pop">
            <div className="flex items-center justify-between">
              <h2 id="shortcuts-title" className="flex items-center gap-2 text-base font-extrabold text-ink">
                <Keyboard size={17} /> Keyboard shortcuts
              </h2>
              <button className="rounded-full p-1 text-pine-900/40 hover:bg-pine-900/5" onClick={() => setOpen(false)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <ul className="mt-4 divide-y divide-pine-900/5">
              {SHORTCUTS.map((s) => (
                <li key={s.label} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="text-pine-900/70">{s.label}</span>
                  <span className="flex items-center gap-1">
                    {s.keys.map((k, i) => (
                      <kbd key={i} className="rounded-md border border-pine-900/15 bg-pine-900/[0.03] px-1.5 py-0.5 text-[11px] font-bold text-pine-900/60">
                        {k}
                      </kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] text-pine-900/40">Shortcuts are disabled while typing in a field.</p>
          </div>
        </div>
      )}
    </>
  )
}

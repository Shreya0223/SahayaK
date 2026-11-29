import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarChart3, Cookie, Lock, ShieldCheck, X } from 'lucide-react'
import { useStore } from '@/data/store'
import { POLICY_VERSION } from '@/lib/security'
import { cx } from './common'

/** Opens the preferences dialog from anywhere (footer, banner, privacy page). */
export function openConsentManager() {
  window.dispatchEvent(new Event('sahayak:consent-manager'))
}

export default function ConsentManager() {
  const consent = useStore((s) => s.consent)
  const setConsent = useStore((s) => s.setConsent)
  const [open, setOpen] = useState(false)
  const [analytics, setAnalytics] = useState(consent?.analytics ?? false)

  useEffect(() => {
    const show = () => { setAnalytics(useStore.getState().consent?.analytics ?? false); setOpen(true) }
    window.addEventListener('sahayak:consent-manager', show)
    return () => window.removeEventListener('sahayak:consent-manager', show)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  if (!open) return null

  const save = () => {
    setConsent(analytics)
    setOpen(false)
  }

  return (
    <div className="fixed inset-0 z-[96] grid place-items-center bg-pine-950/45 p-4 backdrop-blur-sm" role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
      <div role="dialog" aria-modal="true" aria-labelledby="consent-title" className="w-full max-w-lg animate-fade-up rounded-2xl border border-pine-900/10 bg-paper p-5 shadow-pop">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="consent-title" className="flex items-center gap-2 text-base font-extrabold text-ink">
              <Cookie size={17} className="text-pine-700" /> Privacy choices
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-pine-900/60">
              Policy version {POLICY_VERSION}. Essential storage keeps you signed in and protects your drafts; analytics is optional.
            </p>
          </div>
          <button className="rounded-full p-1 text-pine-900/40 hover:bg-pine-900/5" onClick={() => setOpen(false)} aria-label="Close privacy choices">
            <X size={16} />
          </button>
        </div>

        <div className="mt-4 space-y-2">
          <div className="flex items-start gap-3 rounded-xl border border-pine-900/10 bg-pine-900/[0.03] p-3">
            <Lock size={16} className="mt-0.5 shrink-0 text-pine-700" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-ink">Essential</span>
                <span className="chip bg-pine-100 text-pine-800">Always on</span>
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-pine-900/55">
                Session, security, language and your unsent draft. Cannot be disabled.
              </p>
            </div>
          </div>

          <label className={cx('flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition',
            analytics ? 'border-pine-700/40 bg-pine-50' : 'border-pine-900/10')}>
            <BarChart3 size={16} className="mt-0.5 shrink-0 text-pine-700" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-ink">Analytics</span>
                <input type="checkbox" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} />
              </span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-pine-900/55">
                Aggregated page views to improve the platform. No advertising, no cross-site tracking, no personal data sold.
              </span>
            </span>
          </label>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-xl bg-periwinkle/40 p-3 text-[11px] leading-relaxed text-navy">
          <ShieldCheck size={14} className="mt-0.5 shrink-0" />
          <span>Your precise location is never stored — only village or district. Healthcare submissions must not contain patient identifiers.</span>
        </div>

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between sm:items-center">
          <Link to="/privacy" onClick={() => setOpen(false)} className="text-xs font-bold text-pine-700 hover:underline">
            Read the privacy notice
          </Link>
          <div className="flex gap-2">
            <button className="btn-secondary" onClick={() => { setConsent(false); setOpen(false) }}>Essential only</button>
            <button className="btn-primary" onClick={save}>Save choices</button>
          </div>
        </div>
      </div>
    </div>
  )
}

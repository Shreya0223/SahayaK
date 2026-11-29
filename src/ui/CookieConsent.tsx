import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Cookie, Settings2, ShieldCheck, X } from 'lucide-react'
import { useStore } from '@/data/store'
import { openConsentManager } from './ConsentManager'

/** Banner shown until a consent choice is recorded; preferences stay editable. */
export default function CookieConsent() {
  const consent = useStore((s) => s.consent)
  const setConsent = useStore((s) => s.setConsent)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    try {
      const stored = localStorage.getItem('sahayak-consent') ?? localStorage.getItem('sahayak-cookie-consent')
      setVisible(!stored && !useStore.getState().consent)
    } catch {
      setVisible(true)
    }
  }, [])

  if (!visible || consent) return null

  const decide = (analytics: boolean) => {
    setConsent(analytics)
    setVisible(false)
  }

  return (
    <div className="fixed bottom-4 left-4 right-4 z-[80] mx-auto max-w-[680px] animate-fade-up sm:left-1/2 sm:right-auto sm:w-[min(92vw,680px)] sm:-translate-x-1/2"
      role="region" aria-label="Privacy choices">
      <div className="card relative p-4 shadow-pop">
        <div className="flex items-start gap-3">
          <Cookie size={20} className="mt-0.5 shrink-0 text-pine-700" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-ink">Your privacy choices</p>
            <p className="mt-0.5 text-xs leading-relaxed text-pine-900/65">
              Essential storage keeps you signed in and protects your drafts. Optional analytics helps us improve SahayaK —
              no advertising, no personal data sold. Your precise location is never stored.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button onClick={() => decide(true)} className="btn-primary px-4 py-2 text-xs">Accept analytics</button>
              <button onClick={() => decide(false)} className="btn-secondary px-4 py-2 text-xs">Essential only</button>
              <button onClick={() => { setVisible(false); openConsentManager() }} className="btn-ghost px-2 py-2 text-xs">
                <Settings2 size={13} /> Manage
              </button>
              <Link to="/privacy" className="ml-auto text-[11px] font-bold text-pine-700 hover:underline">Privacy notice</Link>
            </div>
          </div>
          <button onClick={() => decide(false)} className="rounded-full p-1 text-pine-900/45 hover:bg-pine-900/5" aria-label="Dismiss and keep essential only">
            <X size={15} />
          </button>
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-[10px] font-semibold text-pine-900/45">
          <ShieldCheck size={11} /> You can change this anytime in Privacy choices.
        </p>
      </div>
    </div>
  )
}

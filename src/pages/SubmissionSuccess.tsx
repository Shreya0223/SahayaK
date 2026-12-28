import { useParams, Link } from 'react-router-dom'
import { CheckCircle2, Hash } from 'lucide-react'
import { useState } from 'react'
import { useSeo } from '@/ui/useSeo'
import Breadcrumbs from '@/ui/Breadcrumbs'
import { useStore } from '@/data/store'

export default function SubmissionSuccess() {
  const { id } = useParams<{ id: string }>()
  const problem = useStore((s) => s.problems.find((p) => p.id === id))
  // Use the tracking ID generated when the problem was stored (stable across reloads).
  const trackingId = problem?.trackingId ?? (id ? `SK-${id.replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase()}` : '—')
  const [copied, setCopied] = useState(false)

  useSeo({ title: 'Submission received', description: 'Your challenge has been submitted and analysed. Track its progress with your tracking ID.', path: '/submission-success' })

  const copy = async () => {
    try { await navigator.clipboard.writeText(trackingId); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* clipboard unavailable */ }
  }

  return (
    <div className="container-p flex min-h-[70vh] max-w-2xl flex-col items-center justify-center py-16 text-center">
      <Breadcrumbs items={[{ label: 'Submission success' }]} className="mb-6" />
      <div className="grid h-16 w-16 place-items-center rounded-full bg-pine-800 text-paper"><CheckCircle2 size={32} /></div>
      <h1 className="mt-5 font-display text-2xl font-extrabold leading-tight tracking-tight text-pine-900 sm:text-3xl">Challenge submitted successfully</h1>
      <p className="mt-2 text-sm text-pine-900/60">Your challenge has been recorded and analysed by AI. Save your tracking ID to follow its progress.</p>

      <div className="card mt-8 w-full p-6">
        <div className="text-[11px] font-extrabold uppercase tracking-widest text-pine-900/40">Tracking ID</div>
        <div className="mt-2 flex items-center justify-center gap-3">
          <Hash size={18} className="text-pine-700" />
          <span className="font-mono text-2xl font-extrabold tracking-widest text-pine-900">{trackingId}</span>
          <button onClick={copy} className="btn-ghost text-xs">{copied ? 'Copied!' : 'Copy'}</button>
        </div>
        <p className="mt-3 text-xs text-pine-900/50">Use this ID to track status, validation and impact in your dashboard.</p>
      </div>

      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {id && <Link to={`/problem/${id}`} className="btn-primary px-5 py-3">View full analysis & matches</Link>}
        <Link to="/community" className="btn-secondary px-5 py-3">Go to my dashboard</Link>
      </div>
    </div>
  )
}
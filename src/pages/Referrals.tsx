import { useMemo, useState } from 'react'
import { Check, Clock, Copy, Gift, Mail, Share2, Sparkles, Users2 } from 'lucide-react'
import { useStore } from '@/data/store'
import { EmptyState, PageHeader, Stat, cx } from '@/ui/common'
import { email as emailRule, required, validateFields } from '@/lib/validation'
import { useThrottledCallback } from '@/lib/hooks'
import { useSeo } from '@/ui/useSeo'

export default function Referrals() {
  useSeo({ title: 'Referral programme', description: 'Invite farmers, students, experts and institutions to SahayaK and track your referral credits.', path: '/referrals' })
  const currentUser = useStore((s) => s.currentUser)
  const referrals = useStore((s) => s.referrals)
  const inviteReferral = useStore((s) => s.inviteReferral)
  const setToast = useStore((s) => s.setToast)

  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState(false)

  const mine = useMemo(
    () => referrals.filter((r) => r.inviterId === currentUser?.id),
    [referrals, currentUser],
  )
  const joined = mine.filter((r) => r.status === 'Joined').length
  const credits = mine.reduce((a, r) => a + r.credit, 0)

  const code = currentUser ? `SAHAYAK-${currentUser.id.replace(/[^a-z0-9]/gi, '').slice(-6).toUpperCase()}` : ''
  const link = currentUser
    ? `${window.location.origin}/login?ref=${encodeURIComponent(code)}`
    : ''

  const copy = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setToast(msg, 'success')
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      setToast('Copy failed — select and copy the link manually', 'error')
    }
  }

  const send = useThrottledCallback((value: string) => {
    const next = validateFields({ email: value }, { email: [required('Email'), emailRule()] })
    setErrors(next)
    if (Object.keys(next).length) return
    const res = inviteReferral(value)
    if (!res.ok) { setErrors({ email: res.message }); setToast(res.message, 'error'); return }
    setEmail('')
    setToast(res.message, 'success')
  }, 1200)

  if (!currentUser) {
    return (
      <div className="container-p max-w-3xl py-8">
        <EmptyState icon={<Gift size={24} />} title="Sign in to start referring" sub="Your referral link and credits live on your account."
          action={<a href="/login" className="btn-primary">Sign in</a>} />
      </div>
    )
  }

  return (
    <div className="container-p max-w-5xl py-8">
      <PageHeader icon={Gift} eyebrow="Referrals" title="Referral programme" subtitle="Grow the circle — every verified join earns platform credits you can spend on expert review slots." />

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Invites sent" value={mine.length} sub="Across email and link" />
        <Stat label="Joined" value={joined} sub="Verified sign-ups" tone="pine" />
        <Stat label="Credits earned" value={credits} sub="50 per verified join" tone="royal" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-ink"><Share2 size={16} className="text-pine-700" /> Your referral link</h2>
          <p className="mt-1 text-xs text-pine-900/55">Anyone who signs up through this link is tracked to your account.</p>
          <div className="mt-3 flex items-center gap-2">
            <input readOnly value={link} className="input min-w-0 flex-1 text-sm" aria-label="Referral link" onFocus={(e) => e.currentTarget.select()} />
            <button className="btn-primary shrink-0 px-4" onClick={() => copy(link, 'Referral link copied')}>
              <Copy size={14} aria-hidden /> {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="mt-4 rounded-xl bg-pine-900/[0.04] p-3 text-xs text-pine-900/60">
            <div className="font-bold text-pine-800">Your code</div>
            <div className="mt-0.5 font-mono text-sm tracking-wider text-ink">{code}</div>
          </div>
          <button className="btn-secondary mt-4 w-full"
            onClick={() => copy(`I'm using SahayaK to turn real community problems into working solutions — join me: ${link}`, 'Invite message copied')}>
            <Mail size={14} aria-hidden /> Copy invite message
          </button>
        </div>

        <div className="card p-5">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-ink"><Users2 size={16} className="text-pine-700" /> Invite by email</h2>
          <p className="mt-1 text-xs text-pine-900/55">We log the invitation and track when they join.</p>
          <form className="mt-3" onSubmit={(e) => { e.preventDefault(); send(email) }}>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex-1">
                <label className="sr-only" htmlFor="ref-email">Email address</label>
                <input id="ref-email" className={cx('input', errors.email && 'border-rose-400 focus:ring-rose-300')}
                  placeholder="name@example.com" value={email} onChange={(e) => { setEmail(e.target.value); setErrors({}) }}
                  aria-invalid={!!errors.email} aria-describedby={errors.email ? 'ref-email-error' : undefined} />
              </div>
              <button className="btn-primary px-4 py-2.5 text-sm" type="submit">Send invite</button>
            </div>
            {errors.email && <p id="ref-email-error" className="mt-1.5 text-xs font-semibold text-rose-700">{errors.email}</p>}
          </form>
          <ul className="mt-4 space-y-1.5 text-xs text-pine-900/55">
            <li className="flex items-center gap-2"><Sparkles size={12} className="text-pine-600" /> Community reporters get priority routing on their first problem.</li>
            <li className="flex items-center gap-2"><Sparkles size={12} className="text-pine-600" /> Students unlock a verified profile badge after their first project.</li>
            <li className="flex items-center gap-2"><Sparkles size={12} className="text-pine-600" /> Experts get matched to challenges in their stated expertise.</li>
          </ul>
        </div>
      </div>

      <div className="mt-8">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-ink"><Gift size={16} className="text-pine-700" /> Your invitations</h2>
        {mine.length === 0 ? (
          <EmptyState icon={<Mail size={24} />} title="No invitations yet" sub="Send your first invite above — you'll see its status here." />
        ) : (
          <div className="card divide-y divide-pine-900/5">
            {mine.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-ink">{r.email}</div>
                  <div className="text-[11px] text-pine-900/45">Invited {r.at}</div>
                </div>
                <div className="flex items-center gap-2">
                  {r.status === 'Joined'
                    ? <span className="chip bg-pine-100 text-pine-800"><Check size={12} aria-hidden /> Joined · +{r.credit} credits</span>
                    : <span className="chip bg-peach-100 text-pine-900"><Clock size={12} aria-hidden /> Invited</span>}
                  {r.status === 'Invited' && (
                    <button className="btn-ghost px-2 py-1 text-[11px]" title="Re-send reminder"
                      onClick={() => setToast(`Reminder queued for ${r.email}`, 'success')}>Remind</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

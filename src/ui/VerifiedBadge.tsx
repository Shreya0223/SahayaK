import { BadgeCheck, Clock, ShieldQuestion } from 'lucide-react'
import { cx } from './common'

export type Verification = 'verified' | 'pending' | 'unverified' | boolean | undefined

/** Organisation / expert verification indicator with an explicit meaning. */
export function VerifiedBadge({ status, kind = 'organisation', className }: {
  status: Verification
  kind?: 'organisation' | 'expert' | 'account'
  className?: string
}) {
  const verified = status === true || status === 'verified'
  const pending = status === 'pending'
  if (verified) {
    return (
      <span className={`chip bg-pine-100 text-pine-800 ${className ?? ''}`}
        title={`${kind === 'organisation' ? 'Organisation' : kind === 'expert' ? 'Expert' : 'Account'} verified by SahayaK staff`}>
        <BadgeCheck size={12} /> Verified {kind}
      </span>
    )
  }
  if (pending) {
    return (
      <span className={`chip bg-peach-100 text-pine-900 ${className ?? ''}`} title="Verification documents under review">
        <Clock size={12} /> Verification pending
      </span>
    )
  }
  return (
    <span className={cx('chip bg-pine-900/5 text-pine-900/60', className)} title="Not yet verified — cannot approve clinical or agronomy claims">
      <ShieldQuestion size={12} /> Unverified
    </span>
  )
}

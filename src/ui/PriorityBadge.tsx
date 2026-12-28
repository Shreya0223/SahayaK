import { AlertOctagon, AlertTriangle, ArrowDown, ArrowUp } from 'lucide-react'
import { cx } from './common'

export type Priority = 'low' | 'medium' | 'high' | 'critical'

const META: Record<Priority, { label: string; chip: string; dot: string; Icon: typeof ArrowUp }> = {
  low: { label: 'Low', chip: 'bg-pine-900/5 text-pine-900/70', dot: 'bg-pine-900/35', Icon: ArrowDown },
  medium: { label: 'Medium', chip: 'bg-peach-100 text-pine-900', dot: 'bg-peach-400', Icon: ArrowUp },
  high: { label: 'High', chip: 'bg-peach-200 text-pine-900', dot: 'bg-orange-500', Icon: AlertTriangle },
  critical: { label: 'Critical', chip: 'bg-rose-100 text-rose-700', dot: 'bg-rose-600', Icon: AlertOctagon },
}

/** Normalises the many priority strings used across the app (Low / High Priority / Critical Priority). */
export function normalisePriority(value?: string | null): Priority {
  const v = (value ?? '').toLowerCase()
  if (v.includes('critical')) return 'critical'
  if (v.includes('high')) return 'high'
  if (v.includes('low')) return 'low'
  return 'medium'
}

export function PriorityBadge({ priority, withIcon = true, className }: {
  priority?: string | null
  withIcon?: boolean
  className?: string
}) {
  const p = normalisePriority(priority)
  const { label, chip, Icon } = META[p]
  return (
    <span className={cx('chip gap-1', chip, className)} title={`${label} priority`}>
      {withIcon && <Icon size={12} aria-hidden />}
      {label}
    </span>
  )
}

export function PriorityDot({ priority }: { priority?: string | null }) {
  const p = normalisePriority(priority)
  return <span className={cx('inline-block h-2 w-2 rounded-full', META[p].dot)} title={META[p].label} />
}

export function PrioritySelect({ value, onChange, label = 'Priority' }: {
  value: Priority
  onChange: (p: Priority) => void
  label?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {(Object.keys(META) as Priority[]).map((p) => (
        <button
          key={p} type="button" role="radio" aria-checked={value === p}
          onClick={() => onChange(p)}
          className={cx('chip min-h-[36px] border px-2.5 transition',
            value === p ? 'border-pine-800 bg-pine-800 text-paper' : 'border-pine-900/15 bg-paper text-pine-900/65 hover:border-pine-400')}
        >
          <span className={cx('h-1.5 w-1.5 rounded-full', META[p].dot)} /> {META[p].label}
        </button>
      ))}
    </div>
  )
}

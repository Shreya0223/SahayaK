import { Link } from 'react-router-dom'
import { ChevronRight, Home } from 'lucide-react'
import { cx } from '@/ui/common'

export interface BreadcrumbItem {
  label: string
  to?: string
}

export default function Breadcrumbs({ items, className }: { items: BreadcrumbItem[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={cx('flex flex-wrap items-center gap-1 text-xs font-semibold text-pine-900/55', className)}>
      <Link to="/" className="flex items-center gap-1 hover:text-pine-800">
        <Home size={12} /> Home
      </Link>
      {items.map((b, i) => (
        <span key={i} className="flex items-center gap-1">
          <ChevronRight size={12} className="text-pine-900/30" />
          {b.to && i < items.length - 1 ? (
            <Link to={b.to} className="hover:text-pine-800">{b.label}</Link>
          ) : (
            <span className="text-pine-900/80">{b.label}</span>
          )}
        </span>
      ))}
    </nav>
  )
}
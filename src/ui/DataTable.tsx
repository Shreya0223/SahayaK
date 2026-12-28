import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react'
import { cx } from './common'
import { EmptyState, Skeleton } from './common'

export interface Column<T> {
  key: string
  header: string
  render?: (row: T) => ReactNode
  sortValue?: (row: T) => string | number
  className?: string
  align?: 'left' | 'right' | 'center'
}

interface Props<T> {
  columns: Column<T>[]
  rows: T[]
  getRowId: (row: T) => string
  selectable?: boolean
  selected?: string[]
  onSelectedChange?: (ids: string[]) => void
  pageSize?: number
  loading?: boolean
  empty?: ReactNode
  caption?: string
  rowActions?: (row: T) => ReactNode
  onRowClick?: (row: T) => void
  dense?: boolean
}

const PAGE_SIZES = [8, 15, 30, 50]

export default function DataTable<T>({
  columns, rows, getRowId, selectable, selected = [], onSelectedChange,
  pageSize = 8, loading, empty, caption, rowActions, onRowClick, dense,
}: Props<T>) {
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null)
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(pageSize)

  const sorted = useMemo(() => {
    if (!sort) return rows
    const col = columns.find((c) => c.key === sort.key)
    if (!col) return rows
    const val = col.sortValue ?? ((r: T) => String((r as Record<string, unknown>)[col.key] ?? ''))
    return [...rows].sort((a, b) => {
      const av = val(a), bv = val(b)
      const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv))
      return sort.dir === 'asc' ? cmp : -cmp
    })
  }, [rows, sort, columns])

  const pages = Math.max(1, Math.ceil(sorted.length / size))
  const current = Math.min(page, pages - 1)
  const pageRows = sorted.slice(current * size, current * size + size)
  const allOnPage = pageRows.every((r) => selected.includes(getRowId(r)))
  const someOnPage = pageRows.some((r) => selected.includes(getRowId(r)))

  const toggleAllOnPage = () => {
    if (!onSelectedChange) return
    const ids = pageRows.map(getRowId)
    onSelectedChange(allOnPage ? selected.filter((id) => !ids.includes(id)) : [...new Set([...selected, ...ids])])
  }
  const toggleRow = (id: string) => {
    if (!onSelectedChange) return
    onSelectedChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])
  }

  const toggleSort = (key: string) => {
    setSort((s) => (s?.key === key ? (s.dir === 'asc' ? { key, dir: 'desc' } : null) : { key, dir: 'asc' }))
    setPage(0)
  }

  if (loading) {
    return (
      <div className="card overflow-hidden p-4">
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
        </div>
      </div>
    )
  }

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-pine-900/10 bg-pine-900/[0.03]">
              {selectable && (
                <th scope="col" className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox" aria-label="Select all rows on this page"
                    checked={allOnPage}
                    ref={(el) => { if (el) el.indeterminate = !allOnPage && someOnPage }}
                    onChange={toggleAllOnPage}
                  />
                </th>
              )}
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cx('whitespace-nowrap px-3 py-2.5 text-[11px] font-extrabold uppercase tracking-wide text-pine-900/50', c.className)}>
                  {c.sortValue !== undefined || c.render === undefined ? (
                    <button className="inline-flex items-center gap-1 hover:text-pine-800" onClick={() => toggleSort(c.key)}>
                      {c.header}
                      {sort?.key === c.key ? (sort.dir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />) : null}
                    </button>
                  ) : c.header}
                </th>
              ))}
              {rowActions && <th scope="col" className="px-3 py-2.5 text-right text-[11px] font-extrabold uppercase tracking-wide text-pine-900/50">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row) => {
              const id = getRowId(row)
              const checked = selected.includes(id)
              return (
                <tr
                  key={id}
                  className={cx('border-b border-pine-900/5 transition-colors hover:bg-pine-900/[0.025]', checked && 'bg-pine-50/60')}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  {selectable && (
                    <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label={`Select row ${id}`} checked={checked} onChange={() => toggleRow(id)} />
                    </td>
                  )}
                  {columns.map((c) => (
                    <td key={c.key} className={cx(dense ? 'px-3 py-2' : 'px-3 py-3', 'align-middle text-pine-900/75', c.className)}>
                      {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? '—')}
                    </td>
                  ))}
                  {rowActions && (
                    <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>{rowActions(row)}</td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {sorted.length === 0 && (
        <div className="p-4">{empty ?? <EmptyState icon="🔍" title="No rows match" sub="Adjust the filters above to see more." />}</div>
      )}

      {sorted.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-pine-900/10 px-3 py-2.5 text-xs text-pine-900/55">
          <span>
            {current * size + 1}–{Math.min(sorted.length, current * size + size)} of {sorted.length}
            {selected.length > 0 && <span className="ml-2 font-bold text-pine-800">{selected.length} selected</span>}
          </span>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5">
              <span className="sr-only">Rows per page</span>
              <select className="rounded-lg border border-pine-900/15 bg-paper px-1.5 py-1 text-xs" value={size}
                onChange={(e) => { setSize(Number(e.target.value)); setPage(0) }}>
                {PAGE_SIZES.map((n) => <option key={n} value={n}>{n} / page</option>)}
              </select>
            </label>
            <button className="rounded-lg p-1.5 hover:bg-pine-900/5 disabled:opacity-30" disabled={current === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))} aria-label="Previous page">
              <ChevronLeft size={15} />
            </button>
            <span className="font-semibold tabular-nums">{current + 1} / {pages}</span>
            <button className="rounded-lg p-1.5 hover:bg-pine-900/5 disabled:opacity-30" disabled={current >= pages - 1}
              onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} aria-label="Next page">
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

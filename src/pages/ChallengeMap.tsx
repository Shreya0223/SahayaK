import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ArrowRight, Layers, Lock, MapPin, RotateCcw, Search } from 'lucide-react'
import { useStore } from '@/data/store'
import { DISTRICTS, coarsePoint, districtName } from '@/lib/geo'
import { SectionHeading, Stat, cx } from '@/ui/common'
import type { DomainId, Problem, ProblemStatus } from '@/data/types'

const CATEGORY_COLORS: { test: RegExp; color: string }[] = [
  { test: /crop|disease|patholog/i, color: '#2f7d4f' },
  { test: /pest|surveillance|trap/i, color: '#b45309' },
  { test: /irrigat|water|soil/i, color: '#0e7490' },
  { test: /post.?harvest|supply|cold/i, color: '#7c3aed' },
  { test: /machin|equipment|repair/i, color: '#475569' },
  { test: /primary|follow|workflow/i, color: '#2563eb' },
  { test: /referral|coordination/i, color: '#db2777' },
  { test: /medical|device|calibrat/i, color: '#6d28d9' },
  { test: /privacy|data/i, color: '#64748b' },
]

const FALLBACK = ['#2f7d4f', '#b45309', '#0e7490', '#7c3aed', '#2563eb', '#db2777']

function colorFor(category: string, id: string): string {
  const hit = CATEGORY_COLORS.find((c) => c.test.test(category))
  if (hit) return hit.color
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997
  return FALLBACK[h % FALLBACK.length]
}

const PRIORITY: Record<string, { label: string; radius: number; weight: number }> = {
  critical: { label: 'Critical', radius: 15, weight: 3 },
  high: { label: 'High', radius: 11, weight: 2.5 },
  medium: { label: 'Medium', radius: 8, weight: 2 },
  low: { label: 'Low', radius: 6, weight: 1.5 },
}

function priorityKey(p: Problem): string {
  const pr = (p.analysis?.priority ?? '').toLowerCase()
  if (pr.includes('critical')) return 'critical'
  if (pr.includes('high')) return 'high'
  if (pr.includes('medium')) return 'medium'
  if (pr.includes('low')) return 'low'
  return p.urgency
}

function categoryOf(p: Problem): string {
  return p.category ?? p.analysis?.category ?? 'Other'
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string))
}

export default function ChallengeMap() {
  const problems = useStore((s) => s.problems)
  const mapEl = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)

  const [domain, setDomain] = useState<DomainId | 'all'>('all')
  const [district, setDistrict] = useState('all')
  const [category, setCategory] = useState('all')
  const [status, setStatus] = useState<ProblemStatus | 'all'>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const active = useMemo(() => problems.filter((p) => !p.mergedInto && !p.hiddenFromDiscover), [problems])

  const categories = useMemo(
    () => [...new Set(active.map(categoryOf))].sort((a, b) => a.localeCompare(b)),
    [active],
  )
  const statuses = useMemo(
    () => [...new Set(active.map((p) => p.status))].sort((a, b) => a.localeCompare(b)),
    [active],
  )

  const filtered = useMemo(() => active.filter((p) => {
    if (domain !== 'all' && p.domain !== domain) return false
    if (district !== 'all' && districtName(p.location) !== district) return false
    if (category !== 'all' && categoryOf(p) !== category) return false
    if (status !== 'all' && p.status !== status) return false
    return true
  }), [active, domain, district, category, status])

  const mapped = useMemo(
    () => filtered
      .map((p) => ({ p, point: coarsePoint(p.id, p.location) }))
      .filter((x): x is { p: Problem; point: { lat: number; lng: number; district: string } } => !!x.point),
    [filtered],
  )

  // District recurrence across the full active set, not the filtered slice.
  const recurring = useMemo(() => {
    const byDistrict = new Map<string, { count: number; agri: number; health: number }>()
    for (const p of active) {
      const d = districtName(p.location)
      if (!d) continue
      const row = byDistrict.get(d) ?? { count: 0, agri: 0, health: 0 }
      row.count += 1
      row[p.domain] += 1
      byDistrict.set(d, row)
    }
    return [...byDistrict.entries()]
      .filter(([, r]) => r.count >= 2)
      .sort((a, b) => b[1].count - a[1].count)
  }, [active])

  const selected = problems.find((p) => p.id === selectedId) ?? null
  const filtersActive = domain !== 'all' || district !== 'all' || category !== 'all' || status !== 'all'

  // Initialise once — Leaflet owns this DOM node.
  useEffect(() => {
    if (!mapEl.current || mapRef.current) return
    const map = L.map(mapEl.current, {
      center: [23.5, 85.8],
      zoom: 7,
      scrollWheelZoom: false,
      attributionControl: true,
    })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map)
    const group = L.layerGroup().addTo(map)
    mapRef.current = map
    layerRef.current = group
    const onResize = () => map.invalidateSize()
    window.addEventListener('resize', onResize)
    setTimeout(onResize, 120)
    return () => {
      window.removeEventListener('resize', onResize)
      map.remove()
      mapRef.current = null
      layerRef.current = null
    }
  }, [])

  // Redraw markers whenever the filter result changes.
  useEffect(() => {
    const map = mapRef.current
    const group = layerRef.current
    if (!map || !group) return
    group.clearLayers()
    for (const { p, point } of mapped) {
      const pr = PRIORITY[priorityKey(p)] ?? PRIORITY.medium
      const color = colorFor(categoryOf(p), p.id)
      const marker = L.circleMarker([point.lat, point.lng], {
        radius: pr.radius,
        color,
        fillColor: color,
        fillOpacity: 0.62,
        weight: pr.weight,
        opacity: 0.95,
      })
      marker.bindTooltip(
        `<strong>${escapeHtml(p.title.slice(0, 80))}</strong><br/>${escapeHtml(categoryOf(p))} · ${escapeHtml(pr.label)} priority<br/>${escapeHtml(point.district)} (district-level)`,
        { direction: 'top', opacity: 0.95 },
      )
      marker.on('click', () => setSelectedId(p.id))
      marker.addTo(group)
    }
    if (mapped.length) {
      const bounds = L.latLngBounds(mapped.map(({ point }) => [point.lat, point.lng] as [number, number]))
      map.fitBounds(bounds.pad(0.25), { maxZoom: 9, animate: false })
    }
  }, [mapped])

  return (
    <div className="container-p max-w-7xl py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-navy">
            <MapPin size={13} /> Geographic intelligence
          </div>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-ink">Challenge heatmap</h1>
          <p className="mt-1 max-w-2xl text-sm text-pine-900/55">
            Reported challenges by district, category and priority. Markers are district-level only — never a reporter's exact location.
          </p>
        </div>
        <div className="chip bg-pine-900/5 px-3 py-1.5 text-pine-900/65">
          <Lock size={12} className="mr-1 inline" /> Coarse location · OpenStreetMap
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Mapped challenges" value={mapped.length} sub={`${active.length} active in total`} tone="pine" />
        <Stat label="Districts with reports" value={new Set(mapped.map((m) => m.point.district)).size} sub="Across Jharkhand" tone="royal" />
        <Stat label="Recurring areas" value={recurring.length} sub="2+ challenges in one district" tone="sun" />
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_320px]">
        <div>
          {/* filters */}
          <div className="card mb-3 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Filter by domain" className="input w-auto text-xs" value={domain} onChange={(e) => setDomain(e.target.value as DomainId | 'all')}>
                <option value="all">All domains</option>
                <option value="agri">🌾 Agriculture</option>
                <option value="health">🏥 Healthcare</option>
              </select>
              <select aria-label="Filter by district" className="input w-auto text-xs" value={district} onChange={(e) => setDistrict(e.target.value)}>
                <option value="all">All districts</option>
                {DISTRICTS.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
              </select>
              <select aria-label="Filter by category" className="input w-auto text-xs" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="all">All categories</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select aria-label="Filter by status" className="input w-auto text-xs" value={status} onChange={(e) => setStatus(e.target.value as ProblemStatus | 'all')}>
                <option value="all">All statuses</option>
                {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              {filtersActive && (
                <button className="btn-ghost text-xs" onClick={() => { setDomain('all'); setDistrict('all'); setCategory('all'); setStatus('all') }}>
                  <RotateCcw size={12} /> Reset
                </button>
              )}
              <span className="ml-auto text-[11px] font-bold text-pine-900/45">{mapped.length} shown</span>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-pine-900/10 bg-paper shadow-card">
            <div ref={mapEl} className="h-[380px] w-full md:h-[540px]" role="application" aria-label="Map of reported challenges by district" />
            {mapped.length === 0 && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center bg-paper/80 p-6 text-center">
                <div>
                  <Search size={22} className="mx-auto text-pine-900/40" />
                  <p className="mt-2 text-sm font-semibold text-pine-900/60">No challenges match these filters.</p>
                </div>
              </div>
            )}
          </div>

          {/* legend */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[10px] text-pine-900/60">
            <span className="font-black uppercase tracking-wide text-pine-900/40">Category</span>
            {categories.slice(0, 7).map((c) => (
              <span key={c} className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorFor(c, c) }} /> {c}
              </span>
            ))}
            <span className="font-black uppercase tracking-wide text-pine-900/40">Priority</span>
            {Object.entries(PRIORITY).map(([k, v]) => (
              <span key={k} className="inline-flex items-center gap-1">
                <span className="rounded-full border-2 border-pine-800/60" style={{ width: v.radius, height: v.radius }} /> {v.label}
              </span>
            ))}
          </div>
        </div>

        {/* side panel */}
        <aside className="space-y-4">
          <div>
            <SectionHeading icon="🔁" title="Recurring challenge areas" sub="Districts with 2+ active reports" />
            <div className="space-y-2">
              {recurring.length === 0 && <div className="card p-4 text-xs text-pine-900/55">No district has more than one active report yet.</div>}
              {recurring.map(([name, row]) => (
                <button
                  key={name}
                  onClick={() => setDistrict(district === name ? 'all' : name)}
                  className={cx('card flex w-full items-center justify-between gap-2 p-3 text-left transition-colors hover:bg-pine-50',
                    district === name && 'border-pine-400 bg-pine-50')}
                >
                  <div>
                    <div className="text-[13px] font-extrabold text-ink">{name}</div>
                    <div className="text-[10px] text-pine-900/50">
                      {row.agri ? `🌾 ${row.agri}` : ''}{row.agri && row.health ? ' · ' : ''}{row.health ? `🏥 ${row.health}` : ''}
                    </div>
                  </div>
                  <span className="chip bg-peach-100 text-pine-900">{row.count} reports</span>
                </button>
              ))}
            </div>
          </div>

          {selected && (
            <div className="card border-pine-300 p-4">
              <div className="text-[10px] font-black uppercase tracking-widest text-pine-900/40">Selected challenge</div>
              <div className="mt-1 text-sm font-extrabold leading-snug text-ink">{selected.title}</div>
              <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                <span className="chip bg-pine-900/5 text-pine-900/60">{categoryOf(selected)}</span>
                <span className="chip bg-peach-100 text-pine-900">{PRIORITY[priorityKey(selected)]?.label ?? 'Medium'} priority</span>
                <span className="chip bg-pine-900/5 text-pine-900/60">{selected.status}</span>
              </div>
              <div className="mt-1 text-[11px] text-pine-900/55">📍 {selected.location} · {selected.peopleAffected.toLocaleString('en-IN')} people affected</div>
              <Link to={`/problem/${selected.id}`} className="btn-primary mt-3 w-full justify-center text-xs">
                Open challenge <ArrowRight size={13} />
              </Link>
            </div>
          )}

          <div className="card p-4">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-ink"><Layers size={13} /> How to read this map</div>
            <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-pine-900/60">
              <li>• Marker colour = category; marker size and ring = priority.</li>
              <li>• Points sit at district centroids with small jitter, so overlapping reports stay visible.</li>
              <li>• Exact addresses, coordinates and personal details are stripped before storage.</li>
              <li>• Use filters or a recurring area to inspect a district's challenges.</li>
            </ul>
          </div>
        </aside>
      </div>

      <section className="mt-8">
        <SectionHeading icon="📋" title="Challenges in this view" sub="Filtered, district-level list" />
        <div className="card divide-y divide-pine-900/5">
          {mapped.length === 0 && <div className="p-5 text-sm text-pine-900/55">No mapped challenges for the current filters.</div>}
          {mapped.slice(0, 40).map(({ p, point }) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 p-3.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorFor(categoryOf(p), p.id) }} />
              <Link to={`/problem/${p.id}`} className="min-w-0 flex-1 truncate text-[13px] font-bold text-ink hover:text-pine-700">{p.title}</Link>
              <span className="chip bg-pine-900/5 text-[10px] text-pine-900/60">{point.district}</span>
              <span className="chip bg-pine-900/5 text-[10px] text-pine-900/60">{categoryOf(p)}</span>
              <span className={cx('chip text-[10px]', priorityKey(p) === 'critical' ? 'bg-rose-100 text-rose-800' : 'bg-peach-100 text-pine-900')}>
                {PRIORITY[priorityKey(p)]?.label ?? 'Medium'}
              </span>
              <span className="w-24 shrink-0 text-[10px] text-pine-900/50">{p.status}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

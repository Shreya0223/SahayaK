import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  AlertTriangle, CheckCircle2, HandHeart, Phone, Radio, RefreshCw, ShieldAlert, Siren,
} from 'lucide-react'
import { useStore } from '@/data/store'
import { DISTRICTS, coarsePoint, districtName } from '@/lib/geo'
import { SectionHeading, Skeleton, Stat, cx } from '@/ui/common'
import { usePageLoading } from '@/lib/hooks'
import {
  containsPersonalData, escapeHtml, sanitizeMultiline, sanitizeText, stripPreciseLocation,
} from '@/lib/security'
import type { DomainId, EmergencyStatus, Hazard, Problem } from '@/data/types'

const HAZARDS: { value: Hazard; label: string; icon: string; color: string }[] = [
  { value: 'flood', label: 'Flood', icon: '🌊', color: '#2563eb' },
  { value: 'storm', label: 'Storm / cyclone', icon: '🌪️', color: '#7c3aed' },
  { value: 'landslide', label: 'Landslide', icon: '⛰️', color: '#b45309' },
  { value: 'fire', label: 'Fire', icon: '🔥', color: '#dc2626' },
  { value: 'drought', label: 'Drought / heat', icon: '☀️', color: '#ca8a04' },
  { value: 'other', label: 'Other emergency', icon: '⚠️', color: '#475569' },
]

const NEEDS = ['Rescue', 'Shelter', 'Food', 'Drinking water', 'Medical aid', 'Transport', 'Power', 'Sanitation', 'Communication']

const STATUS_ORDER: EmergencyStatus[] = ['reported', 'responding', 'help-arrived', 'closed']
const STATUS_LABEL: Record<EmergencyStatus, string> = {
  reported: 'Reported — help needed',
  responding: 'Response in progress',
  'help-arrived': 'Help has arrived',
  closed: 'Closed / stabilised',
}
const STATUS_TONE: Record<EmergencyStatus, string> = {
  reported: 'bg-rose-100 text-rose-800',
  responding: 'bg-peach-100 text-pine-900',
  'help-arrived': 'bg-pine-100 text-pine-800',
  closed: 'bg-pine-900/5 text-pine-900/50',
}

const hazardOf = (h: Hazard) => HAZARDS.find((x) => x.value === h) ?? HAZARDS[5]

export default function Emergency() {
  const problems = useStore((s) => s.problems)
  const users = useStore((s) => s.users)
  const currentUser = useStore((s) => s.currentUser)
  const offers = useStore((s) => s.emergencyOffers)
  const assignments = useStore((s) => s.emergencyAssignments)
  const addProblem = useStore((s) => s.addProblem)
  const updateEmergencyStatus = useStore((s) => s.updateEmergencyStatus)
  const offerEmergencyHelp = useStore((s) => s.offerEmergencyHelp)
  const assignResponder = useStore((s) => s.assignResponder)
  const loading = usePageLoading()

  const mapEl = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [now, setNow] = useState(Date.now())

  const [district, setDistrict] = useState('all')
  const [hazard, setHazard] = useState<Hazard | 'all'>('all')
  const [severity, setSeverity] = useState<'all' | 'critical' | 'high' | 'medium'>('all')
  const [status, setStatus] = useState<EmergencyStatus | 'all'>('all')

  const [reportOpen, setReportOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  // report form
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [domain, setDomain] = useState<DomainId>('health')
  const [formHazard, setFormHazard] = useState<Hazard>('flood')
  const [formSeverity, setFormSeverity] = useState<'critical' | 'high' | 'medium'>('critical')
  const [location, setLocation] = useState('')
  const [peopleAtRisk, setPeopleAtRisk] = useState('50')
  const [needs, setNeeds] = useState<string[]>(['Rescue', 'Drinking water'])
  const [safePoint, setSafePoint] = useState('')
  const [contact, setContact] = useState('')

  // help form
  const [helpKind, setHelpKind] = useState<'volunteer' | 'resources' | 'transport' | 'medical' | 'shelter' | 'coordination'>('volunteer')
  const [helpDetails, setHelpDetails] = useState('')
  const [helpIncident, setHelpIncident] = useState('')

  const incidents = useMemo(
    () => problems.filter((p) => p.emergency && !p.mergedInto),
    [problems],
  )

  const filtered = useMemo(() => incidents.filter((p) => {
    if (!p.emergency) return false
    if (district !== 'all' && districtName(p.location) !== district) return false
    if (hazard !== 'all' && p.emergency.hazard !== hazard) return false
    if (severity !== 'all' && p.emergency.severity !== severity) return false
    if (status !== 'all' && p.emergency.status !== status) return false
    return true
  }).sort((a, b) => {
    const rank = { critical: 0, high: 1, medium: 2 }
    const ra = rank[a.emergency!.severity] - rank[b.emergency!.severity]
    if (ra !== 0) return ra
    return a.emergency!.status === 'closed' ? 1 : -1
  }), [incidents, district, hazard, severity, status])

  const active = incidents.filter((p) => p.emergency?.status !== 'closed')
  const critical = incidents.filter((p) => p.emergency?.severity === 'critical' && p.emergency.status !== 'closed')
  const responders = users.filter((u) => u.verified && ['faculty', 'industry', 'health_worker'].includes(u.role))
  const selected = problems.find((p) => p.id === selectedId && p.emergency)
  const lastUpdate = incidents.reduce((max, p) => Math.max(max, Date.parse(p.emergency?.updatedAt ?? '') || 0), 0)

  // Lightweight live layer: tick the relative time and rehydrate on cross-tab writes.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000)
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'sahayak-ui-v1') void useStore.persist.rehydrate()
    }
    window.addEventListener('storage', onStorage)
    return () => { clearInterval(t); window.removeEventListener('storage', onStorage) }
  }, [])

  useEffect(() => {
    if (loading || !mapEl.current || mapRef.current) return
    const map = L.map(mapEl.current, { center: [23.5, 85.8], zoom: 7, scrollWheelZoom: false })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map)
    const group = L.layerGroup().addTo(map)
    mapRef.current = map
    layerRef.current = group
    setMapReady(true)
    const resize = () => { if (mapRef.current === map && map.getContainer().isConnected) map.invalidateSize() }
    window.addEventListener('resize', resize)
    const timer = setTimeout(resize, 120)
    return () => { clearTimeout(timer); window.removeEventListener('resize', resize); map.remove(); mapRef.current = null; layerRef.current = null; setMapReady(false) }
  }, [loading])

  useEffect(() => {
    const map = mapRef.current
    const group = layerRef.current
    if (!map || !group) return
    group.clearLayers()
    const points: [number, number][] = []
    for (const p of filtered) {
      const point = coarsePoint(p.id, p.location)
      if (!point || !p.emergency) continue
      points.push([point.lat, point.lng])
      const hz = hazardOf(p.emergency.hazard)
      const r = p.emergency.severity === 'critical' ? 16 : p.emergency.severity === 'high' ? 12 : 9
      const marker = L.circleMarker([point.lat, point.lng], {
        radius: r, color: hz.color, fillColor: hz.color, fillOpacity: 0.55,
        weight: p.emergency.severity === 'critical' ? 3 : 2,
      })
      marker.bindTooltip(
        `<strong>${escapeHtml(hz.icon)} ${escapeHtml(p.title.slice(0, 78))}</strong><br/>${escapeHtml(hz.label)} · ${escapeHtml(p.emergency.severity)} · ${escapeHtml(point.district)}`,
        { direction: 'top' },
      )
      marker.on('click', () => setSelectedId(p.id))
      marker.addTo(group)
    }
    if (points.length) map.fitBounds(L.latLngBounds(points).pad(0.25), { maxZoom: 9, animate: false })
  }, [filtered, mapReady])

  const submitReport = () => {
    if (!currentUser) { useStore.getState().setToast('Sign in to report an emergency', 'error'); return }
    if (busy) return
    if (title.trim().length < 10) { useStore.getState().setToast('Give the emergency a clear title (10+ characters)', 'error'); return }
    if (description.trim().length < 40) { useStore.getState().setToast('Describe the situation and what is needed (40+ characters)', 'error'); return }
    if (!location.trim()) { useStore.getState().setToast('Add the village / district', 'error'); return }
    if (!contact.trim()) { useStore.getState().setToast('Add a contact for responders', 'error'); return }
    const findings = containsPersonalData(`${title} ${description} ${safePoint}`)
    if (findings.length > 0) {
      useStore.getState().setToast(`Remove personal data before submitting: ${findings.join(', ')}.`, 'error')
      return
    }
    const cleanTitle = sanitizeText(title, 140)
    const cleanDescription = sanitizeMultiline(description, 2000)
    const cleanLocation = stripPreciseLocation(location).text
    const cleanContact = sanitizeText(contact, 160)
    const cleanSafePoint = safePoint ? sanitizeText(safePoint, 120) : undefined
    if (!cleanLocation) {
      useStore.getState().setToast('Add a village or district — PIN codes and coordinates are removed.', 'error')
      return
    }
    setBusy(true)
    try {
      const created = addProblem({
        title: cleanTitle, description: cleanDescription, domain, category: 'Disaster response', location: cleanLocation,
        urgency: formSeverity === 'critical' ? 'critical' : formSeverity === 'high' ? 'high' : 'medium',
        peopleAffected: Math.max(1, parseInt(peopleAtRisk) || 1),
        existingAttempts: 'Reported through disaster response mode.',
        contact: cleanContact,
        emergency: {
          hazard: formHazard, severity: formSeverity,
          peopleAtRisk: Math.max(1, parseInt(peopleAtRisk) || 1),
          needs, status: 'reported', safePoint: cleanSafePoint, updatedAt: new Date().toISOString(),
        },
      })
      setSelectedId(created.id)
      setReportOpen(false)
      setTitle(''); setDescription(''); setContact(''); setSafePoint('')
      useStore.getState().setToast('Emergency reported — coordinate with official services; SahayaK does not replace them.', 'success')
    } finally {
      setBusy(false)
    }
  }

  const submitHelp = () => {
    if (!currentUser) { useStore.getState().setToast('Sign in to offer help', 'error'); return }
    const res = offerEmergencyHelp({ problemId: helpIncident || undefined, kind: helpKind, details: helpDetails })
    useStore.getState().setToast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) { setHelpDetails(''); setHelpOpen(false) }
  }

  const canUpdate = (p: Problem) => !!currentUser && (
    currentUser.role === 'admin' || p.reporterId === currentUser.id
    || assignments.some((a) => a.problemId === p.id && a.userId === currentUser.id)
  )

  const nextStatus = (s: EmergencyStatus): EmergencyStatus | null => {
    const i = STATUS_ORDER.indexOf(s)
    return i >= 0 && i < STATUS_ORDER.length - 1 ? STATUS_ORDER[i + 1] : null
  }

  return (
    <div className="container-p max-w-7xl py-8">
      {/* emergency banner */}
      <div className="overflow-hidden rounded-2xl border border-rose-300 bg-rose-50 p-4 sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-600 text-white"><Siren size={20} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold text-rose-900">Disaster response mode</div>
            <p className="mt-1 text-[12px] leading-relaxed text-rose-900/75">
              SahayaK <b>supports — and does not replace — official emergency services</b>. If life is in immediate danger,
              call the national emergency number first. This page coordinates community reports and verified partners only.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <a href="tel:112" className="btn-danger px-3 py-1.5 text-xs"><Phone size={12} /> Emergency 112</a>
              <a href="tel:108" className="btn-secondary px-3 py-1.5 text-xs"><Phone size={12} /> Ambulance 108</a>
              <a href="tel:1070" className="btn-secondary px-3 py-1.5 text-xs"><Phone size={12} /> State control room 1070</a>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-rose-700">
            <Radio size={13} /> Live coordination
          </div>
          <h1 className="mt-1.5 font-display text-2xl font-extrabold leading-tight tracking-tight text-ink sm:text-3xl">Emergency response dashboard</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-pine-900/55">
            Floods, storms and other emergencies reported by communities — with needs, response status, volunteers and
            assigned partner organisations.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-danger text-xs" onClick={() => setReportOpen((v) => !v)}>
            <AlertTriangle size={13} /> {reportOpen ? 'Close report form' : 'Report an emergency'}
          </button>
          <button className="btn-secondary text-xs" onClick={() => setHelpOpen((v) => !v)}>
            <HandHeart size={13} /> Offer help
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-pine-900/55">
        <span className="inline-flex items-center gap-1 rounded-full bg-pine-100 px-2 py-0.5 font-bold text-pine-800">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-pine-600" /> Live
        </span>
        <span>Status updates appear instantly in this tab and sync across tabs.</span>
        {lastUpdate > 0 && <span className="ml-auto">Last incident update {Math.max(0, Math.round((now - lastUpdate) / 60000))} min ago</span>}
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Active incidents" value={active.length} sub="Not yet stabilised" tone="rose" />
        <Stat label="Critical" value={critical.length} sub="Priority coordination" tone="rose" />
        <Stat label="Partner organisations" value={responders.length} sub="Verified responders" tone="royal" />
        <Stat label="Help offers" value={offers.filter((o) => o.status === 'open').length} sub="Volunteers & resources" tone="pine" />
      </div>

      {reportOpen && (
        <div className="card mt-5 border-rose-200 p-5">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-rose-900"><Siren size={15} /> Report an emergency</h2>
          <p className="mt-1 text-[11px] text-pine-900/55">
            Use a village/ward or landmark — never a house number, and never patient names. Contact details are shared only
            with authorised responders.
          </p>
          {!currentUser && (
            <p className="mt-2 rounded-xl bg-peach-50 p-2 text-xs text-pine-900">
              <Link to="/login" className="font-bold underline">Sign in</Link> to report so responders can verify and contact you.
            </p>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="em-title" className="label">What is happening?</label>
              <input id="em-title" className="input mt-1" maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)}
                placeholder="Flood water entered 30 homes in X village — families need shelter" />
            </div>
            <div>
              <label htmlFor="em-hazard" className="label">Hazard</label>
              <select id="em-hazard" className="input mt-1" value={formHazard} onChange={(e) => setFormHazard(e.target.value as Hazard)}>
                {HAZARDS.map((h) => <option key={h.value} value={h.value}>{h.icon} {h.label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="em-sev" className="label">Severity</label>
              <select id="em-sev" className="input mt-1" value={formSeverity} onChange={(e) => setFormSeverity(e.target.value as 'critical' | 'high' | 'medium')}>
                <option value="critical">Critical — lives at risk now</option>
                <option value="high">High — urgent needs</option>
                <option value="medium">Medium — monitoring</option>
              </select>
            </div>
            <div>
              <label htmlFor="em-loc" className="label">Village / ward, district</label>
              <input id="em-loc" className="input mt-1" list="em-districts" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Bundu, Ranchi" />
              <datalist id="em-districts">{DISTRICTS.map((d) => <option key={d.name} value={`${d.name}, Jharkhand`} />)}</datalist>
            </div>
            <div>
              <label htmlFor="em-people" className="label">People at risk</label>
              <input id="em-people" type="number" min={1} className="input mt-1" value={peopleAtRisk} onChange={(e) => setPeopleAtRisk(e.target.value)} />
            </div>
            <div>
              <label htmlFor="em-domain" className="label">Primary need area</label>
              <select id="em-domain" className="input mt-1" value={domain} onChange={(e) => setDomain(e.target.value as DomainId)}>
                <option value="health">Health & relief</option>
                <option value="agri">Agriculture & livelihood</option>
              </select>
            </div>
            <div>
              <label htmlFor="em-safe" className="label">Safe assembly point (optional, coarse)</label>
              <input id="em-safe" className="input mt-1" maxLength={120} value={safePoint} onChange={(e) => setSafePoint(e.target.value)} placeholder="e.g. Panchayat school, Bundu" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="em-desc" className="label">Situation and immediate needs</label>
              <textarea id="em-desc" rows={3} className="input mt-1" maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)}
                placeholder="What happened, how many families are affected, what is already being done?" />
            </div>
            <div className="sm:col-span-2">
              <span className="label">Needs</span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {NEEDS.map((n) => (
                  <label key={n} className={cx('cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-bold ring-1',
                    needs.includes(n) ? 'bg-rose-600 text-white ring-rose-600' : 'bg-paper text-pine-900/60 ring-pine-900/10')}>
                    <input type="checkbox" className="sr-only" checked={needs.includes(n)}
                      onChange={() => setNeeds((v) => (v.includes(n) ? v.filter((x) => x !== n) : [...v, n]))} />
                    {n}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="em-contact" className="label">Contact for responders</label>
              <input id="em-contact" className="input mt-1" maxLength={160} value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Phone or email" />
            </div>
          </div>
          <button className="btn-danger mt-3 text-xs" disabled={busy} onClick={submitReport}>
            {busy ? 'Reporting…' : 'Submit emergency report'}
          </button>
        </div>
      )}

      {helpOpen && (
        <div className="card mt-4 p-5">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-ink"><HandHeart size={15} className="text-pine-700" /> Offer help</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <select className="input text-xs" aria-label="Type of help" value={helpKind} onChange={(e) => setHelpKind(e.target.value as typeof helpKind)}>
              <option value="volunteer">Volunteer time</option>
              <option value="resources">Food / water / supplies</option>
              <option value="transport">Transport / vehicle</option>
              <option value="medical">Medical support</option>
              <option value="shelter">Shelter space</option>
              <option value="coordination">Coordination support</option>
            </select>
            <select className="input text-xs" aria-label="Incident to support" value={helpIncident} onChange={(e) => setHelpIncident(e.target.value)}>
              <option value="">Any incident</option>
              {incidents.filter((p) => p.emergency?.status !== 'closed').map((p) => (
                <option key={p.id} value={p.id}>{p.title.slice(0, 60)}</option>
              ))}
            </select>
            <textarea className="input min-h-16 text-xs sm:col-span-2" rows={3} value={helpDetails} onChange={(e) => setHelpDetails(e.target.value)}
              placeholder="What you can offer, how many people/units, and when. Do not share personal addresses." aria-label="Offer details" maxLength={1000} />
          </div>
          <button className="btn-primary mt-2 text-xs" onClick={submitHelp}>Record offer</button>
          <p className="mt-1 text-[10px] text-pine-900/45">Offers are visible to admins and responders for coordination; contact details stay private.</p>
        </div>
      )}

      {/* filters + map */}
      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_320px]">
        <div>
          <div className="card mb-3 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Filter by district" className="input w-auto text-xs" value={district} onChange={(e) => setDistrict(e.target.value)}>
                <option value="all">All districts</option>
                {DISTRICTS.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
              </select>
              <select aria-label="Filter by hazard" className="input w-auto text-xs" value={hazard} onChange={(e) => setHazard(e.target.value as Hazard | 'all')}>
                <option value="all">All hazards</option>
                {HAZARDS.map((h) => <option key={h.value} value={h.value}>{h.icon} {h.label}</option>)}
              </select>
              <select aria-label="Filter by severity" className="input w-auto text-xs" value={severity} onChange={(e) => setSeverity(e.target.value as typeof severity)}>
                <option value="all">All severity</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
              </select>
              <select aria-label="Filter by status" className="input w-auto text-xs" value={status} onChange={(e) => setStatus(e.target.value as EmergencyStatus | 'all')}>
                <option value="all">All statuses</option>
                {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
              <span className="ml-auto text-[11px] font-bold text-pine-900/45">{filtered.length} incidents</span>
            </div>
          </div>

          {loading ? <Skeleton className="h-[380px]" /> : (
            <div className="relative overflow-hidden rounded-2xl border border-pine-900/10 bg-paper shadow-card">
              <div ref={mapEl} className="h-[360px] w-full md:h-[460px]" role="application" aria-label="Map of emergency incidents by district" />
              {filtered.length === 0 && incidents.length === 0 && (
                <div className="pointer-events-none absolute inset-0 grid place-items-center bg-paper/85 p-6 text-center">
                  <div>
                    <Siren size={22} className="mx-auto text-pine-900/35" />
                    <p className="mt-2 text-sm font-semibold text-pine-900/60">No emergency reports right now.</p>
                    <p className="text-[11px] text-pine-900/45">Report one above if your area needs help.</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {selected && selected.emergency && (
            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50/50 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-ink">{selected.title}</b>
                <span className="chip bg-paper text-pine-900/70">{STATUS_LABEL[selected.emergency.status]}</span>
                {!selected.emergency.verified && (
                  <span className="chip bg-rose-100 text-pine-900/80">Unverified report</span>
                )}
                <Link to={`/problem/${selected.id}`} className="ml-auto text-[11px] font-bold text-pine-700 hover:underline">Open full report</Link>
              </div>
              <div className="mt-1 text-[11px] text-pine-900/60">📍 {selected.location} · {selected.emergency.peopleAtRisk} people at risk</div>
            </div>
          )}
        </div>

        <aside className="space-y-2.5">
          <SectionHeading icon="⚠️" title="Priority incidents" sub="Sorted by severity and status" />
          {filtered.length === 0 && (
            <div className="card p-4 text-xs text-pine-900/55">
              {incidents.length === 0 ? 'No emergencies reported. The dashboard is ready when needed.' : 'No incidents match these filters.'}
            </div>
          )}
          {filtered.slice(0, 8).map((p) => {
            const e = p.emergency!
            const hz = hazardOf(e.hazard)
            const assigned = assignments.filter((a) => a.problemId === p.id)
            const next = nextStatus(e.status)
            return (
              <button key={p.id} onClick={() => setSelectedId(p.id)}
                className="card block w-full p-3.5 text-left transition hover:shadow-card">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={cx('chip text-[10px]', e.severity === 'critical' ? 'bg-rose-100 text-rose-800' : e.severity === 'high' ? 'bg-peach-100 text-pine-900' : 'bg-pine-900/5 text-pine-900/60')}>
                    {hz.icon} {e.severity}
                  </span>
                  <span className={cx('chip text-[10px]', STATUS_TONE[e.status])}>{STATUS_LABEL[e.status]}</span>
                  {!e.verified && <span className="chip bg-rose-100 text-[10px] text-rose-800">Unverified report</span>}
                  <span className="ml-auto text-[9px] text-pine-900/40">{p.createdAt}</span>
                </div>
                <div className="mt-1.5 text-[12px] font-extrabold leading-snug text-ink">{p.title}</div>
                <div className="mt-0.5 text-[10px] text-pine-900/55">📍 {p.location} · {e.peopleAtRisk} at risk</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {e.needs.slice(0, 4).map((n) => <span key={n} className="chip bg-pine-900/5 text-[9px] text-pine-900/60">{n}</span>)}
                </div>
                {assigned.length > 0 && (
                  <div className="mt-1 text-[10px] text-pine-800">
                    🤝 {assigned.map((a) => users.find((u) => u.id === a.userId)?.name ?? 'Partner').join(', ')}
                  </div>
                )}
                {canUpdate(p) && next && (
                  <span
                    role="button" tabIndex={0}
                    className="mt-2 inline-flex items-center gap-1 rounded-full bg-pine-800 px-2.5 py-1 text-[10px] font-bold text-paper"
                    onClick={async (ev) => {
                      ev.stopPropagation()
                      const res = await updateEmergencyStatus(p.id, next)
                      useStore.getState().setToast(res.message, res.ok ? 'success' : 'error')
                    }}
                    onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); void updateEmergencyStatus(p.id, next) } }}
                  >
                    <RefreshCw size={10} /> Mark {STATUS_LABEL[next].toLowerCase()}
                  </span>
                )}
              </button>
            )
          })}
        </aside>
      </div>

      {/* coordination */}
      <section className="mt-8">
        <SectionHeading icon="🤝" title="Response partners & coordination" sub="Verified NGOs, institutions and industry responders" />
        <div className="grid gap-2.5 md:grid-cols-2">
          {responders.map((u) => {
            const org = u.institution ?? u.title
            return (
              <div key={u.id} className="card flex flex-wrap items-start gap-3 p-3.5">
                <span className="text-2xl">{u.avatar}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] font-extrabold text-ink">{u.name}</div>
                  <div className="text-[10px] text-pine-900/55">{org} · {u.location}</div>
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {(u.expertise ?? u.skills ?? []).slice(0, 3).map((s) => <span key={s} className="chip bg-pine-900/5 text-[9px] text-pine-900/60">{s}</span>)}
                  </div>
                  {currentUser?.role === 'admin' && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {incidents.filter((p) => p.emergency?.status !== 'closed' && !assignments.some((a) => a.problemId === p.id && a.userId === u.id)).slice(0, 3).map((p) => (
                        <button key={p.id} className="rounded-full bg-pine-800 px-2 py-0.5 text-[9px] font-bold text-paper"
                          onClick={async () => {
                            const res = await assignResponder(p.id, u.id, org)
                            useStore.getState().setToast(res.message, res.ok ? 'success' : 'error')
                          }}>
                          Assign · {p.title.slice(0, 26)}…
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <span className="chip bg-pine-100 text-[9px] text-pine-800"><CheckCircle2 size={10} /> Verified</span>
              </div>
            )
          })}
          {responders.length === 0 && <div className="card p-4 text-xs text-pine-900/55">No verified partners yet.</div>}
        </div>
      </section>

      {/* offers */}
      <section className="mt-8">
        <SectionHeading icon="📦" title="Volunteer & resource offers" sub="Matched by admins and responders — contact details stay private" />
        <div className="card divide-y divide-pine-900/5">
          {offers.slice(0, 12).map((o) => {
            const u = users.find((x) => x.id === o.userId)
            const p = o.problemId ? problems.find((x) => x.id === o.problemId) : undefined
            return (
              <div key={o.id} className="flex flex-wrap items-center gap-2 p-3 text-[11px]">
                <span className="chip bg-periwinkle text-[10px] capitalize text-navy">{o.kind}</span>
                <span className="font-bold text-ink">{u?.name ?? 'Community member'}</span>
                <span className="min-w-0 flex-1 truncate text-pine-900/60">{o.details}</span>
                {p && <Link to={`/problem/${p.id}`} className="max-w-[180px] truncate text-[10px] font-bold text-pine-700 hover:underline">{p.title}</Link>}
                <span className="text-[9px] text-pine-900/40">{o.at}</span>
                <span className={cx('chip text-[9px]', o.status === 'fulfilled' ? 'bg-pine-100 text-pine-800' : 'bg-peach-100 text-pine-900')}>{o.status}</span>
              </div>
            )
          })}
          {offers.length === 0 && <div className="p-4 text-xs text-pine-900/55">No offers yet. Use “Offer help” to record volunteers, supplies or transport.</div>}
        </div>
      </section>

      <div className="mt-8 flex flex-wrap items-start gap-2 rounded-2xl border border-pine-900/10 bg-pine-900/[0.03] p-4 text-[11px] leading-relaxed text-pine-900/60">
        <ShieldAlert size={14} className="mt-0.5 shrink-0 text-pine-700" />
        <span>
          Locations are district-level with small jitter — never a house or shelter address. Reports are public summaries;
          contacts and precise details are restricted to authorised responders. SahayaK is a coordination aid, not an
          emergency service: always follow official instructions and call 112 for immediate danger.
        </span>
      </div>
    </div>
  )
}

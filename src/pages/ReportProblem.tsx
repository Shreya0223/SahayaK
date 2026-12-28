import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BrainCircuit, CheckCircle2, Copy, Info, MapPin, RotateCcw, Save, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react'
import { useStore, runAiAnalysis } from '@/data/store'
import { transitionReportPhase } from '@/data/machines'
import { Alert, cx, Quote } from '@/ui/common'
import { useConfirm } from '@/ui/ConfirmDialog'
import { clearDraft as clearDraftLocal, readDraft, useAutosave, useThrottledCallback } from '@/lib/hooks'
import { email as emailRule, maxLen, minLen, phone, range, required, validateFields } from '@/lib/validation'
import type { Rule } from '@/lib/validation'
import { useT } from '@/i18n'
import AttachmentField, { uploadAttachments } from '@/ui/AttachmentField'
import VoiceInput from '@/ui/VoiceInput'
import type { PickedAttachment } from '@/ui/AttachmentField'
import { useSubmitGuard } from '@/lib/net'
import {
  clientRateLimit, containsPersonalData, formatWait, sanitizeMultiline, sanitizeText, stripPreciseLocation,
} from '@/lib/security'
import type { DomainId, Problem, Urgency } from '@/data/types'

const ANALYZE_KEYS = ['an.1', 'an.2', 'an.3', 'an.4', 'an.5']

const PRESETS: { label: string; icon: string; tone: 'pine' | 'peach' | 'peri'; domain: DomainId; title: string; description: string; people: string }[] = [
  {
    label: 'ठिबक गाळ (Drip Silt)', icon: '🌾', tone: 'pine', domain: 'agri',
    title: 'Drip irrigation nozzles clog with red soil within 2 days — manual cleaning takes 4 hours every morning',
    description: 'During the monsoon, our drip irrigation nozzles get blocked with red soil within 2 days, and manual cleaning takes 4 hours every morning across our 5-acre plot. Three other farms on the same line face the same issue.',
    people: '85',
  },
  {
    label: 'English Agri', icon: '🌾', tone: 'peach', domain: 'agri',
    title: 'Repeated crop disease affecting small farmers with limited access to timely expert guidance',
    description: 'Every monsoon, downy mildew hits our grape vines. By the time an expert visits, the disease has already spread. We spray blind and lose 30–40% of the crop. We need early detection and same-day guidance.',
    people: '420',
  },
  {
    label: 'Clinic Cold Carrier', icon: '🏥', tone: 'peri', domain: 'health',
    title: 'Vaccine cold-box temperature is invisible during village rounds — spoilage found only at the PHC',
    description: 'Our ASHA workers carry vaccines in cold boxes on 6–8 km village rounds. There is no way to know if the temperature stayed safe until the return trip, when spoilage is discovered. We need an affordable temperature log + alert.',
    people: '950',
  },
]

const STEP_KEYS = ['s1', 's2', 's3', 's4'] as const

const CATEGORIES: Record<DomainId, string[]> = {
  agri: ['Crop health', 'Pest surveillance', 'Irrigation & water', 'Post-harvest & supply chain', 'Farm machinery', 'Soil & inputs', 'Other'],
  health: ['Primary healthcare workflow', 'Referral & coordination', 'Medical equipment', 'Cold chain & medicines', 'Health data & privacy', 'Other'],
}

const URGENCIES: { v: Urgency; label: string }[] = [
  { v: 'low', label: 'Low' }, { v: 'medium', label: 'Medium' }, { v: 'high', label: 'High' }, { v: 'critical', label: 'Critical' },
]

type ReportDraft = {
  title: string
  description: string
  domain: DomainId
  category?: string
  location: string
  urgency: Urgency
  peopleAffected: number
  existingAttempts: string
  contact?: string
}

export default function ReportProblem() {
  const currentUser = useStore((s) => s.currentUser)
  const addProblem = useStore((s) => s.addProblem)
  const mentorCount = useStore((s) => s.users.filter((u) => u.role === 'faculty').length)
  const allProblems = useStore((s) => s.problems)
  const navigate = useNavigate()
  const t = useT()

  const [step, setStep] = useState(0)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [domain, setDomain] = useState<DomainId>('agri')
  const [category, setCategory] = useState(CATEGORIES.agri[0])
  const [location, setLocation] = useState(currentUser?.location === 'India' ? '' : currentUser?.location ?? '')
  const [attachments, setAttachments] = useState<PickedAttachment[]>([])
  const [urgency, setUrgency] = useState<Urgency>('high')
  const [people, setPeople] = useState('200')
  const [attempts, setAttempts] = useState('')
  const [contact, setContact] = useState(currentUser?.email ?? '')
  const [consent, setConsent] = useState(false)
  const [phase, setPhase] = useState<'form' | 'analyzing' | 'done'>('form')
  const [stepIdx, setStepIdx] = useState(0)
  const [newId, setNewId] = useState<string | null>(null)
  const submittedProblem = useStore((s) => s.problems.find((p) => p.id === newId))
  const [analysis, setAnalysis] = useState<ReturnType<typeof runAiAnalysis> | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [duplicateAck, setDuplicateAck] = useState(false)
  const [copiedTracking, setCopiedTracking] = useState(false)
  const submitGuard = useSubmitGuard<Problem>()
  const [restorable, setRestorable] = useState<ReportDraft | null>(null)
  const confirm = useConfirm()

  // Contact is never autosaved; drafts stay scoped to the signed-in user.
  const draftPayload = useMemo(() => ({
    title, description, domain, category, location, urgency, peopleAffected: Number(people) || 0,
    existingAttempts: attempts,
  }), [title, description, domain, category, location, urgency, people, attempts])

  const draftUserId = currentUser?.id ?? 'anon'
  const { savedAt } = useAutosave(draftUserId, 'report-problem', draftPayload, { enabled: phase === 'form' })

  // Offer a previously saved draft instead of silently overwriting the form.
  useEffect(() => {
    const saved = readDraft<typeof draftPayload>(draftUserId, 'report-problem')?.value
    const d = saved ?? useStore.getState().draft
    if (d && (d.title || d.description)) setRestorable(d as ReportDraft)
    // Only on mount — later saves must not pop the banner back up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const restoreDraft = () => {
    const d = restorable
    if (!d) return
    setTitle(d.title); setDescription(d.description); setDomain(d.domain)
    setCategory(d.category ?? CATEGORIES[d.domain][0])
    setLocation(d.location); setUrgency(d.urgency); setPeople(String(d.peopleAffected))
    setAttempts(d.existingAttempts)
    if (d.contact) setContact(d.contact)
    setRestorable(null)
  }

  const discardDraft = async () => {
    const ok = await confirm({
      title: 'Discard this draft?', body: 'Everything you typed in this report will be cleared. This cannot be undone.',
      confirmLabel: 'Discard draft', tone: 'danger',
    })
    if (!ok) return
    setTitle(''); setDescription(''); setLocation(''); setAttempts(''); setContact(''); setPeople('200')
    setAttachments([]); setErrors({}); setRestorable(null); setStep(0); setDuplicateAck(false)
    useStore.getState().clearDraft()
    clearDraftLocal(draftUserId, 'report-problem')
    useStore.getState().setToast('Draft discarded', 'info')
  }

  const applyPreset = (p: typeof PRESETS[number]) => {
    setDomain(p.domain); setTitle(p.title); setDescription(p.description); setPeople(p.people)
    setLocation('Bundu, Ranchi Rural')
  }
  const duplicatesPreview = useMemo(
    () => runAiAnalysis({ ...draftPayload, contact: '' }, allProblems).duplicates,
    [draftPayload, allProblems],
  )
  const piiFindings = useMemo(() => containsPersonalData(`${title} ${description}`), [title, description])
  const locationCheck = useMemo(() => stripPreciseLocation(location), [location])

  const rulesByStep: Record<number, Record<string, Rule[]>> = {
    0: {
      title: [required('Title'), minLen(10, 'Title'), maxLen(140, 'Title')],
      description: [required('Description'), minLen(40, 'Description'), maxLen(2000, 'Description')],
    },
    1: {
      location: [required('Location'), minLen(3, 'Location')],
      peopleAffected: [required('People affected'), range(1, 10_000_000, 'People affected')],
      contact: [required('Contact'), (v) => (/@/.test(String(v)) ? emailRule()(v) : phone()(v))],
    },
    3: { consent: [(v) => (v === true ? null : 'Please confirm the consent statement')] },
  }

  const runStepValidation = (index: number) => {
    const values: Record<string, unknown> = { title, description, location, peopleAffected: Number(people), contact, consent }
    const next = validateFields(values, rulesByStep[index] ?? {})
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const nextStep = () => {
    if (!runStepValidation(step)) return
    setStep((s) => s + 1)
  }

  // The button stays enabled so tapping it surfaces specific field errors
  // instead of leaving the user stuck with a silent disabled control.
  const canNext = [true, true, true, consent][step]

  const submit = async () => {
    setSubmitError(null)
    if (!currentUser) { navigate('/login'); return }
    if (!runStepValidation(0) || !runStepValidation(1) || !runStepValidation(3)) {
      setStep(0)
      useStore.getState().setToast('Please fix the highlighted fields before submitting', 'error')
      return
    }
    if (duplicatesPreview.length > 0 && !duplicateAck) {
      setSubmitError('Please confirm this is a different problem from the similar reports listed above.')
      return
    }
    const cleanTitle = sanitizeText(title, 140)
    const duplicateTitle = useStore.getState().problems.find((p) =>
      p.reporterId === currentUser.id && p.title.trim().toLowerCase() === cleanTitle.toLowerCase())
    if (duplicateTitle) {
      setSubmitError(`You already reported this issue (${duplicateTitle.trackingId ?? duplicateTitle.id}). Open it instead of submitting again.`)
      return
    }
    if (domain === 'health' && piiFindings.length > 0) {
      setSubmitError(`Remove personal data before submitting: ${piiFindings.join(', ')}.`)
      return
    }
    const limit = clientRateLimit('problem_submit')
    if (!limit.allowed) {
      setSubmitError(`Too many submissions from this device. Please try again in ${formatWait(limit.retryAfterMs)}.`)
      return
    }

    const created = await submitGuard.run(async () => {
      const p = addProblem({
        title: sanitizeText(title, 140),
        description: sanitizeMultiline(description, 4000),
        domain, category,
        // store only the coarse location; coordinates never leave this function
        location: locationCheck.text || location || 'India',
        urgency, peopleAffected: parseInt(people) || 0,
        existingAttempts: sanitizeMultiline(attempts, 2000),
        contact: sanitizeText(contact, 160),
      })
      useStore.getState().clearDraft()
      clearDraftLocal(draftUserId, 'report-problem')
      setNewId(p.id)
      setPhase(transitionReportPhase(phase, 'SUBMIT'))
      return p
    })
    if (!created) return

    // Files upload to private storage only after the problem exists, with real progress.
    if (attachments.length) {
      void uploadAttachments(attachments, created.id, (id, patch) =>
        setAttachments((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a))))
    }
  }

  const submitOnce = useThrottledCallback(() => { void submit() }, 1500)

  useEffect(() => {
    if (phase !== 'analyzing') return
    if (stepIdx < ANALYZE_KEYS.length) {
      const t = setTimeout(() => setStepIdx((i) => i + 1), 750)
      return () => clearTimeout(t)
    }
    const p = useStore.getState().problems.find((x) => x.id === newId)
    if (p) {
      useStore.getState().analyzeProblem(p.id)
      setAnalysis(runAiAnalysis({
        title, description, domain, category, location: location || 'India', urgency,
        peopleAffected: parseInt(people) || 0, existingAttempts: attempts, contact,
      }))
    }
    const t = setTimeout(() => setPhase(transitionReportPhase('analyzing', 'ANALYSIS_DONE')), 600)
    return () => clearTimeout(t)
  }, [phase, stepIdx, newId, title, description, domain, category, location, urgency, people, attempts, contact])

  /* ── analyzing overlay ── */
  if (phase === 'analyzing') {
    return (
      <div className="container-p flex min-h-[70vh] max-w-2xl flex-col items-center justify-center py-16 text-center">
        <div className="grid h-20 w-20 animate-pulse place-items-center rounded-3xl bg-pine-800 text-paper shadow-pop">
          <BrainCircuit size={36} />
        </div>
        <h1 className="mt-6 font-display text-3xl font-extrabold tracking-tight text-pine-900">{t('report.analyzing')}</h1>
        <p className="mt-1 text-sm text-pine-900/55">{t('report.aiWorking')}</p>
        <div className="mt-8 w-full max-w-md space-y-2 text-left">
          {ANALYZE_KEYS.map((s, i) => (
            <div key={s} className={cx('flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm font-semibold transition-all',
              i < stepIdx ? 'border-pine-700/20 bg-pine-100 text-pine-800' : i === stepIdx ? 'border-pine-900/15 bg-paper text-ink' : 'border-pine-900/5 bg-pine-900/[0.03] text-pine-900/30')}>
              {i < stepIdx ? <CheckCircle2 size={16} className="text-pine-700" /> : <span className="h-4 w-4 rounded-full border-2 border-current" />}
              {t(s)}
            </div>
          ))}
        </div>
      </div>
    )
  }

  /* ── result ── */
  if (phase === 'done' && analysis) {
    return (
      <div className="container-p max-w-3xl py-10">
        <div className="text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-pine-800 text-paper"><CheckCircle2 size={28} /></div>
          <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-pine-900">{t('report.done')}</h1>
          <p className="mt-1 text-sm text-pine-900/55">Admins and matched students have been notified. Here's what the AI understood.</p>
        </div>
        <div className="card mt-8 p-6">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-pine-700">
            <BrainCircuit size={14} /> AI Challenge Intelligence
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div><div className="text-[11px] font-bold uppercase text-pine-900/40">Domain</div><div className="mt-0.5 font-extrabold text-pine-900">{analysis.domainLabel}</div></div>
            <div><div className="text-[11px] font-bold uppercase text-pine-900/40">Category</div><div className="mt-0.5 font-extrabold text-pine-900">{analysis.category}</div></div>
            <div><div className="text-[11px] font-bold uppercase text-pine-900/40">Priority</div><div className="mt-0.5 font-extrabold text-rose-700">{analysis.priority}</div></div>
          </div>
          <div className="mt-4"><div className="text-[11px] font-bold uppercase text-pine-900/40">Required skills identified</div><div className="mt-1.5 text-sm font-semibold text-pine-900/75">{analysis.requiredSkills.join(' · ')}</div></div>
          <Quote className="mt-4">
            {analysis.recommendation} <b className="font-semibold">AI recommends; humans validate.</b>
          </Quote>
        </div>
        {submittedProblem?.trackingId && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-pine-700/20 bg-pine-100/70 px-4 py-3">
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-pine-900/45">Your tracking ID</div>
              <div className="font-mono text-lg font-extrabold tracking-wider text-pine-900">{submittedProblem.trackingId}</div>
            </div>
            <button
              className="btn-secondary px-3 py-1.5 text-xs"
              onClick={() => {
                navigator.clipboard?.writeText(submittedProblem.trackingId ?? '')
                  .then(() => { setCopiedTracking(true); setTimeout(() => setCopiedTracking(false), 1600) })
                  .catch(() => useStore.getState().setToast('Copy failed — select the ID manually', 'error'))
              }}
            >
              <Copy size={12} /> {copiedTracking ? 'Copied' : 'Copy ID'}
            </button>
          </div>
        )}

        {attachments.length > 0 && (
          <div className="card mt-4 p-4">
            <div className="text-[10px] font-extrabold uppercase tracking-widest text-pine-900/45">Attachments</div>
            <ul className="mt-2 space-y-2">
              {attachments.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="min-w-0 truncate font-semibold text-pine-900/75">{a.name}</span>
                  <span className={cx('chip shrink-0',
                    a.status === 'uploaded' ? 'bg-pine-100 text-pine-800'
                      : a.status === 'failed' ? 'bg-rose-100 text-rose-700'
                        : a.status === 'uploading' ? 'bg-peach-100 text-pine-900'
                          : 'bg-pine-900/5 text-pine-900/60')}>
                    {a.status === 'uploaded' ? 'Stored privately'
                      : a.status === 'uploading' ? `Uploading ${a.progress}%`
                        : a.status === 'failed' ? 'Failed — retry from your draft'
                          : 'Kept on this device'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to={`/submission-success/${newId}`} className="btn-primary px-5 py-3">View submission & tracking ID</Link>
          <Link to={`/problem/${newId}`} className="btn-secondary px-5 py-3">View full analysis & matches</Link>
          <Link to={currentUser?.role === 'student' ? '/student' : '/community'} className="btn-secondary px-5 py-3">Go to my dashboard</Link>
        </div>
      </div>
    )
  }

  /* ── wizard ── */
  return (
    <div className="container-p max-w-3xl py-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="chip border border-pine-700/20 bg-pine-100 px-3 py-1.5 text-pine-800"><ShieldCheck size={14} aria-hidden /> {t('report.badge')}</span>
        <div className="flex items-center gap-2 text-[11px] font-semibold text-pine-900/45">
          {savedAt ? (
            <span className="flex items-center gap-1 text-pine-700" aria-live="polite">
              <Save size={12} /> Draft saved {new Date(savedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          ) : (
            <span className="flex items-center gap-1"><Save size={12} /> Autosaves as you type</span>
          )}
          <button className="flex items-center gap-1 rounded-full px-2 py-1 text-rose-700 hover:bg-rose-50" onClick={discardDraft}>
            <Trash2 size={11} /> Discard
          </button>
        </div>
      </div>
      <h1 className="mt-4 font-display text-2xl font-extrabold leading-tight tracking-tight text-pine-900 sm:text-3xl">{t('report.title')}</h1>

      {restorable && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-pine-700/20 bg-pine-100/70 px-4 py-3 text-sm text-pine-900">
          <RotateCcw size={15} className="shrink-0" />
          <span className="min-w-0 flex-1">You have an unfinished draft{restorable.title ? `: “${restorable.title.slice(0, 60)}”` : ''}.</span>
          <button className="btn-secondary px-3 py-1.5 text-xs" onClick={restoreDraft}>Restore draft</button>
          <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setRestorable(null)}>Ignore</button>
        </div>
      )}
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-pine-900/60">
        {t('report.sub')}
      </p>
      <p className="mt-3 flex items-center gap-2 text-sm text-pine-900/60">
        <span className="h-2 w-2 rounded-full bg-pine-500" /> {mentorCount} {t('report.mentorsReview')}
      </p>

      {/* demo presets */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-extrabold uppercase tracking-widest text-pine-900/40">{t('report.presets')}</span>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            onClick={() => applyPreset(p)}
            className={cx('chip px-3 py-2 text-[12px] font-bold transition hover:-translate-y-0.5',
              p.tone === 'pine' && 'bg-pine-800 text-paper',
              p.tone === 'peach' && 'bg-peach-100 text-pine-900',
              p.tone === 'peri' && 'bg-periwinkle text-navy')}
          >
            {p.icon} {p.label}
          </button>
        ))}
      </div>

      {/* wizard card */}
      <div className="card mt-6 p-6 sm:p-7">
        {/* step header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-pine-900 text-[13px] font-extrabold text-paper">{step + 1}</span>
            <h2 className="font-display text-xl font-extrabold text-pine-900">{t(STEP_KEYS[step])}</h2>
          </div>
          <span className="text-[12px] font-semibold text-pine-900/45">{t('report.step')} {step + 1} {t('report.of')} {STEP_KEYS.length}</span>
        </div>

        <div className="mt-6">
          {step === 0 && (
            <>
              <div className="flex items-center justify-between gap-2">
                <label className="label mb-0" htmlFor="pdesc">{t('report.describe')}</label>
                <span className="chip bg-pine-100 text-pine-800">{t('report.plainOk')}</span>
              </div>
              <textarea
                id="pdesc" className={cx('input mt-2 min-h-32 text-[15px]', errors.description && 'border-rose-400 focus:ring-rose-300')}
                value={description} onChange={(e) => { setDescription(e.target.value); if (errors.description) setErrors((x) => ({ ...x, description: '' })) }}
                aria-invalid={!!errors.description} aria-describedby={errors.description ? 'pdesc-error' : undefined}
                placeholder="e.g., During the monsoon, our drip irrigation nozzles get blocked with red soil within 2 days, and manual cleaning takes 4 hours every morning…"
              />
              <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                {errors.description ? <span id="pdesc-error" className="font-semibold text-rose-700">{errors.description}</span> : <span className="text-pine-900/35">Be specific: what happens, how often, and who is affected.</span>}
                <span className={cx('tabular-nums', description.length > 2000 ? 'text-rose-700' : 'text-pine-900/35')}>{description.length}/2000</span>
              </div>
              <VoiceInput
                onTranscript={(text) => {
                  setDescription((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text).slice(0, 4000))
                  if (errors.description) setErrors((x) => ({ ...x, description: '' }))
                }}
                onUseTitle={(suggested) => setTitle((prev) => (prev.trim() ? prev : suggested.slice(0, 140)))}
              />
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-periwinkle/40 p-3 text-[11px] leading-relaxed text-navy">
                <ShieldAlert size={14} className="mt-0.5 shrink-0" />
                <span>
                  Do not include names, phone numbers, patient details or Aadhaar numbers. Describe the problem, not the person.
                  {piiFindings.length > 0 && <b className="mt-1 block text-rose-700">Looks like this contains {piiFindings.join(', ')} — please remove it.</b>}
                </span>
              </div>
              <div className="mt-4">
                <label className="label" htmlFor="ptitle">{t('report.titleField')}</label>
                <input id="ptitle" className={cx('input', errors.title && 'border-rose-400 focus:ring-rose-300')} value={title}
                  onChange={(e) => { setTitle(e.target.value); if (errors.title) setErrors((x) => ({ ...x, title: '' })) }}
                  aria-invalid={!!errors.title} aria-describedby={errors.title ? 'ptitle-error' : undefined}
                  placeholder="e.g., Drip nozzles clog every 2 days in monsoon" />
                {errors.title && <p id="ptitle-error" className="mt-1 text-[11px] font-semibold text-rose-700">{errors.title}</p>}
              </div>
            </>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <span className="label">Domain</span>
                  <div className="grid grid-cols-2 gap-2">
                    {([['agri', '🌾', t('dom.agri')], ['health', '🏥', t('dom.health')]] as [DomainId, string, string][]).map(([d, ic, l]) => (
                      <button type="button" key={d} onClick={() => setDomain(d)}
                        className={cx('rounded-2xl border px-3 py-2.5 text-sm font-bold transition',
                          domain === d ? 'border-pine-700 bg-pine-100 text-pine-900 ring-1 ring-pine-700' : 'border-pine-900/15 text-pine-900/60 hover:border-pine-500')}>
                        {ic} {l}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="label" htmlFor="ploc">{t('report.location')}</label>
                  <input id="ploc" className={cx('input', errors.location && 'border-rose-400 focus:ring-rose-300')} value={location}
                    onChange={(e) => { setLocation(e.target.value); if (errors.location) setErrors((x) => ({ ...x, location: '' })) }}
                    aria-invalid={!!errors.location} aria-describedby="ploc-help" list="district-options"
                    placeholder="e.g., Bundu, Ranchi Rural" autoComplete="off" />
                  <datalist id="district-options">
                    {['Bundu, Ranchi Rural', 'Angara, Ranchi Rural', 'Ranchi, Jharkhand', 'Dumka, Jharkhand', 'Dhanbad, Jharkhand', 'Bokaro, Jharkhand', 'Hazaribagh, Jharkhand', 'Jamshedpur, Jharkhand'].map((d) => <option key={d} value={d} />)}
                  </datalist>
                  <p id="ploc-help" className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-pine-900/55">
                    <MapPin size={11} className="shrink-0" /> Village or district only — never your exact address.
                    {location.trim().length > 3 && (
                      <a className="font-bold text-pine-700 hover:underline"
                        href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(`${location}, India`)}`}
                        target="_blank" rel="noopener noreferrer">Check the area on a map ↗</a>
                    )}
                  </p>
                  {errors.location && <p id="ploc-error" className="mt-1 text-[11px] font-semibold text-rose-700">{errors.location}</p>}
                  {locationCheck.removed && (
                    <p className="mt-1 text-[11px] font-semibold text-rose-700" role="status">
                      Precise details (coordinates, house/plot number or PIN) will be removed before saving.
                    </p>
                  )}
                </div>
              </div>
              <div>
                <label className="label" htmlFor="pcat">Category</label>
                <select id="pcat" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES[domain].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <p className="mt-1 text-[11px] text-pine-900/45">AI suggests a category too — an admin or expert confirms it.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <span className="label">{t('report.urgency')}</span>
                  <div className="flex gap-2">
                    {URGENCIES.map((u) => (
                      <button type="button" key={u.v} onClick={() => setUrgency(u.v)}
                        className={cx('chip flex-1 justify-center border px-2 py-2', urgency === u.v ? 'border-pine-800 bg-pine-800 text-paper' : 'border-pine-900/15 bg-paper text-pine-900/60')}>
                        {t(`u.${u.v}`)}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="label" htmlFor="ppl">{t('report.people')}</label>
                  <input id="ppl" className={cx('input', errors.peopleAffected && 'border-rose-400 focus:ring-rose-300')} type="number" min={1} value={people}
                    onChange={(e) => { setPeople(e.target.value); if (errors.peopleAffected) setErrors((x) => ({ ...x, peopleAffected: '' })) }}
                    aria-invalid={!!errors.peopleAffected} aria-describedby={errors.peopleAffected ? 'ppl-error' : undefined} />
                  {errors.peopleAffected && <p id="ppl-error" className="mt-1 text-[11px] font-semibold text-rose-700">{errors.peopleAffected}</p>}
                </div>
              </div>
              <div>
                <label className="label" htmlFor="pcontact">{t('report.contact')}</label>
                <input id="pcontact" className={cx('input', errors.contact && 'border-rose-400 focus:ring-rose-300')} value={contact}
                  onChange={(e) => { setContact(e.target.value); if (errors.contact) setErrors((x) => ({ ...x, contact: '' })) }}
                  aria-invalid={!!errors.contact} aria-describedby={errors.contact ? 'pcontact-error' : undefined} placeholder="Phone or email" />
                {errors.contact && <p id="pcontact-error" className="mt-1 text-[11px] font-semibold text-rose-700">{errors.contact}</p>}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <AttachmentField items={attachments} onChange={setAttachments}
                onError={(msg) => useStore.getState().setToast(msg, 'error')} />
              <p className="text-[11px] leading-relaxed text-pine-900/50">
                Files stay in this browser until you submit, then upload to private storage and are visible only to you,
                admins and the team assigned to this problem. Drafts do not store files — re-attach after restoring.
              </p>
              <div>
                <label className="label" htmlFor="patt">{t('report.tried')}</label>
                <textarea id="patt" className="input min-h-20" value={attempts} onChange={(e) => setAttempts(e.target.value)}
                  placeholder="Phone calls, local repairs, apps, committees — anything you attempted before this." />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-pine-900/[0.04] p-4">
                <div className="text-[11px] font-extrabold uppercase tracking-widest text-pine-900/40">{t('report.review')}</div>
                <div className="mt-2 text-sm font-extrabold text-pine-900">{title || '(no title yet)'}</div>
                <p className="mt-1 line-clamp-3 text-[13px] text-pine-900/60">{description}</p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-pine-900/50">
                  <span className="chip bg-paper text-pine-800">{domain === 'agri' ? '🌾 Agriculture' : '🏥 Healthcare'}</span>
                  <span className="chip bg-paper text-pine-800">{category}</span>
                  <span className="chip bg-paper text-pine-800">📍 {location || '—'}</span>
                  <span className="chip bg-paper text-pine-800">🔥 {urgency}</span>
                  <span className="chip bg-paper text-pine-800">👥 {people} affected</span>
                  {attachments.length > 0 && <span className="chip bg-paper text-pine-800">📎 {attachments.length} file(s)</span>}
                </div>
              </div>

              {duplicatesPreview.length > 0 && (
                <div className="rounded-2xl border border-peach-300 bg-peach-50 p-4">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-pine-900">
                    <ShieldAlert size={14} /> Possible duplicate
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-pine-900/70">
                    These existing challenges look similar. If one is the same issue, add your context there instead of creating a duplicate.
                  </p>
                  <ul className="mt-2 space-y-2.5">
                    {duplicatesPreview.map((d) => (
                      <li key={d.id}>
                        <Link to={`/problem/${d.id}`} className="text-[12px] font-bold text-pine-800 hover:underline">
                          {d.title.slice(0, 90)} <span className="font-normal text-pine-900/50">· {Math.round(d.similarity)}% similar</span>
                        </Link>
                        <div className="mt-0.5 flex flex-wrap gap-1 text-[10px] text-pine-900/55">
                          {d.trackingId && <span className="chip bg-paper/70 text-pine-800">{d.trackingId}</span>}
                          {d.location && <span className="chip bg-paper/70 text-pine-800">📍 {d.location}</span>}
                          {(d.reasons ?? []).map((r) => <span key={r} className="chip bg-paper/70 text-pine-900/65">{r}</span>)}
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[10px] font-semibold text-pine-900/50">
                    Similarity is a suggestion, not a decision — you can still submit with the confirmation below.
                  </p>
                  <label className="mt-3 flex cursor-pointer items-start gap-2 text-[12px] font-semibold text-pine-900/80">
                    <input type="checkbox" className="mt-0.5" checked={duplicateAck} onChange={(e) => { setDuplicateAck(e.target.checked); setSubmitError(null) }} />
                    This is a distinct problem — my report adds new information.
                  </label>
                </div>
              )}
              <label className={cx('flex cursor-pointer items-start gap-3 rounded-2xl border bg-paper p-4', errors.consent ? 'border-rose-400' : 'border-pine-900/15')}>
                <input type="checkbox" className="mt-0.5" checked={consent}
                  onChange={(e) => { setConsent(e.target.checked); if (errors.consent) setErrors((x) => ({ ...x, consent: '' })) }} />
                <span className="text-xs leading-relaxed text-pine-900/60">{t('report.consent')}</span>
              </label>
              {errors.consent && <p className="text-[11px] font-semibold text-rose-700">{errors.consent}</p>}
              {domain === 'health' && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-periwinkle bg-royal-50 p-4 text-[13px] text-navy">
                  <Info size={16} className="mt-0.5 shrink-0" />
                  <span><b>Healthcare privacy:</b> describe workflows, equipment and systems only — never patient names, IDs or photos.</span>
                </div>
              )}
            </div>
          )}
        </div>

        {submitError && <Alert tone="error" className="mt-4">{submitError}</Alert>}

        {/* footer */}
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-pine-900/10 pt-5">
          <button className="btn-ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            <ArrowLeft size={15} aria-hidden /> {t('report.back')}
          </button>
          <div className="hidden items-center gap-1.5 sm:flex" aria-hidden>
            {STEP_KEYS.map((_, i) => (
              <span key={i} className={cx('h-2 rounded-full transition-all', i === step ? 'w-6 bg-pine-800' : 'w-2 bg-pine-900/15')} />
            ))}
          </div>
          {step < STEP_KEYS.length - 1 ? (
            <button className="btn-primary" disabled={!canNext} onClick={nextStep}>{t('report.next')} <ArrowRight size={15} aria-hidden /></button>
          ) : (
            <button className="btn-primary" disabled={!consent || !title || !description || submitGuard.pending} onClick={submitOnce}>
              {submitGuard.pending ? 'Submitting…' : t('report.submit')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

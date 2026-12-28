import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, Save } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useStore } from '@/data/store'
import { DEMO_MODE } from '@/lib/flags'
import { profileQueryKey } from '@/lib/queryClient'
import { submitRoleRequest } from '@/services/roleRequests'
import { cx } from '@/ui/common'
import { useAutosave, readDraft } from '@/lib/hooks'
import { minLen, required, validateFields } from '@/lib/validation'
import type { Rule } from '@/lib/validation'
import type { DomainId } from '@/data/types'

const SKILL_OPTIONS = [
  'Python', 'Machine Learning', 'Image Classification', 'Data Analysis', 'Flutter', 'React',
  'Offline-first Apps', 'APIs', 'Embedded Systems', 'Sensor Integration', 'CAD', '3D Printing',
  'Statistics', 'Survey Design', 'Figma', 'User Research', 'Field Data Collection',
  'Crop Disease Knowledge', 'Plant Tissue Culture', 'Medical Device Basics', 'Sensor Calibration',
  'Cost Modeling', 'Project Coordination',
]
const INTEREST_OPTIONS = [
  'Precision Agriculture', 'Plant Health', 'AI for Social Good', 'Computer Vision', 'Rural UX',
  'Inclusive Design', 'Public Health Analytics', 'Agri IoT', 'Medical Devices', 'Farm Machinery',
  'Post-harvest Tech', 'Diagnostics', 'Evidence & Evaluation', 'Appropriate Tech',
]
const AVAILABILITY = ['4–8 hrs/week', '10 hrs/week', '12 hrs/week', '15 hrs/week', '20 hrs/week', 'Flexible']
const EXPERTISE_OPTIONS = [
  'Plant Pathology', 'Crop Disease Diagnostics', 'AI/ML', 'Computer Vision', 'Precision Agriculture',
  'Public Health', 'Primary Healthcare Systems', 'Epidemiology', 'Medical Equipment', 'Biomedical Engineering',
  'Post-harvest Technology', 'Cold Chain', 'Health Data & Privacy', 'Soil Science', 'Entomology',
]
const COMMUNITY_TYPES = ['Farmer', 'Farmer Group / FPO', 'Village Committee', 'PHC / Health Institution', 'Community Health Centre', 'Citizen Volunteer']

function PillPicker({ options, selected, onToggle, max }: { options: string[]; selected: string[]; onToggle: (v: string) => void; max?: number }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = selected.includes(o)
        const disabled = !on && max !== undefined && selected.length >= max
        return (
          <button
            type="button" key={o} disabled={disabled}
            onClick={() => onToggle(o)}
            className={cx('chip border transition',
              on ? 'border-pine-700 bg-pine-800 text-white' : 'border-pine-900/10 bg-paper text-pine-900/70 hover:border-pine-400',
              disabled && 'opacity-40')}
          >
            {on && <Check size={11} />}{o}
          </button>
        )
      })}
    </div>
  )
}

export default function Onboarding() {
  const currentUser = useStore((s) => s.currentUser)
  const completeOnboarding = useStore((s) => s.completeOnboarding)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const role = currentUser?.role ?? 'citizen'

  const [step, setStep] = useState(0)
  const [form, setForm] = useState(() => ({
    institution: currentUser?.institution ?? '',
    branch: currentUser?.branch ?? '',
    year: currentUser?.year ?? '',
    location: currentUser?.location ?? '',
    skills: currentUser?.skills ?? [],
    interests: currentUser?.interests ?? [],
    domains: (currentUser?.domains ?? ['agri']) as DomainId[],
    projects: (currentUser?.projects ?? []).join('\n'),
    availability: currentUser?.availability ?? '10 hrs/week',
    projectType: currentUser?.projectType ?? '',
    expertise: currentUser?.expertise ?? [],
    experience: currentUser?.experience ?? '',
    userType: currentUser?.userType ?? '',
    registration: (currentUser as { registration?: string } | null)?.registration ?? '',
    consent: false,
  }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pendingExpert, setPendingExpert] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const draftUserId = currentUser?.id ?? 'anon'

  // Restore a half-finished onboarding from a previous visit.
  useEffect(() => {
    const saved = readDraft<typeof form>(draftUserId, 'onboarding')
    if (saved?.value) setForm((f) => ({ ...saved.value, consent: false, registration: saved.value.registration ?? f.registration }))
    // Only on mount for this user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftUserId])
  const { savedAt } = useAutosave(draftUserId, 'onboarding', form)

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [k]: v }))
    if (errors[k as string]) setErrors((x) => ({ ...x, [k as string]: '' }))
  }
  const toggle = (k: 'skills' | 'interests' | 'expertise' | 'domains', v: any) =>
    setForm((f) => ({ ...f, [k]: f[k].includes(v) ? (f[k] as any[]).filter((x) => x !== v) : [...(f[k] as any[]), v] }))

  const rulesForStep = useMemo<Record<number, Record<string, Rule[]>>>(() => {
    const rules: Record<number, Record<string, Rule[]>> = {}
    if (role === 'student') {
      rules[0] = { institution: [required('Institution'), minLen(3, 'Institution')], branch: [required('Branch')], year: [required('Year')] }
      rules[1] = { skills: [(v) => (Array.isArray(v) && v.length >= 2 ? null : 'Pick at least 2 skills')] }
      rules[2] = { domains: [(v) => (Array.isArray(v) && v.length > 0 ? null : 'Pick at least one domain')] }
    } else if (role === 'faculty' || role === 'industry') {
      rules[0] = { institution: [required('Institution')], experience: [required('Experience')] }
      rules[1] = { expertise: [(v) => (Array.isArray(v) && v.length >= 1 ? null : 'Pick at least one expertise area')] }
    } else {
      rules[0] = { userType: [required('User type')], location: [required('Location')] }
      rules[1] = { domains: [(v) => (Array.isArray(v) && v.length > 0 ? null : 'Pick at least one domain')] }
    }
    return rules
  }, [role])

  const validateStep = (index: number) => {
    const values: Record<string, unknown> = { ...form, domains: form.domains, skills: form.skills, expertise: form.expertise }
    const next = validateFields(values, rulesForStep[index] ?? {})
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const advance = () => {
    if (!validateStep(step)) return
    setStep((s) => s + 1)
  }

  const finish = async () => {
    for (let i = 0; i < steps.length; i += 1) {
      if (!validateStep(i)) { setStep(i); return }
    }
    if (!form.consent) { setErrors({ consent: 'Please accept the consent statement to continue' }); return }
    if (role === 'faculty' || role === 'industry') {
      /* Expert access is requested, never self-granted. The role stays unchanged
         until an administrator approves the request. */
      if (!DEMO_MODE && currentUser) {
        setSubmitting(true)
        const { error } = await submitRoleRequest({
          userId: currentUser.id,
          requestedRole: role,
          evidenceUrl: form.registration || undefined,
          note: form.experience || undefined,
        })
        setSubmitting(false)
        if (error) {
          useStore.getState().setToast(error, 'error')
          return
        }
        /* Refresh the cached profile so the request state is not stale on the next visit. */
        void queryClient.invalidateQueries({ queryKey: profileQueryKey(currentUser.id), exact: true })
      }
      completeOnboarding({ institution: form.institution, location: form.location })
      setPendingExpert(true)
      return
    }
    const patch: any = { institution: form.institution, location: form.location }
    if (role === 'student') {
      Object.assign(patch, {
        branch: form.branch, year: form.year, skills: form.skills, interests: form.interests,
        domains: form.domains, projects: form.projects.split('\n').map((s) => s.trim()).filter(Boolean),
        availability: form.availability, projectType: form.projectType,
        title: `${form.branch || 'Student'}${form.year ? ` · ${form.year}` : ''}`,
      })
    } else {
      Object.assign(patch, { userType: form.userType, domains: form.domains })
    }
    completeOnboarding(patch)
    navigate(role === 'student' ? '/student' : role === 'admin' ? '/admin' : '/community')
  }

  const steps = role === 'student'
    ? ['Academic profile', 'Skills & interests', 'Domains & availability']
    : role === 'faculty' || role === 'industry'
      ? ['Institution', 'Expertise & domains']
      : ['About you', 'Domain']

  const isStudent = role === 'student'
  const isExpert = role === 'faculty' || role === 'industry'

  const Err = ({ k }: { k: string }) => errors[k]
    ? <p className="mt-1 text-[11px] font-semibold text-rose-700">{errors[k]}</p>
    : null

  if (pendingExpert) {
    return (
      <div className="container-p max-w-xl py-16 text-center">
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">Your expert access is pending verification.</h1>
        <p className="mt-2 text-sm text-pine-900/55">An administrator will review your credentials before expert workspaces open.</p>
      </div>
    )
  }

  return (
    <div className="container-p max-w-2xl py-10">
      <div className="mb-6 flex items-center gap-3">
        {(step > 0) && (
          <button className="btn-ghost" onClick={() => setStep((s) => s - 1)}><ArrowLeft size={15} /> Back</button>
        )}
        <div className="flex flex-1 gap-1.5">
          {steps.map((_, i) => (
            <div key={i} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-pine-800' : 'bg-pine-900/10')} />
          ))}
        </div>
        <span className="flex shrink-0 items-center gap-1 text-[10px] font-semibold text-pine-900/40" aria-live="polite">
          <Save size={11} /> {savedAt ? 'Saved' : 'Autosave on'}
        </span>
      </div>
      <h1 className="text-2xl font-extrabold tracking-tight text-ink">
        {steps[step]} <span className="text-sm font-semibold text-pine-900/45">· step {step + 1} of {steps.length}</span>
      </h1>
      <p className="mt-1 text-sm text-pine-900/55">
        {isStudent && 'This powers your AI problem and team recommendations — keep it honest and specific.'}
        {isExpert && 'Used to route review requests and validation to the right domain experts.'}
        {!isStudent && !isExpert && 'Used to route your problems to the right domain and keep you updated.'}
      </p>

      <div className="card mt-6 space-y-5 p-6">
        {step === 0 && isStudent && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Institution</label>
                <input className="input" value={form.institution} onChange={(e) => set('institution', e.target.value)} placeholder="e.g. BIT Mesra, Ranchi" aria-invalid={!!errors.institution} />
                <Err k="institution" />
              </div>
              <div>
                <label className="label">Branch / discipline</label>
                <input className="input" value={form.branch} onChange={(e) => set('branch', e.target.value)} placeholder="e.g. CSE — AI/ML, Agriculture, Biotech…" aria-invalid={!!errors.branch} />
                <Err k="branch" />
              </div>
              <div>
                <label className="label">Year</label>
                <input className="input" value={form.year} onChange={(e) => set('year', e.target.value)} placeholder="e.g. Final Year" aria-invalid={!!errors.year} />
                <Err k="year" />
              </div>
              <div>
                <label className="label">Preferred project type</label>
                <input className="input" value={form.projectType} onChange={(e) => set('projectType', e.target.value)} placeholder="e.g. Applied AI products" />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Previous projects (one per line)</label>
                <textarea className="input min-h-24" value={form.projects} onChange={(e) => set('projects', e.target.value)} placeholder={'Plant disease classifier (coursework)\nHospital queue forecaster'} />
              </div>
              <div>
                <label className="label">Experience</label>
                <textarea className="input min-h-24" value={form.experience} onChange={(e) => set('experience', e.target.value)} placeholder="Internships, field work, clubs…" />
              </div>
            </div>
          </>
        )}

        {step === 0 && isExpert && (
          <>
            <div>
              <label className="label">Institution / Organization</label>
              <input className="input" value={form.institution} onChange={(e) => set('institution', e.target.value)} placeholder="e.g. Birsa Agricultural University (BAU)" aria-invalid={!!errors.institution} />
              <Err k="institution" />
            </div>
            <div>
              <label className="label">Years of experience</label>
              <input className="input" value={form.experience} onChange={(e) => set('experience', e.target.value)} placeholder="e.g. 12 years" aria-invalid={!!errors.experience} />
              <Err k="experience" />
            </div>
            <div>
              <label className="label">Professional registration / credentials <span className="normal-case text-pine-900/35">(optional)</span></label>
              <input className="input" value={form.registration} onChange={(e) => set('registration', e.target.value)} placeholder="e.g. NMC registration, ICAR accreditation" />
              <p className="mt-1 text-[11px] text-pine-900/40">Used to route clinical or agronomy review only to verified experts.</p>
            </div>
          </>
        )}

        {step === 0 && !isStudent && !isExpert && (
          <>
            <div>
              <span className="label">User type</span>
              <div className="flex flex-wrap gap-2">
                {COMMUNITY_TYPES.map((t) => (
                  <button type="button" key={t} onClick={() => set('userType', t)}
                    className={cx('chip border px-3 py-1.5', form.userType === t ? 'border-pine-700 bg-pine-800 text-white' : 'border-pine-900/10 bg-paper text-pine-900/70')}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label">Location (district, state)</label>
              <input className="input" value={form.location} onChange={(e) => set('location', e.target.value)} placeholder="e.g. Ranchi, Jharkhand" />
            </div>
            <p className="rounded-xl bg-pine-900/[0.04] p-3 text-xs leading-relaxed text-pine-900/55">
              🔒 Privacy: submit only non-personal information about problems. Never share patient names, IDs or other
              sensitive data. Healthcare submissions are access-controlled.
            </p>
          </>
        )}

        {step === 1 && (
          isStudent ? (
            <>
              <div>
                <span className="label">Skills {form.skills.length > 0 && <span className="text-pine-700">· {form.skills.length} selected</span>}</span>
                <PillPicker options={SKILL_OPTIONS} selected={form.skills} onToggle={(v) => toggle('skills', v)} max={12} />
                <Err k="skills" />
              </div>
              <div>
                <span className="label">Interests</span>
                <PillPicker options={INTEREST_OPTIONS} selected={form.interests} onToggle={(v) => toggle('interests', v)} max={6} />
              </div>
            </>
          ) : isExpert ? (
            <div>
              <span className="label">Expertise areas</span>
              <PillPicker options={EXPERTISE_OPTIONS} selected={form.expertise} onToggle={(v) => toggle('expertise', v)} max={8} />
              <Err k="expertise" />
            </div>
          ) : (
            <div>
              <span className="label">Which domain do your problems relate to?</span>
              <div className="grid gap-2 sm:grid-cols-2">
                {([['agri', '🌾', 'Agriculture & Genetics'], ['health', '🏥', 'Healthcare & Biotechnology']] as [DomainId, string, string][]).map(([d, ic, label]) => (
                  <button type="button" key={d} onClick={() => toggle('domains', d)}
                    className={cx('rounded-xl border p-4 text-left text-sm font-bold transition',
                      form.domains.includes(d) ? 'border-pine-700 bg-pine-50 text-pine-800' : 'border-pine-900/10 text-pine-900/70')}>
                    <span className="mr-1.5">{ic}</span>{label}
                  </button>
                ))}
              </div>
            </div>
          )
        )}

        {step === 2 && isStudent && (
          <>
            <div>
              <span className="label">Domains you want to work in</span>
              <div className="grid gap-2 sm:grid-cols-2">
                {([['agri', '🌾', 'Agriculture & Genetics'], ['health', '🏥', 'Healthcare & Biotechnology']] as [DomainId, string, string][]).map(([d, ic, label]) => (
                  <button type="button" key={d} onClick={() => toggle('domains', d)}
                    className={cx('rounded-xl border p-4 text-left text-sm font-bold transition',
                      form.domains.includes(d) ? 'border-pine-700 bg-pine-50 text-pine-800' : 'border-pine-900/10 text-pine-900/70')}>
                    <span className="mr-1.5">{ic}</span>{label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="label">Weekly availability</span>
              <div className="flex flex-wrap gap-2">
                {AVAILABILITY.map((a) => (
                  <button type="button" key={a} onClick={() => set('availability', a)}
                    className={cx('chip border px-3 py-1.5', form.availability === a ? 'border-pine-700 bg-pine-800 text-white' : 'border-pine-900/10 bg-paper text-pine-900/70')}>
                    {a}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {step === steps.length - 1 && (
          <>
          <label className={cx('flex cursor-pointer items-start gap-3 rounded-xl border bg-pine-900/[0.04] p-3', errors.consent ? 'border-rose-400' : 'border-pine-900/10')}>
            <input type="checkbox" className="mt-0.5" checked={form.consent} onChange={(e) => set('consent', e.target.checked)} />
            <span className="text-xs leading-relaxed text-pine-900/70">
              I consent to SahayaK storing this profile to provide matching and collaboration features. I understand
              healthcare-related submissions must never contain patient-identifiable information, and that content may
              be moderated for safety.
            </span>
          </label>
          <Err k="consent" />
          </>
        )}
      </div>

      {Object.keys(errors).filter((k) => errors[k]).length > 0 && (
        <p className="mt-3 text-xs font-semibold text-rose-700" role="alert">
          Please fix the highlighted fields: {Object.values(errors).filter(Boolean)[0]}
        </p>
      )}

      <div className="mt-5 flex justify-end">
        {step < steps.length - 1 ? (
          <button className="btn-primary" onClick={advance}>Continue <ArrowRight size={15} /></button>
        ) : (
          <button className="btn-primary px-6" disabled={submitting} onClick={() => { void finish() }}>
            {submitting ? 'Submitting…' : 'Enter SahayaK 🌿'}
          </button>
        )}
      </div>
    </div>
  )
}

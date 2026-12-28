import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  canAdvanceStage, nextProjectStage, transitionAi, transitionNotificationRead, transitionProblem,
  transitionTask, transitionValidation,
} from './machines'
import type {
  AiAnalysis, ApplicationKind, ApplicationStatus, CommunityPostKind, DomainId, EmergencyInfo, EmergencyOffer,
  EmergencyStatus, Escalation, ExpertMatch, ExpertReview, FeasibilityDecision, FeasibilityInput,
  FeasibilityReport, Feedback, KgPost, KgReply, MarketplaceApplication,
  Notification, Problem, ProblemCommunity, Project, Role, SlaConfig, SolutionVerification,
  Task, TaskStatus, User, Lang, VerificationAnswers, VerificationEvidence, VerificationState,
  EmergencyAssignment,
} from './types'
import { districtName } from '@/lib/geo'
import { assessFeasibility } from '@/lib/feasibility'
import {
  POLICY_VERSION, SELF_SIGNUP_ROLES, makeTrackingId, sanitizeMultiline, sanitizeText,
  stripPreciseLocation,
} from '@/lib/security'
import { DEMO_MODE } from '@/lib/flags'
import { withOptimistic } from '@/lib/optimistic'
import { supabase } from '@/lib/supabase'
import {
  CHAT, FEEDBACKS, FILES, KG_POSTS, KG_REPLIES, MENTOR_NOTES, MILESTONES,
  NOTIFICATIONS, PROBLEMS, PROBLEM_COMMUNITIES, PROJECTS, REVIEWS, TASKS, USERS,
} from './seed'

export const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}`
export const nowStamp = () =>
  new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
export const timeNow = () =>
  new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })

type RpcOutcome<T = unknown> = { data: T | null; error: string | null }

/** Call a privileged Supabase RPC. Demo builds stay local and never touch the network. */
async function rpcOutcome<T = unknown>(fn: string, args: Record<string, unknown>): Promise<RpcOutcome<T>> {
  if (DEMO_MODE) return { data: null, error: null }
  try {
    const { data, error } = await supabase.rpc(fn, args)
    return {
      data: (data as T | null) ?? null,
      error: error ? error.message || `Could not complete ${fn}` : null,
    }
  } catch {
    return { data: null, error: 'Could not reach the server. Check your connection and try again.' }
  }
}

/* ───────────────── Problem communities (every problem gets one) ───────────────── */

/** Build a starter community for a problem that doesn't have a hand-crafted one. */
export function starterCommunity(p: Problem): ProblemCommunity {
  const short = p.title.length > 40 ? p.title.slice(0, 40).trim() + '…' : p.title
  const circle = p.domain === 'agri' ? 'Field Circle' : 'Care Circle'
  const id = uid('pc')
  return {
    id,
    problemId: p.id,
    domain: p.domain,
    name: `${short} — ${circle}`,
    purpose: `Community circle for “${p.title}”. Reporters, neighbours, students and domain experts coordinate here: field updates, questions, offers of help and honest results.`,
    memberIds: [p.reporterId],
    coordinatorId: p.reporterId,
    posts: [{
      id: uid('cp'), communityId: id, authorId: p.reporterId, kind: 'Update', likes: 0,
      at: 'Just now',
      text: `Welcome to this circle. I reported “${p.title}” — post updates, questions and offers to help here so everyone working on this stays on the same page.`,
    }],
    events: [],
    resources: [{ id: uid('cr'), title: 'Community ground rules — be specific, be respectful, share results', kind: 'Guide' }],
    createdAt: p.createdAt,
  }
}

/** Guarantee one community per problem — used at init and to heal stale persisted sessions. */
export function ensureAllCommunities(problems: Problem[], existing: ProblemCommunity[]): ProblemCommunity[] {
  const have = new Set(existing.map((c) => c.problemId))
  const missing = problems.filter((p) => !have.has(p.id)).map((p) => starterCommunity(p))
  return missing.length ? [...existing, ...missing] : existing
}

/* ───────────────── AI Challenge Intelligence (deterministic demo engine) ───────────────── */

interface Profile {
  domainLabel: string
  categories: { key: string; category: string; type: string; areas: string[]; skills: string[] }[]
  expertise: string[]
  disciplines: string[]
  notes: string[]
}

const PROFILES: Record<DomainId, Record<string, Profile>> = {
  agri: {
    default: {
      domainLabel: 'Agriculture',
      categories: [
        {
          key: 'crop', category: 'Crop Health', type: 'Disease Detection / Advisory',
          areas: ['Plant Pathology', 'Image Analysis', 'AI/ML', 'Agronomy'],
          skills: ['Image Classification', 'Python', 'Machine Learning', 'Crop Disease Knowledge', 'Data Analysis'],
        },
        {
          key: 'postharvest', category: 'Post-harvest & Supply Chain', type: 'Storage / Logistics Optimization',
          areas: ['Post-harvest Technology', 'Cold Chain Design', 'Thermal Engineering', 'Data Analysis'],
          skills: ['CAD', 'Thermal Calculations', 'Cost Modeling', 'Survey Design', 'Supply Chain Analysis'],
        },
        {
          key: 'equipment', category: 'Farm Machinery & Access', type: 'Booking / Maintenance Platform',
          areas: ['Mechanical Maintenance', 'Operations Research', 'Software Engineering'],
          skills: ['Flutter', 'APIs', 'Scheduling Algorithms', 'Maintenance Planning', 'Field Testing'],
        },
        {
          key: 'pest', category: 'Pest Surveillance', type: 'Monitoring / Early Warning',
          areas: ['Entomology', 'IoT Sensing', 'Data Aggregation'],
          skills: ['Embedded Systems', 'Sensor Integration', 'Data Analysis', 'SMS/Alert Systems'],
        },
      ],
      expertise: ['Agriculture', 'Plant Pathology', 'AI/ML', 'Image Processing', 'Biotechnology'],
      disciplines: ['Agriculture', 'CSE — AI/ML', 'Biotechnology', 'Electronics & IoT', 'Design (UX)'],
      notes: [
        'AI recommends; humans validate — a plant pathology expert must confirm all field diagnoses.',
        'This challenge would benefit from a multidisciplinary team: field data, AI model, hardware and farmer-facing design.',
      ],
    },
  },
  health: {
    default: {
      domainLabel: 'Healthcare',
      categories: [
        {
          key: 'followup', category: 'Primary Healthcare Operations', type: 'Reminders / Tracking (non-clinical)',
          areas: ['Public Health', 'Human-Centered Design', 'Offline-first Software'],
          skills: ['Flutter', 'Offline-first Apps', 'User Research', 'Statistics', 'Privacy-by-design'],
        },
        {
          key: 'equipment', category: 'Medical Equipment Management', type: 'Maintenance Tracking',
          areas: ['Biomedical Engineering', 'Device Calibration', 'Software Engineering'],
          skills: ['Sensor Calibration', 'Medical Device Basics', 'Dashboard Development', 'QR Systems'],
        },
        {
          key: 'referral', category: 'Referral & Coordination', type: 'Workflow / Status Tracking',
          areas: ['Health Systems', 'Process Design', 'Interoperability'],
          skills: ['Process Mapping', 'APIs', 'Flutter', 'Health Systems Knowledge'],
        },
      ],
      expertise: ['Public Health', 'Biomedical Engineering', 'Health Systems', 'Software Engineering'],
      disciplines: ['Biomedical Engineering', 'CSE — Software', 'Data Science & Statistics', 'Design (UX)'],
      notes: [
        'AI does NOT make medical diagnoses. Clinical decisions remain with qualified medical professionals only.',
        'No patient-identifiable data may be stored or shared. Strict access controls apply (RBAC).',
        'This challenge would benefit from a multidisciplinary team: health systems, software, statistics and design.',
      ],
    },
  },
}

export type GrievanceCategory = 'content' | 'privacy' | 'harassment' | 'accessibility' | 'security' | 'other'

export interface Grievance {
  id: string
  userId: string
  category: GrievanceCategory
  message: string
  aboutProblem?: string
  status: 'open' | 'investigating' | 'resolved' | 'rejected'
  resolutionNote?: string
  at: string
}

export interface DeletionRequest {
  id: string
  userId: string
  reason: string
  status: 'pending' | 'completed' | 'cancelled'
  requestedAt: string
  dueBy: string
}

export interface ConsentState {
  essential: true
  analytics: boolean
  version: string
  at: string
}

export interface Referral {
  id: string
  inviterId: string
  email: string
  at: string
  status: 'Invited' | 'Joined'
  credit: number
}

export interface ProblemDraft {
  title: string
  description: string
  domain: DomainId
  category?: string
  location: string
  urgency: Problem['urgency']
  peopleAffected: number
  existingAttempts: string
  contact: string
  imageTags?: string[]
  docs?: string[]
  video?: string
  emergency?: EmergencyInfo
}

function classify(draft: ProblemDraft): Profile['categories'][number] {
  const text = `${draft.title} ${draft.description}`.toLowerCase()
  const p = PROFILES[draft.domain].default
  const score = (words: string[]) => words.reduce((n, w) => n + (text.includes(w) ? 1 : 0), 0)
  if (draft.domain === 'agri') {
    const cats = p.categories
    const s = [
      score(['mildew', 'disease', 'leaf', 'crop health', 'blight', 'rust', 'infection', 'vine']),
      score(['post-harvest', 'storage', 'spoil', 'cold', 'market', 'crate']),
      score(['equipment', 'machine', 'rotavator', 'repair', 'booking', 'tractor', 'sprayer']),
      score(['pest', 'fly', 'trap', 'grub', 'insect', 'borer']),
    ]
    const max = Math.max(...s)
    if (s[1] === max && max > 0) return cats[1]
    if (s[2] === max && max > 0) return cats[2]
    if (s[3] === max && max > 0) return cats[3]
    return cats[0]
  }
  const cats = p.categories
  const s = [
    score(['follow-up', 'followup', 'reminder', 'register', 'visit', 'attendance']),
    score(['nebulizer', 'monitor', 'calibrat', 'device', 'equipment', 'repair']),
    score(['referral', 'coordination', 'slip', 'transfer', 'hospital']),
  ]
  const max = Math.max(...s)
  if (s[1] === max && max > 0) return cats[1]
  if (s[2] === max && max > 0) return cats[2]
  return cats[0]
}

function priorityFor(draft: ProblemDraft): AiAnalysis['priority'] {
  let score = 0
  if (draft.urgency === 'critical') score += 3
  else if (draft.urgency === 'high') score += 2
  else if (draft.urgency === 'medium') score += 1
  if (draft.peopleAffected >= 1000) score += 2
  else if (draft.peopleAffected >= 200) score += 1
  const t = draft.description.toLowerCase()
  if (t.includes('every monsoon') || t.includes('recurring') || t.includes('repeated') || t.includes('every season')) score += 1
  return score >= 4 ? 'Critical Priority' : score >= 2 ? 'High Priority' : 'Medium Priority'
}

function reasonsFor(draft: ProblemDraft, priority: AiAnalysis['priority']): string[] {
  const r: string[] = []
  r.push(`${draft.peopleAffected.toLocaleString('en-IN')} people affected`)
  r.push(draft.peopleAffected >= 300 ? 'Significant potential economic impact' : 'Direct livelihood impact reported')
  if (priority !== 'Medium Priority') r.push('Recurring / seasonal pattern reported')
  r.push(`Reporter urgency: ${draft.urgency}`)
  return r
}

export type DuplicateHit = AiAnalysis['duplicates'][number]

/**
 * Deterministic duplicate scoring across text, category and coarse geography.
 * Returns candidates only — it never blocks or rejects a submission.
 */
export function findDuplicateCandidates(
  input: { title: string; description: string; domain: DomainId; category?: string; location: string },
  pool: Problem[],
  excludeId?: string,
): DuplicateHit[] {
  const tokens = `${input.title} ${input.description}`
    .toLowerCase().split(/\W+/).filter((w) => w.length > 4)
  const uniqueTokens = [...new Set(tokens)].slice(0, 120)
  const cat = (input.category ?? '').trim().toLowerCase()
  const district = districtName(input.location)
  return pool
    .filter((p) => p.id !== excludeId && !p.mergedInto)
    .map((p) => {
      const pt = `${p.title} ${p.description}`.toLowerCase()
      const shared = uniqueTokens.filter((w) => pt.includes(w))
      const pCat = (p.category ?? p.analysis?.category ?? '').trim().toLowerCase()
      const pDistrict = districtName(p.location)
      // Geography and domain alone are weak signals: real text or category
      // overlap is needed before a pair is worth an admin's review.
      let sim = 20 + shared.length * 5.5
      if (p.domain === input.domain) sim += 6
      if (cat && pCat && cat === pCat) sim += 16
      if (district && pDistrict && district === pDistrict) sim += 14
      sim = Math.min(96, Math.round(sim))
      const reasons: string[] = []
      if (shared.length) reasons.push(`Shared terms: ${shared.slice(0, 3).join(', ')}`)
      if (cat && pCat && cat === pCat) reasons.push(`Same category (${p.category ?? p.analysis?.category})`)
      if (district && pDistrict && district === pDistrict) reasons.push(`Same district (${district})`)
      if (p.domain === input.domain) reasons.push(`Same domain (${p.domain === 'agri' ? 'Agriculture' : 'Healthcare'})`)
      return {
        id: p.id, title: p.title, similarity: sim, status: p.status,
        reasons, location: p.location, trackingId: p.trackingId,
      }
    })
    .filter((d) => d.similarity >= 45)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 3)
}

export function runAiAnalysis(draft: ProblemDraft, pool: Problem[] = PROBLEMS): AiAnalysis {
  const prof = PROFILES[draft.domain].default
  const cat = classify(draft)
  const priority = priorityFor(draft)
  return {
    domainLabel: prof.domainLabel,
    category: cat.category,
    problemType: cat.type,
    priority,
    priorityReasons: reasonsFor(draft, priority),
    duplicates: findDuplicateCandidates({ ...draft, category: draft.category ?? cat.category }, pool),
    knowledgeAreas: cat.areas,
    requiredSkills: cat.skills,
    disciplines: prof.disciplines,
    recommendation: 'This challenge would benefit from a multidisciplinary team with complementary skills.',
    summary: `AI classifies this as a ${cat.category.toLowerCase()} challenge (${cat.type.toLowerCase()}) in ${prof.domainLabel}. Skills and disciplines below are suggestions for admin/expert validation — the problem determines the required skills, not a student's branch.`,
    impactNote: draft.peopleAffected >= 500 ? 'Potential to reach 500+ people if solved' : 'Focused local impact potential',
    suggestTeamSize: 4,
    notes: prof.notes,
    at: new Date().toISOString(),
  }
}

/* ───────────────── Skill→People matching ───────────────── */

export interface MatchResult {
  user: User
  matchPct: number
  skillsMatched: string[]
  reasons: string[]
  roleFit: string
}

export function matchPeople(skills: string[], domain: DomainId, team: string[] = []): MatchResult[] {
  const needed = skills.map((s) => s.toLowerCase())
  return USERS.filter((u) => u.role === 'student' && !team.includes(u.id))
    .map((u) => {
      const owned = (u.skills ?? []).map((s) => s.toLowerCase())
      const skillsMatched = needed.filter((n) => owned.some((o) => o.includes(n) || n.includes(o.split(' ')[0])))
      let pct = 34 + skillsMatched.length * 13 + (u.domains?.includes(domain) ? 8 : 0)
      if ((u.availability ?? '').startsWith('1') || (u.availability ?? '').startsWith('2')) pct += 4
      if (u.projects?.length) pct += 3
      pct = Math.min(96, pct)
      const reasons: string[] = []
      if (skillsMatched.length) reasons.push(`Skills: ${skillsMatched.slice(0, 3).join(', ')}`)
      if (u.domains?.includes(domain)) reasons.push('Active in this domain')
      if (u.projects?.length) reasons.push(`Previous projects (${u.projects.length})`)
      if ((u.availability ?? '').includes('20')) reasons.push('High availability (20 hrs/wk)')
      return {
        user: u,
        matchPct: pct,
        skillsMatched,
        reasons: reasons.length ? reasons : ['Interested in this domain'],
        roleFit: skillsMatched.length > 2 ? 'Core skill owner' : skillsMatched.length ? 'Supporting skill' : 'Adjacent expertise',
      }
    })
    .sort((a, b) => b.matchPct - a.matchPct)
}

export interface ExpertCandidate {
  user: User
  score: number
  reasons: string[]
  roleFit: string
}

const MATCH_ROLES: Role[] = ['student', 'faculty', 'industry']

/**
 * Rank students, faculty/researchers and industry experts for a challenge using
 * required skills, expertise, interests, domain and district. Deterministic and
 * explainable — every candidate carries the reasons behind its score.
 */
export function expertCandidatesFor(p: Problem, users: User[]): ExpertCandidate[] {
  const required = [
    ...(p.analysis?.requiredSkills ?? []),
    ...(p.analysis?.knowledgeAreas ?? []),
    p.category ?? p.analysis?.category ?? '',
  ].map((s) => s.toLowerCase()).filter(Boolean)
  // Challenges that have not been AI-analysed yet still get a real profile:
  // classify() uses the same deterministic engine as the submission flow.
  if (required.length === 0) {
    const cat = classify(p)
    required.push(
      cat.category.toLowerCase(),
      ...cat.skills.map((s) => s.toLowerCase()),
      ...cat.areas.map((s) => s.toLowerCase()),
    )
  }
  const pDistrict = districtName(p.location)

  return users
    .filter((u) => MATCH_ROLES.includes(u.role) && u.id !== p.reporterId)
    .map((u) => {
      const expertise = [...(u.expertise ?? []), ...(u.skills ?? [])].map((s) => s.toLowerCase())
      const interests = (u.interests ?? []).map((s) => s.toLowerCase())
      const expertiseHits = required.filter((n) => expertise.some((e) => e.includes(n) || n.includes(e.split(' ')[0])))
      const interestHits = required.filter((n) => interests.some((e) => e.includes(n) || n.includes(e.split(' ')[0])))
      const sameDistrict = !!pDistrict && districtName(u.location) === pDistrict

      let score = 30 + Math.min(4, expertiseHits.length) * 13 + Math.min(3, interestHits.length) * 5
      if (u.domains?.includes(p.domain)) score += 10
      if (u.verified) score += 3
      if (sameDistrict) score += 5
      score = Math.min(97, score)

      const reasons: string[] = []
      if (expertiseHits.length) {
        reasons.push(`${u.role === 'student' ? 'Skills' : 'Expertise'}: ${expertiseHits.slice(0, 3).join(', ')}`)
      }
      if (interestHits.length) reasons.push(`Interests: ${interestHits.slice(0, 2).join(', ')}`)
      if (u.domains?.includes(p.domain)) reasons.push(`Active in ${p.domain === 'agri' ? 'agriculture' : 'healthcare'}`)
      if (sameDistrict) reasons.push(`Based in ${pDistrict}`)
      if (u.verified) reasons.push('Verified institution')
      if (!reasons.length) reasons.push('Adjacent domain expertise')

      const roleFit = u.role === 'student'
        ? (expertiseHits.length > 1 ? 'Student contributor' : 'Student — learning fit')
        : u.role === 'faculty'
          ? 'Faculty mentor / researcher'
          : 'Industry expert'

      return { user: u, score, reasons, roleFit }
    })
    .filter((c) => c.score >= 55)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
}

/* ───────────────── Community verification ───────────────── */

/** Public accountability state derived from real submissions, never guessed. */
export function verificationStateFor(
  problemId: string,
  verifications: SolutionVerification[],
  implemented: boolean,
): VerificationState | null {
  const rows = verifications.filter((v) => v.problemId === problemId)
  if (rows.some((v) => v.status === 'approved')) return 'Community Verified'
  if (rows.some((v) => v.status === 'pending')) return 'Awaiting Verification'
  if (implemented) return 'Implemented'
  return null
}

/* ───────────────── Escalation deadlines ───────────────── */

export const DEFAULT_SLA: SlaConfig = {
  responseHours: 48,
  criticalDays: 3,
  highDays: 5,
  mediumDays: 7,
  lowDays: 10,
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Parse display dates such as “2 Aug 2026” without timezone surprises. */
export function problemCreatedAt(p: Problem): Date {
  if (p.createdAtISO) {
    const iso = Date.parse(p.createdAtISO)
    if (!Number.isNaN(iso)) return new Date(iso)
  }
  const parsed = Date.parse(p.createdAt)
  if (!Number.isNaN(parsed)) return new Date(parsed)
  return new Date()
}

export function resolutionDaysFor(p: Problem, sla: SlaConfig): number {
  const pr = (p.analysis?.priority ?? '').toLowerCase()
  if (pr.includes('critical') || p.urgency === 'critical') return sla.criticalDays
  if (pr.includes('high') || p.urgency === 'high') return sla.highDays
  if (pr.includes('low') || p.urgency === 'low') return sla.lowDays
  return sla.mediumDays
}

export function deadlinesFor(p: Problem, sla: SlaConfig) {
  const created = problemCreatedAt(p)
  return {
    created,
    responseDue: new Date(created.getTime() + sla.responseHours * 60 * 60 * 1000),
    resolutionDue: new Date(created.getTime() + resolutionDaysFor(p, sla) * DAY_MS),
  }
}

export function matchScoreFor(user: User, p: Problem): number {
  if (user.role !== 'student' || !p.analysis) return 0
  const needed = p.analysis.requiredSkills.map((s) => s.toLowerCase())
  const owned = (user.skills ?? []).map((s) => s.toLowerCase())
  const hits = needed.filter((n) => owned.some((o) => o.includes(n) || n.includes(o.split(' ')[0]))).length
  let pct = 30 + hits * 14
  if (user.domains?.includes(p.domain)) pct += 8
  if ((user.interests ?? []).join(' ').toLowerCase().includes(p.domain === 'agri' ? 'agri' : 'health')) pct += 4
  if (user.projects?.length) pct += 4
  if (['In Progress', 'Matched'].includes(p.status)) pct -= 6
  return Math.max(28, Math.min(97, pct))
}

/* ───────────────── Store ───────────────── */

interface State {
  hydrated: boolean
  currentUser: User | null
  users: User[]
  problems: Problem[]
  projects: Project[]
  tasks: Task[]
  milestones: typeof MILESTONES
  chat: typeof CHAT
  files: typeof FILES
  mentorNotes: typeof MENTOR_NOTES
  reviews: ExpertReview[]
  feedbacks: Feedback[]
  kgPosts: KgPost[]
  kgReplies: KgReply[]
  communities: ProblemCommunity[]
  notifications: Notification[]
  auditLog: { id: string; at: string; actor: string; action: string }[]
  toast: string | null
  toastTone: 'info' | 'success' | 'error'
  lang: Lang
  draft: ProblemDraft | null
  referrals: Referral[]
  recentlyRemoved: { problem: Problem; community?: ProblemCommunity }[]
  consent: ConsentState | null
  grievances: Grievance[]
  deletionRequests: DeletionRequest[]
  /** AI expert-match suggestions, always human-reviewed before users see them. */
  matches: ExpertMatch[]
  verifications: SolutionVerification[]
  escalations: Escalation[]
  sla: SlaConfig
  feasibilityReports: FeasibilityReport[]
  applications: MarketplaceApplication[]
  emergencyOffers: EmergencyOffer[]
  emergencyAssignments: EmergencyAssignment[]

  /** Local seeded login. Demo builds only — production identity comes from Supabase. */
  login: (email: string, name?: string) => User | null
  demoLogin: (role: Role) => void
  /** Set only the session identity from the database profile. Never grants users[] powers. */
  setServerUser: (profile: {
    id: string
    name: string
    role: Role
    verified: boolean
    onboarded: boolean
    email?: string
    location?: string
  }) => void
  logout: () => void
  register: (name: string, role: Role, email: string) => User
  completeOnboarding: (patch: Partial<User>) => void
  updateProfile: (patch: Partial<User>) => void
  setToast: (t: string | null, tone?: 'info' | 'success' | 'error') => void
  setLang: (l: Lang) => void
  saveDraft: (d: ProblemDraft | null) => void
  clearDraft: () => void
  inviteReferral: (email: string) => { ok: boolean; message: string }
  markReferralJoined: (email: string) => void
  setConsent: (analytics: boolean) => void
  submitGrievance: (input: { category: GrievanceCategory; message: string; aboutProblem?: string }) => { ok: boolean; message: string; id?: string }
  setGrievanceStatus: (id: string, status: Grievance['status'], note?: string) => void
  requestDataDeletion: (reason: string) => { ok: boolean; message: string }
  cancelDeletionRequest: (id: string) => void
  generateMatches: (problemId: string) => number
  approveMatch: (matchId: string) => Promise<void>
  rejectMatch: (matchId: string) => Promise<void>
  expressInterest: (matchId: string, note?: string) => Promise<{ ok: boolean; message: string }>
  mergeProblems: (primaryId: string, duplicateId: string, note?: string) => Promise<{ ok: boolean; message: string }>

  submitVerification: (input: {
    projectId: string
    rating: number
    answers: VerificationAnswers
    comment: string
    evidence: VerificationEvidence[]
  }) => { ok: boolean; message: string; id?: string }
  reviewVerification: (id: string, decision: 'approved' | 'rejected', note?: string) => Promise<{ ok: boolean; message: string }>
  refreshEscalations: () => Promise<number>
  acknowledgeEscalation: (id: string) => Promise<void>
  resolveEscalation: (id: string, note?: string) => Promise<void>
  reassignEscalation: (id: string, userId: string, note?: string) => Promise<void>
  setSla: (patch: Partial<SlaConfig>) => void

  saveFeasibility: (projectId: string, input: FeasibilityInput) => { ok: boolean; message: string; id?: string }
  reviewFeasibility: (reportId: string, decision: FeasibilityDecision, note: string) => Promise<{ ok: boolean; message: string }>
  applyToChallenge: (input: {
    problemId: string
    kind: ApplicationKind
    orgName?: string
    message: string
    proposalTitle?: string
    proposalSummary?: string
    budget?: string
    timeline?: string
  }) => { ok: boolean; message: string; id?: string }
  decideApplication: (id: string, status: 'accepted' | 'declined', note?: string) => Promise<{ ok: boolean; message: string }>
  withdrawApplication: (id: string) => void
  updateEmergencyStatus: (problemId: string, status: EmergencyStatus) => Promise<{ ok: boolean; message: string }>
  offerEmergencyHelp: (input: { problemId?: string; kind: EmergencyOffer['kind']; details: string }) => { ok: boolean; message: string }
  assignResponder: (problemId: string, userId: string, role?: string) => Promise<{ ok: boolean; message: string }>
  bulkRouteProblems: (ids: string[], status: Problem['status']) => void
  bulkAnalyzeProblems: (ids: string[]) => void
  removeProblems: (ids: string[]) => void
  undoRemove: () => void

  addProblem: (draft: ProblemDraft) => Problem
  removeProblem: (id: string) => void
  analyzeProblem: (id: string) => void
  routeProblem: (id: string, status: Problem['status']) => void
  saveProblem: (id: string) => void
  assignMentor: (problemId: string, mentorId: string) => void

  createProject: (problemId: string, name: string, memberIds: string[], mentorId?: string) => Project
  joinProject: (projectId: string) => void
  inviteMember: (projectId: string, userId: string) => void
  advanceStage: (projectId: string) => void
  updateTaskStatus: (taskId: string, status: TaskStatus) => void
  addTask: (projectId: string, title: string, assigneeId: string, priority: Task['priority'], deadline: string) => void
  postChat: (projectId: string, text: string) => void
  uploadFile: (projectId: string, name: string, kind: string) => void
  requestValidation: (projectId: string) => void

  submitReview: (projectId: string, status: 'Approved' | 'Changes Requested', comment: string) => void
  submitFeedback: (input: { projectId: string; problemId: string; answers: Feedback['answers']; rating: number; comment: string }) => void
  setSolutionStatus: (projectId: string, s: 'Solved' | 'Partially Solved' | 'Needs Improvement') => Promise<{ ok: boolean; message: string }>
  reopenImprovement: (projectId: string) => void

  addKgPost: (post: Pick<KgPost, 'community' | 'topic' | 'kind' | 'title' | 'excerpt'>) => void
  addKgReply: (postId: string, text: string) => void
  toggleSavePost: (postId: string) => void

  joinCommunity: (communityId: string) => void
  leaveCommunity: (communityId: string) => void
  addCommunityPost: (communityId: string, kind: CommunityPostKind, text: string) => void
  likeCommunityPost: (communityId: string, postId: string) => void
  rsvpCommunityEvent: (communityId: string, eventId: string) => void

  notify: (userId: string, n: Omit<Notification, 'id' | 'userId' | 'read' | 'at'> & { at?: string }) => void
  markAllRead: () => void
  markRead: (id: string) => void
  audit: (action: string) => void
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      hydrated: false,
      /* Demo builds start signed in as the seeded admin — there is no login screen. */
      currentUser: DEMO_MODE ? (USERS.find((u) => u.id === 'u_admin') ?? null) : null,
      users: USERS,
      problems: PROBLEMS,
      projects: PROJECTS,
      tasks: TASKS,
      milestones: MILESTONES,
      chat: CHAT,
      files: FILES,
      mentorNotes: MENTOR_NOTES,
      reviews: REVIEWS,
      feedbacks: FEEDBACKS,
      kgPosts: KG_POSTS,
      kgReplies: KG_REPLIES,
      communities: ensureAllCommunities(PROBLEMS, PROBLEM_COMMUNITIES),
      notifications: NOTIFICATIONS,
      auditLog: [
        { id: 'a0', at: '15 Sep 2026 · 11:00', actor: 'Dr. Meera Iyer', action: 'Routed problem p4 to student matching after domain validation' },
      ],
      toast: null,
      toastTone: 'info',
      lang: 'en',
      draft: null,
      referrals: [],
      recentlyRemoved: [],
      consent: null,
      grievances: [],
      deletionRequests: [],
      matches: [],
      verifications: [],
      escalations: [],
      sla: DEFAULT_SLA,
      feasibilityReports: [],
      applications: [],
      emergencyOffers: [],
      emergencyAssignments: [],

      /* ── auth ── */
      login: (email, name) => {
        /* Local seeded login is available only in an explicit demo build. */
        if (!DEMO_MODE) return null
        const e = email.trim().toLowerCase()
        const found = get().users.find((u) => u.email?.toLowerCase() === e)
        if (found) {
          const user: User = found
          set((s) => ({ currentUser: user, users: s.users.map((x) => (x.id === user.id ? user : x)) }))
          return user
        }
        // demo: any email logs in as matching seed user or creates a citizen
        const fallback = name?.toLowerCase().includes('farm')
        const u: User = {
          id: uid('u'), name: name || 'Guest User', role: fallback ? 'farmer' : 'citizen',
          avatar: fallback ? '🧑‍🌾' : '👤', title: 'Community Member', userType: 'Citizen',
          location: 'India', joined: nowStamp(), email,
        }
        set((s) => ({ currentUser: u, users: [...s.users, u] }))
        return u
      },
      demoLogin: (role) => {
        if (!DEMO_MODE) return
        const map: Record<Role, string> = {
          farmer: 'u_farmer1', citizen: 'u_citizen1', health_worker: 'u_health1',
          student: 'u_s2', faculty: 'u_f1', industry: 'u_i1', admin: 'u_admin',
        }
        const u = get().users.find((x) => x.id === map[role])
        if (u) set({ currentUser: u })
      },
      setServerUser: (profile) => {
        const avatars: Record<Role, string> = {
          farmer: '🧑‍🌾', citizen: '👤', health_worker: '👩‍⚕️', student: '👨‍🎓',
          faculty: '👩‍🏫', industry: '🧑‍💼', admin: '🏛️',
        }
        const user: User = {
          id: profile.id,
          name: profile.name,
          role: profile.role,
          verified: profile.verified,
          onboarded: profile.onboarded,
          email: profile.email,
          location: profile.location || 'India',
          avatar: avatars[profile.role],
          title: ROLE_LABEL[profile.role],
        }
        // Only the session identity is set — no local privilege grants.
        set({ currentUser: user })
      },
      logout: () => {
        set({ currentUser: null })
        // Drop client-side security state and drafts so the next session starts clean.
        try {
          localStorage.removeItem('sahayak:rl')
          const keys: string[] = []
          for (let i = 0; i < localStorage.length; i += 1) {
            const k = localStorage.key(i)
            if (k && k.startsWith('sahayak:draft:')) keys.push(k)
          }
          keys.forEach((k) => localStorage.removeItem(k))
        } catch { /* ignore */ }
      },
      register: (name, role, email) => {
        /* Self-registration is limited to low-privilege roles.
           Privileged roles are granted by an administrator after a role request. */
        const safeRole: Role = SELF_SIGNUP_ROLES.includes(role) ? role : 'citizen'
        const avatars: Record<Role, string> = {
          farmer: '🧑‍🌾', citizen: '👤', health_worker: '👩‍⚕️', student: '👨‍🎓',
          faculty: '👩‍🏫', industry: '🧑‍💼', admin: '🏛️',
        }
        const u: User = {
          id: uid('u'), name, role: safeRole, email, avatar: avatars[safeRole],
          title: safeRole === 'student' ? 'Student' : safeRole === 'faculty' ? 'Faculty / Domain Expert' : 'Community Member',
          location: 'India', joined: nowStamp(),
        }
        set((s) => ({ currentUser: u, users: [...s.users, u] }))
        return u
      },
      completeOnboarding: (patch) =>
        set((s) => {
          if (!s.currentUser) return s
          const updated = { ...s.currentUser, ...patch, onboarded: true }
          return { currentUser: updated, users: s.users.map((u) => (u.id === updated.id ? updated : u)) }
        }),
      updateProfile: (patch) =>
        set((s) => {
          if (!s.currentUser) return s
          /* Identity, role and verification are never set from a profile form. */
          const safe: Partial<User> = { ...patch }
          delete safe.id
          delete safe.role
          delete safe.verified
          delete safe.emailVerified
          delete safe.email
          delete safe.provider
          const updated = { ...s.currentUser, ...safe }
          return { currentUser: updated, users: s.users.map((u) => (u.id === updated.id ? updated : u)) }
        }),
      setToast: (t, tone = 'info') => set({ toast: t, toastTone: tone }),
      setLang: (l) => set({ lang: l }),
      saveDraft: (d) => set({ draft: d }),
      clearDraft: () => set({ draft: null }),
      inviteReferral: (email) => {
        const cu = get().currentUser
        if (!cu) return { ok: false, message: 'Sign in to invite people' }
        const e = email.trim().toLowerCase()
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return { ok: false, message: 'Enter a valid email address' }
        if (e === cu.email?.toLowerCase()) return { ok: false, message: 'Use someone else\u2019s email' }
        if (get().referrals.some((r) => r.inviterId === cu.id && r.email === e)) {
          return { ok: false, message: 'You already invited this person' }
        }
        const r: Referral = { id: uid('ref'), inviterId: cu.id, email: e, at: nowStamp(), status: 'Invited', credit: 0 }
        set((s) => ({ referrals: [r, ...s.referrals] }))
        get().audit(`${cu.name} invited ${e} to SahayaK`)
        return { ok: true, message: `Invite logged for ${e} — share your link to make it easy` }
      },
      markReferralJoined: (email) =>
        set((s) => ({
          referrals: s.referrals.map((r) =>
            r.inviterId === s.currentUser?.id && r.email === email.trim().toLowerCase()
              ? { ...r, status: 'Joined', credit: 50 }
              : r),
        })),
      setConsent: (analytics) => {
        const consent: ConsentState = { essential: true, analytics, version: POLICY_VERSION, at: new Date().toISOString() }
        set({ consent })
        try {
          localStorage.setItem('sahayak-cookie-consent', analytics ? 'accepted' : 'rejected')
          localStorage.setItem('sahayak-consent', JSON.stringify(consent))
        } catch { /* storage unavailable */ }
        window.dispatchEvent(new CustomEvent('sahayak:consent', { detail: analytics ? 'accepted' : 'rejected' }))
        get().audit(`Consent updated: analytics ${analytics ? 'granted' : 'denied'} (policy v${POLICY_VERSION})`)
      },
      submitGrievance: ({ category, message, aboutProblem }) => {
        const cu = get().currentUser
        if (!cu) return { ok: false, message: 'Sign in to file a grievance' }
        const safe = sanitizeMultiline(message, 4000)
        if (safe.length < 20) return { ok: false, message: 'Please describe the issue in at least 20 characters' }
        const g: Grievance = {
          id: uid('gr'), userId: cu.id, category, message: safe, aboutProblem,
          status: 'open', at: `${nowStamp()} · ${timeNow()}`,
        }
        set((s) => ({ grievances: [g, ...s.grievances] }))
        get().users.filter((u) => u.role === 'admin').forEach((a) =>
          get().notify(a.id, { type: 'system', text: `New ${category} grievance from ${cu.name}`, link: '/admin' }))
        get().audit(`Grievance filed (${category}) by ${cu.name}`)
        return { ok: true, message: 'Grievance received — the trust team responds within 5 working days', id: g.id }
      },
      setGrievanceStatus: (id, status, note) => {
        const cu = get().currentUser
        if (cu?.role !== 'admin') return
        set((s) => ({
          grievances: s.grievances.map((g) => (g.id === id
            ? { ...g, status, resolutionNote: note ? sanitizeMultiline(note, 1000) : g.resolutionNote }
            : g)),
        }))
        const g = get().grievances.find((x) => x.id === id)
        if (g) get().notify(g.userId, { type: 'system', text: `Your grievance is now ${status}`, link: '/privacy' })
        get().audit(`Grievance ${id} → ${status}`)
      },
      requestDataDeletion: (reason) => {
        const cu = get().currentUser
        if (!cu) return { ok: false, message: 'Sign in to request deletion' }
        if (get().deletionRequests.some((d) => d.userId === cu.id && d.status === 'pending')) {
          return { ok: false, message: 'You already have a deletion request in progress' }
        }
        const now = new Date()
        const due = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
        const req: DeletionRequest = {
          id: uid('del'), userId: cu.id, reason: sanitizeMultiline(reason, 1000),
          status: 'pending', requestedAt: now.toISOString(), dueBy: due.toISOString(),
        }
        set((s) => ({ deletionRequests: [req, ...s.deletionRequests] }))
        get().users.filter((u) => u.role === 'admin').forEach((a) =>
          get().notify(a.id, { type: 'system', text: `Data deletion requested by ${cu.name} — due ${due.toLocaleDateString('en-IN')}`, link: '/admin' }))
        get().audit(`Data deletion requested by ${cu.name} (30-day window)`)
        return { ok: true, message: 'Request recorded. Your data is deleted within 30 days; you can cancel until then.' }
      },
      cancelDeletionRequest: (id) => {
        const cu = get().currentUser
        set((s) => ({
          deletionRequests: s.deletionRequests.map((d) =>
            d.id === id && d.userId === cu?.id && d.status === 'pending' ? { ...d, status: 'cancelled' } : d),
        }))
        get().audit('Data deletion request cancelled by the account owner')
        get().setToast('Deletion request cancelled — your account is unchanged', 'success')
      },
      /* ── expert matching (AI suggests, admins approve) ── */
      generateMatches: (problemId) => {
        const cu = get().currentUser
        if (cu?.role !== 'admin') return 0
        const p = get().problems.find((x) => x.id === problemId)
        if (!p) return 0
        const candidates = expertCandidatesFor(p, get().users)
        const existing = get().matches.filter((m) => m.problemId === problemId)
        const keep = existing.filter((m) => m.status !== 'suggested')
        const keepIds = new Set(keep.map((m) => m.userId))
        const fresh: ExpertMatch[] = candidates
          .filter((c) => !keepIds.has(c.user.id))
          .map((c) => ({
            id: uid('m'), problemId, userId: c.user.id, score: c.score,
            reasons: c.reasons, roleFit: c.roleFit, status: 'suggested', createdAt: nowStamp(),
          }))
        set((s) => ({ matches: [...s.matches.filter((m) => m.problemId !== problemId), ...keep, ...fresh] }))
        get().audit(`AI expert matching run for “${p.title.slice(0, 40)}…” — ${fresh.length} suggestion(s) awaiting admin review`)
        return fresh.length
      },
      approveMatch: async (matchId) => {
        const cu = get().currentUser
        if (cu?.role !== 'admin') return
        const m = get().matches.find((x) => x.id === matchId)
        if (!m || m.status !== 'suggested') return
        const { error } = await rpcOutcome('review_expert_match', { p_match: matchId, p_approve: true })
        if (error) {
          get().setToast(error, 'error')
          return
        }
        set((s) => ({
          matches: s.matches.map((x) => (x.id === matchId
            ? { ...x, status: 'approved', reviewedBy: cu.name, reviewedAt: nowStamp() } : x)),
        }))
        const p = get().problems.find((x) => x.id === m.problemId)
        const u = get().users.find((x) => x.id === m.userId)
        if (u && p) {
          get().notify(u.id, {
            type: 'match',
            text: `You were recommended for “${p.title.slice(0, 52)}…” (${m.score}% match) — review and express interest`,
            link: '/matches',
          })
        }
        get().audit(`Expert match approved: ${u?.name ?? m.userId} ↔ “${p?.title.slice(0, 36)}…”`)
        get().setToast(`Match approved — ${u?.name ?? 'expert'} has been notified`, 'success')
      },
      rejectMatch: async (matchId) => {
        const cu = get().currentUser
        if (cu?.role !== 'admin') return
        const m = get().matches.find((x) => x.id === matchId)
        if (!m || m.status !== 'suggested') return
        const { error } = await rpcOutcome('review_expert_match', { p_match: matchId, p_approve: false })
        if (error) {
          get().setToast(error, 'error')
          return
        }
        set((s) => ({
          matches: s.matches.map((x) => (x.id === matchId
            ? { ...x, status: 'rejected', reviewedBy: cu.name, reviewedAt: nowStamp() } : x)),
        }))
        get().audit(`Expert match rejected after admin review (${matchId})`)
      },
      expressInterest: async (matchId, note) => {
        const cu = get().currentUser
        if (!cu) return { ok: false, message: 'Sign in to express interest' }
        const m = get().matches.find((x) => x.id === matchId)
        if (!m || m.userId !== cu.id) return { ok: false, message: 'This match is not assigned to you' }
        if (m.status !== 'approved') return { ok: false, message: 'This match is still awaiting admin approval' }
        const p = get().problems.find((x) => x.id === m.problemId)
        if (!p) return { ok: false, message: 'The challenge is no longer available' }
        const safeNote = note ? sanitizeMultiline(note, 500) : ''
        /* Optimistic: show interest immediately, roll back only this match if the server rejects. */
        const previous = m
        const optimistic: ExpertMatch = {
          ...m, status: 'interested', interestNote: safeNote || undefined, interestedAt: nowStamp(),
        }
        const outcome = await withOptimistic({
          apply: () => set((s) => ({
            matches: s.matches.map((x) => (x.id === matchId ? optimistic : x)),
          })),
          rollback: () => set((s) => ({
            matches: s.matches.map((x) => (
              x.id === matchId && x.status === 'interested' && x.interestedAt === optimistic.interestedAt
                ? previous
                : x)),
          })),
          request: () => rpcOutcome('express_match_interest', { p_match: matchId, p_note: safeNote || null }),
        })
        if (outcome.error) return { ok: false, message: outcome.error }
        get().users.filter((u) => u.role === 'admin').forEach((a) =>
          get().notify(a.id, { type: 'match', text: `${cu.name} expressed interest in “${p.title.slice(0, 48)}…”`, link: '/admin' }))
        get().notify(p.reporterId, { type: 'match', text: `${cu.name} offered to help solve your challenge: “${p.title.slice(0, 48)}…”`, link: `/problem/${p.id}` })
        get().audit(`${cu.name} expressed interest in joining “${p.title.slice(0, 40)}…”`)
        return { ok: true, message: 'Interest shared — admins and the reporter can now follow up' }
      },
      /* ── duplicate merge (admin, never automatic) ── */
      mergeProblems: async (primaryId, duplicateId, note) => {
        const cu = get().currentUser
        if (cu?.role !== 'admin') return { ok: false, message: 'Only admins can merge reports' }
        if (primaryId === duplicateId) return { ok: false, message: 'Pick two different challenges' }
        const primary = get().problems.find((p) => p.id === primaryId)
        const dup = get().problems.find((p) => p.id === duplicateId)
        if (!primary || !dup) return { ok: false, message: 'Challenge not found' }
        if (primary.mergedInto || dup.mergedInto) return { ok: false, message: 'One of these reports is already merged' }
        const safeNote = note ? sanitizeText(note, 200) : ''
        const { error } = await rpcOutcome('merge_problem_reports', {
          p_primary: primaryId, p_duplicate: duplicateId, p_note: safeNote || null,
        })
        if (error) return { ok: false, message: error }
        const primaryTracking = primary.trackingId ?? makeTrackingId()
        const dupTracking = dup.trackingId ?? makeTrackingId()
        const reporter = get().users.find((u) => u.id === dup.reporterId)
        const absorbed = [
          ...(dup.mergedReports ?? []),
          {
            problemId: dup.id,
            trackingId: dupTracking,
            reporterId: dup.reporterId,
            reporterName: reporter?.name ?? 'Citizen reporter',
            location: dup.location,
            createdAt: dup.createdAt,
            contact: dup.contact,
          },
        ]
        set((s) => ({
          problems: s.problems.map((p) => {
            if (p.id === primaryId) {
              return { ...p, trackingId: primaryTracking, mergedReports: [...(p.mergedReports ?? []), ...absorbed] }
            }
            if (p.id === duplicateId) {
              return { ...p, trackingId: dupTracking, mergedInto: primaryId, hiddenFromDiscover: true }
            }
            return p
          }),
        }))
        get().notify(dup.reporterId, {
          type: 'system',
          text: `Your report ${dupTracking} was linked to ${primaryTracking} after admin review. Your tracking ID and details are preserved.`,
          link: `/problem/${primaryId}`,
        })
        get().audit(`Merged duplicate “${dup.title.slice(0, 36)}…” into “${primary.title.slice(0, 36)}…”${safeNote ? ` — ${safeNote}` : ''}`)
        return { ok: true, message: `Merged. ${dupTracking} is preserved under ${primaryTracking}.` }
      },
      /* ── community verification (citizen evidence → admin review) ── */
      submitVerification: ({ projectId, rating, answers, comment, evidence }) => {
        const cu = get().currentUser
        if (!cu) return { ok: false, message: 'Sign in to verify a solution' }
        const project = get().projects.find((p) => p.id === projectId)
        if (!project) return { ok: false, message: 'Project not found' }
        const allowed = isCommunity(cu.role) || project.team.includes(cu.id) || get().problems.find((p) => p.id === project.problemId)?.reporterId === cu.id
        if (!allowed) return { ok: false, message: 'Only community members who used the solution can verify it' }
        const existing = get().verifications.find((v) =>
          v.projectId === projectId && v.userId === cu.id && v.status !== 'rejected')
        if (existing) {
          return { ok: false, message: existing.status === 'approved' ? 'You already verified this solution' : 'Your verification is already awaiting admin review' }
        }
        if (rating < 1 || rating > 5) return { ok: false, message: 'Choose a satisfaction rating from 1 to 5' }
        const safeComment = sanitizeMultiline(comment, 1500)
        if (safeComment.length < 20) return { ok: false, message: 'Describe what you used in at least 20 characters' }
        const v: SolutionVerification = {
          id: uid('vf'), projectId, problemId: project.problemId, userId: cu.id,
          rating, answers,
          comment: safeComment,
          evidence: evidence.slice(0, 6).map((e) => ({ ...e, name: sanitizeText(e.name, 120), kind: sanitizeText(e.kind, 40) })),
          status: 'pending', at: `${nowStamp()} · ${timeNow()}`,
        }
        set((s) => ({ verifications: [v, ...s.verifications] }))
        get().users.filter((u) => u.role === 'admin').forEach((a) =>
          get().notify(a.id, { type: 'validation', text: `Verification submitted for “${project.name}” — evidence needs admin review`, link: '/admin' }))
        get().audit(`Community verification submitted for “${project.name}” (${v.evidence.length} evidence file(s))`)
        return { ok: true, message: 'Verification submitted — it stays “Awaiting Verification” until an admin reviews the evidence.', id: v.id }
      },
      reviewVerification: async (id, decision, note) => {
        const cu = get().currentUser
        if (cu?.role !== 'admin') return { ok: false, message: 'Only admins can review verification evidence' }
        const v = get().verifications.find((x) => x.id === id)
        if (!v) return { ok: false, message: 'Verification not found' }
        if (v.status !== 'pending') return { ok: false, message: 'This verification has already been reviewed' }
        if (v.userId === cu.id) return { ok: false, message: 'You cannot review your own verification' }
        const safeNote = note ? sanitizeMultiline(note, 1000) : ''
        if (decision === 'approved') {
          if (v.evidence.length === 0) return { ok: false, message: 'Cannot verify: no supporting photograph or evidence was attached.' }
          if (v.answers.implemented === 'No') return { ok: false, message: 'Cannot verify: the reporter says the solution is not implemented at their location.' }
          if (v.rating < 1) return { ok: false, message: 'Cannot verify: no satisfaction rating was provided.' }
        }
        if (decision === 'rejected' && safeNote.length < 10) {
          return { ok: false, message: 'Add a short reason so the citizen understands the rejection' }
        }
        const { error } = await rpcOutcome('review_solution_verification', {
          p_verification: id, p_approve: decision === 'approved', p_note: safeNote || null,
        })
        if (error) return { ok: false, message: error }
        set((s) => ({
          verifications: s.verifications.map((x) => (x.id === id
            ? { ...x, status: decision, reviewedBy: cu.name, reviewedAt: `${nowStamp()} · ${timeNow()}`, reviewNote: safeNote || undefined }
            : x)),
        }))
        const problem = get().problems.find((p) => p.id === v.problemId)
        const project = get().projects.find((p) => p.id === v.projectId)
        get().notify(v.userId, {
          type: 'validation',
          text: decision === 'approved'
            ? `Your verification of “${project?.name ?? 'a solution'}” was approved — community verified`
            : `Your verification of “${project?.name ?? 'a solution'}” was not accepted${safeNote ? `: ${safeNote.slice(0, 80)}` : ''}`,
          link: project ? `/project/${project.id}` : '/discover',
        })
        if (problem) get().notify(problem.reporterId, {
          type: 'validation',
          text: decision === 'approved'
            ? `“${project?.name ?? 'A solution'}” is now Community Verified by citizens`
            : `A verification for “${project?.name ?? 'a solution'}” was reviewed and not verified`,
          link: `/problem/${problem.id}`,
        })
        get().audit(`Verification ${decision} for “${project?.name ?? v.projectId}” by ${cu.name}${safeNote ? ` — ${safeNote.slice(0, 60)}` : ''}`)
        return {
          ok: true,
          message: decision === 'approved'
            ? 'Verification approved — the project now shows Community Verified'
            : 'Verification rejected with your reason; the citizen has been notified',
        }
      },

      /* ── escalation / accountability ── */
      refreshEscalations: async () => {
        const cu = get().currentUser
        if (cu?.role !== 'admin') return 0
        const { error } = await rpcOutcome<number>('refresh_escalations', {})
        if (error) {
          get().setToast(error, 'error')
          return 0
        }
        const now = Date.now()
        const open = new Set(get().escalations.filter((e) => e.status !== 'resolved').map((e) => e.problemId))
        const created: Escalation[] = []
        for (const p of get().problems) {
          if (p.mergedInto || ['Solved', 'Needs Improvement'].includes(p.status) || open.has(p.id)) continue
          const { responseDue, resolutionDue } = deadlinesFor(p, get().sla)
          const responseOverdue = now > responseDue.getTime() && ['Submitted', 'Under Review'].includes(p.status)
          const resolutionOverdue = now > resolutionDue.getTime()
          if (!responseOverdue && !resolutionOverdue) continue
          const daysLate = Math.max(1, Math.ceil((now - resolutionDue.getTime()) / DAY_MS))
          const reason = responseOverdue
            ? `No review response within ${get().sla.responseHours} hours of submission`
            : `Resolution overdue by ${daysLate} day${daysLate === 1 ? '' : 's'} against the ${resolutionDaysFor(p, get().sla)}-day commitment`
          const e: Escalation = {
            id: uid('esc'), problemId: p.id, reason,
            level: daysLate > resolutionDaysFor(p, get().sla) ? 2 : 1,
            dueAt: resolutionDue.toISOString(), createdAt: new Date().toISOString(),
            status: 'open',
            history: [{
              id: uid('ee'), at: `${nowStamp()} · ${timeNow()}`, actorId: 'system', actorName: 'SahayaK SLA monitor',
              action: 'Escalation raised', note: reason,
            }],
          }
          created.push(e)
          get().users.filter((u) => u.role === 'admin').forEach((a) =>
            get().notify(a.id, { type: 'system', text: `Escalated: “${p.title.slice(0, 52)}…” — ${reason}`, link: '/admin' }))
          const project = p.projectId ? get().projects.find((x) => x.id === p.projectId) : undefined
          const mentorId = project?.mentorId
          if (mentorId) get().notify(mentorId, { type: 'system', text: `Accountability: “${p.title.slice(0, 52)}…” is overdue and needs attention`, link: `/problem/${p.id}` })
          get().notify(p.reporterId, { type: 'system', text: `Your challenge “${p.title.slice(0, 48)}…” is overdue — it has been escalated to administrators`, link: `/problem/${p.id}` })
          get().audit(`Escalation level ${e.level} raised for “${p.title.slice(0, 40)}…” — ${reason}`)
        }
        if (created.length) {
          set((s) => ({ escalations: [...created, ...s.escalations] }))
          get().setToast(`${created.length} overdue challenge${created.length === 1 ? '' : 's'} escalated to administrators`, 'error')
        }
        return created.length
      },
      acknowledgeEscalation: async (id) => {
        const cu = get().currentUser
        if (cu?.role !== 'admin') return
        const current = get().escalations.find((x) => x.id === id)
        if (!current || current.status !== 'open') return
        const { error } = await rpcOutcome('acknowledge_escalation', { p_escalation: id })
        if (error) {
          get().setToast(error, 'error')
          return
        }
        set((s) => ({
          escalations: s.escalations.map((e) => (e.id === id && e.status === 'open'
            ? {
              ...e, status: 'acknowledged',
              history: [...e.history, { id: uid('ee'), at: `${nowStamp()} · ${timeNow()}`, actorId: cu.id, actorName: cu.name, action: 'Acknowledged by administrator' }],
            } : e)),
        }))
        const e = get().escalations.find((x) => x.id === id)
        const p = e ? get().problems.find((x) => x.id === e.problemId) : undefined
        if (p) get().notify(p.reporterId, { type: 'system', text: `An administrator acknowledged the delay on “${p.title.slice(0, 48)}…”`, link: `/problem/${p.id}` })
        get().audit(`Escalation acknowledged (${id})`)
      },
      resolveEscalation: async (id, note) => {
        const cu = get().currentUser
        if (cu?.role !== 'admin') return
        const safeNote = note ? sanitizeMultiline(note, 500) : ''
        const current = get().escalations.find((x) => x.id === id)
        if (!current || current.status === 'resolved') return
        const { error } = await rpcOutcome('resolve_escalation', { p_escalation: id, p_note: safeNote || null })
        if (error) {
          get().setToast(error, 'error')
          return
        }
        set((s) => ({
          escalations: s.escalations.map((e) => (e.id === id && e.status !== 'resolved'
            ? {
              ...e, status: 'resolved', resolvedAt: new Date().toISOString(), resolutionNote: safeNote || undefined,
              history: [...e.history, { id: uid('ee'), at: `${nowStamp()} · ${timeNow()}`, actorId: cu.id, actorName: cu.name, action: 'Escalation resolved', note: safeNote }],
            } : e)),
        }))
        const e = get().escalations.find((x) => x.id === id)
        const p = e ? get().problems.find((x) => x.id === e.problemId) : undefined
        if (p) get().notify(p.reporterId, { type: 'system', text: `The delay on “${p.title.slice(0, 48)}…” has been resolved${safeNote ? `: ${safeNote.slice(0, 60)}` : ''}`, link: `/problem/${p.id}` })
        get().audit(`Escalation resolved (${id})`)
        get().setToast('Escalation resolved — reporter notified', 'success')
      },
      reassignEscalation: async (id, userId, note) => {
        const cu = get().currentUser
        if (cu?.role !== 'admin') return
        const target = get().users.find((u) => u.id === userId)
        if (!target) return
        const safeNote = note ? sanitizeMultiline(note, 500) : ''
        const current = get().escalations.find((x) => x.id === id)
        if (!current || current.status === 'resolved') return
        const { error } = await rpcOutcome('reassign_escalation', {
          p_escalation: id, p_user: userId, p_note: safeNote || null,
        })
        if (error) {
          get().setToast(error, 'error')
          return
        }
        set((s) => ({
          escalations: s.escalations.map((e) => (e.id === id && e.status !== 'resolved'
            ? {
              ...e, assignedTo: userId,
              history: [...e.history, {
                id: uid('ee'), at: `${nowStamp()} · ${timeNow()}`, actorId: cu.id, actorName: cu.name,
                action: `Reassigned to ${target.name}`, note: safeNote,
              }],
            } : e)),
        }))
        get().notify(userId, { type: 'system', text: `You were assigned an overdue challenge — accountability review needed`, link: '/admin' })
        get().audit(`Escalation ${id} reassigned to ${target.name}`)
        get().setToast(`Reassigned to ${target.name} — they have been notified`, 'success')
      },
      setSla: (patch) => {
        const cu = get().currentUser
        if (cu?.role !== 'admin') return
        const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)))
        const next: SlaConfig = {
          responseHours: clamp(patch.responseHours ?? get().sla.responseHours, 1, 720),
          criticalDays: clamp(patch.criticalDays ?? get().sla.criticalDays, 1, 90),
          highDays: clamp(patch.highDays ?? get().sla.highDays, 1, 90),
          mediumDays: clamp(patch.mediumDays ?? get().sla.mediumDays, 1, 120),
          lowDays: clamp(patch.lowDays ?? get().sla.lowDays, 1, 180),
        }
        set({ sla: next })
        get().audit(`SLA updated: response ${next.responseHours}h · critical ${next.criticalDays}d · high ${next.highDays}d · medium ${next.mediumDays}d · low ${next.lowDays}d`)
        get().setToast('Deadlines updated — next escalation check uses the new policy', 'success')
      },

      /* ── solution feasibility ── */
      saveFeasibility: (projectId, input) => {
        const cu = get().currentUser
        if (!cu) return { ok: false, message: 'Sign in to assess a proposal' }
        const project = get().projects.find((p) => p.id === projectId)
        if (!project) return { ok: false, message: 'Project not found' }
        const problem = get().problems.find((p) => p.id === project.problemId)
        const allowed = cu.role === 'admin' || cu.role === 'faculty' || project.team.includes(cu.id) || problem?.reporterId === cu.id
        if (!allowed) return { ok: false, message: 'Only the project team, reporter, faculty or admins can assess this proposal' }
        if (sanitizeText(input.solutionTitle, 140).length < 8) return { ok: false, message: 'Give the proposed solution a clear title' }
        if (sanitizeMultiline(input.summary, 2000).length < 40) return { ok: false, message: 'Describe the proposed solution in at least 40 characters' }
        if (!Number.isFinite(input.estimatedCost) || input.estimatedCost < 0) return { ok: false, message: 'Enter a valid estimated cost' }

        const cleanInput: FeasibilityInput = {
          solutionTitle: sanitizeText(input.solutionTitle, 140),
          summary: sanitizeMultiline(input.summary, 2000),
          estimatedCost: Math.min(1_000_000_000, Math.round(input.estimatedCost)),
          teamSize: Math.min(100, Math.max(1, Math.round(input.teamSize || 1))),
          months: Math.min(120, Math.max(1, Math.round(input.months || 1))),
          technicalReadiness: input.technicalReadiness,
          resources: input.resources.slice(0, 12).map((r) => sanitizeText(r, 60)).filter(Boolean),
          skills: input.skills.slice(0, 12).map((s) => sanitizeText(s, 60)).filter(Boolean),
          expectedReach: Math.min(10_000_000, Math.max(0, Math.round(input.expectedReach || 0))),
          risks: input.risks.slice(0, 8).map((r) => sanitizeMultiline(r, 160)).filter(Boolean),
        }
        const assessment = assessFeasibility(cleanInput)
        const report: FeasibilityReport = {
          id: uid('fz'), projectId, problemId: project.problemId, proposedBy: cu.id,
          input: cleanInput, ...assessment, at: new Date().toISOString(), reviews: [],
        }
        set((s) => ({ feasibilityReports: [report, ...s.feasibilityReports] }))
        get().audit(`Feasibility assessment generated for “${project.name}” (${report.overall}/100 — advisory only)`)
        const mentorId = project.mentorId
        if (mentorId && mentorId !== cu.id) get().notify(mentorId, { type: 'expert', text: `Feasibility report ready for review: ${project.name} (${report.overall}/100)`, link: `/project/${projectId}` })
        return { ok: true, message: 'Feasibility report generated — it is advisory until an expert or admin reviews it.', id: report.id }
      },
      reviewFeasibility: async (reportId, decision, note) => {
        const cu = get().currentUser
        if (!cu || (cu.role !== 'admin' && cu.role !== 'faculty')) {
          return { ok: false, message: 'Only faculty or admins can review feasibility assessments' }
        }
        const report = get().feasibilityReports.find((r) => r.id === reportId)
        if (!report) return { ok: false, message: 'Report not found' }
        if (report.proposedBy === cu.id) return { ok: false, message: 'You cannot review your own feasibility assessment' }
        const safeNote = sanitizeMultiline(note, 1000)
        if (safeNote.length < 10) return { ok: false, message: 'Add a short review note explaining your decision' }
        const { error } = await rpcOutcome('review_feasibility', {
          p_report: reportId, p_decision: decision, p_note: safeNote,
        })
        if (error) return { ok: false, message: error }
        set((s) => ({
          feasibilityReports: s.feasibilityReports.map((r) => (r.id === reportId
            ? { ...r, reviews: [...r.reviews, { reviewerId: cu.id, reviewerName: cu.name, decision, note: safeNote, at: `${nowStamp()} · ${timeNow()}` }] }
            : r)),
        }))
        const project = get().projects.find((p) => p.id === report.projectId)
        get().notify(report.proposedBy, {
          type: 'expert',
          text: `Feasibility review (${decision}) on “${report.input.solutionTitle.slice(0, 48)}…”`,
          link: project ? `/project/${project.id}` : '/my-projects',
        })
        get().audit(`Feasibility ${decision} by ${cu.name} for “${project?.name ?? report.projectId}”`)
        return {
          ok: true,
          message: decision === 'endorsed'
            ? 'Review recorded: endorsed as a starting point — the team still owns the final decision'
            : 'Review recorded and shared with the team',
        }
      },

      /* ── innovation marketplace ── */
      applyToChallenge: ({ problemId, kind, orgName, message, proposalTitle, proposalSummary, budget, timeline }) => {
        const cu = get().currentUser
        if (!cu) return { ok: false, message: 'Sign in to contact the challenge owner' }
        if (cu.role === 'admin') return { ok: false, message: 'Admins review applications; they cannot apply' }
        const problem = get().problems.find((p) => p.id === problemId)
        if (!problem) return { ok: false, message: 'Challenge not found' }
        const approved = !problem.hiddenFromDiscover && !problem.mergedInto && !problem.emergency &&
          ['Matched', 'In Progress', 'Expert Review', 'Validating', 'Solved'].includes(problem.status)
        if (!approved) return { ok: false, message: 'This challenge is not open in the marketplace yet' }
        const safeMessage = sanitizeMultiline(message, 2000)
        if (safeMessage.length < 20) return { ok: false, message: 'Write at least 20 characters about how you can help' }
        const existing = get().applications.find((a) => a.problemId === problemId && a.userId === cu.id && ['pending', 'accepted'].includes(a.status))
        if (existing) return { ok: false, message: 'You already have an active application for this challenge' }
        if (kind === 'proposal') {
          if (!proposalTitle || sanitizeText(proposalTitle, 140).length < 6) return { ok: false, message: 'Add a proposal title' }
          if (!proposalSummary || sanitizeMultiline(proposalSummary, 2000).length < 40) return { ok: false, message: 'Describe the proposed solution in at least 40 characters' }
        }
        const application: MarketplaceApplication = {
          id: uid('app'), problemId, userId: cu.id,
          orgName: sanitizeText(orgName || cu.institution || cu.title || ROLE_LABEL[cu.role], 120),
          role: cu.role, kind, message: safeMessage,
          proposalTitle: proposalTitle ? sanitizeText(proposalTitle, 140) : undefined,
          proposalSummary: proposalSummary ? sanitizeMultiline(proposalSummary, 2000) : undefined,
          budget: budget ? sanitizeText(budget, 60) : undefined,
          timeline: timeline ? sanitizeText(timeline, 60) : undefined,
          status: 'pending', at: `${nowStamp()} · ${timeNow()}`,
        }
        set((s) => ({ applications: [application, ...s.applications] }))
        get().users.filter((u) => u.role === 'admin').forEach((a) =>
          get().notify(a.id, { type: 'match', text: `New ${kind} from ${application.orgName} for “${problem.title.slice(0, 48)}…”`, link: '/marketplace' }))
        get().notify(problem.reporterId, { type: 'match', text: `${application.orgName} expressed ${kind} in your challenge “${problem.title.slice(0, 48)}…”`, link: `/problem/${problem.id}` })
        get().audit(`${kind} submitted by ${application.orgName} for “${problem.title.slice(0, 40)}…”`)
        return { ok: true, message: 'Application submitted — admins will review it and update your partnership status.', id: application.id }
      },
      decideApplication: async (id, status, note) => {
        const cu = get().currentUser
        if (cu?.role !== 'admin') return { ok: false, message: 'Only admins can manage applications' }
        const app = get().applications.find((a) => a.id === id)
        if (!app) return { ok: false, message: 'Application not found' }
        if (app.status !== 'pending') return { ok: false, message: 'This application was already decided' }
        const safeNote = note ? sanitizeMultiline(note, 1000) : ''
        if (status === 'declined' && safeNote.length < 10) return { ok: false, message: 'Add a short reason for the applicant' }
        /* Optimistic: show the decision immediately and restore the pending row if the RPC fails. */
        const previous = app
        const decidedAt = `${nowStamp()} · ${timeNow()}`
        const optimistic: MarketplaceApplication = {
          ...app, status, adminNote: safeNote || undefined, decidedBy: cu.name, decidedAt,
        }
        const outcome = await withOptimistic({
          apply: () => set((s) => ({
            applications: s.applications.map((a) => (a.id === id ? optimistic : a)),
          })),
          rollback: () => set((s) => ({
            applications: s.applications.map((a) => (
              a.id === id && a.decidedAt === decidedAt && a.status === status ? previous : a)),
          })),
          request: () => rpcOutcome('decide_marketplace_application', {
            p_application: id, p_decision: status, p_note: safeNote || null,
          }),
        })
        if (outcome.error) return { ok: false, message: outcome.error }
        const problem = get().problems.find((p) => p.id === app.problemId)
        get().notify(app.userId, {
          type: 'match',
          text: `Your ${app.kind} for “${problem?.title.slice(0, 48) ?? 'a challenge'}…” was ${status}${safeNote ? `: ${safeNote.slice(0, 80)}` : ''}`,
          link: '/marketplace',
        })
        get().audit(`Application ${id} ${status} by ${cu.name}`)
        return { ok: true, message: status === 'accepted' ? 'Partnership accepted — the applicant has been notified' : 'Application declined with your note' }
      },
      withdrawApplication: (id) => {
        const cu = get().currentUser
        if (!cu) return
        const app = get().applications.find((a) => a.id === id)
        if (!app || app.userId !== cu.id || app.status !== 'pending') return
        set((s) => ({
          applications: s.applications.map((a) => (a.id === id ? { ...a, status: 'withdrawn' as ApplicationStatus } : a)),
        }))
        get().audit(`Application ${id} withdrawn by the applicant`)
        get().setToast('Application withdrawn', 'success')
      },

      /* ── disaster response ── */
      updateEmergencyStatus: async (problemId, status) => {
        const cu = get().currentUser
        if (!cu) return { ok: false, message: 'Sign in to update an emergency status' }
        const problem = get().problems.find((p) => p.id === problemId)
        if (!problem?.emergency) return { ok: false, message: 'This is not an emergency report' }
        const assigned = get().emergencyAssignments.some((a) => a.problemId === problemId && a.userId === cu.id)
        if (cu.role !== 'admin' && problem.reporterId !== cu.id && !assigned) {
          return { ok: false, message: 'Only the reporter, an assigned responder or an admin can update this status' }
        }
        /* Optimistic: show the new incident status, restore the old one if the RPC fails. */
        const previous = problem
        const updatedAt = new Date().toISOString()
        const outcome = await withOptimistic({
          apply: () => set((s) => ({
            problems: s.problems.map((p) => (p.id === problemId && p.emergency
              ? { ...p, emergency: { ...p.emergency, status, updatedAt } }
              : p)),
          })),
          rollback: () => set((s) => ({
            problems: s.problems.map((p) => (
              p.id === problemId && p.emergency?.updatedAt === updatedAt && p.emergency.status === status
                ? previous
                : p)),
          })),
          request: () => rpcOutcome('update_emergency_status', { p_problem: problemId, p_status: status }),
        })
        if (outcome.error) return { ok: false, message: outcome.error }
        if (cu.id !== problem.reporterId) get().notify(problem.reporterId, { type: 'system', text: `Emergency status updated: ${status} — ${problem.title.slice(0, 42)}…`, link: '/emergency' })
        get().audit(`Emergency status → ${status} for “${problem.title.slice(0, 40)}…”`)
        return { ok: true, message: `Status updated to ${status}` }
      },
      offerEmergencyHelp: ({ problemId, kind, details }) => {
        const cu = get().currentUser
        if (!cu) return { ok: false, message: 'Sign in to offer help' }
        const safe = sanitizeMultiline(details, 1000)
        if (safe.length < 10) return { ok: false, message: 'Describe what you can offer in at least 10 characters' }
        if (problemId) {
          const problem = get().problems.find((p) => p.id === problemId)
          if (!problem?.emergency) return { ok: false, message: 'Incident not found' }
        }
        const offer: EmergencyOffer = {
          id: uid('eo'), problemId, userId: cu.id, kind, details: safe, status: 'open', at: `${nowStamp()} · ${timeNow()}`,
        }
        set((s) => ({ emergencyOffers: [offer, ...s.emergencyOffers] }))
        get().users.filter((u) => u.role === 'admin').forEach((a) =>
          get().notify(a.id, { type: 'system', text: `Emergency ${kind} offer from ${cu.name}`, link: '/emergency' }))
        get().audit(`Emergency ${kind} offer recorded (${problemId ?? 'general'})`)
        return { ok: true, message: 'Offer recorded — a coordinator or admin can match it to a need.' }
      },
      assignResponder: async (problemId, userId, role) => {
        const cu = get().currentUser
        if (cu?.role !== 'admin') return { ok: false, message: 'Only admins can assign response partners' }
        const problem = get().problems.find((p) => p.id === problemId)
        const user = get().users.find((u) => u.id === userId)
        if (!problem?.emergency || !user) return { ok: false, message: 'Incident or responder not found' }
        if (get().emergencyAssignments.some((a) => a.problemId === problemId && a.userId === userId)) {
          return { ok: false, message: 'This responder is already assigned' }
        }
        const { error } = await rpcOutcome('assign_emergency_responder', {
          p_problem: problemId, p_user: userId, p_role: role || null,
        })
        if (error) return { ok: false, message: error }
        set((s) => ({
          emergencyAssignments: [{
            id: uid('ea'), problemId, userId, role: role || user.title, at: `${nowStamp()} · ${timeNow()}`, assignedBy: cu.name,
          }, ...s.emergencyAssignments],
        }))
        get().notify(userId, { type: 'system', text: `You were assigned to an emergency: ${problem.title.slice(0, 52)}…`, link: '/emergency' })
        get().audit(`Emergency responder ${user.name} assigned to “${problem.title.slice(0, 40)}…”`)
        return { ok: true, message: `${user.name} assigned — they have been notified` }
      },

      bulkRouteProblems: (ids, status) => {
        if (!ids.length) return
        set((s) => ({ problems: s.problems.map((p) => (ids.includes(p.id) ? { ...p, status } : p)) }))
        ids.forEach((id) => {
          const p = get().problems.find((x) => x.id === id)
          if (p) get().notify(p.reporterId, { type: 'system', text: `Your problem \u201c${p.title.slice(0, 44)}\u2026\u201d is now: ${status}`, link: `/problem/${p.id}` })
        })
        get().audit(`Bulk update: ${ids.length} problem(s) \u2192 ${status}`)
        get().setToast(`${ids.length} problem${ids.length === 1 ? '' : 's'} moved to ${status}`, 'success')
      },
      bulkAnalyzeProblems: (ids) => {
        if (!ids.length) return
        set((s) => ({
          problems: s.problems.map((p) => (ids.includes(p.id) && p.ai !== 'done'
            ? { ...p, analysis: runAiAnalysis(p, s.problems), ai: transitionAi(p.ai, 'ANALYZE') } : p)),
        }))
        if (get().currentUser?.role === 'admin') ids.forEach((id) => get().generateMatches(id))
        get().setToast(`AI analysis queued for ${ids.length} problem${ids.length === 1 ? '' : 's'}`, 'success')
      },
      removeProblems: (ids) => {
        const cu = get().currentUser
        if (!cu || cu.role !== 'admin') return
        const removed = get().problems
          .filter((p) => ids.includes(p.id))
          .map((p) => ({ problem: p, community: get().communities.find((c) => c.problemId === p.id) }))
        set((s) => ({
          problems: s.problems.filter((p) => !ids.includes(p.id)),
          communities: s.communities.filter((c) => !ids.includes(c.problemId)),
          recentlyRemoved: [...removed, ...s.recentlyRemoved].slice(0, 10),
        }))
        get().audit(`Bulk removal: ${ids.length} problem(s) archived by ${cu.name}`)
        get().setToast(`${ids.length} problem${ids.length === 1 ? '' : 's'} archived \u2014 undo available`, 'info')
      },
      undoRemove: () => {
        const last = get().recentlyRemoved
        if (!last.length) return
        set((s) => ({
          problems: [...last.map((r) => r.problem), ...s.problems],
          communities: [...last.flatMap((r) => (r.community ? [r.community] : [])), ...s.communities],
          recentlyRemoved: [],
        }))
        get().setToast(`${last.length} problem${last.length === 1 ? '' : 's'} restored`, 'success')
      },

      /* ── problems ── */
      addProblem: (draft) => {
        const cu = get().currentUser!
        const title = sanitizeText(draft.title, 140)
        const description = sanitizeMultiline(draft.description, 4000)
        const { text: location, removed } = stripPreciseLocation(draft.location)
        const p: Problem = {
          id: uid('p'),
          trackingId: makeTrackingId(),
          ...draft,
          title,
          description,
          category: draft.category
            ? sanitizeText(draft.category, 80)
            : draft.emergency ? 'Disaster response' : undefined,
          location: location || 'Location withheld',
          existingAttempts: sanitizeMultiline(draft.existingAttempts, 2000),
          contact: sanitizeText(draft.contact, 160),
          reporterId: cu.id, status: 'Under Review', ai: 'pending',
          createdAt: nowStamp(), createdAtISO: new Date().toISOString(),
          emergency: draft.emergency ? {
            ...draft.emergency,
            needs: draft.emergency.needs.slice(0, 10).map((n) => sanitizeText(n, 40)),
            safePoint: draft.emergency.safePoint ? sanitizeText(draft.emergency.safePoint, 120) : undefined,
            updatedAt: new Date().toISOString(),
          } : undefined,
        }
        if (removed) {
          get().setToast('Precise location details were removed — only village/district is stored', 'info')
          get().audit('Precise location stripped from a submission before storage')
        }
        const community = starterCommunity(p)
        set((s) => ({ problems: [p, ...s.problems], communities: [community, ...s.communities] }))
        get().audit(`Problem submitted: “${draft.title.slice(0, 48)}…” by ${cu.name} — community “${community.name.slice(0, 40)}” created`)
        // notify admins of new submission
        get().users.filter((u) => u.role === 'admin').forEach((a) =>
          get().notify(a.id, { type: 'system', text: `New problem submitted: ${draft.title.slice(0, 60)}`, link: '/admin' }))
        return p
      },
      analyzeProblem: (id) =>
        set((s) => ({
          problems: s.problems.map((p) => {
            if (p.id !== id) return p
            const a = runAiAnalysis(p, s.problems)
            return { ...p, analysis: a, ai: transitionAi(p.ai, 'ANALYZE') }
          }),
        })),
      routeProblem: (id, status) => {
        set((s) => ({ problems: s.problems.map((p) => (p.id === id ? { ...p, status } : p)) }))
        const p = get().problems.find((x) => x.id === id)
        get().audit(`Problem “${p?.title.slice(0, 40)}…” status → ${status}`)
        // notify reporter
        if (p) get().notify(p.reporterId, { type: 'system', text: `Your problem “${p.title.slice(0, 44)}…” is now: ${status}`, link: `/problem/${p.id}` })
        // notify matched students
        if (status === 'Matched') {
          get().users.filter((u) => u.role === 'student').forEach((u) =>
            get().notify(u.id, { type: 'match', text: `New problem matched to your skills: ${p?.title.slice(0, 52)}`, link: `/problem/${id}` }))
        }
      },
      removeProblem: (id) => {
        const p = get().problems.find((x) => x.id === id)
        const cu = get().currentUser
        if (!p || !cu) return
        // Only the reporter (or an admin) may withdraw a problem.
        if (p.reporterId !== cu.id && cu.role !== 'admin') return
        const hadProject = !!p.projectId
        set((s) => ({ problems: s.problems.filter((x) => x.id !== id) }))
        // Everyone who joined the circle learns the problem is withdrawn.
        const community = get().communities.find((c) => c.problemId === id)
        community?.memberIds.forEach((m) => {
          if (m !== cu.id) get().notify(m, { type: 'system', text: `Problem “${p.title.slice(0, 44)}…” was withdrawn by the reporter. Its community has been archived.`, link: '/discover' })
        })
        get().audit(`Problem “${p.title.slice(0, 40)}…” removed by ${cu.name}${hadProject ? ' (linked project left intact)' : ''}`)
        get().setToast('Problem removed — linked teams & data stay archived')
      },
      saveProblem: (id) =>
        set((s) => {
          const cu = s.currentUser
          if (!cu) return s
          return {
            problems: s.problems.map((p) =>
              p.id === id ? { ...p, savedBy: p.savedBy?.includes(cu.id) ? p.savedBy.filter((x) => x !== cu.id) : [...(p.savedBy ?? []), cu.id] } : p),
          }
        }),
      assignMentor: (problemId, mentorId) => {
        set((s) => ({
          projects: s.projects.map((pr) => (pr.problemId === problemId ? { ...pr, mentorId } : pr)),
        }))
        const m = get().users.find((u) => u.id === mentorId)
        if (m) get().notify(m.id, { type: 'expert', text: 'You have been assigned as mentor on a new project', link: '/review' })
      },

      /* ── projects ── */
      createProject: (problemId, name, memberIds, mentorId) => {
        const prob = get().problems.find((p) => p.id === problemId)!
        const prj: Project = {
          id: uid('prj'), problemId, name, domain: prob.domain,
          objective: `Solve: ${prob.title.slice(0, 110)}…`,
          team: memberIds, mentorId, stage: 'Planning', stageProgress: 15,
          validationStatus: 'Pending', createdAt: nowStamp(), improvementCount: 0,
        }
        const stages: Task[] = [
          { id: uid('t'), projectId: prj.id, title: 'Define problem scope with reporter interviews', assigneeId: memberIds[0], status: 'To Do', deadline: '+ 1 week', priority: 'High', tag: 'Research' },
          { id: uid('t'), projectId: prj.id, title: 'Map required skills to task plan', assigneeId: memberIds[1] ?? memberIds[0], status: 'To Do', deadline: '+ 2 weeks', priority: 'Medium', tag: 'Planning' },
        ]
        set((s) => ({
          projects: [prj, ...s.projects],
          tasks: [...s.tasks, ...stages],
          problems: s.problems.map((p) => (p.id === problemId ? { ...p, status: 'In Progress', projectId: prj.id } : p)),
        }))
        get().audit(`Team formed for “${prob.title.slice(0, 40)}…” — project “${name}”`)
        memberIds.forEach((m) => get().notify(m, { type: 'invite', text: `You joined “${name}” — workspace created`, link: `/project/${prj.id}` }))
        if (mentorId) get().notify(mentorId, { type: 'expert', text: `Mentor request: ${name}`, link: `/project/${prj.id}` })
        get().notify(prob.reporterId, { type: 'solution', text: `A team started working on your problem: ${name}`, link: `/project/${prj.id}` })
        return prj
      },
      joinProject: (projectId) => {
        const cu = get().currentUser!
        set((s) => ({
          projects: s.projects.map((p) => (p.id === projectId && !p.team.includes(cu.id) ? { ...p, team: [...p.team, cu.id] } : p)),
        }))
        const prj = get().projects.find((p) => p.id === projectId)
        get().notify(cu.id, { type: 'invite', text: `Welcome to the team — ${prj?.name}`, link: `/project/${projectId}` })
      },
      inviteMember: (projectId, userId) => {
        const prj = get().projects.find((p) => p.id === projectId)
        const u = get().users.find((x) => x.id === userId)
        if (!prj || !u) return
        get().notify(userId, { type: 'invite', text: `Team invitation: ${prj.name} — ${u.name}, you were invited`, link: `/project/${projectId}` })
        set((s) => ({
          projects: s.projects.map((p) => (p.id === projectId && !p.team.includes(userId) ? { ...p, team: [...p.team, userId] } : p)),
        }))
        get().setToast(`${u.name} was added to the team`)
      },
      advanceStage: (projectId) => {
        const prj = get().projects.find((p) => p.id === projectId)
        if (!prj || !canAdvanceStage(prj.stage)) return
        const next = nextProjectStage(prj.stage)
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId ? { ...p, stage: next, stageProgress: Math.min(100, p.stageProgress + 20) } : p),
        }))
        const upd = get().projects.find((p) => p.id === projectId)!
        prj.team.forEach((m) => get().notify(m, { type: 'milestone', text: `${upd.name} moved to stage: ${next}`, link: `/project/${projectId}` }))
      },
      updateTaskStatus: (taskId, status) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, status } : t)) })),
      addTask: (projectId, title, assigneeId, priority, deadline) =>
        set((s) => ({ tasks: [...s.tasks, { id: uid('t'), projectId, title, assigneeId, status: 'To Do', deadline, priority }] })),
      postChat: (projectId, text) => {
        const cu = get().currentUser!
        set((s) => ({ chat: [...s.chat, { id: uid('c'), projectId, authorId: cu.id, text, at: `${nowStamp()}, ${timeNow()}` }] }))
        const prj = get().projects.find((p) => p.id === projectId)
        prj?.team.filter((m) => m !== cu.id).forEach((m) =>
          get().notify(m, { type: 'kg', text: `${cu.name} in ${prj.name}: ${text.slice(0, 50)}`, link: `/project/${projectId}` }))
      },
      uploadFile: (projectId, name, kind) => {
        const cu = get().currentUser!
        set((s) => ({ files: [...s.files, { id: uid('f'), projectId, name, kind, size: '—', uploaderId: cu.id, at: nowStamp() }] }))
        get().audit(`File uploaded to project ${projectId}: ${name}`)
      },
      requestValidation: (projectId) => {
        set((s) => ({
          projects: s.projects.map((p) => (p.id === projectId ? { ...p, validationStatus: transitionValidation(p.validationStatus as 'Pending' | 'Requested' | 'Validated', 'REQUEST') } : p)),
        }))
        const prj = get().projects.find((p) => p.id === projectId)
        const problem = get().problems.find((p) => p.id === prj?.problemId)
        if (problem) {
          set((s) => ({ problems: s.problems.map((p) => (p.id === problem.id ? { ...p, status: transitionProblem(p.status, 'REQUEST_VALIDATION') } : p)) }))
        }
        // notify domain experts + reporter
        get().users.filter((u) => u.role === 'faculty').forEach((f) =>
          get().notify(f.id, { type: 'validation', text: `Validation request: ${prj?.name} — expert review needed`, link: '/review' }))
        if (problem) get().notify(problem.reporterId, { type: 'validation', text: `${prj?.name} is ready for community testing — your feedback is requested`, link: `/project/${projectId}` })
        get().setToast('Validation requested — experts and the community have been notified')
      },

      /* ── review / feedback / loop ── */
      submitReview: (projectId, status, comment) => {
        const cu = get().currentUser!
        const prj = get().projects.find((p) => p.id === projectId)
        if (!prj) return
        const review: ExpertReview = {
          id: uid('r'), projectId, problemId: prj.problemId, expertId: cu.id, status, comment, at: nowStamp(),
        }
        set((s) => ({ reviews: [review, ...s.reviews] }))
        prj.team.forEach((m) => get().notify(m, { type: 'expert', text: `Expert review on ${prj.name}: ${status}`, link: `/project/${projectId}` }))
        const problem = get().problems.find((p) => p.id === prj.problemId)
        if (problem) get().notify(problem.reporterId, { type: 'expert', text: `An expert ${status === 'Approved' ? 'approved' : 'requested changes on'} ${prj.name}`, link: `/project/${projectId}` })
        get().audit(`Expert review (${status}) on ${prj.name} by ${cu.name}`)
        get().setToast(status === 'Approved' ? 'Review submitted: Approved ✓' : 'Changes requested — team notified')
      },
      submitFeedback: ({ projectId, problemId, answers, rating, comment }) => {
        const cu = get().currentUser!
        const fb: Feedback = { id: uid('fb'), projectId, problemId, userId: cu.id, role: cu.role, answers, rating, comment, at: nowStamp() }
        set((s) => ({ feedbacks: [fb, ...s.feedbacks] }))
        const prj = get().projects.find((p) => p.id === projectId)
        if (prj) {
          prj.team.forEach((m) => get().notify(m, { type: 'solution', text: `New field feedback (${rating}★) on ${prj.name}`, link: `/project/${projectId}` }))
        }
        get().setToast('Thank you! Your feedback was shared with the team.')
      },
      setSolutionStatus: async (projectId, sol) => {
        const previousProject = get().projects.find((p) => p.id === projectId)
        if (!previousProject) return { ok: false, message: 'Project not found' }
        const previousProblem = get().problems.find((p) => p.id === previousProject.problemId)
        const nextValidation = transitionValidation(
          previousProject.validationStatus as 'Pending' | 'Requested' | 'Validated', 'VALIDATE',
        )
        const event = sol === 'Needs Improvement' ? 'NEEDS_IMPROVEMENT' : 'SOLVE'
        const nextProblemStatus = previousProblem
          ? transitionProblem(previousProblem.status, event as 'SOLVE' | 'NEEDS_IMPROVEMENT')
          : null
        /* Optimistic: update project and linked problem now, restore both on failure. */
        const outcome = await withOptimistic({
          apply: () => set((s) => ({
            projects: s.projects.map((p) => (
              p.id === projectId ? { ...p, solutionStatus: sol, validationStatus: nextValidation } : p)),
            problems: nextProblemStatus
              ? s.problems.map((p) => (p.id === previousProblem?.id ? { ...p, status: nextProblemStatus } : p))
              : s.problems,
          })),
          rollback: () => set((s) => ({
            projects: s.projects.map((p) => (
              p.id === projectId && p.solutionStatus === sol ? previousProject : p)),
            problems: nextProblemStatus
              ? s.problems.map((p) => (
                p.id === previousProblem?.id && p.status === nextProblemStatus ? previousProblem! : p))
              : s.problems,
          })),
          request: () => rpcOutcome('set_solution_status', { p_project: projectId, p_status: sol }),
        })
        if (outcome.error) {
          get().setToast(outcome.error, 'error')
          return { ok: false, message: outcome.error }
        }
        const prj = get().projects.find((p) => p.id === projectId)
        const problem = get().problems.find((p) => p.id === prj?.problemId)
        if (prj) {
          prj.team.forEach((m) => get().notify(m, { type: 'solution', text: `Solution status: ${sol} — ${prj.name}`, link: `/project/${projectId}` }))
          if (sol === 'Needs Improvement') get().reopenImprovement(projectId)
        }
        if (problem) get().audit(`Community validation: ${sol} for “${problem.title.slice(0, 40)}…”`)
        return { ok: true, message: `Solution status set to ${sol}` }
      },
      reopenImprovement: (projectId) => {
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId ? { ...p, stage: 'Development', stageProgress: Math.min(p.stageProgress, 55), improvementCount: (p.improvementCount ?? 0) + 1 } : p),
          tasks: s.tasks.map((t) => (t.projectId === projectId && t.status === 'Review' ? { ...t, status: transitionTask(t.status, 'REOPEN') } : t)),
        }))
        const prj = get().projects.find((p) => p.id === projectId)
        prj?.team.forEach((m) => get().notify(m, { type: 'task', text: `BUILD → TEST → IMPROVE loop: ${prj.name} sent back to Development`, link: `/project/${projectId}` }))
        get().setToast('Sent back to Development → Testing → Validation (improve loop)')
      },

      /* ── knowledge ground ── */
      addKgPost: (post) => {
        const cu = get().currentUser!
        const p: KgPost = { id: uid('g'), ...post, authorId: cu.id, replies: 0, upvotes: 0, at: nowStamp() }
        set((s) => ({ kgPosts: [p, ...s.kgPosts] }))
        get().setToast('Posted to Knowledge Ground')
      },
      addKgReply: (postId, text) => {
        const cu = get().currentUser!
        set((s) => ({
          kgReplies: [...s.kgReplies, { id: uid('kr'), postId, authorId: cu.id, text, at: nowStamp() }],
          kgPosts: s.kgPosts.map((g) => (g.id === postId ? { ...g, replies: g.replies + 1 } : g)),
        }))
        const post = get().kgPosts.find((g) => g.id === postId)
        if (post && post.authorId !== cu.id) {
          get().notify(post.authorId, { type: 'kg', text: `${cu.name} replied to your Knowledge Ground post`, link: '/knowledge' })
        }
      },
      toggleSavePost: (postId) =>
        set((s) => ({ kgPosts: s.kgPosts.map((g) => (g.id === postId ? { ...g, saved: !g.saved } : g)) })),

      /* ── problem communities ── */
      joinCommunity: (communityId) => {
        const cu = get().currentUser
        if (!cu) return
        const com = get().communities.find((c) => c.id === communityId)
        if (!com || com.memberIds.includes(cu.id)) return
        set((s) => ({
          communities: s.communities.map((c) =>
            c.id === communityId ? { ...c, memberIds: [...c.memberIds, cu.id] } : c),
        }))
        // notify the coordinator + community members about the new member
        const others = com.memberIds.filter((m) => m !== cu.id)
        const coord = com.coordinatorId
        if (coord !== cu.id) get().notify(coord, { type: 'community', text: `${cu.name} joined the community “${com.name}”`, link: `/community/${com.id}` })
        others.slice(0, 6).forEach((m) =>
          get().notify(m, { type: 'community', text: `${cu.name} joined “${com.name}”`, link: `/community/${com.id}` }))
        get().notify(cu.id, { type: 'community', text: `Welcome to “${com.name}” — introduce yourself in the feed`, link: `/community/${com.id}` })
        get().audit(`${cu.name} joined problem community “${com.name}”`)
        get().setToast(`Joined “${com.name}” — ${com.memberIds.length + 1} members now`)
      },
      leaveCommunity: (communityId) => {
        const cu = get().currentUser
        if (!cu) return
        const com = get().communities.find((c) => c.id === communityId)
        if (!com) return
        set((s) => ({
          communities: s.communities.map((c) =>
            c.id === communityId ? { ...c, memberIds: c.memberIds.filter((m) => m !== cu.id) } : c),
        }))
        get().setToast(`Left “${com.name}”`)
      },
      addCommunityPost: (communityId, kind, text) => {
        const cu = get().currentUser
        if (!cu || !text.trim()) return
        const post = { id: uid('cp'), communityId, authorId: cu.id, kind, text: text.trim(), at: `Just now`, likes: 0 }
        set((s) => ({
          communities: s.communities.map((c) =>
            c.id === communityId ? { ...c, posts: [post, ...c.posts] } : c),
        }))
        const com = get().communities.find((c) => c.id === communityId)
        com?.memberIds.filter((m) => m !== cu.id).slice(0, 8).forEach((m) =>
          get().notify(m, { type: 'community', text: `${cu.name} posted in “${com.name}”: ${text.slice(0, 48)}`, link: `/community/${com.id}` }))
      },
      likeCommunityPost: (communityId, postId) => {
        const cu = get().currentUser
        if (!cu) return
        set((s) => ({
          communities: s.communities.map((c) =>
            c.id === communityId
              ? { ...c, posts: c.posts.map((p) => {
                  if (p.id !== postId) return p
                  const liked = p.likedBy?.includes(cu.id)
                  return { ...p, likes: liked ? p.likes - 1 : p.likes + 1, likedBy: liked ? (p.likedBy ?? []).filter((x) => x !== cu.id) : [...(p.likedBy ?? []), cu.id] }
                }) }
              : c),
        }))
      },
      rsvpCommunityEvent: (communityId, eventId) => {
        const cu = get().currentUser
        if (!cu) return
        set((s) => ({
          communities: s.communities.map((c) =>
            c.id === communityId
              ? { ...c, events: c.events.map((e) =>
                  e.id === eventId
                    ? { ...e, rsvps: e.rsvps.includes(cu.id) ? e.rsvps.filter((x) => x !== cu.id) : [...e.rsvps, cu.id] }
                    : e), }
              : c),
        }))
        const com = get().communities.find((c) => c.id === communityId)
        const ev = com?.events.find((e) => e.id === eventId)
        if (ev && !ev.rsvps.includes(cu.id)) get().setToast(`You're going to “${ev.title}” — reminder will appear in notifications`)
      },

      /* ── notifications & audit ── */
      notify: (userId, n) =>
        set((s) => ({
          notifications: [{ id: uid('nt'), userId, at: n.at ?? 'Just now', read: false, type: n.type, text: n.text, link: n.link }, ...s.notifications],
        })),
      markAllRead: () =>
        set((s) => ({ notifications: s.notifications.map((n) => (n.userId === s.currentUser?.id ? { ...n, read: true } : n)) })),
      markRead: (id) => set((s) => ({ notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: transitionNotificationRead(n.read ? 'read' : 'unread', 'MARK_READ') === 'read' } : n)) })),
      audit: (action) =>
        set((s) => ({
          auditLog: [{ id: uid('a'), at: `${nowStamp()} · ${timeNow()}`, actor: s.currentUser?.name ?? 'System', action }, ...s.auditLog],
        })),
    }),
    {
      name: 'sahayak-ui-v1',
      /* Only UI preferences are persisted. Identity and privileges stay server-side. */
      partialize: (s) => ({ lang: s.lang, consent: s.consent }),
      onRehydrateStorage: () => (state) => {
        if (!state) return
        state.hydrated = true
        if (!state.sla) state.sla = DEFAULT_SLA
        if (!state.feasibilityReports) state.feasibilityReports = []
        if (!state.applications) state.applications = []
        if (!state.emergencyOffers) state.emergencyOffers = []
        if (!state.emergencyAssignments) state.emergencyAssignments = []
      },
      version: 3,
    },
  ),
)

/* ───────────────── RBAC helpers ───────────────── */

export const isCommunity = (r?: Role) => r === 'citizen' || r === 'farmer' || r === 'health_worker'
export const isStudent = (r?: Role) => r === 'student'
export const isExpert = (r?: Role) => r === 'faculty'
export const canSubmitProblem = (r?: Role) => isCommunity(r)
export const canReview = (r?: Role) => r === 'faculty' || r === 'admin'
export const canValidateSolution = (r?: Role) => isCommunity(r) || r === 'admin'

export const ROLE_LABEL: Record<Role, string> = {
  citizen: 'Community / Citizen', farmer: 'Farmer', health_worker: 'Healthcare Institution / Worker',
  student: 'Student', faculty: 'Faculty / Domain Expert', industry: 'Industry / Startup / MSME',
  admin: 'Admin / Institution / Government',
}

export const ROLE_HOME: Record<Role, string> = {
  citizen: '/community', farmer: '/community', health_worker: '/community',
  student: '/student', faculty: '/review', industry: '/industry', admin: '/admin',
}

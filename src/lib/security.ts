import type { Role } from '@/data/types'

/** Bump whenever the privacy notice or consent wording changes. */
export const POLICY_VERSION = '2026-11-26'

const ALL_ROLES: Role[] = ['citizen', 'farmer', 'health_worker', 'student', 'faculty', 'industry', 'admin']

/** Roles a new account may choose for itself. Everything else is granted by an administrator. */
export const SELF_SIGNUP_ROLES: Role[] = ['citizen', 'farmer', 'health_worker', 'student']

/** Roles that need a trusted administrator or invitation before assignment. */
export const PRIVILEGED_ROLES: Role[] = ['faculty', 'industry', 'admin']

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && ALL_ROLES.includes(value as Role)
}

export function isSelfSignupRole(value: unknown): value is Role {
  return isRole(value) && SELF_SIGNUP_ROLES.includes(value)
}

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
const HTML_TAG = /<\/?[a-z][^>]*>/gi

/**
 * Normalises user text before it is stored or rendered:
 * strips control characters and markup, collapses whitespace and enforces a
 * length limit. React already escapes on render; this prevents stored payloads
 * (and future non-React consumers) from carrying active markup.
 */
export function sanitizeText(input: unknown, max = 2000): string {
  if (input == null) return ''
  return String(input)
    .replace(CONTROL_CHARS, ' ')
    .replace(HTML_TAG, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

/** Multi-line variant used for descriptions and comments. */
export function sanitizeMultiline(input: unknown, max = 4000): string {
  if (input == null) return ''
  return String(input)
    .replace(CONTROL_CHARS, ' ')
    .replace(HTML_TAG, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)
}

const COORD_PAIR = /-?\d{1,3}\.\d{3,}\s*[,;]\s*-?\d{1,3}\.\d{3,}/g
const LAT_LNG_LABEL = /(lat(itude)?|lng|long(itude)?)\s*[:=]?\s*-?\d+(\.\d+)?/gi
const HOUSE_NUMBER = /\b(house|h\.?no|door|plot|flat)\s*(no\.?)?\s*[-:]?\s*\d+[a-z]?/gi
const PIN_CODE = /\b\d{6}\b/g

/**
 * SahayaK only needs a coarse location (village / block / district).
 * Removes coordinates, house/plot numbers and PIN codes before storage.
 */
export function stripPreciseLocation(input: unknown): { text: string; removed: boolean } {
  const raw = sanitizeText(input, 160)
  let removed = false
  const clean = raw
    .replace(COORD_PAIR, () => { removed = true; return '' })
    .replace(LAT_LNG_LABEL, () => { removed = true; return '' })
    .replace(HOUSE_NUMBER, () => { removed = true; return '' })
    .replace(PIN_CODE, () => { removed = true; return '' })
    .replace(/\s{2,}/g, ' ')
    .replace(/^[,;\s]+|[,;\s]+$/g, '')
  return { text: clean, removed }
}

/** Flags personal data patterns so the UI can warn before submission. */
export function containsPersonalData(text: string): string[] {
  const findings: string[] = []
  if (/[\w.+-]+@[\w-]+\.[\w.]{2,}/.test(text)) findings.push('email address')
  if (/(?:\+91[\s-]?)?(?:\d[\s-]?){10}/.test(text)) findings.push('phone number')
  if (/\b\d{4}\s?\d{4}\s?\d{4}\b/.test(text)) findings.push('Aadhaar-like ID')
  if (/\b(patient|mr\.?|mrs\.?)\s+[A-Z][a-z]+\b/i.test(text)) findings.push('possible patient name')
  return findings
}

/**
 * Only same-origin, path-only redirects are accepted. Blocks `//evil.example`,
 * `https://evil.example` and `javascript:` style open redirects.
 */
export function safeRedirectPath(raw: string | null | undefined, fallback = '/'): string {
  if (!raw) return fallback
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback
  return raw
}

/** CSRF-ish protection: only accept same-origin navigations for mutations. */
export function isSameOrigin(url: string): boolean {
  try {
    return new URL(url, window.location.origin).origin === window.location.origin
  } catch {
    return false
  }
}

/**
 * Capability matrix used by the UI. The database RLS policies are the source of
 * truth; this only hides actions the current role can never perform.
 */
export type Capability =
  | 'submit_problem' | 'create_project' | 'expert_review' | 'admin_console'
  | 'validate_solution' | 'moderate' | 'delete_any' | 'manage_orgs'
  | 'read_audit' | 'complete_deletion'

const CAPS: Record<Capability, Role[]> = {
  submit_problem: ['citizen', 'farmer', 'health_worker', 'admin'],
  create_project: ['student', 'faculty', 'admin'],
  expert_review: ['faculty', 'admin'],
  admin_console: ['admin'],
  validate_solution: ['citizen', 'farmer', 'health_worker', 'admin'],
  moderate: ['admin'],
  delete_any: ['admin'],
  manage_orgs: ['admin'],
  read_audit: ['admin'],
  complete_deletion: ['admin'],
}

// UI only — the database RLS policies are the enforcement layer.
export function can(role: Role | undefined | null, capability: Capability): boolean {
  return !!role && CAPS[capability].includes(role)
}

/** Escapes text before it is placed into HTML strings (for example Leaflet tooltips). */
export function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string))
}

/** Human-readable tracking id: SK-26-7F3A9C. */
export function makeTrackingId(): string {
  const year = String(new Date().getFullYear()).slice(-2)
  const bytes = new Uint8Array(3)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  return `SK-${year}-${Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()}`
}

/**
 * Client-side sliding-window limiter. Mirrors the server limits for fast
 * feedback; it is NOT a security boundary (localStorage is user-controlled).
 */
export interface RateLimitRule { limit: number; windowMs: number }

export const RATE_LIMITS: Record<string, RateLimitRule> = {
  problem_submit: { limit: 3, windowMs: 10 * 60 * 1000 },
  grievance: { limit: 3, windowMs: 60 * 60 * 1000 },
  deletion_request: { limit: 2, windowMs: 24 * 60 * 60 * 1000 },
  media_upload: { limit: 20, windowMs: 60 * 60 * 1000 },
  comment: { limit: 20, windowMs: 60 * 60 * 1000 },
  auth_otp: { limit: 5, windowMs: 15 * 60 * 1000 },
  auth_register: { limit: 5, windowMs: 60 * 60 * 1000 },
  password_reset: { limit: 3, windowMs: 60 * 60 * 1000 },
}

const RL_KEY = 'sahayak:rl'

export function clientRateLimit(action: keyof typeof RATE_LIMITS): { allowed: boolean; retryAfterMs: number } {
  const rule = RATE_LIMITS[action]
  const now = Date.now()
  let store: Record<string, number[]> = {}
  try { store = JSON.parse(localStorage.getItem(RL_KEY) ?? '{}') as Record<string, number[]> } catch { store = {} }
  const hits = (store[action] ?? []).filter((t) => now - t < rule.windowMs)
  if (hits.length >= rule.limit) {
    return { allowed: false, retryAfterMs: rule.windowMs - (now - hits[0]) }
  }
  hits.push(now)
  store[action] = hits
  try { localStorage.setItem(RL_KEY, JSON.stringify(store)) } catch { /* ignore quota */ }
  return { allowed: true, retryAfterMs: 0 }
}

export function formatWait(ms: number): string {
  const mins = Math.ceil(ms / 60000)
  return mins >= 60 ? `${Math.ceil(mins / 60)} hour(s)` : `${mins} minute(s)`
}

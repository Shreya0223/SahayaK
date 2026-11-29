import { errorMessage } from './net'

export interface ErrorEntry {
  id: string
  at: string
  message: string
  context?: string
  route?: string
  role?: string
  stack?: string
}

const KEY = 'sahayak:errors'
const MAX = 25

const scrub = (text: string) =>
  text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]{2,}/g, '[email]')
    .replace(/(?:\+91[\s-]?)?(?:\d[\s-]?){10}/g, '[phone]')
    .slice(0, 400)

function read(): ErrorEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as ErrorEntry[]
    return Array.isArray(raw) ? raw.slice(0, MAX) : []
  } catch {
    return []
  }
}

function write(entries: ErrorEntry[]) {
  try { localStorage.setItem(KEY, JSON.stringify(entries.slice(0, MAX))) } catch { /* quota */ }
}

/**
 * Records a bounded, PII-scrubbed error journal locally and forwards the event
 * to any monitoring sink installed on window (see docs/security.md).
 */
export function reportError(error: unknown, context?: string): ErrorEntry {
  const entry: ErrorEntry = {
    id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    message: scrub(errorMessage(error)),
    context,
    route: typeof window !== 'undefined' ? window.location.pathname : undefined,
    role: (() => {
      try {
        const raw = JSON.parse(localStorage.getItem('sahayak-v1') ?? '{}') as { state?: { currentUser?: { role?: string } } }
        return raw.state?.currentUser?.role
      } catch { return undefined }
    })(),
    stack: error instanceof Error && error.stack ? scrub(error.stack).slice(0, 800) : undefined,
  }
  write([entry, ...read()])
  const sink = (window as unknown as { __sahayakMonitor?: (e: ErrorEntry) => void }).__sahayakMonitor
  if (typeof sink === 'function') {
    try { sink(entry) } catch { /* never let monitoring break the app */ }
  }
  return entry
}

export function getErrorLog(): ErrorEntry[] {
  return read()
}

export function clearErrorLog() {
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
}

let installed = false

export function installGlobalErrorHandlers() {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('error', (event) => {
    if (event.error) reportError(event.error, 'window.error')
  })
  window.addEventListener('unhandledrejection', (event) => {
    reportError(event.reason, 'unhandledrejection')
  })
}

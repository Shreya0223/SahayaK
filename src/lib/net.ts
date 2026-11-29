import { useCallback, useEffect, useRef, useState } from 'react'

export class TransientError extends Error {
  retryable = true
  status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.name = 'TransientError'
    this.status = status
  }
}

/** Network failures, timeouts, 408/425/429 and 5xx are worth retrying; 4xx never are. */
export function isTransient(error: unknown): boolean {
  if (!error) return false
  if (error instanceof TransientError) return true
  if (error instanceof DOMException && error.name === 'AbortError') return false
  const e = error as { status?: number; statusCode?: number; message?: string; name?: string; code?: string }
  const status = e.status ?? e.statusCode
  if (typeof status === 'number') return status === 408 || status === 425 || status === 429 || status >= 500
  if (e.name === 'TypeError' && /fetch|network/i.test(e.message ?? '')) return true
  if (e.code === 'NETWORK_ERROR' || e.code === 'ECONNRESET' || e.code === 'ETIMEDOUT') return true
  return /failed to fetch|networkerror|network request failed|timeout|timed out|load failed/i.test(e.message ?? '')
}

export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!error) return fallback
  const e = error as { message?: string; error_description?: string; error?: string }
  return e.message || e.error_description || e.error || fallback
}

export interface RetryOptions {
  retries?: number
  baseMs?: number
  maxMs?: number
  signal?: AbortSignal
  onRetry?: (attempt: number, waitMs: number, error: unknown) => void
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException('Aborted', 'AbortError')); return }
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')) }, { once: true })
  })

/**
 * Runs `fn` with exponential backoff and full jitter. Only transient failures
 * are retried; validation/auth errors surface immediately.
 */
export async function withRetry<T>(fn: (attempt: number) => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const { retries = 3, baseMs = 400, maxMs = 8000, signal, onRetry } = opts
  let lastError: unknown
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    try {
      return await fn(attempt)
    } catch (error) {
      lastError = error
      if (attempt === retries || !isTransient(error)) throw error
      const ceiling = Math.min(maxMs, baseMs * 2 ** attempt)
      const wait = Math.round(ceiling / 2 + Math.random() * (ceiling / 2))
      onRetry?.(attempt + 1, wait, error)
      await sleep(wait, signal)
    }
  }
  throw lastError
}

export function useOnlineStatus() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down) }
  }, [])
  return online
}

let idemSeq = 0
function newIdempotencyKey() {
  idemSeq += 1
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${idemSeq}`
  return `idem_${rand}`
}

/**
 * Prevents duplicate submissions (double click, Enter + click, retry storms)
 * and exposes one idempotency key per logical submission.
 */
export function useSubmitGuard<T>() {
  const [pending, setPending] = useState(false)
  const inFlight = useRef(false)
  const key = useRef(newIdempotencyKey())

  const run = useCallback(async (fn: (idempotencyKey: string) => Promise<T>): Promise<T | undefined> => {
    if (inFlight.current) return undefined
    inFlight.current = true
    setPending(true)
    try {
      return await fn(key.current)
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }, [])

  const reset = useCallback(() => { key.current = newIdempotencyKey() }, [])
  return { pending, run, reset, idempotencyKey: key.current }
}

/** Retry helper for UI buttons ("Try again"). */
export function useRetryableAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const execute = useCallback(async <T,>(fn: () => Promise<T>, opts?: RetryOptions): Promise<T | null> => {
    setBusy(true)
    setError(null)
    try {
      return await withRetry(fn, opts)
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return null
      setError(errorMessage(e))
      return null
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, error, execute, clearError: () => setError(null) }
}

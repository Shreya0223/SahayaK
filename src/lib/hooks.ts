import { useCallback, useEffect, useRef, useState } from 'react'

/** Value that only updates after `delay` ms of quiet — used for search inputs. */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return debounced
}

/** Throttled callback: runs immediately, then at most once per `wait` ms (trailing call kept). */
export function useThrottledCallback<A extends unknown[]>(
  fn: (...args: A) => void,
  wait = 800,
): (...args: A) => void {
  const last = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<A | null>(null)
  const fnRef = useRef(fn)
  fnRef.current = fn
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  return useCallback((...args: A) => {
    const now = Date.now()
    const remaining = wait - (now - last.current)
    if (remaining <= 0) {
      last.current = now
      fnRef.current(...args)
    } else {
      pending.current = args
      if (!timer.current) {
        timer.current = setTimeout(() => {
          timer.current = null
          last.current = Date.now()
          if (pending.current) fnRef.current(...pending.current)
        }, remaining)
      }
    }
  }, [wait])
}

const draftKey = (userId: string, key: string) => `sahayak:draft:${userId || 'anon'}:${key}`

export function readDraft<T>(userId: string, key: string): { value: T; at: number } | null {
  try {
    const raw = localStorage.getItem(draftKey(userId, key))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { value: T; at: number }
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

export function clearDraft(userId: string, key: string) {
  try { localStorage.removeItem(draftKey(userId, key)) } catch { /* storage unavailable */ }
}

/** Persists `value` to localStorage after a quiet period. Returns when it last saved. */
export function useAutosave<T>(userId: string, key: string, value: T, opts: { delay?: number; enabled?: boolean } = {}) {
  const { delay = 700, enabled = true } = opts
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const serialized = JSON.stringify(value)
  const first = useRef(true)
  useEffect(() => {
    if (!enabled) return
    if (first.current) { first.current = false; return }
    const t = setTimeout(() => {
      try {
        localStorage.setItem(draftKey(userId, key), JSON.stringify({ value, at: Date.now() }))
        setSavedAt(Date.now())
      } catch { /* quota / private mode — autosave is best-effort */ }
    }, delay)
    return () => clearTimeout(t)
    // `serialized` covers every meaningful change; `value` itself is a fresh object each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, key, serialized, delay, enabled])
  return { savedAt }
}

/** True for the first `ms` after mount — pairs with skeleton loaders. */
export function usePageLoading(ms = 420) {
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const t = setTimeout(() => setLoading(false), ms)
    return () => clearTimeout(t)
  }, [ms])
  return loading
}

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : false)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatches(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return matches
}

/** Whether focus is currently in a text field (so global hotkeys can stand down). */
export function isTypingTarget(el: EventTarget | null) {
  const node = el as HTMLElement | null
  if (!node) return false
  const tag = node.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable
}

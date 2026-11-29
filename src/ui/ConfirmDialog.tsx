import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import { cx } from './common'

export interface ConfirmOptions {
  title: string
  body?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'default'
  /** Optional text the user must type to confirm (e.g. the project name). */
  requireText?: string
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>

const ConfirmContext = createContext<ConfirmFn | null>(null)

export function useConfirm() {
  const ctx = useContext(ConfirmContext)
  if (!ctx) throw new Error('useConfirm must be used inside <ConfirmProvider>')
  return ctx
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null)
  const [typed, setTyped] = useState('')
  const resolver = useRef<((v: boolean) => void) | null>(null)
  const cancelRef = useRef<HTMLButtonElement | null>(null)

  const confirm = useCallback<ConfirmFn>((o) => {
    setTyped('')
    setOpts(o)
    return new Promise<boolean>((resolve) => { resolver.current = resolve })
  }, [])

  const settle = useCallback((value: boolean) => {
    resolver.current?.(value)
    resolver.current = null
    setOpts(null)
  }, [])

  useEffect(() => {
    if (!opts) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); settle(false) }
      if (e.key === 'Enter' && (!opts.requireText || typed === opts.requireText)) {
        e.preventDefault(); settle(true)
      }
    }
    document.addEventListener('keydown', onKey)
    cancelRef.current?.focus()
    return () => document.removeEventListener('keydown', onKey)
  }, [opts, typed, settle])

  const blocked = !!opts?.requireText && typed !== opts.requireText

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {opts && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-pine-950/45 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) settle(false) }}>
          <div
            role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body"
            className="w-full max-w-md animate-fade-up rounded-2xl border border-pine-900/10 bg-paper p-5 shadow-pop"
          >
            <div className="flex items-start gap-3">
              <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-full',
                opts.tone === 'danger' ? 'bg-rose-100 text-rose-700' : 'bg-pine-100 text-pine-800')}>
                <AlertTriangle size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="confirm-title" className="text-base font-extrabold text-ink">{opts.title}</h2>
                {opts.body && <div id="confirm-body" className="mt-1 text-sm leading-relaxed text-pine-900/60">{opts.body}</div>}
              </div>
              <button className="rounded-full p-1 text-pine-900/40 hover:bg-pine-900/5" onClick={() => settle(false)} aria-label="Cancel">
                <X size={16} />
              </button>
            </div>
            {opts.requireText && (
              <div className="mt-4">
                <label className="label" htmlFor="confirm-text">Type “{opts.requireText}” to confirm</label>
                <input id="confirm-text" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
              </div>
            )}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button ref={cancelRef} className="btn-secondary" onClick={() => settle(false)}>
                {opts.cancelLabel ?? 'Cancel'}
              </button>
              <button
                className={opts.tone === 'danger' ? 'btn-danger' : 'btn-primary'}
                disabled={blocked}
                onClick={() => settle(true)}
              >
                {opts.confirmLabel ?? 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  )
}

import { useEffect, useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { cx } from '@/ui/common'

export function ScrollProgress() {
  const [pct, setPct] = useState(0)
  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement
      const total = h.scrollHeight - h.clientHeight
      setPct(total > 0 ? (h.scrollTop / total) * 100 : 0)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])
  return (
    <div className="fixed left-0 top-0 z-[60] h-1 w-full bg-transparent" aria-hidden>
      <div className="h-full bg-pine-600 transition-[width] duration-150 dark:bg-pine-400" style={{ width: `${pct}%` }} />
    </div>
  )
}

export function BackToTop() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 400)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  if (!show) return null
  return (
    <button
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="Back to top"
      className={cx('fixed bottom-6 right-6 z-[60] grid h-11 w-11 place-items-center rounded-full bg-pine-800 text-paper shadow-pop transition hover:bg-pine-900 dark:bg-pine-600 dark:hover:bg-pine-500')}
    >
      <ArrowUp size={18} />
    </button>
  )
}
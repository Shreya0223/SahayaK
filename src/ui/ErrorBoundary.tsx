import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { RotateCcw, TriangleAlert } from 'lucide-react'
import { reportError } from '@/lib/monitoring'

interface Props { children: ReactNode; onReset?: () => void }
interface State { error: Error | null; info: string | null }

/** Catches render-time failures so one broken page can't blank the whole app. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, info: null }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep a breadcrumb for support without shipping it anywhere.
    console.error('[SahayaK] render error:', error, info.componentStack)
    reportError(error, 'route-boundary')
    this.setState({ info: info.componentStack ?? null })
  }

  private retry = () => {
    this.setState({ error: null, info: null })
    this.props.onReset?.()
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="container-p flex min-h-[60vh] max-w-2xl flex-col items-center justify-center py-16 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-rose-100 text-rose-700">
          <TriangleAlert size={26} />
        </span>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-ink">Something went wrong on this page</h1>
        <p className="mt-2 max-w-md text-sm text-pine-900/60">
          Your saved work is safe. Retry the page — if it keeps failing, head home and try again from there.
        </p>
        <pre className="mt-4 max-h-32 w-full overflow-auto rounded-xl bg-pine-900/[0.05] p-3 text-left text-[11px] text-pine-900/60">
          {this.state.error.message}
        </pre>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button className="btn-primary" onClick={this.retry}><RotateCcw size={15} /> Retry</button>
          <Link to="/" className="btn-secondary" onClick={this.retry}>Go home</Link>
          <button className="btn-ghost" onClick={() => window.location.reload()}>Reload app</button>
        </div>
      </div>
    )
  }
}

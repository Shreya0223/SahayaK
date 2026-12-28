import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, ShieldCheck } from 'lucide-react'
import { useStore, ROLE_HOME } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { LogoMark } from '@/ui/Logo'

const BENEFITS = [
  'Report a real problem in minutes',
  'Get matched with the right skills & people',
  'Collaborate in a structured workspace',
  'Validate with qualified experts',
  'Track real impact on the ground',
]

export default function Login() {
  const { loading: authLoading, error: authError, signInWithGoogle } = useAuth()
  const currentUser = useStore((s) => s.currentUser)
  const navigate = useNavigate()
  const [signingIn, setSigningIn] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    if (authLoading || !currentUser) return
    if (!currentUser.onboarded) navigate('/onboarding', { replace: true })
    else navigate(ROLE_HOME[currentUser.role], { replace: true })
  }, [authLoading, currentUser, navigate])

  const handleGoogleSignIn = async () => {
    setLocalError(null)
    setSigningIn(true)
    try {
      await signInWithGoogle()
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : 'Google sign-in failed. Please try again.')
      setSigningIn(false)
    }
  }

  return (
    <div className="min-h-screen bg-cream">
      <div className="grid min-h-screen lg:grid-cols-2">
        {/* LEFT — product storytelling */}
        <section className="relative flex flex-col justify-center overflow-hidden bg-pine-900 px-6 py-12 text-paper sm:px-10 lg:px-16 lg:py-16">
          <div className="pointer-events-none absolute inset-0 opacity-25" aria-hidden>
            <div className="absolute -right-20 -top-20 h-96 w-96 rounded-full bg-pine-800 blur-3xl" />
            <div className="absolute -bottom-24 -left-10 h-80 w-80 rounded-full bg-navy blur-3xl" />
          </div>

          <Link to="/" className="relative mb-8 inline-flex items-center gap-2.5 self-start">
            <LogoMark size={40} className="rounded-xl bg-paper p-0.5 ring-1 ring-paper/20" />
            <span className="text-lg font-extrabold tracking-tight">SahayaK</span>
          </Link>

          <div className="relative max-w-lg animate-fade-up">
            <span className="chip border border-paper/20 bg-paper/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-paper/85">
              📍 Ranchi Rural Hub
            </span>

            <h1 className="mt-6 font-display text-3xl font-extrabold leading-[1.08] tracking-tight sm:text-4xl lg:text-5xl">
              A real problem.
              <br />
              <span className="text-pine-300">The right knowledge.</span>
              <br />
              <span className="text-paper/70">The right people.</span>
            </h1>

            <p className="mt-5 max-w-md text-base leading-relaxed text-paper/75">
              SahayaK connects citizens, students, experts and organisations to turn real societal problems
              into validated, collaborative solutions — across agriculture and healthcare.
            </p>

            <ul className="mt-8 space-y-3">
              {BENEFITS.map((b) => (
                <li key={b} className="flex items-start gap-2.5 text-sm text-paper/85">
                  <Check size={16} className="mt-0.5 shrink-0 text-pine-300" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>

            <p className="mt-8 border-l-2 border-pine-300/40 pl-4 text-sm italic text-paper/70">
              “Students contribute the technology, research and prototypes — qualified experts validate every
              domain decision.”
            </p>

            <div className="mt-8 flex items-center gap-2 text-xs text-paper/55">
              <ShieldCheck size={14} className="text-pine-300" />
              Role-based access · Healthcare data stays protected
            </div>
          </div>
        </section>

        {/* RIGHT — auth card */}
        <section className="flex flex-col items-center justify-center px-5 py-12 sm:px-10 lg:px-16">
          <div className="w-full max-w-md animate-fade-up">
            <Link to="/" className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-pine-900/55 hover:text-ink lg:hidden">
              <ArrowLeft size={14} /> Back to home
            </Link>

            <div className="card p-7 sm:p-9">
              <div className="flex flex-col items-center text-center">
                <LogoMark size={48} className="rounded-2xl bg-paper p-1 ring-1 ring-pine-900/10" />
                <h2 className="mt-5 text-2xl font-extrabold tracking-tight text-ink">Welcome back</h2>
                <p className="mt-1.5 text-sm text-pine-900/55">
                  Sign in to continue your journey from problem to impact.
                </p>
              </div>

              <button
                onClick={handleGoogleSignIn}
                disabled={signingIn || authLoading}
                aria-busy={signingIn}
                className="mt-7 flex w-full items-center justify-center gap-3 rounded-xl border border-pine-900/15 bg-paper px-4 py-3 text-sm font-bold text-ink shadow-sm transition hover:bg-pine-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                {signingIn ? 'Connecting to Google…' : 'Continue with Google'}
              </button>
              {(localError || authError) && (
                <p className="mt-3 text-center text-xs font-semibold text-rose-700" role="alert">
                  {localError || authError}
                </p>
              )}

              <p className="mt-4 text-center text-[11px] leading-relaxed text-pine-900/45">
                By continuing, you agree to the{' '}
                <Link to="/privacy" className="font-semibold text-pine-700 hover:underline">Terms</Link>
                {' '}and{' '}
                <Link to="/privacy" className="font-semibold text-pine-700 hover:underline">Privacy Policy</Link>.
              </p>

              <div className="mt-6 border-t border-pine-900/10 pt-5 text-center">
                <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-pine-700 hover:underline">
                  <ArrowLeft size={14} /> Return to landing page
                </Link>
              </div>
            </div>

            <p className="mt-6 text-center text-[11px] text-pine-900/40">
              You'll be redirected to Google to choose an account, then returned here.
            </p>
          </div>
        </section>
      </div>

    </div>
  )
}

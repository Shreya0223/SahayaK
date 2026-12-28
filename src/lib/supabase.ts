import { createClient } from '@supabase/supabase-js'

/* SahayaK Supabase project — publishable (anon) key only; safe for client bundles.
 * Used for real email verification: Supabase Auth emails a 6-digit OTP to the
 * user's real inbox; the app confirms it server-side via auth.verifyOtp().
 * Demo accounts (seed users) keep the on-screen demo-inbox flow instead.
 *
 * Config comes from env vars so deployments (Vercel etc.) can point at their own
 * project without code changes. The literals below are the publishable demo
 * credentials — intentionally NOT secrets, and used as local fallbacks. */
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://cihviyogcfnwavqxckmk.supabase.co'
export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ?? 'sb_publishable_UiHtNEAcy6_LTDb1dB0AvA_A3OlZ8Nw'

/* True only when the deployment supplies its own project. Feature code that
 * depends on server privileges (private storage, metadata writes, deletion
 * requests) checks this and degrades honestly instead of pretending to work.
 * The publishable anon key above is public by design; a service-role key must
 * never appear in any VITE_* variable. */
export const isSupabaseConfigured = Boolean(
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY,
)

/* A production build must point at a real Supabase project. Fail loudly instead
 * of silently falling back to the demo credentials. */
if (import.meta.env.PROD && !isSupabaseConfigured) {
  throw new Error(
    'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY for this deployment.',
  )
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    /* Supabase now also backs Google OAuth, so the session must persist and be
       restored on load (and OAuth redirects must be detected in the URL). */
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
})

/* Where Supabase email links (confirm / magic-link) should land, on any host —
 * works unchanged on localhost, Vercel preview URLs and the production domain. */
export const emailRedirectTo = () => `${window.location.origin}/auth`

/* Where Supabase OAuth (Google) should redirect back to, on any host. Configurable
 * via VITE_AUTH_REDIRECT_URL so deployments can point at a dedicated callback. */
export const authRedirectTo = () => {
  const configured = import.meta.env.VITE_AUTH_REDIRECT_URL
  const fallback = `${window.location.origin}`
  if (!configured) return fallback
  try {
    const url = new URL(configured, window.location.origin)
    // An allow-listed redirect may only point at this site; never an open redirect.
    return url.origin === window.location.origin ? url.toString() : fallback
  } catch {
    return fallback
  }
}

/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL, e.g. https://<ref>.supabase.co */
  readonly VITE_SUPABASE_URL?: string
  /** Supabase publishable (anon) key — sb_publishable_… or legacy anon JWT */
  readonly VITE_SUPABASE_ANON_KEY?: string
  /** Optional override for the Supabase OAuth (Google) redirect URL. */
  readonly VITE_AUTH_REDIRECT_URL?: string
  /** "true" enables the seeded demo accounts. Off by default in production. */
  readonly VITE_DEMO_MODE?: string
  /** Google Analytics measurement ID; analytics is disabled when unset. */
  readonly VITE_GA_MEASUREMENT_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module '*.svg' {
  const src: string
  export default src
}

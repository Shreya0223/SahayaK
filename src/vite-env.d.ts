/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL, e.g. https://<ref>.supabase.co */
  readonly VITE_SUPABASE_URL?: string
  /** Supabase publishable (anon) key — sb_publishable_… or legacy anon JWT */
  readonly VITE_SUPABASE_ANON_KEY?: string
  /** Optional override for the Supabase OAuth (Google) redirect URL. */
  readonly VITE_AUTH_REDIRECT_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module '*.svg' {
  const src: string
  export default src
}

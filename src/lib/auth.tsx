import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase, authRedirectTo, isSupabaseConfigured } from './supabase'
import { useStore } from '@/data/store'
import { fetchServerProfile } from '@/services/profile'
import { PROFILE_GC_MS, PROFILE_STALE_MS, clearUserCache, profileQueryKey } from './queryClient'
import { clearUploadUserCache } from './uploads'

interface AuthContextValue {
  user: User | null
  session: Session | null
  loading: boolean
  error: string | null
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
  clearError: () => void
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [sessionResolved, setSessionResolved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /* Fingerprint of the server profile currently synced into the store. */
  const syncedProfile = useRef<string | null>(null)
  const user = session?.user ?? null

  useEffect(() => {
    const params = new URLSearchParams(
      (window.location.hash ? window.location.hash.replace(/^#/, '') : '') || window.location.search,
    )
    const urlError = params.get('error_description') || params.get('error')
    if (urlError) {
      setError(urlError)
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }

    let mounted = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return
      setSession(nextSession)
    })

    void supabase.auth.getSession().then(({ data, error: sessErr }) => {
      if (!mounted) return
      if (sessErr) setError(sessErr.message)
      setSession(data.session)
      setSessionResolved(true)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  /* Profile is cached per user id. On focus or reconnect TanStack Query refetches it in the
     background, and the result below updates the store only when something changed. */
  const profileQuery = useQuery({
    queryKey: profileQueryKey(user?.id ?? 'anonymous'),
    queryFn: () => fetchServerProfile(user!),
    enabled: Boolean(user) && isSupabaseConfigured,
    staleTime: PROFILE_STALE_MS,
    gcTime: PROFILE_GC_MS,
  })

  useEffect(() => {
    if (!sessionResolved) return
    if (!user) {
      /* Only clear a server-backed session. Demo users have no Supabase session. */
      if (syncedProfile.current !== null) {
        syncedProfile.current = null
        useStore.getState().logout()
        clearUserCache(queryClient)
      }
      return
    }
    if (!isSupabaseConfigured || profileQuery.isPending) return

    const profile = profileQuery.data
    if (profile) {
      const fingerprint = [
        profile.id, profile.name, profile.role, profile.verified, profile.onboarded,
        profile.location, profile.email ?? '',
      ].join('|')
      if (syncedProfile.current !== fingerprint) {
        syncedProfile.current = fingerprint
        useStore.getState().setServerUser(profile)
        /* Account switch: drop every cached entry that belongs to another user. */
        clearUserCache(queryClient, profile.id)
      }
      return
    }

    /* Profile is missing or unreadable: never keep a half-valid server session. */
    if (syncedProfile.current !== user.id) {
      syncedProfile.current = user.id
      try { void supabase.auth.signOut() } catch { /* local state is cleared below */ }
      useStore.getState().logout()
      clearUserCache(queryClient)
    }
  }, [sessionResolved, user, profileQuery.isPending, profileQuery.data, queryClient])

  const loading = !sessionResolved || (Boolean(user) && isSupabaseConfigured && profileQuery.isPending)

  const signInWithGoogle = async () => {
    setError(null)
    try {
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: authRedirectTo() },
      })
      if (oauthErr) throw oauthErr
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to start Google sign-in.'
      setError(msg)
      throw e instanceof Error ? e : new Error(msg)
    }
  }

  const signOut = async () => {
    try {
      await supabase.auth.signOut()
    } catch {
      // The local session is cleared below even if the network call fails.
    }
    syncedProfile.current = null
    clearUploadUserCache()
    useStore.getState().logout()
    queryClient.clear()
    setSession(null)
  }

  const clearError = () => setError(null)

  return (
    <AuthContext.Provider value={{ user, session, loading, error, signInWithGoogle, signOut, clearError }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}

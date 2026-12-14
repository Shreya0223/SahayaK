import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase, authRedirectTo } from './supabase'
import { useStore } from '@/data/store'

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
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const syncedUserIdRef = useRef<string | null>(null)

  const syncStore = (nextSession: Session | null) => {
    const supaUser = nextSession?.user ?? null
    if (supaUser) {
      if (syncedUserIdRef.current === supaUser.id) return
      syncedUserIdRef.current = supaUser.id
      const email = supaUser.email ?? ''
      const name =
        (supaUser.user_metadata?.full_name as string | undefined) ??
        (supaUser.user_metadata?.name as string | undefined) ??
        (email ? email.split('@')[0] : 'Google User')
      const u = useStore.getState().login(email, name)
      if (u) {
        useStore.setState((s) => ({
          currentUser: s.currentUser ? { ...s.currentUser, emailVerified: true, provider: 'google' } : s.currentUser,
          users: s.users.map((x) => (x.id === u.id ? { ...x, emailVerified: true, provider: 'google' as const } : x)),
        }))
      }
    } else if (syncedUserIdRef.current !== null) {
      syncedUserIdRef.current = null
      useStore.getState().logout()
    }
  }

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
      setUser(nextSession?.user ?? null)
      setLoading(false)
      syncStore(nextSession)
    })

    supabase.auth.getSession().then(({ data, error: sessErr }) => {
      if (!mounted) return
      if (sessErr) setError(sessErr.message)
      setSession(data.session)
      setUser(data.session?.user ?? null)
      setLoading(false)
      syncStore(data.session)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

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
      // ignore
    }
    useStore.getState().logout()
    syncedUserIdRef.current = null
    setUser(null)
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

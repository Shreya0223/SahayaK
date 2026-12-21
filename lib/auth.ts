import { redirect } from 'next/navigation'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { Profile, UserRole } from '@/lib/types'

/**
 * Returns the current auth user + profile, or nulls when signed out.
 * Cached per request so layouts and pages share one round-trip.
 */
export const getCurrentUser = cache(async () => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { user: null, profile: null }

  const { data: profile } = await supabase
    .from('profiles')
    .select(
      'id, full_name, role, phone, avatar_url, bio, district, state, is_active, created_at, updated_at',
    )
    .eq('id', user.id)
    .maybeSingle()

  return { user, profile: (profile as Profile | null) ?? null }
})

/** Redirects to login if signed out; to /auth/error if the profile is missing. */
export async function requireUser() {
  const { user, profile } = await getCurrentUser()
  if (!user) redirect('/auth/login')
  if (!profile) redirect('/auth/error?reason=profile')
  if (!profile.is_active) redirect('/auth/error?reason=inactive')
  return { user, profile }
}

/** Requires one of the listed roles; otherwise sends the user home. */
export async function requireRole(roles: UserRole[]) {
  const ctx = await requireUser()
  if (!roles.includes(ctx.profile.role)) redirect('/dashboard')
  return ctx
}

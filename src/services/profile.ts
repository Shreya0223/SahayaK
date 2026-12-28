import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { isRole } from '@/lib/security'
import type { Role } from '@/data/types'

export interface ServerProfile {
  id: string
  name: string
  role: Role
  verified: boolean
  onboarded: boolean
  email?: string
  location: string
}

/** Only the columns the UI needs. Private contact fields stay in profile_private (RLS-protected). */
const PROFILE_COLUMNS = 'id, full_name, role, verified, district, state, onboarded'

/** Single-row, column-limited profile read. RLS enforces the caller can only read allowed profiles. */
export async function fetchServerProfile(user: { id: string; email?: string | null }): Promise<ServerProfile | null> {
  if (!isSupabaseConfigured) return null
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', user.id)
    .maybeSingle()
  if (error || !data) return null
  const fullName = typeof data.full_name === 'string' && data.full_name.trim()
    ? data.full_name.trim()
    : (user.email ?? 'User')
  const location = [data.district, data.state].filter(Boolean).join(', ') || 'India'
  return {
    id: user.id,
    name: fullName,
    role: isRole(data.role) ? data.role : 'citizen',
    verified: data.verified === 'verified',
    onboarded: Boolean(data.onboarded),
    email: user.email ?? undefined,
    location,
  }
}

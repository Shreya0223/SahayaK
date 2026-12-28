import { isSupabaseConfigured, supabase } from '@/lib/supabase'

export interface RoleRequestInput {
  userId: string
  requestedRole: 'faculty' | 'industry'
  evidenceUrl?: string
  note?: string
}

/**
 * Submits one expert-access request. The role stays unchanged until an admin approves it
 * (enforced by the role_requests insert policy in the database).
 */
export async function submitRoleRequest(input: RoleRequestInput): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured) return { error: 'Server is not configured for this build.' }
  const { error } = await supabase.from('role_requests').insert({
    user_id: input.userId,
    requested_role: input.requestedRole,
    evidence_url: input.evidenceUrl ? input.evidenceUrl.slice(0, 500) : null,
    note: input.note ? input.note.slice(0, 1000) : null,
  })
  return { error: error ? (error.message || 'Could not submit your expert access request.') : null }
}

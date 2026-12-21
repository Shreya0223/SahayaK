import type { AuthError } from '@supabase/supabase-js'

/**
 * Convert Supabase auth errors into safe, actionable copy.
 * Genericizes credential/existence signals to avoid account enumeration,
 * but passes through what the user must act on.
 */
export function friendlyAuthError(error: AuthError | null, mode: 'login' | 'signup' | 'reset'): string {
  if (!error) return ''
  const code = (error as { code?: string }).code ?? ''
  const msg = error.message?.toLowerCase() ?? ''

  if (code === 'email_not_confirmed' || msg.includes('not confirmed')) {
    return 'Please confirm your email address first. Check your inbox for the verification link.'
  }
  if (code === 'weak_password' || msg.includes('password should be')) {
    return 'Password is too weak. Use at least 8 characters with letters and numbers.'
  }
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || error.status === 429) {
    return 'Too many attempts. Please wait a few minutes and try again.'
  }
  if (code === 'email_address_invalid' || msg.includes('invalid email')) {
    return 'Please enter a valid email address.'
  }
  if (code === 'email_address_not_authorized') {
    return 'This email address cannot receive verification mail from the platform yet.'
  }
  if (mode === 'login' && (code === 'invalid_credentials' || msg.includes('invalid login'))) {
    return 'Invalid email or password.'
  }
  if (mode === 'signup' && (code === 'user_already_exists' || msg.includes('already registered'))) {
    // Do not confirm existence; behave like a normal signup.
    return ''
  }
  return 'Something unexpected happened. Please try again.'
}

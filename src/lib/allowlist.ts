import { supabaseAdmin } from './supabase'

/**
 * Check if a sender email is on the allowlist.
 * Checks both exact email matches and domain matches.
 */
export async function isAllowed(fromEmail: string): Promise<boolean> {
  const domain = fromEmail.split('@')[1]?.toLowerCase()
  const email = fromEmail.toLowerCase()

  const { data, error } = await supabaseAdmin
    .from('allowlist')
    .select('id')
    .eq('active', true)
    .or(`email.eq.${email},domain.eq.${domain}`)
    .limit(1)

  if (error) {
    console.error('[allowlist] DB error — failing closed (denying access):', error)
    return false
  }

  return (data?.length ?? 0) > 0
}

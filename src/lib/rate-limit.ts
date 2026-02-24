import { supabaseAdmin } from './supabase'

type RateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number }

export async function checkRateLimit(
  identifier: string,
  endpoint: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  const windowStart = new Date(Date.now() - windowMs).toISOString()

  const { count, error } = await supabaseAdmin
    .from('rate_limits')
    .select('id', { count: 'exact', head: true })
    .eq('identifier', identifier)
    .eq('endpoint', endpoint)
    .gte('created_at', windowStart)

  if (error) {
    // Fail open — rate limiting is defense-in-depth, not access control.
    // If Supabase is down, we still want the app to function.
    console.error('[rate-limit] DB error, allowing request:', error)
    return { allowed: true }
  }

  if ((count ?? 0) >= limit) {
    const retryAfterSeconds = Math.ceil(windowMs / 1000)
    return { allowed: false, retryAfterSeconds }
  }

  // Record this request
  await supabaseAdmin.from('rate_limits').insert({ identifier, endpoint })

  // Opportunistic cleanup: ~1% of requests, delete rows older than 24 hours
  if (Math.random() < 0.01) {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    supabaseAdmin
      .from('rate_limits')
      .delete()
      .lt('created_at', cutoff)
      .then(({ error }) => {
        if (error) console.error('[rate-limit] Cleanup error:', error)
      })
  }

  return { allowed: true }
}

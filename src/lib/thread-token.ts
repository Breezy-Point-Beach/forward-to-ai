/**
 * Thread access tokens using Web Crypto API (Edge Runtime compatible).
 * Tokens are HMAC-SHA256 signed, base64url encoded, with expiry.
 */

interface TokenPayload {
  tid: string
  exp: number
}

async function getKey(): Promise<CryptoKey> {
  const secret = process.env.AUTH_TOKEN_SECRET || ''
  const encoder = new TextEncoder()
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  )
}

function toBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - str.length % 4) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/**
 * Create a signed, time-limited token for accessing a thread.
 * Default expiry: 7 days.
 */
export async function createThreadToken(threadId: string, expiryDays = 7): Promise<string> {
  const payload: TokenPayload = {
    tid: threadId,
    exp: Math.floor(Date.now() / 1000) + expiryDays * 86400,
  }
  const encoder = new TextEncoder()
  const data = toBase64Url(encoder.encode(JSON.stringify(payload)))
  const key = await getKey()
  const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(data))
  const sig = toBase64Url(sigBuffer)
  return `${data}.${sig}`
}

/**
 * Verify a thread token. Returns the thread ID if valid and not expired.
 */
export async function verifyThreadToken(token: string): Promise<string | null> {
  try {
    const [data, sig] = token.split('.')
    if (!data || !sig) return null

    const key = await getKey()
    const encoder = new TextEncoder()
    const sigBytes = fromBase64Url(sig)
    const valid = await crypto.subtle.verify('HMAC', key, sigBytes.buffer as ArrayBuffer, encoder.encode(data))
    if (!valid) return null

    const payloadStr = new TextDecoder().decode(fromBase64Url(data))
    const payload: TokenPayload = JSON.parse(payloadStr)
    if (payload.exp < Math.floor(Date.now() / 1000)) return null

    return payload.tid
  } catch {
    return null
  }
}

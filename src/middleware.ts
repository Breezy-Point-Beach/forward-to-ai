import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { verifyThreadToken } from '@/lib/thread-token'

const PUBLIC_ROUTES = ['/login', '/auth/callback', '/api/inbound']

export async function middleware(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl

  if (PUBLIC_ROUTES.some(route => pathname.startsWith(route))) {
    return NextResponse.next()
  }

  // Token-based access for notification email links
  // Grants full access (view + chat + reply) scoped to one thread
  const token = searchParams.get('token')
  if (token) {
    const tokenThreadId = await verifyThreadToken(token)
    if (tokenThreadId) {
      // Thread page: /t/{id}
      if (/^\/t\/[\w-]+$/.test(pathname) && pathname.split('/')[2] === tokenThreadId) {
        return NextResponse.next()
      }
      // Chat API: threadId must match
      if (pathname === '/api/chat' && searchParams.get('threadId') === tokenThreadId) {
        return NextResponse.next()
      }
      // Reply API: threadId checked in the route handler (can't read body here)
      if (pathname === '/api/reply') {
        return NextResponse.next()
      }
      // Attachment proxy: allow all (single-user app, acceptable scope)
      if (pathname.startsWith('/api/attachments/')) {
        return NextResponse.next()
      }
    }
    // Invalid/expired token — fall through to normal auth
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  const allowedEmail = process.env.ALLOWED_EMAIL
  const isAuthorized = user && (!allowedEmail || user.email === allowedEmail)

  if (!isAuthorized) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.searchParams.set('next', pathname)
    return NextResponse.redirect(loginUrl)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}

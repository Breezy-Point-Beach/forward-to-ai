import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { supabaseAdmin } from '@/lib/supabase'
import { checkRateLimit } from '@/lib/rate-limit'
import { verifyThreadToken } from '@/lib/thread-token'

const resend = new Resend(process.env.RESEND_API_KEY)

export async function POST(req: NextRequest) {
  // Rate limit: 10 replies per hour per IP
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const rateCheck = await checkRateLimit(ip, 'reply', 10, 60 * 60 * 1000)
  if (!rateCheck.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Try again later.' },
      { status: 429, headers: { 'Retry-After': String(rateCheck.retryAfterSeconds) } }
    )
  }

  const { threadId, content } = await req.json()

  if (!threadId || !content?.trim()) {
    return NextResponse.json({ error: 'Missing threadId or content' }, { status: 400 })
  }

  // Token-based access: verify token's thread matches the requested thread
  const token = new URL(req.url).searchParams.get('token')
  if (token) {
    const tokenThreadId = await verifyThreadToken(token)
    if (!tokenThreadId || tokenThreadId !== threadId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
  }

  const { data: thread } = await supabaseAdmin
    .from('threads')
    .select('from_email, from_name, subject')
    .eq('id', threadId)
    .single()

  if (!thread) {
    return NextResponse.json({ error: 'Thread not found' }, { status: 404 })
  }

  const fromAddress = process.env.REPLY_FROM || process.env.NOTIFY_FROM!
  const replySubject = thread.subject.startsWith('Re:')
    ? thread.subject
    : `Re: ${thread.subject}`

  try {
    const { error: sendError } = await resend.emails.send({
      from: fromAddress,
      to: thread.from_email,
      subject: replySubject,
      text: content.trim(),
    })

    if (sendError) {
      console.error('[reply] Resend send error:', sendError)
      return NextResponse.json({ error: 'Failed to send reply' }, { status: 502 })
    }

    await supabaseAdmin.from('messages').insert({
      thread_id: threadId,
      role: 'reply',
      content: content.trim(),
    })

    console.log(`[reply] Sent reply to ${thread.from_email} for thread ${threadId}`)
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[reply] Error sending reply:', err)
    return NextResponse.json({ error: 'Failed to send reply' }, { status: 500 })
  }
}

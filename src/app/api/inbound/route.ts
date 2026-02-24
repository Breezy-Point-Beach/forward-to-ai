import { NextRequest, NextResponse } from 'next/server'
import { Webhook } from 'svix'
import { Resend } from 'resend'
import { supabaseAdmin } from '@/lib/supabase'
import { isAllowed } from '@/lib/allowlist'
import { extractText } from '@/lib/extract-text'
import { createThreadToken } from '@/lib/thread-token'
import { sanitizeEmailHtml } from '@/lib/sanitize-email'

const resend = new Resend(process.env.RESEND_API_KEY)

interface WebhookEvent {
  type: string
  data: {
    email_id: string
    from: string
    to: string[]
    subject: string
  }
}

export async function POST(req: NextRequest) {
  // 1. Verify webhook signature
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET
  if (!webhookSecret) {
    return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 })
  }

  const svixId = req.headers.get('svix-id')
  const svixTimestamp = req.headers.get('svix-timestamp')
  const svixSignature = req.headers.get('svix-signature')

  if (!svixId || !svixTimestamp || !svixSignature) {
    return NextResponse.json({ error: 'Missing svix headers' }, { status: 400 })
  }

  const body = await req.text()

  let event: WebhookEvent

  try {
    const wh = new Webhook(webhookSecret)
    wh.verify(body, {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': svixSignature,
    })
    event = JSON.parse(body)
  } catch {
    console.error('[inbound] Webhook signature verification failed')
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  // 2. Only handle email.received
  if (event.type !== 'email.received') {
    return NextResponse.json({ ok: true })
  }

  const { email_id, from, to, subject } = event.data

  console.log(`[inbound] Received email.received event: email_id=${email_id}, from=${from}, subject=${subject}`)

  // Parse from field — could be "Name <email>" or just "email"
  const fromEmail = parseEmail(from)
  const fromName = parseName(from)

  // 3. Allowlist check
  const allowed = await isAllowed(fromEmail)
  if (!allowed) {
    console.log(`[inbound] Blocked: ${fromEmail} not on allowlist`)
    return NextResponse.json({ ok: true }) // silently ignore
  }

  // 4. Idempotency: check both threads and messages for this email_id
  const { data: existingThread } = await supabaseAdmin
    .from('threads')
    .select('id')
    .eq('resend_email_id', email_id)
    .maybeSingle()

  const { data: existingMessage } = await supabaseAdmin
    .from('messages')
    .select('id')
    .eq('resend_email_id', email_id)
    .maybeSingle()

  if (existingThread || existingMessage) {
    console.log(`[inbound] Already processed email_id=${email_id}, skipping`)
    return NextResponse.json({ ok: true })
  }

  // 5. Fetch full email content via Resend Receiving API.
  //    The webhook only sends metadata — body must be fetched separately.
  //    Retry with backoff since the webhook can fire before content is ingested.
  let emailData: Awaited<ReturnType<typeof resend.emails.receiving.get>>['data'] = null
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise(r => setTimeout(r, attempt * 2000))
    const result = await resend.emails.receiving.get(email_id)
    if (!result.error) {
      emailData = result.data
      break
    }
    console.log(`[inbound] Attempt ${attempt + 1} failed to fetch email content, retrying...`)
    if (attempt === 2) {
      console.error('[inbound] Failed to fetch email content after 3 attempts:', result.error)
      return NextResponse.json({ error: 'Failed to fetch email content' }, { status: 502 })
    }
  }

  const text = emailData!.text ?? null
  const html = emailData!.html ? sanitizeEmailHtml(emailData!.html) : null
  const attachments = emailData!.attachments ?? []

  // Extract RFC 5322 threading headers
  const messageId = emailData!.message_id ?? null
  const emailHeaders = (emailData as any).headers ?? {}
  const inReplyTo = emailHeaders['in-reply-to'] ?? null
  const referencesHeader = emailHeaders['references'] ?? null

  // 6. Thread matching — 3-tier approach:
  //    Tier 1: In-Reply-To header (most precise)
  //    Tier 2: References header chain
  //    Tier 3: Subject + sender fallback (existing logic)
  let threadId: string | undefined
  let threadSubject: string | undefined
  let isNewThread: boolean

  // Tier 1: Match by In-Reply-To header
  if (inReplyTo) {
    const cleanId = inReplyTo.trim().replace(/^<|>$/g, '')
    const { data: match } = await supabaseAdmin
      .from('messages')
      .select('thread_id')
      .eq('message_id', cleanId)
      .limit(1)
      .maybeSingle()

    if (match) {
      threadId = match.thread_id
      const { data: t } = await supabaseAdmin
        .from('threads')
        .select('subject')
        .eq('id', threadId)
        .single()
      threadSubject = t?.subject ?? subject
      console.log(`[inbound] Tier 1 match (In-Reply-To): merging email_id=${email_id} into thread ${threadId}`)
    }
  }

  // Tier 2: Match by References header
  if (!threadId && referencesHeader) {
    const refIds = referencesHeader
      .split(/\s+/)
      .map((id: string) => id.trim().replace(/^<|>$/g, ''))
      .filter(Boolean)

    for (const refId of refIds.reverse()) {
      const { data: match } = await supabaseAdmin
        .from('messages')
        .select('thread_id')
        .eq('message_id', refId)
        .limit(1)
        .maybeSingle()

      if (match) {
        threadId = match.thread_id
        const { data: t } = await supabaseAdmin
          .from('threads')
          .select('subject')
          .eq('id', threadId)
          .single()
        threadSubject = t?.subject ?? subject
        console.log(`[inbound] Tier 2 match (References): merging email_id=${email_id} into thread ${threadId}`)
        break
      }
    }
  }

  // Tier 3: Fall back to subject-based matching
  if (!threadId) {
    const normalizedSubject = normalizeSubject(subject || '(no subject)')
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString()

    const { data: candidateThreads } = await supabaseAdmin
      .from('threads')
      .select('id, subject')
      .eq('from_email', fromEmail)
      .gte('updated_at', cutoff)
      .order('updated_at', { ascending: false })
      .limit(20)

    const matchedThread = candidateThreads?.find(
      t => normalizeSubject(t.subject) === normalizedSubject
    )

    if (matchedThread) {
      threadId = matchedThread.id
      threadSubject = matchedThread.subject
      console.log(`[inbound] Tier 3 match (subject): merging email_id=${email_id} into thread ${threadId}`)
    }
  }

  if (threadId) {
    isNewThread = false
    threadSubject = threadSubject ?? subject
  } else {
    // Create new thread
    const { data: newThread, error: threadError } = await supabaseAdmin
      .from('threads')
      .insert({
        resend_email_id: email_id,
        subject: subject || '(no subject)',
        from_name: fromName,
        from_email: fromEmail,
        to_email: Array.isArray(to) ? to[0] : to,
        text_body: text,
        html_body: html,
      })
      .select()
      .single()

    if (threadError || !newThread) {
      console.error('[inbound] Failed to create thread:', threadError)
      return NextResponse.json({ error: 'Failed to create thread' }, { status: 500 })
    }

    threadId = newThread.id
    threadSubject = newThread.subject
    isNewThread = true
  }

  // threadId is always set by this point (either matched or created)
  const resolvedThreadId = threadId!
  const resolvedThreadSubject = threadSubject ?? subject

  // 7. Store attachments, upload to Supabase Storage, extract text, and replace cid: refs
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  let processedHtml = html

  if (attachments.length > 0) {
    const attachmentRows = attachments.map((a) => ({
      thread_id: resolvedThreadId,
      filename: a.filename || 'attachment',
      content_type: a.content_type,
      size_bytes: a.size,
      resend_attachment_id: a.id,
    }))
    const { data: inserted } = await supabaseAdmin
      .from('attachments')
      .insert(attachmentRows)
      .select('id, resend_attachment_id')

    if (inserted) {
      // Download each attachment, store in Supabase Storage, extract text
      for (const row of inserted) {
        const original = attachments.find(a => a.id === row.resend_attachment_id)
        if (!original) continue

        try {
          const { data: attachData } = await resend.emails.receiving.attachments.get({
            emailId: email_id,
            id: original.id,
          })
          const downloadUrl = (attachData as any)?.download_url
          if (!downloadUrl) continue

          const cdnResponse = await fetch(downloadUrl)
          if (!cdnResponse.ok) continue

          const buffer = Buffer.from(await cdnResponse.arrayBuffer())

          // Skip very large files to stay within serverless timeout
          if (buffer.length > 10 * 1024 * 1024) {
            console.log(`[inbound] Skipping large attachment: ${original.filename} (${buffer.length} bytes)`)
            continue
          }

          const storagePath = `${resolvedThreadId}/${row.id}/${original.filename || 'attachment'}`

          const { error: uploadError } = await supabaseAdmin.storage
            .from('attachments')
            .upload(storagePath, buffer, {
              contentType: original.content_type || 'application/octet-stream',
              upsert: false,
            })

          if (uploadError) {
            console.error(`[inbound] Failed to upload ${original.filename}:`, uploadError)
          }

          // Extract text from supported formats
          const extracted = await extractText(
            buffer,
            original.content_type || null,
            original.filename || 'attachment'
          )

          // Update attachment record
          await supabaseAdmin
            .from('attachments')
            .update({
              ...(!uploadError ? { storage_path: storagePath } : {}),
              ...(extracted ? { extracted_text: extracted } : {}),
            })
            .eq('id', row.id)
        } catch (err) {
          console.error(`[inbound] Error processing attachment ${original.filename}:`, err)
        }
      }

      // Build cid → proxy URL map and replace in HTML
      if (processedHtml) {
        const cidMap = new Map<string, string>()
        for (const row of inserted) {
          const original = attachments.find(a => a.id === row.resend_attachment_id)
          if (original?.content_id) {
            const cid = original.content_id.replace(/^<|>$/g, '')
            cidMap.set(cid, `${appUrl}/api/attachments/${row.id}`)
          }
        }
        for (const [cid, url] of cidMap) {
          processedHtml = processedHtml.replace(
            new RegExp(`cid:${cid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g'),
            url
          )
        }
        // Update the stored HTML with resolved image URLs
        if (isNewThread) {
          await supabaseAdmin
            .from('threads')
            .update({ html_body: processedHtml })
            .eq('id', resolvedThreadId)
        }
      }
    }
  }

  // 8. Store email as message (with resend_email_id for idempotency on merged threads)
  await supabaseAdmin.from('messages').insert({
    thread_id: resolvedThreadId,
    role: 'email',
    content: text || processedHtml || '(no content)',
    resend_email_id: email_id,
    message_id: messageId,
    in_reply_to: inReplyTo,
    references_header: referencesHeader,
  })

  // 9. Send notification with token for direct access
  const token = await createThreadToken(resolvedThreadId)
  const threadUrl = `${appUrl}/t/${resolvedThreadId}?token=${token}`

  await resend.emails.send({
    from: process.env.NOTIFY_FROM!,
    to: process.env.NOTIFY_EMAIL!,
    subject: isNewThread ? `New thread: ${resolvedThreadSubject}` : `Follow-up: ${resolvedThreadSubject}`,
    text: `From: ${fromName ? `${fromName} <${fromEmail}>` : fromEmail}\nSubject: ${subject}\n\nOpen thread: ${threadUrl}`,
  })

  console.log(`[inbound] ${isNewThread ? 'Thread created' : 'Email merged'}: ${resolvedThreadId} from ${fromEmail}`)
  return NextResponse.json({ ok: true })
}

function parseEmail(from: string): string {
  const match = from.match(/<(.+?)>/)
  return (match ? match[1] : from).trim().toLowerCase()
}

function parseName(from: string): string | null {
  const match = from.match(/^(.+?)\s*</)
  return match ? match[1].trim().replace(/"/g, '') : null
}

function normalizeSubject(s: string): string {
  // Strip Re:, Fwd:, Fw: prefixes (case-insensitive, repeated)
  return s.replace(/^(\s*(re|fwd?|fw)\s*:\s*)+/gi, '').trim().toLowerCase()
}

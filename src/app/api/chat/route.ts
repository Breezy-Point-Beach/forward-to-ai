import { chat, toServerSentEventsStream } from '@tanstack/ai'
import { anthropicText } from '@tanstack/ai-anthropic'
import { openaiText } from '@tanstack/ai-openai'
import { supabaseAdmin } from '@/lib/supabase'
import { checkRateLimit } from '@/lib/rate-limit'
import { NextRequest } from 'next/server'

const VALID_MODELS = new Set([
  'claude-sonnet-4-6',
  'claude-opus-4-6',
  'gpt-4o',
  'gpt-4o-mini',
])

export async function POST(request: NextRequest): Promise<Response> {
  const { searchParams } = new URL(request.url)
  const threadId = searchParams.get('threadId')
  const model = searchParams.get('model') || 'claude-sonnet-4-6'

  if (!threadId) {
    return new Response(JSON.stringify({ error: 'Missing threadId' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  if (!VALID_MODELS.has(model)) {
    return new Response(JSON.stringify({ error: `Invalid model: ${model}` }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  // Rate limit: 20 requests per hour per IP
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const rateCheck = await checkRateLimit(ip, 'chat', 20, 60 * 60 * 1000)
  if (!rateCheck.allowed) {
    return new Response(JSON.stringify({ error: 'Rate limit exceeded. Try again later.' }), {
      status: 429,
      headers: {
        'Content-Type': 'application/json',
        'Retry-After': String(rateCheck.retryAfterSeconds),
      },
    })
  }

  const { messages: allMessages, conversationId } = await request.json()

  // Sliding window: keep the last 50 messages to avoid blowing context limits.
  // The original email is always in the system prompt, so chat history is expendable.
  const MAX_CHAT_MESSAGES = 50
  const messages = allMessages.length > MAX_CHAT_MESSAGES
    ? allMessages.slice(-MAX_CHAT_MESSAGES)
    : allMessages

  const { data: thread } = await supabaseAdmin
    .from('threads')
    .select('*')
    .eq('id', threadId)
    .single()

  if (!thread) {
    return new Response(JSON.stringify({ error: 'Thread not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  // Fetch most recent email messages in the thread (supports merged threads)
  const MAX_SYSTEM_EMAILS = 10
  const { data: emailMessagesDesc } = await supabaseAdmin
    .from('messages')
    .select('content, created_at')
    .eq('thread_id', threadId)
    .eq('role', 'email')
    .order('created_at', { ascending: false })
    .limit(MAX_SYSTEM_EMAILS)
  const emailMessages = (emailMessagesDesc || []).reverse()

  // Fetch most recent sent replies so AI knows what was already communicated
  const MAX_SYSTEM_REPLIES = 10
  const { data: replyMessagesDesc } = await supabaseAdmin
    .from('messages')
    .select('content, created_at')
    .eq('thread_id', threadId)
    .eq('role', 'reply')
    .order('created_at', { ascending: false })
    .limit(MAX_SYSTEM_REPLIES)
  const replyMessages = (replyMessagesDesc || []).reverse()

  // Fetch attachments with extracted text
  const { data: threadAttachments } = await supabaseAdmin
    .from('attachments')
    .select('filename, extracted_text')
    .eq('thread_id', threadId)

  // Build email conversation section
  const emailSection = emailMessages
    .map((msg, i) => {
      if (emailMessages.length > 1) {
        const date = new Date(msg.created_at).toLocaleString()
        return `--- Email ${i + 1} (${date}) ---\n${msg.content}`
      }
      return msg.content
    })
    .join('\n\n')

  // Build attachment context section
  const extractedAttachments = (threadAttachments || []).filter(a => a.extracted_text)
  const attachmentSection = extractedAttachments.length > 0
    ? '\n\nAttached documents:\n' + extractedAttachments
        .map(a => {
          const text = a.extracted_text!.length > 15000
            ? a.extracted_text!.slice(0, 15000) + '\n\n[... truncated ...]'
            : a.extracted_text!
          return `--- ${a.filename} ---\n${text}`
        })
        .join('\n\n')
    : ''

  // Build reply section
  const replySection = replyMessages.length > 0
    ? '\n\nPrevious replies sent:\n' + replyMessages
        .map(r => `--- Reply (${new Date(r.created_at).toLocaleString()}) ---\n${r.content}`)
        .join('\n\n')
    : ''

  const systemPrompt = `You are a helpful AI assistant helping the user manage and respond to emails.

The user has forwarded the following email for discussion:

---
From: ${thread.from_name ? `${thread.from_name} <${thread.from_email}>` : thread.from_email}
Subject: ${thread.subject}

${emailSection}${attachmentSection}${replySection}
---

Help the user understand the email, draft replies, extract action items, or anything else they need.
Keep responses concise and practical.`

  // Save latest user message
  const lastUserMsg = [...messages].reverse().find((m: any) => m.role === 'user')
  if (lastUserMsg) {
    const content = lastUserMsg.parts?.find((p: any) => p.type === 'text')?.content
      || lastUserMsg.content || ''
    await supabaseAdmin.from('messages').insert({
      thread_id: threadId,
      role: 'user',
      content,
    })
  }

  await supabaseAdmin
    .from('threads')
    .update({ model_preference: model })
    .eq('id', threadId)

  const isAnthropic = model.startsWith('claude')
  const apiKey = isAnthropic ? process.env.ANTHROPIC_API_KEY : process.env.OPENAI_API_KEY
  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: `${isAnthropic ? 'ANTHROPIC' : 'OPENAI'}_API_KEY not configured` }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    )
  }
  const adapter = isAnthropic ? anthropicText(model as any) : openaiText(model as any)

  try {
    const aiStream = chat({ adapter, messages, conversationId, systemPrompts: [systemPrompt] })
    const sseStream = toServerSentEventsStream(aiStream)

    return new Response(sseStream as unknown as ReadableStream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    })
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'An error occurred' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    )
  }
}

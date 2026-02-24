import { NextRequest } from 'next/server'
import { Resend } from 'resend'
import { supabaseAdmin } from '@/lib/supabase'

const resend = new Resend(process.env.RESEND_API_KEY)

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params

  const { data: attachment } = await supabaseAdmin
    .from('attachments')
    .select('resend_attachment_id, content_type, filename, thread_id, storage_path')
    .eq('id', id)
    .single()

  if (!attachment) {
    return new Response('Not found', { status: 404 })
  }

  // Primary: serve from Supabase Storage
  if (attachment.storage_path) {
    const { data, error } = await supabaseAdmin.storage
      .from('attachments')
      .download(attachment.storage_path)

    if (!error && data) {
      return new Response(data, {
        headers: {
          'Content-Type': attachment.content_type || 'application/octet-stream',
          'Content-Disposition': `inline; filename="${attachment.filename}"`,
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      })
    }
  }

  // Fallback: Resend CDN (for attachments ingested before storage migration)
  if (!attachment.resend_attachment_id) {
    return new Response('Not found', { status: 404 })
  }

  const { data: thread } = await supabaseAdmin
    .from('threads')
    .select('resend_email_id')
    .eq('id', attachment.thread_id)
    .single()

  if (!thread?.resend_email_id) {
    return new Response('Not found', { status: 404 })
  }

  const { data, error } = await resend.emails.receiving.attachments.get({
    emailId: thread.resend_email_id,
    id: attachment.resend_attachment_id,
  })

  if (error || !data) {
    return new Response('Failed to fetch attachment', { status: 502 })
  }

  const downloadUrl = (data as any).download_url
  if (!downloadUrl) {
    return new Response('No download URL', { status: 404 })
  }

  const cdnResponse = await fetch(downloadUrl)
  if (!cdnResponse.ok) {
    return new Response('Failed to download attachment', { status: 502 })
  }

  return new Response(cdnResponse.body, {
    headers: {
      'Content-Type': attachment.content_type || 'application/octet-stream',
      'Content-Disposition': `inline; filename="${attachment.filename}"`,
      'Cache-Control': 'public, max-age=86400',
    },
  })
}

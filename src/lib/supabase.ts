import { createClient } from '@supabase/supabase-js'

// Server-side admin client (service role — bypasses RLS, never expose to client)
// Auth-aware clients for session management are in supabase-auth.ts
export const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SECRET_KEY!
)

// Types
export type Thread = {
  id: string
  subject: string
  from_name: string | null
  from_email: string
  to_email: string | null
  resend_email_id: string | null
  text_body: string | null
  html_body: string | null
  model_preference: string
  created_at: string
  updated_at: string
}

export type Message = {
  id: string
  thread_id: string
  role: 'email' | 'user' | 'assistant' | 'reply'
  content: string
  resend_email_id: string | null
  message_id: string | null
  in_reply_to: string | null
  references_header: string | null
  created_at: string
}

export type Attachment = {
  id: string
  thread_id: string
  filename: string
  content_type: string | null
  size_bytes: number | null
  resend_attachment_id: string | null
  storage_path: string | null
  extracted_text: string | null
  created_at: string
}

export type AllowlistEntry = {
  id: string
  email: string | null
  domain: string | null
  label: string | null
  active: boolean
  created_at: string
}

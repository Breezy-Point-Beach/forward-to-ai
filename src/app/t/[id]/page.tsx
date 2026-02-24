import { supabaseAdmin } from '@/lib/supabase'
import { notFound } from 'next/navigation'
import ThreadChat from '@/components/ThreadChat'

export const revalidate = 0

export default async function ThreadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ token?: string }>
}) {
  const { id } = await params
  const { token } = await searchParams

  const { data: thread } = await supabaseAdmin
    .from('threads')
    .select('*')
    .eq('id', id)
    .single()

  if (!thread) notFound()

  const MESSAGE_LIMIT = 200

  const { data: messages } = await supabaseAdmin
    .from('messages')
    .select('*')
    .eq('thread_id', id)
    .order('created_at', { ascending: false })
    .limit(MESSAGE_LIMIT)

  const chronologicalMessages = (messages || []).reverse()
  const hasOlderMessages = (messages?.length || 0) === MESSAGE_LIMIT

  const { data: attachments } = await supabaseAdmin
    .from('attachments')
    .select('*')
    .eq('thread_id', id)

  return (
    <ThreadChat
      thread={thread}
      initialMessages={chronologicalMessages}
      attachments={attachments || []}
      token={token}
      hasOlderMessages={hasOlderMessages}
    />
  )
}

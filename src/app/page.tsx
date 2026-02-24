import { supabaseAdmin } from '@/lib/supabase'
import SignOutButton from '@/components/SignOutButton'
import InboxList from '@/components/InboxList'

export const revalidate = 0

const PAGE_SIZE = 20

export default async function Home() {
  const { data: threads } = await supabaseAdmin
    .from('threads')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(PAGE_SIZE + 1)

  const hasMore = (threads?.length || 0) > PAGE_SIZE
  const pageThreads = hasMore ? threads!.slice(0, PAGE_SIZE) : (threads || [])
  const nextCursor = hasMore ? pageThreads[pageThreads.length - 1].updated_at : null

  const threadCountLabel = hasMore
    ? `${PAGE_SIZE}+ threads`
    : `${pageThreads.length} thread${pageThreads.length !== 1 ? 's' : ''}`

  return (
    <main className="min-h-screen bg-[#fafafa] text-[#333]">
      {/* Header */}
      <header className="border-b border-[#e5e5e5] px-8 py-5 flex items-center justify-between bg-white">
        <div className="flex items-center gap-4">
          <div className="w-2 h-2 rounded-full bg-[#8b6914] animate-pulse" />
          <span className="font-display text-lg tracking-wide text-[#111]">
            forward-to-ai
          </span>
          <span className="text-[#999] text-xs ml-2">mail.breezypointbeach.com</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-[#999] text-xs">{threadCountLabel}</span>
          <SignOutButton />
        </div>
      </header>

      {/* Inbox instruction */}
      <div className="px-8 py-6 border-b border-[#e5e5e5] bg-[#f5f5f5]">
        <p className="text-[#666] text-xs leading-relaxed">
          Forward any email to{' '}
          <span className="text-[#8b6914] font-medium">claude@fwd.breezypointbeach.com</span>
          {' '}&mdash; it will appear here ready for AI-assisted discussion.
        </p>
      </div>

      <InboxList initialThreads={pageThreads} initialNextCursor={nextCursor} />
    </main>
  )
}

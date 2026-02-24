'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Thread } from '@/lib/supabase'

type Props = {
  initialThreads: Thread[]
  initialNextCursor: string | null
}

export default function InboxList({ initialThreads, initialNextCursor }: Props) {
  const [threads, setThreads] = useState<Thread[]>(initialThreads)
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor)
  const [loading, setLoading] = useState(false)

  async function loadMore() {
    if (!nextCursor || loading) return
    setLoading(true)

    try {
      const res = await fetch(`/api/threads?cursor=${encodeURIComponent(nextCursor)}`)
      const data = await res.json()
      setThreads(prev => [...prev, ...data.threads])
      setNextCursor(data.nextCursor)
    } catch (err) {
      console.error('Failed to load more threads:', err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <div className="divide-y divide-[#e5e5e5]">
        {!threads.length && (
          <div className="px-8 py-20 text-center">
            <div className="text-[#ccc] text-4xl mb-4">&#x2338;</div>
            <p className="text-[#999] text-sm">No threads yet.</p>
            <p className="text-[#bbb] text-xs mt-1">Forward an email to get started.</p>
          </div>
        )}

        {threads.map((thread, i) => (
          <Link
            key={thread.id}
            href={`/t/${thread.id}`}
            className="thread-row fade-in block px-8 py-5 cursor-pointer"
            style={{ animationDelay: `${i * 40}ms` }}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-3 mb-1">
                  <span className="text-[#8b6914] text-xs font-medium truncate">
                    {thread.from_name || thread.from_email}
                  </span>
                  <span className="text-[#bbb] text-xs shrink-0">
                    {thread.from_name ? thread.from_email : ''}
                  </span>
                </div>
                <p className="text-[#222] text-sm font-medium truncate mb-1">
                  {thread.subject}
                </p>
                <p className="text-[#888] text-xs truncate">
                  {thread.text_body?.slice(0, 120)}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[#999] text-xs">
                  {formatDate(thread.updated_at)}
                </p>
                <div className="mt-2 text-[#ccc] text-xs">
                  {thread.model_preference?.split('-')[0]}
                </div>
              </div>
            </div>
          </Link>
        ))}
      </div>

      {nextCursor && (
        <div className="px-8 py-6 text-center border-t border-[#e5e5e5]">
          <button
            onClick={loadMore}
            disabled={loading}
            className="text-[#888] hover:text-[#555] text-xs border border-[#ddd] hover:border-[#bbb] px-4 py-2 rounded transition-colors disabled:opacity-50"
          >
            {loading ? 'loading...' : 'load more'}
          </button>
        </div>
      )}
    </>
  )
}

function formatDate(iso: string) {
  const d = new Date(iso)
  const now = new Date()
  const diffMs = now.getTime() - d.getTime()
  const diffHrs = diffMs / (1000 * 60 * 60)
  if (diffHrs < 24) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  if (diffHrs < 168) return d.toLocaleDateString([], { weekday: 'short' })
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

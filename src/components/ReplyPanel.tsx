'use client'

import { useState } from 'react'
import { Thread } from '@/lib/supabase'

type Props = {
  thread: Thread
  token?: string
  onDraftRequest: (prompt: string) => void
  onClose: () => void
}

export default function ReplyPanel({ thread, token, onDraftRequest, onClose }: Props) {
  const [replyText, setReplyText] = useState('')
  const [sendingReply, setSendingReply] = useState(false)
  const [replyStatus, setReplyStatus] = useState<string | null>(null)

  async function handleSendReply() {
    if (!replyText.trim() || sendingReply) return
    setSendingReply(true)
    setReplyStatus(null)

    try {
      const replyUrl = token
        ? `/api/reply?token=${token}&threadId=${thread.id}`
        : '/api/reply'
      const res = await fetch(replyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          threadId: thread.id,
          content: replyText.trim(),
        }),
      })

      if (res.ok) {
        setReplyStatus('Reply sent!')
        setReplyText('')
        setTimeout(() => {
          onClose()
          setReplyStatus(null)
        }, 2000)
      } else {
        const err = await res.json()
        setReplyStatus(`Failed: ${err.error}`)
      }
    } catch {
      setReplyStatus('Failed to send reply')
    } finally {
      setSendingReply(false)
    }
  }

  return (
    <div className="border-b border-[#e5e5e5] px-6 py-4 bg-[#f5f5f5] shrink-0">
      <div className="flex items-center justify-between mb-2">
        <p className="text-[#666] text-xs">
          Reply to <span className="text-[#8b6914]">{thread.from_name || thread.from_email}</span>
        </p>
        <button
          onClick={() => { onClose(); setReplyStatus(null) }}
          className="text-[#bbb] hover:text-[#888] text-xs transition-colors"
        >
          cancel
        </button>
      </div>
      <textarea
        value={replyText}
        onChange={e => setReplyText(e.target.value)}
        placeholder="Type your reply..."
        rows={4}
        className="w-full bg-white border border-[#ddd] rounded-lg px-4 py-3 text-sm text-[#333] placeholder-[#bbb] focus:border-[#999] transition-colors"
      />
      <div className="flex items-center gap-3 mt-2">
        <button
          onClick={handleSendReply}
          disabled={!replyText.trim() || sendingReply}
          className="bg-[#8b6914] text-white text-xs font-medium px-4 py-1.5 rounded hover:bg-[#a07a1a] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {sendingReply ? 'Sending...' : 'Send reply'}
        </button>
        <button
          onClick={() => onDraftRequest('Draft a reply to this email')}
          className="text-[#888] hover:text-[#555] text-xs transition-colors"
        >
          ask AI to draft
        </button>
        {replyStatus && (
          <span className={`text-xs ${replyStatus.startsWith('Failed') ? 'text-red-500' : 'text-green-600'}`}>
            {replyStatus}
          </span>
        )}
      </div>
    </div>
  )
}

'use client'

import { useState } from 'react'
import { Thread, Message, Attachment } from '@/lib/supabase'

type Props = {
  thread: Thread
  emailMessages: Message[]
  replyMessages: Message[]
  attachments: Attachment[]
  token?: string
}

export default function EmailPreview({ thread, emailMessages, replyMessages, attachments, token }: Props) {
  const [showEmail, setShowEmail] = useState(false)

  return (
    <div className="border-b border-[#e5e5e5] shrink-0">
      <button
        onClick={() => setShowEmail(!showEmail)}
        className="w-full px-6 py-3 text-left flex items-center justify-between hover:bg-[#f5f5f5] transition-colors"
      >
        <span className="text-[#888] text-xs">
          {showEmail ? '\u25BE' : '\u25B8'} original email{emailMessages.length > 1 ? ` (${emailMessages.length} messages)` : ''}
        </span>
        <div className="flex items-center gap-3">
          {replyMessages.length > 0 && (
            <span className="text-[#888] text-xs">
              {replyMessages.length} repl{replyMessages.length > 1 ? 'ies' : 'y'} sent
            </span>
          )}
          {attachments.length > 0 && (
            <span className="text-[#8b6914] text-xs">
              {attachments.length} attachment{attachments.length > 1 ? 's' : ''}
            </span>
          )}
        </div>
      </button>
      {showEmail && (
        <div className="px-6 pb-4 bg-[#f5f5f5] border-t border-[#e5e5e5]">
          {emailMessages.map((emailMsg, i) => (
            <div key={emailMsg.id} className={i > 0 ? 'mt-4 pt-4 border-t border-[#ddd]' : ''}>
              {emailMessages.length > 1 && (
                <p className="text-[#8b6914] text-xs mb-2">
                  Email {i + 1} &mdash; {new Date(emailMsg.created_at).toLocaleString()}
                </p>
              )}
              {i === 0 && thread.html_body ? (
                <div
                  className="text-[#444] text-xs leading-relaxed max-h-96 overflow-y-auto pt-3 email-html"
                  dangerouslySetInnerHTML={{ __html: token
                    ? thread.html_body.replace(/\/api\/attachments\/([a-f0-9-]+)/g, `/api/attachments/$1?token=${token}`)
                    : thread.html_body
                  }}
                />
              ) : (
                <pre className="text-[#444] text-xs leading-relaxed whitespace-pre-wrap max-h-60 overflow-y-auto pt-3">
                  {emailMsg.content}
                </pre>
              )}
            </div>
          ))}
          {replyMessages.length > 0 && (
            <div className="mt-4 pt-4 border-t border-[#ddd]">
              {replyMessages.map((reply, i) => (
                <div key={reply.id} className={i > 0 ? 'mt-3' : ''}>
                  <p className="text-[#888] text-xs mb-1">
                    Reply sent &mdash; {new Date(reply.created_at).toLocaleString()}
                  </p>
                  <pre className="text-[#555] text-xs leading-relaxed whitespace-pre-wrap max-h-40 overflow-y-auto">
                    {reply.content}
                  </pre>
                </div>
              ))}
            </div>
          )}
          {attachments.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {attachments.map(a => (
                <a
                  key={a.id}
                  href={`/api/attachments/${a.id}${token ? `?token=${token}` : ''}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#666] hover:text-[#333] text-xs border border-[#ddd] hover:border-[#bbb] px-2 py-1 rounded transition-colors bg-white"
                >
                  {a.filename}
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

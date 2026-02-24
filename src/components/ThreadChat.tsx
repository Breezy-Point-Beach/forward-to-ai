'use client'

import { useState, useRef } from 'react'
import Link from 'next/link'
import { useChat, fetchServerSentEvents } from '@tanstack/ai-react'
import { Thread, Message, Attachment } from '@/lib/supabase'
import SignOutButton from '@/components/SignOutButton'
import ModelSelector, { MODELS } from '@/components/ModelSelector'
import EmailPreview from '@/components/EmailPreview'
import ReplyPanel from '@/components/ReplyPanel'
import ChatErrorBoundary from '@/components/ChatErrorBoundary'

type Props = {
  thread: Thread
  initialMessages: Message[]
  attachments: Attachment[]
  token?: string
  hasOlderMessages?: boolean
}

export default function ThreadChat({ thread, initialMessages, attachments, token, hasOlderMessages }: Props) {
  const [input, setInput] = useState('')
  const [model, setModel] = useState(thread.model_preference || 'claude-sonnet-4-6')
  const [replyMode, setReplyMode] = useState(false)
  const [chatError, setChatError] = useState<string | null>(null)

  const emailMessages = initialMessages.filter(m => m.role === 'email')
  const replyMessages = initialMessages.filter(m => m.role === 'reply')

  // Use a ref so the URL function closure always reads the latest model
  // without recreating the chat client (which would lose conversation history)
  const modelRef = useRef(model)
  modelRef.current = model

  const tokenParam = token ? `&token=${token}` : ''

  const { messages, sendMessage, isLoading } = useChat({
    connection: fetchServerSentEvents(
      () => `/api/chat?threadId=${thread.id}&model=${modelRef.current}${tokenParam}`
    ),
  })

  async function handleSend() {
    if (!input.trim() || isLoading) return
    const text = input.trim()
    setInput('')
    setChatError(null)
    try {
      await sendMessage(text)
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Failed to send message')
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="min-h-screen bg-[#fafafa] text-[#333] flex flex-col">
      {/* Header */}
      <header className="border-b border-[#e5e5e5] px-6 py-4 flex items-center gap-4 shrink-0 bg-white">
        <Link href="/" className="text-[#999] hover:text-[#555] text-xs transition-colors">
          &larr; inbox
        </Link>
        <div className="w-px h-4 bg-[#e0e0e0]" />
        <div className="flex-1 min-w-0">
          <p className="text-[#222] text-sm font-medium truncate">{thread.subject}</p>
          <p className="text-[#888] text-xs truncate">
            {thread.from_name ? `${thread.from_name} <${thread.from_email}>` : thread.from_email}
          </p>
        </div>

        <button
          onClick={() => setReplyMode(!replyMode)}
          className={`text-xs transition-colors border px-3 py-1.5 rounded shrink-0 ${
            replyMode
              ? 'text-[#8b6914] border-[#8b6914]'
              : 'text-[#888] hover:text-[#8b6914] border-[#ddd] hover:border-[#bbb]'
          }`}
        >
          reply
        </button>

        <SignOutButton />
        <ModelSelector value={model} onChange={setModel} />
      </header>

      {hasOlderMessages && (
        <div className="px-6 py-2 bg-[#f5f5f5] border-b border-[#e5e5e5] text-center">
          <p className="text-[#bbb] text-xs">Showing the most recent messages.</p>
        </div>
      )}

      <EmailPreview
        thread={thread}
        emailMessages={emailMessages}
        replyMessages={replyMessages}
        attachments={attachments}
        token={token}
      />

      {replyMode && (
        <ReplyPanel
          thread={thread}
          token={token}
          onDraftRequest={setInput}
          onClose={() => setReplyMode(false)}
        />
      )}

      {/* Messages */}
      <ChatErrorBoundary>
      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
        {messages.length === 0 && !isLoading && (
          <div className="text-center py-12">
            <p className="text-[#bbb] text-xs">Ask anything about this email.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {[
                'Draft a reply',
                'Summarize the key points',
                'What action items are needed?',
                'What tone is this email?',
              ].map(suggestion => (
                <button
                  key={suggestion}
                  onClick={() => setInput(suggestion)}
                  className="text-[#888] text-xs border border-[#ddd] px-3 py-1.5 rounded hover:border-[#bbb] hover:text-[#555] transition-colors"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={`msg-in flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[80%] ${msg.role === 'user'
              ? 'bg-[#eee] border border-[#ddd] text-[#333] rounded-2xl rounded-tr-sm px-4 py-3'
              : 'text-[#444]'
            }`}>
              {msg.role === 'assistant' && (
                <div className="text-[#8b6914] text-xs mb-2">
                  {MODELS.find(m => m.value === model)?.label || model}
                </div>
              )}
              {msg.parts.map((part, idx) => {
                if (part.type === 'text') {
                  return (
                    <p key={idx} className="text-sm leading-relaxed whitespace-pre-wrap">
                      {part.content}
                      {isLoading && msg.role === 'assistant' && idx === msg.parts.length - 1 && (
                        <span className="inline-block w-1.5 h-4 bg-[#8b6914] ml-0.5 animate-pulse align-middle" />
                      )}
                    </p>
                  )
                }
                return null
              })}
            </div>
          </div>
        ))}

        {isLoading && messages[messages.length - 1]?.role !== 'assistant' && (
          <div className="flex justify-start">
            <div className="text-[#bbb] text-xs py-2">thinking...</div>
          </div>
        )}

        {chatError && (
          <div className="flex justify-start">
            <div className="text-red-500 text-xs py-2">{chatError}</div>
          </div>
        )}
      </div>
      </ChatErrorBoundary>

      {/* Input */}
      <div className="border-t border-[#e5e5e5] px-6 py-4 shrink-0 bg-white">
        <div className="flex items-end gap-3 bg-[#f5f5f5] border border-[#ddd] rounded-xl px-4 py-3 focus-within:border-[#bbb] transition-colors">
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about this email... (Enter to send, Shift+Enter for newline)"
            rows={1}
            className="flex-1 bg-transparent text-[#333] text-sm placeholder-[#bbb] leading-relaxed max-h-40"
            style={{ minHeight: '24px' }}
            onInput={e => {
              const t = e.currentTarget
              t.style.height = 'auto'
              t.style.height = Math.min(t.scrollHeight, 160) + 'px'
            }}
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || isLoading}
            className="shrink-0 text-[#8b6914] disabled:text-[#ddd] text-sm transition-colors hover:text-[#a07a1a] disabled:cursor-not-allowed pb-0.5"
          >
            &uarr;
          </button>
        </div>
        <p className="text-[#ccc] text-xs mt-2 text-right">
          {new Date(thread.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
        </p>
      </div>
    </div>
  )
}

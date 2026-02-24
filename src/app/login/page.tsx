'use client'

import { useState } from 'react'
import { createBrowserSupabaseClient } from '@/lib/supabase-auth'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const supabase = createBrowserSupabaseClient()
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    })

    setLoading(false)

    if (error) {
      setError(error.message)
    } else {
      setSent(true)
    }
  }

  return (
    <main className="min-h-screen bg-[#fafafa] text-[#333] flex items-center justify-center">
      <div className="w-full max-w-sm px-6">
        <div className="flex items-center gap-3 mb-8 justify-center">
          <div className="w-2 h-2 rounded-full bg-[#8b6914] animate-pulse" />
          <span className="font-display text-lg tracking-wide text-[#111]">
            forward-to-ai
          </span>
        </div>

        {sent ? (
          <div className="text-center">
            <p className="text-[#8b6914] text-sm mb-2">Check your email</p>
            <p className="text-[#666] text-xs leading-relaxed">
              A magic link has been sent to <span className="text-[#333]">{email}</span>.
              Click the link to sign in.
            </p>
            <button
              onClick={() => { setSent(false); setEmail('') }}
              className="text-[#999] text-xs mt-4 hover:text-[#555] transition-colors"
            >
              Try a different email
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="text-[#666] text-xs block mb-2">
                Email address
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                className="w-full bg-white border border-[#ddd] rounded-lg px-4 py-2.5 text-sm text-[#333] placeholder-[#bbb] focus:border-[#999] transition-colors"
              />
            </div>

            {error && (
              <p className="text-red-500 text-xs">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading || !email}
              className="w-full bg-[#8b6914] text-white text-sm font-medium py-2.5 rounded-lg hover:bg-[#a07a1a] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? 'Sending...' : 'Send magic link'}
            </button>
          </form>
        )}
      </div>
    </main>
  )
}

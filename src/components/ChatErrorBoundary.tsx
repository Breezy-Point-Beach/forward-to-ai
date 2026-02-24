'use client'

import { Component, ReactNode } from 'react'

type Props = {
  children: ReactNode
  onRetry?: () => void
}

type State = {
  hasError: boolean
  error: Error | null
}

export default class ChatErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error) {
    console.error('[chat] Rendering error:', error)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex-1 flex items-center justify-center px-6">
          <div className="text-center">
            <p className="text-[#888] text-sm mb-2">Something went wrong.</p>
            <p className="text-[#bbb] text-xs mb-4">{this.state.error?.message}</p>
            <button
              onClick={() => {
                this.setState({ hasError: false, error: null })
                this.props.onRetry?.()
              }}
              className="text-[#8b6914] text-xs border border-[#ddd] px-3 py-1.5 rounded hover:border-[#bbb] transition-colors"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

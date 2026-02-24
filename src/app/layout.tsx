import type { Metadata } from 'next'
import { DM_Mono, Playfair_Display } from 'next/font/google'
import './globals.css'

const dmMono = DM_Mono({
  weight: ['300', '400', '500'],
  subsets: ['latin'],
  variable: '--font-dm-mono',
  display: 'swap',
})

const playfairDisplay = Playfair_Display({
  weight: ['400', '700'],
  subsets: ['latin'],
  variable: '--font-playfair',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'forward-to-ai',
  description: 'Forward emails to an AI-powered inbox for discussion, replies, and analysis.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${dmMono.variable} ${playfairDisplay.variable}`}>
      <body>{children}</body>
    </html>
  )
}

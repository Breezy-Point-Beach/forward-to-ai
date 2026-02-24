import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'

const PAGE_SIZE = 20

export async function GET(req: NextRequest) {
  const cursor = req.nextUrl.searchParams.get('cursor')

  let query = supabaseAdmin
    .from('threads')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(PAGE_SIZE + 1)

  if (cursor) {
    query = query.lt('updated_at', cursor)
  }

  const { data: threads, error } = await query

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const hasMore = (threads?.length || 0) > PAGE_SIZE
  const pageThreads = hasMore ? threads!.slice(0, PAGE_SIZE) : (threads || [])
  const nextCursor = hasMore ? pageThreads[pageThreads.length - 1].updated_at : null

  return NextResponse.json({ threads: pageThreads, nextCursor })
}

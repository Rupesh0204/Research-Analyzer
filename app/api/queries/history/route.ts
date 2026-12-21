// GET /api/queries/history
import { queryDocument } from '@/lib/query-document'
import { historyPage } from '@/lib/history'
import { trackOperation } from '@/lib/operations'
import { isWorkspaceId } from '@/lib/workspace'
import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const supabase = createServerSupabase()
  const { data: { user }, error } = await supabase.auth.getUser()
  
  if (error || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  if (id !== null) {
    if (!isWorkspaceId(id)) return NextResponse.json({ error: 'Invalid report ID.' }, { status: 400 })
    const finish = trackOperation('history.open')
    const { data, error } = await supabase.from('research_queries')
      .select('result').eq('user_id', user.id).eq('id', id).maybeSingle()
    const status = error ? 503 : data?.result ? 200 : 404
    finish(status)
    return NextResponse.json(status === 200 ? data : { error: 'Report unavailable.' },
      { status, headers: { 'Cache-Control': 'private, no-store' } })
  }
  const limit = Number(searchParams.get('limit') ?? '20')
  const offset = Number(searchParams.get('offset') ?? '0')

  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset + limit) || offset < 0) {
    return NextResponse.json({ error: 'Invalid history range' }, { status: 400 })
  }

  if (searchParams.get('view') === 'list') {
    const finish = trackOperation('history.list')
    try {
      const page = await historyPage(supabase, user.id, offset, limit)
      finish(200)
      return NextResponse.json(page, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch {
      finish(503)
      return NextResponse.json({ error: 'Could not load history.' }, { status: 503 })
    }
  }
  const { data: queries, error: qError } = await supabase
    .from('research_queries')
    .select(`
      id, query, result, credits_used, model_used,
      processing_time_ms, status, error_message, created_at,
      documents(title, original_filename)
    `)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + limit)

  if (qError) {
    return NextResponse.json({ error: 'Could not load history.' }, { status: 500 })
  }

  return NextResponse.json({
    queries: (queries || []).slice(0, limit).map(q => ({ ...q, documents: queryDocument(q.documents) })),
    hasMore: (queries?.length || 0) > limit,
  })
}

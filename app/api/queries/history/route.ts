// GET /api/queries/history
import { queryDocument } from '@/lib/query-document'
import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const supabase = createServerSupabase()
  const { data: { user }, error } = await supabase.auth.getUser()
  
  if (error || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const limit = Number(searchParams.get('limit') ?? '20')
  const offset = Number(searchParams.get('offset') ?? '0')

  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset + limit) || offset < 0) {
    return NextResponse.json({ error: 'Invalid history range' }, { status: 400 })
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
    return NextResponse.json({ error: qError.message }, { status: 500 })
  }

  return NextResponse.json({
    queries: (queries || []).slice(0, limit).map(q => ({ ...q, documents: queryDocument(q.documents) })),
    hasMore: (queries?.length || 0) > limit,
  })
}

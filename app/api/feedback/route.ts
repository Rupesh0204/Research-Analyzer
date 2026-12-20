import { NextResponse } from 'next/server'
import { createAdminSupabase, createServerSupabase } from '@/lib/supabase/server'

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function GET(request: Request) {
  const { data: { user }, error } = await createServerSupabase().auth.getUser()
  if (error || !user) return fail('Please sign in.', 401)
  const id = new URL(request.url).searchParams.get('id')
  if (!id || !uuid.test(id)) return fail('Invalid report.', 400)
  const result = await createAdminSupabase().from('feedback').select('rating, comment')
    .eq('user_id', user.id).eq('query_id', id).maybeSingle()
  if (result.error) return fail('Feedback is temporarily unavailable.', 503)
  return NextResponse.json(result.data, { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function POST(request: Request) {
  const { data: { user }, error } = await createServerSupabase().auth.getUser()
  if (error || !user) return fail('Please sign in.', 401)
  const input = await request.json().catch(() => null)
  const comment = typeof input?.comment === 'string' ? input.comment.trim() : null
  if (comment === null || comment.length > 1000) return fail('Use up to 1,000 characters.', 400)
  const db = createAdminSupabase()
  const row = { user_id: user.id, comment, updated_at: new Date().toISOString() }
  if (input.queryId === null && input.rating === null) {
    if (!comment) return fail('Enter a suggestion.', 400)
    const result = await db.from('feedback').insert(row)
    if (result.error) return fail('Suggestion could not be saved.', 503)
  } else {
    if (typeof input.queryId !== 'string' || !uuid.test(input.queryId) || ![1, -1].includes(input.rating)) {
      return fail('Select a rating for this report.', 400)
    }
    const report = await db.from('research_queries').select('id').eq('id', input.queryId)
      .eq('user_id', user.id).eq('status', 'completed').maybeSingle()
    if (report.error) return fail('Could not check report.', 503)
    if (!report.data) return fail('Report unavailable.', 404)
    const result = await db.from('feedback').upsert({
      ...row, rating: input.rating, query_id: report.data.id,
    }, { onConflict: 'user_id,query_id' })
    if (result.error) return fail('Rating could not be saved.', 503)
  }
  return NextResponse.json({ saved: true })
}

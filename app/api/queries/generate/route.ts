// POST /api/queries/generate — Full RAG pipeline endpoint
import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabase, createAdminSupabase } from '@/lib/supabase/server'
import { extractTextFromFile } from '@/lib/ai/document-processor'
import { findRelatedPapers } from '@/lib/ai/related-papers'
import { extractFigures } from '@/lib/ai/figures'
import { extractDataInsights } from '@/lib/ai/data-insights'
import { extractReferences } from '@/lib/ai/references'
import { recentTurns } from '@/lib/ai/chat-context'
import { runRAGPipeline } from '@/lib/ai/rag-pipeline'
import { checkDueAccess } from '@/lib/monthly-events'
import { isWorkspaceId, workspaceEnabled } from '@/lib/workspace'
import { trackOperation } from '@/lib/operations'

const insightsQuery = 'Summarize the research purpose, specific objectives, main findings, supporting evidence and limitations of this document.'

type Balance = { credits: number; total_queries: number }
class ResearchMessage extends Error {}

// Only change the balance we actually read. If another request won the race,
// read its new values before retrying. Never replay an ambiguous network error.
async function changeCredit(
  admin: ReturnType<typeof createAdminSupabase>,
  userId: string,
  delta: -1 | 1,
  initial?: Balance
) {
  let balance = initial
  for (let attempt = 0; attempt < 5; attempt++) {
    if (!balance) {
      const { data, error } = await admin.from('profiles')
        .select('credits,total_queries').eq('id', userId).single()
      if (error || !data) throw new Error('Could not read credit balance')
      balance = data
    }
    const { credits, total_queries } = balance
    if (delta < 0 && credits <= 0) return null
    const { data, error } = await admin.from('profiles')
      .update({ credits: credits + delta, total_queries: total_queries - delta })
      .eq('id', userId).eq('credits', credits).eq('total_queries', total_queries)
      .select('credits').maybeSingle()
    if (error) throw new Error('Could not update credit balance')
    if (data) return data.credits as number
    balance = undefined
  }
  throw new Error('Credit balance is busy. Please try again.')
}

// Older uploads may have stored only a prefix. Use the signed-in user's
// storage client for recovery and keep the report usable if recovery fails.
async function paperEvidence(
  supabase: ReturnType<typeof createServerSupabase>,
  userId: string,
  document: { status: string; raw_text?: string; file_type?: string; storage_path?: string }
) {
  let text = document.raw_text || ''
  let incomplete = !text || text.length === 50_000
  const path = document.storage_path
  if (incomplete && path?.startsWith(userId + '/') && !path.includes('..')) {
    try {
      const { data } = await supabase.storage.from('documents').download(path)
      if (data) {
        const original = await extractTextFromFile(Buffer.from(await data.arrayBuffer()), document.file_type)
        if (original.length >= text.length) {
          text = original
          incomplete = !text
        }
      }
    } catch {
      // The saved text may still contain part of the bibliography.
    }
  }
  return {
    references: extractReferences(text),
    references_incomplete: incomplete,
    data_insights: extractDataInsights(text),
    figures: extractFigures(text),
  }
}

function combinedEvidence(items: Awaited<ReturnType<typeof paperEvidence>>[]) {
  if (items.length === 1) return items[0]
  const label = (i: number) => 'Paper ' + (i + 1) + ' — '
  const measurements = items.flatMap((e, i) => e.data_insights?.measurements.map(m => label(i) + m) || [])
  const tables = items.flatMap((e, i) => e.data_insights?.tables.map(t => ({
    source: label(i) + t.source, comparisons: t.comparisons.map(c => label(i) + c),
  })) || [])
  return {
    figures: items.flatMap((e, i) => e.figures?.map(f => ({ ...f, label: label(i) + f.label })) || []),
    data_insights: measurements.length || tables.length ? { measurements, tables } : undefined,
    references: items.map((e, i) => label(i) + (e.references || 'No references found.')).join('\n\n'),
    references_incomplete: items.some(e => e.references_incomplete),
  }
}

// Send progress only until validation and persistence have finished. A closed
// browser must never turn a successful save into a failed, refunded request.
export async function POST(request: NextRequest) {
  const finish = trackOperation('research.generate')
  const run = async (progress?: (message: string) => void) => {
    const response = await generate(request, progress)
    finish(response.status)
    return response
  }
  if (request.headers.get('accept') !== 'application/x-ndjson') return run()
  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      function send(value: unknown) {
        if (controller.desiredSize !== null) controller.enqueue(encoder.encode(JSON.stringify(value) + '\n'))
      }
      try {
        const response = await run(progress => send({ progress }))
        send(await response.json())
      } catch {
        send({ error: 'Connection interrupted. Check History before retrying.' })
      } finally {
        if (controller.desiredSize !== null) controller.close()
      }
    },
  })
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'private, no-store' } })
}

async function generate(request: NextRequest, progress?: (message: string) => void) {
  const startTime = Date.now()

  try {
    const supabase = createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { mode, document_id, chat_id } = body
    if (chat_id !== undefined && (!workspaceEnabled() || !isWorkspaceId(chat_id))) {
      return NextResponse.json({ error: 'Chat unavailable.' }, { status: 400 })
    }
    const ids: string[] = body.document_ids === undefined ? [document_id] : body.document_ids
    if (body.document_ids !== undefined && (!chat_id || !Array.isArray(ids) || !ids.length ||
        ids.length > 3 || ids[0] !== document_id || !ids.every(isWorkspaceId) ||
        new Set(ids.map(id => id.toLowerCase())).size !== ids.length || !mode)) {
      return NextResponse.json({ error: 'Invalid paper selection.' }, { status: 400 })
    }
    // Older clients omit mode and still receive the original structured report.
    if (mode !== undefined && mode !== 'insights' && mode !== 'custom') {
      return NextResponse.json({ error: 'Unknown research mode' }, { status: 400 })
    }
    const query = mode === 'insights' ? insightsQuery : body.query

    if (typeof query !== 'string' || !query || typeof document_id !== 'string' || !document_id) {
      return NextResponse.json(
        { error: 'query and document_id are required' },
        { status: 400 }
      )
    }
    if (query.trim().length < (chat_id ? 1 : 10)) {
      return NextResponse.json(
        { error: chat_id ? 'Enter a question.' : 'Query must be at least 10 characters long' },
        { status: 400 }
      )
    }

    const adminSupabase = createAdminSupabase()
    if (!await checkDueAccess(adminSupabase, user.id)) {
      return NextResponse.json({ error: 'Could not confirm your plan. Retry shortly.' }, { status: 503 })
    }
    const table = supabase.from('documents')
    const documentQuery = (mode === 'insights'
      ? table.select('id,title,status,raw_text,file_type,storage_path')
      : table.select('id,title,status'))
      .eq('user_id', user.id).in('id', ids)
    if (chat_id) documentQuery.eq('chat_id', chat_id)

    const [{ data: profile, error: profileError }, { data: found, error: docError }] = await Promise.all([
      supabase.from('profiles').select('plan, credits, total_queries')
        .eq('id', user.id).maybeSingle(),
      documentQuery,
    ])
    if (profileError || docError) throw new Error('Could not load research details')
    if (!profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 })
    }
    if (profile.credits <= 0) {
      return NextResponse.json(
        { error: 'No credits remaining. Upgrade to Premium for more credits.' },
        { status: 402 }
      )
    }

    if (ids.length > 1 && profile.plan !== 'premium') {
      return NextResponse.json({ error: 'Free chats can use one paper at a time.' }, { status: 403 })
    }
    const documents = ids.map(id => found?.find(row => row.id === id.toLowerCase()))
    if (documents.some(doc => !doc)) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }
    if (documents.some(doc => doc.status !== 'ready')) {
      return NextResponse.json(
        { error: 'Document is still processing. Please wait a moment and try again.' },
        { status: 422 }
      )
    }
    const history = []
    if (chat_id && mode === 'custom') {
      const { data, error } = await supabase.from('research_queries')
        .select('document_id,query,result->summary,result->papers')
        .eq('user_id', user.id).eq('chat_id', chat_id).eq('status', 'completed')
        .order('created_at', { ascending: false }).limit(12)
      if (error) throw new ResearchMessage('Could not load earlier messages. Please retry.')
      history.push(...recentTurns(data || [], ids))
    }
    // Create query record (status: processing)
    const { data: queryRecord, error: queryError } = await adminSupabase
      .from('research_queries')
      .insert({
        user_id: user.id,
        document_id,
        ...(chat_id ? { chat_id } : {}),
        query: query.trim(),
        status: 'processing',
        credits_used: 0,
      })
      .select('id')
      .single()

    if (queryError || !queryRecord) {
      throw new Error(`Failed to create query record: ${queryError?.message}`)
    }

    let remaining: number | null = null
    try {
      remaining = await changeCredit(adminSupabase, user.id, -1, profile)
      if (remaining === null) {
        const { error } = await adminSupabase.from('research_queries')
          .update({ status: 'error', error_message: 'No credits remaining' })
          .eq('id', queryRecord.id)
        if (error) throw new Error('Could not update query status')
        return NextResponse.json({ error: 'No credits remaining.' }, { status: 402 })
      }
      progress?.('Finding relevant passages in ' + ids.length + (ids.length === 1 ? ' paper…' : ' papers…'))
      const { result, model, chunksUsed } = await runRAGPipeline(
        query.trim(),
        user.id,
        document_id,
        profile.plan,
        mode, ids.slice(1), history, progress
      )
      progress?.('Preparing sources and saving your answer…')
      if (chat_id) result.papers = documents.map(({ id, title }) => ({ id, title }))

      // Never accept suggested paper links from the language model.
      delete result.related
      // Derive measurements, table comparisons, captions and references from the source text.
      if (mode === 'insights') {
        const opening = documents.map(doc => ('raw_text' in doc ? String(doc.raw_text || '').slice(0, Math.floor(2500 / documents.length)) : '')).join(' ')
        const [evidence, related] = await Promise.all([
          Promise.all(documents.map(doc => paperEvidence(supabase, user.id, doc))),
          body.search_related === true
            ? findRelatedPapers(result.topic, opening)
            : undefined,
        ])
        Object.assign(result, combinedEvidence(evidence))
        if (related) result.related = related
      }

      const processingTime = Date.now() - startTime

      // Save completed result
      const { error: saveError } = await adminSupabase
        .from('research_queries')
        .update({
          result,
          status: 'completed',
          credits_used: 1,
          model_used: model,
          processing_time_ms: processingTime,
        })
        .eq('id', queryRecord.id)
        .select('id').single()
      if (saveError) throw new Error('Could not save report')

      return NextResponse.json({
        query_id: queryRecord.id,
        result,
        credits_remaining: remaining,
        processing_time_ms: processingTime,
        model_used: model,
        chunks_analyzed: chunksUsed,
      })
    } catch (ragError) {
      let refundPending = false
      if (remaining !== null) {
        try {
          await changeCredit(adminSupabase, user.id, 1)
        } catch (refundError) {
          refundPending = true
          console.error('Refund needs review', queryRecord.id, refundError)
        }
      }
      const message = refundPending
        ? 'Report failed. Credit refund needs review.'
        : 'Could not generate the report. Please try again.'
      const { error } = await adminSupabase.from('research_queries')
        .update({ status: 'error', credits_used: refundPending ? 1 : 0, error_message: message })
        .eq('id', queryRecord.id).eq('status', 'processing')
      if (error) console.error('Query status update failed', queryRecord.id, error)
      console.error('Report failed', queryRecord.id, ragError instanceof Error ? ragError.name : 'Unknown error')
      throw new ResearchMessage(message)
    }
  } catch (error) {
    console.error('Research generation failed', error instanceof Error ? error.name : 'Unknown error')
    return NextResponse.json(
      { error: error instanceof ResearchMessage ? error.message : 'Could not start research. Please try again.' },
      { status: 500 }
    )
  }
}

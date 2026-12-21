// POST /api/documents/retry
// Re-indexes a document that failed (red dot). Body: { id }
// Uses the original file from storage when available, otherwise the saved text.
import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabase, createAdminSupabase } from '@/lib/supabase/server'
import { cleanText, extractTextFromFile } from '@/lib/ai/document-processor'
import { indexDocument } from '@/lib/ai/rag-pipeline'
import { PLAN_LIMITS } from '@/types'
import { checkDueAccess } from '@/lib/monthly-events'
import { workspaceEnabled } from '@/lib/workspace'

const BUCKET = 'documents'
class RetryMessage extends Error {}
const DOC_FIELDS =
  'id, title, original_filename, file_type, file_size, chunk_count, status, created_at'

export async function POST(request: NextRequest) {
  const adminSupabase = createAdminSupabase()
  let claimedDocId = ''

  try {
    const supabase = createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    let body: { id?: string }
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }

    const documentId = (body.id || '').trim()
    if (!documentId) {
      return NextResponse.json({ error: 'Document ID required' }, { status: 400 })
    }

    // Load the document (must belong to this user)
    const documents = adminSupabase.from('documents')
    const lookup = workspaceEnabled()
      ? documents.select('id,user_id,file_type,storage_path,file_size,status,chat_id')
      : documents.select('id,user_id,file_type,storage_path,file_size,status')
    const { data: doc, error: docErr } = await lookup
      .eq('id', documentId)
      .eq('user_id', user.id)
      .single()

    if (docErr || !doc) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }

    if (doc.status !== 'error') {
      return NextResponse.json(
        { error: 'Only failed documents can be retried' },
        { status: 400 }
      )
    }

    // A retried document becomes active again, so respect the plan limit
    if (!await checkDueAccess(adminSupabase, user.id)) {
      return NextResponse.json({ error: 'Could not confirm your plan. Retry shortly.' }, { status: 503 })
    }
    const { data: profile } = await supabase
      .from('profiles')
      .select('plan')
      .eq('id', user.id)
      .single()

    if (!profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 })
    }

    let active = supabase
      .from('documents')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .in('status', ['processing', 'ready'])
    if ('chat_id' in doc && doc.chat_id) active = active.eq('chat_id', doc.chat_id)
    const { count, error: countError } = await active
    if (countError) return NextResponse.json({ error: 'Could not check the document limit.' }, { status: 503 })

    const maxDocs = PLAN_LIMITS[profile.plan as 'free' | 'premium'].max_documents
    if ((count || 0) >= maxDocs) {
      return NextResponse.json(
        {
          error: `Document limit reached (${count}/${maxDocs}). Delete a document first, then retry.`,
        },
        { status: 403 }
      )
    }

    // Claim the document (only one retry can run at a time)
    const { data: claimed, error: claimError } = await adminSupabase
      .from('documents')
      .update({ status: 'processing' })
      .eq('id', doc.id)
      .eq('status', 'error')
      .select('id')

    if (claimError?.code === '23514') {
      return NextResponse.json({ error: 'This file exceeds your current chat limits.' }, { status: 403 })
    }
    if (claimError) return NextResponse.json({ error: 'Could not retry the document.' }, { status: 503 })
    if (!claimed || claimed.length === 0) {
      return NextResponse.json(
        { error: 'This document is already being processed' },
        { status: 409 }
      )
    }
    claimedDocId = doc.id

    // Get the text: original file first (full text), saved text as backup
    let text = ''
    if (doc.storage_path?.startsWith(user.id + '/') && !doc.storage_path.includes('..')) {
      try {
        const { data: blob } = await adminSupabase.storage
          .from(BUCKET)
          .download(doc.storage_path)
        if (blob) {
          text = (
            await extractTextFromFile(Buffer.from(await blob.arrayBuffer()), doc.file_type)
          ).trim()
        }
      } catch {
        console.error('Retry: could not re-read stored file, using saved text')
      }
    }
    if (text.length < 100) {
      const { data: backup, error } = await adminSupabase.from('documents')
        .select('raw_text')
        .eq('id', doc.id)
        .eq('user_id', user.id)
        .single()
      if (error) throw new Error('Could not load saved text. Please retry.')
      const saved = backup?.raw_text || ''
      // Earlier uploads kept only the first 50,000 UTF-16 code units.
      if (saved.length === 50_000 && (doc.file_type === 'pdf' || doc.file_size > 50_000)) {
        throw new RetryMessage('The original file is unavailable and the saved text may be incomplete. Please upload it again.')
      }
      text = cleanText(saved)
    }
    if (text.length < 100) {
      throw new RetryMessage('No readable text found for this document. Please upload it again.')
    }

    // Index it again (clears old chunks, embeds, saves)
    const chunkCount = await indexDocument(doc.id, user.id, text)

    const { data: updated, error: updateErr } = await adminSupabase
      .from('documents')
      .update({ status: 'ready', chunk_count: chunkCount, raw_text: text })
      .eq('id', doc.id)
      .select(DOC_FIELDS)
      .single()

    if (updateErr || !updated) {
      throw new Error(`Failed to update document: ${updateErr?.message}`)
    }

    return NextResponse.json({
      document: updated,
      message: `Document indexed successfully (${chunkCount} chunks)`,
    })
  } catch (err) {
    console.error('Document retry failed', err instanceof Error ? err.name : 'Unknown error')

    // Put the document back to red so the user can try again
    if (claimedDocId) {
      await adminSupabase
        .from('documents')
        .update({ status: 'error' })
        .eq('id', claimedDocId)
    }

    return NextResponse.json(
      { error: err instanceof RetryMessage ? err.message : 'Could not retry the document. Please try again later.' },
      { status: 500 }
    )
  }
}

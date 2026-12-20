// POST /api/documents/upload
// Step 2 of the upload flow. The browser has already uploaded the file
// straight to Supabase Storage (so Vercel's 4.5 MB request limit does not apply).
// This route receives only JSON: { storagePath, filename }
// It then reads the file from storage, extracts text, chunks, embeds and saves.
import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/supabase/server'
import { createAdminSupabase } from '@/lib/supabase/server'
import { extractTextFromFile, validateFileSize } from '@/lib/ai/document-processor'
import { indexDocument } from '@/lib/ai/rag-pipeline'
import { PLAN_LIMITS } from '@/types'
import { checkDueAccess } from '@/lib/monthly-events'

const BUCKET = 'documents'

export async function POST(request: NextRequest) {
  const adminSupabase = createAdminSupabase()

  // Deletes the uploaded file when we reject it, so no orphan files are left behind
  const removeStoredFile = async (path: string) => {
    const { error } = await adminSupabase.storage.from(BUCKET).remove([path])
    if (error) console.error('Could not remove stored file:', error.message)
  }

  let storagePath = ''

  try {
    const supabase = createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Read the small JSON message from the browser
    let body: { storagePath?: string; filename?: string }
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }

    const filename = (body.filename || '').trim()
    storagePath = (body.storagePath || '').trim()

    // Security: the file must be inside this user's own folder
    if (
      !storagePath ||
      !filename ||
      !storagePath.startsWith(`${user.id}/`) ||
      storagePath.includes('..')
    ) {
      return NextResponse.json({ error: 'Invalid file path' }, { status: 400 })
    }

    // Load user profile
    if (!await checkDueAccess(adminSupabase, user.id)) {
      await removeStoredFile(storagePath)
      return NextResponse.json({ error: 'Could not confirm your plan. Retry shortly.' }, { status: 503 })
    }
    const { data: profile, error: profileErr } = await supabase
      .from('profiles')
      .select('plan, credits')
      .eq('id', user.id)
      .single()

    if (profileErr || !profile) {
      await removeStoredFile(storagePath)
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 })
    }

    // Count active documents (exclude errors)
    const { count } = await supabase
      .from('documents')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .in('status', ['processing', 'ready'])

    const maxDocs = PLAN_LIMITS[profile.plan].max_documents
    if ((count || 0) >= maxDocs) {
      await removeStoredFile(storagePath)
      return NextResponse.json(
        {
          error: `Document limit reached (${count}/${maxDocs}). ${
            profile.plan === 'free'
              ? 'Upgrade to Premium to upload up to 3 documents.'
              : 'Premium plan allows up to 3 documents.'
          }`,
        },
        { status: 403 }
      )
    }

    const fileExt = filename.split('.').pop()?.toLowerCase() || ''
    if (!['pdf', 'txt', 'md'].includes(fileExt)) {
      await removeStoredFile(storagePath)
      return NextResponse.json(
        { error: 'Unsupported file type. Please upload a PDF, TXT, or MD file.' },
        { status: 400 }
      )
    }

    // Read the file from storage
    const { data: blob, error: downloadErr } = await adminSupabase.storage
      .from(BUCKET)
      .download(storagePath)

    if (downloadErr || !blob) {
      return NextResponse.json(
        { error: 'Uploaded file was not found. Please try uploading again.' },
        { status: 404 }
      )
    }

    // Validate real file size against plan limits (never trust the browser)
    const sizeCheck = validateFileSize(blob.size, profile.plan)
    if (!sizeCheck.valid) {
      await removeStoredFile(storagePath)
      return NextResponse.json({ error: sizeCheck.message }, { status: 400 })
    }

    // Extract text
    const buffer = Buffer.from(await blob.arrayBuffer())
    let cleanedText: string
    try {
      cleanedText = await extractTextFromFile(buffer, fileExt)
    } catch (extractErr) {
      await removeStoredFile(storagePath)
      return NextResponse.json(
        {
          error: `Could not read file: ${
            extractErr instanceof Error ? extractErr.message : 'Unsupported format'
          }`,
        },
        { status: 422 }
      )
    }

    if (cleanedText.length < 100) {
      await removeStoredFile(storagePath)
      return NextResponse.json(
        { error: 'Document contains too little text (minimum 100 characters)' },
        { status: 422 }
      )
    }

    // Derive a readable title from filename
    const title = filename
      .replace(/\.[^/.]+$/, '')
      .replace(/[-_]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()

    // Create the document record with status 'processing'
    const { data: doc, error: docErr } = await adminSupabase
      .from('documents')
      .insert({
        user_id: user.id,
        title: title.slice(0, 200),
        original_filename: filename,
        file_type: fileExt as 'pdf' | 'txt' | 'md',
        file_size: blob.size,
        storage_path: storagePath,
        raw_text: cleanedText,
        status: 'processing',
        chunk_count: 0,
      })
      .select('id, title, original_filename, file_type, file_size, chunk_count, status, created_at')
      .single()

    if (docErr || !doc) {
      throw new Error(`Failed to create document record: ${docErr?.message}`)
    }

    // Index the document (chunk + embed + store)
    try {
      const chunkCount = await indexDocument(doc.id, user.id, cleanedText)

      const { error: updateError } = await adminSupabase
        .from('documents')
        .update({ status: 'ready', chunk_count: chunkCount })
        .eq('id', doc.id)
      if (updateError) throw new Error('Could not mark document as ready. Please retry.')

      return NextResponse.json({
        document: { ...doc, status: 'ready', chunk_count: chunkCount },
        message: `"${title}" processed successfully (${chunkCount} semantic chunks indexed)`,
      })
    } catch (indexErr) {
      // Mark doc as errored (file stays in storage so it can be retried later)
      await adminSupabase
        .from('documents')
        .update({ status: 'error' })
        .eq('id', doc.id)

      throw indexErr
    }
  } catch (err) {
    console.error('Document upload error:', err)
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'An unexpected error occurred during upload',
      },
      { status: 500 }
    )
  }
}

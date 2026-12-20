// GET /api/documents/list
import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabase, createAdminSupabase } from '@/lib/supabase/server'
import { isWorkspaceId, workspaceEnabled } from '@/lib/workspace'

export async function GET(request: NextRequest) {
  const supabase = createServerSupabase()
  const { data: { user }, error } = await supabase.auth.getUser()
  
  if (error || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const chatId = request.nextUrl.searchParams.get('chat_id')
  if (chatId !== null && (!workspaceEnabled() || !isWorkspaceId(chatId))) {
    return NextResponse.json({ error: 'Chat unavailable.' }, { status: 400 })
  }
  let query = supabase
    .from('documents')
    .select('id, title, original_filename, file_type, file_size, chunk_count, status, created_at')
    .eq('user_id', user.id)
  if (chatId) query = query.eq('chat_id', chatId)
  const { data: documents, error: docError } = await query.order('created_at', { ascending: false })

  if (docError) {
    return NextResponse.json({ error: docError.message }, { status: 500 })
  }

  return NextResponse.json({ documents: documents || [] })
}

// DELETE /api/documents/list?id=xxx
export async function DELETE(request: NextRequest) {
  const supabase = createServerSupabase()
  const { data: { user }, error } = await supabase.auth.getUser()
  
  if (error || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const documentId = searchParams.get('id')
  
  if (!documentId) {
    return NextResponse.json({ error: 'Document ID required' }, { status: 400 })
  }

  // Find the stored file first (only if the document belongs to this user)
  const { data: doc } = await supabase
    .from('documents')
    .select('id, storage_path')
    .eq('id', documentId)
    .eq('user_id', user.id)
    .single()

  if (!doc) {
    return NextResponse.json({ error: 'Document not found' }, { status: 404 })
  }

  // Chunks are deleted via CASCADE
  const { error: deleteError } = await supabase
    .from('documents')
    .delete()
    .eq('id', documentId)
    .eq('user_id', user.id)

  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 })
  }

  // Remove the file from storage too (so storage space is not wasted)
  if (doc.storage_path) {
    const { error: storageError } = await createAdminSupabase()
      .storage.from('documents')
      .remove([doc.storage_path])
    if (storageError) {
      console.error('Could not remove stored file:', storageError.message)
    }
  }

  return NextResponse.json({ success: true })
}

import { supabase } from '@/lib/supabase/client'
import type { Document } from '@/types'

interface UploadedPaper {
  document: Pick<Document, 'id' | 'title' | 'original_filename' | 'file_type' | 'file_size' | 'chunk_count' | 'status' | 'created_at'>
  message: string
}

export async function uploadPaper(file: File, setUploadStep: (step: string) => void, chatId?: string): Promise<UploadedPaper> {
  // Step 1: upload the file straight to Supabase Storage (skips Vercel's 4.5 MB limit)
  const ext = file.name.split('.').pop()?.toLowerCase() || ''
  const contentTypes: Record<string, string> = { pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown' }
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.user) throw new Error('Please log in again')
  // Safe storage name (no spaces or special characters); original name is sent separately
  const storagePath = `${session.user.id}/${Date.now()}-${crypto.randomUUID()}.${ext}`
  const { error: upErr } = await supabase.storage.from('documents').upload(storagePath, file, {
    contentType: contentTypes[ext] || 'application/octet-stream',
    upsert: false,
  })
  if (upErr) throw new Error(`File upload failed: ${upErr.message}`)

  // Step 2: tell the server to read, chunk and index that stored file
  setUploadStep('Reading and indexing…')
  const res = await fetch('/api/documents/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storagePath, filename: file.name, chat_id: chatId }),
  })
  // Read as text first, so a non-JSON server reply never crashes the page
  const raw = await res.text()
  let data: (UploadedPaper & { error?: string }) | null = null
  try { data = JSON.parse(raw) } catch {}
  if (!res.ok) throw new Error(data?.error || `Server error (${res.status}). Please try again.`)
  if (!data?.document) throw new Error('Upload could not be confirmed. Refresh the file list.')
  return data
}

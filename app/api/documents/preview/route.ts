import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/supabase/server'
import { isWorkspaceId, workspaceEnabled } from '@/lib/workspace'

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id')
  const chat = request.nextUrl.searchParams.get('chat_id')
  const missing = () => NextResponse.json({ error: 'Preview unavailable.' }, { status: 404 })
  if (!workspaceEnabled() || !isWorkspaceId(id) || !isWorkspaceId(chat)) return missing()
  const db = createServerSupabase()
  const { data: { user }, error } = await db.auth.getUser()
  if (!user || error) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })
  const { data: doc } = await db.from('documents').select('storage_path,file_type')
    .eq('id', id).eq('chat_id', chat).eq('user_id', user.id).maybeSingle()
  const path = doc?.storage_path
  if (!path?.startsWith(user.id + '/') || path.includes('..')) return missing()
  const { data } = await db.storage.from('documents').createSignedUrl(path, 300)
  if (!data?.signedUrl) return missing()
  return NextResponse.json({ url: data.signedUrl, type: doc.file_type },
    { headers: { 'Cache-Control': 'private, no-store' } })
}

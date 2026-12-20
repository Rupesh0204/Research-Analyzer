import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabase, createAdminSupabase } from '@/lib/supabase/server'
import { chatMessages, isWorkspaceId, workspaceEnabled, workspaceFields } from '@/lib/workspace'

type Context = { params: { resource: string } }
export const dynamic = 'force-dynamic'
const fail = (error: string, status: number) => NextResponse.json({ error }, { status })
const columns = {
  projects: 'id,title,created_at,updated_at',
  chats: 'id,title,project_id,pinned,created_at,updated_at',
} as const

async function workspace(request: NextRequest, { params: { resource } }: Context) {
  if (!workspaceEnabled()) return fail('Workspace is not enabled yet.', 404)
  if (resource !== 'projects' && resource !== 'chats' && resource !== 'messages') return fail('Unknown resource.', 404)
  const client = createServerSupabase()
  const { data: { user }, error } = await client.auth.getUser()
  if (error || !user) return fail('Please sign in.', 401)
  const params = request.nextUrl.searchParams
  const id = params.get('id')

  if (request.method === 'GET') {
    const offset = Number(params.get('offset') ?? 0)
    const limit = Number(params.get('limit') ?? 25)
    if (!Number.isSafeInteger(offset + limit) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      return fail('Invalid page range.', 400)
    }
    if (resource === 'messages') {
      const chatId = params.get('chat_id')
      if (!isWorkspaceId(chatId)) return fail('Chat ID required.', 400)
      if (id !== null && !isWorkspaceId(id)) return fail('Invalid message ID.', 400)
      if (params.get('view') === 'search') {
        // Only send searchable text. Large reference lists and figures stay on the server.
        const { data, error } = await client.from('research_queries')
          .select('id,created_at,query,result->>mode,result->>topic,result->>summary,result->papers,result->key_points,result->>methodology,result->>limitations')
          .eq('user_id', user.id).eq('chat_id', chatId).eq('status', 'completed')
          .order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + limit)
        if (error) return fail('Could not search messages.', 503)
        return NextResponse.json({ entries: data.slice(0, limit), hasMore: data.length > limit })
      }
      const turns = client.from('research_queries')
        .select('id,document_id,created_at,query,result,status,error_message,model_used,processing_time_ms')
        .eq('user_id', user.id).eq('chat_id', chatId)
      if (id !== null) turns.eq('id', id)
      const { data, error } = await turns
        .order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + limit)
      if (error) return fail('Could not load messages.', 503)
      return NextResponse.json({ messages: chatMessages(data.slice(0, limit).reverse()), hasMore: data.length > limit })
    }
    let query = client.from(resource).select(columns[resource]).eq('user_id', user.id)
    if (id !== null) {
      if (!isWorkspaceId(id)) return fail('Invalid ID.', 400)
      query = query.eq('id', id)
    }
    const term = params.get('search')?.trim()
    if (term) query = query.ilike('title', '%' + term.slice(0, 120).replace(/[\\%_]/g, '\\$&') + '%')
    if (resource === 'chats') {
      const project = params.get('project_id')
      if (project === 'none') query = query.is('project_id', null)
      else if (project !== null) {
        if (!isWorkspaceId(project)) return fail('Invalid project ID.', 400)
        query = query.eq('project_id', project)
      }
      query = query.order('pinned', { ascending: false })
    }
    const { data, error } = await query.order('updated_at', { ascending: false })
      .order('id', { ascending: false }).range(offset, offset + limit)
    if (error) return fail('Could not load workspace.', 503)
    return NextResponse.json({ [resource]: data.slice(0, limit), hasMore: data.length > limit })
  }

  if (resource === 'messages') return fail('Messages are saved by research generation.', 405)
  const creating = request.method === 'POST'
  if (!creating && !isWorkspaceId(id)) return fail('Invalid ID.', 400)
  const table = createAdminSupabase().from(resource)
  if (request.method === 'DELETE') {
    // The database detaches child records, preserving documents and History.
    const deleted = await table.delete().eq('user_id', user.id).eq('id', id).select('id').maybeSingle()
    if (deleted.error) return fail('Could not delete item.', 503)
    return deleted.data ? NextResponse.json({ deleted: true }) : fail('Item not found.', 404)
  }
  const fields = workspaceFields(resource, await request.json().catch(() => null), creating)
  if (!fields) return fail('Check the title, project or pin setting.', 400)
  const operation = creating ? table.insert({ ...fields, user_id: user.id }) :
    table.update({ ...fields, updated_at: new Date().toISOString() }).eq('user_id', user.id).eq('id', id)
  const result = await operation.select(columns[resource]).maybeSingle()
  if (result.error?.code === '23503') return fail('Project unavailable.', 404)
  if (result.error) return fail('Could not save item.', 503)
  if (!result.data) return fail('Item not found.', 404)
  return NextResponse.json({ item: result.data }, { status: creating ? 201 : 200 })
}

export { workspace as GET, workspace as POST, workspace as PATCH, workspace as DELETE }

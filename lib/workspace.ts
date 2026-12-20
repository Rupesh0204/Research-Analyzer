import type { ResearchQuery } from '@/types'

export const workspaceEnabled = () => process.env.WORKSPACE_ENABLED === 'true'

export function isWorkspaceId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)
}

export interface Project {
  id: string
  title: string
  created_at: string
  updated_at: string
}

export interface Chat extends Project {
  project_id: string | null
  pinned: boolean
}

// Whitelist fields. The API takes the owner exclusively from the login session.
export function workspaceFields(resource: 'projects' | 'chats', body: unknown, creating: boolean) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const fields: Partial<Pick<Chat, 'title' | 'project_id' | 'pinned'>> = {}
  if ('title' in body) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120) return null
    fields.title = body.title.trim()
  } else if (creating) {
    if (resource === 'projects') return null
    fields.title = 'New chat'
  }
  if (resource === 'chats') {
    if ('project_id' in body) {
      if (body.project_id !== null && !isWorkspaceId(body.project_id)) return null
      fields.project_id = body.project_id as string | null
    }
    if ('pinned' in body) {
      if (typeof body.pinned !== 'boolean') return null
      fields.pinned = body.pinned
    }
  }
  return Object.keys(fields).length ? fields : null
}

type Turn = Omit<ResearchQuery, 'user_id' | 'documents' | 'credits_used'>

// Keep a single source of truth for History, exports and feedback.
export function chatMessages(turns: Turn[]) {
  return turns.flatMap(({ id, document_id, created_at, query, ...answer }) => {
    const shared = { query_id: id, document_id, created_at }
    return [
      { ...shared, role: 'user' as const, text: query },
      { ...shared, role: 'assistant' as const, ...answer },
    ]
  })
}

export type ChatMessage = ReturnType<typeof chatMessages>[number]

import type { Document } from '@/types'
import type { Chat, Project } from '@/lib/workspace'

export type Paper = Pick<Document, 'id' | 'title' | 'original_filename' | 'file_type' | 'file_size' |
  'status' | 'created_at' | 'chunk_count'>

export async function requestJson<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method, cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new Error(data?.error || 'Could not complete your request. Please refresh.')
  return data
}

export async function loadList<K extends 'projects' | 'chats'>(kind: K) {
  type Item = { projects: Project; chats: Chat }[K]
  const items = new Map<string, Item>()
  for (let offset = 0; ; offset += 100) {
    const page = await requestJson<Record<K, Item[]> & { hasMore: boolean }>(
      '/api/workspace/' + kind + '?limit=100&offset=' + offset)
    for (const item of page[kind]) items.set(item.id, item)
    if (!page.hasMore || !page[kind].length) return Array.from(items.values())
  }
}

export function visibleChats(chats: Chat[], folder: string, search: string) {
  const term = search.trim().toLowerCase()
  return chats.filter(chat => (!folder || (chat.project_id ?? 'none') === folder) &&
    chat.title.toLowerCase().includes(term))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || Date.parse(b.updated_at) - Date.parse(a.updated_at))
}

export function remainingSlots(papers: Paper[], limit: number) {
  return Math.max(0, limit - papers.filter(p => p.status !== 'error').length)
}

export function newChatTitle(chats: Chat[]) {
  const used = new Set(chats.map(chat => chat.title))
  if (!used.has('New chat')) return 'New chat'
  let n = 2
  while (used.has('New chat ' + n)) n++
  return 'New chat ' + n
}

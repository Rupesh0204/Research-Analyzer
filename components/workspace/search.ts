import type { ResearchMode, ResearchResult } from '@/types'

export type SearchEntry = Pick<ResearchResult, 'mode' | 'topic' | 'summary' | 'papers' |
  'key_points' | 'methodology' | 'limitations'> & { id: string; created_at: string; query: string }

export function searchMatches(entries: SearchEntry[], term: string, mode: ResearchMode | '') {
  const needle = term.trim().toLowerCase()
  return entries.flatMap(entry => {
    if (mode && entry.mode !== mode) return []
    const title = entry.mode === 'insights' ? entry.topic || 'Generate insights' : entry.query
    const fields = [entry.summary, ...(entry.key_points || []), entry.methodology, entry.limitations,
      ...(entry.papers || []).map(p => p.title), entry.topic, title]
    const match = fields.find(text => text && text.toLowerCase().includes(needle))
    if (!match) return []
    const index = match.toLowerCase().indexOf(needle)
    const start = Math.max(0, index - 55)
    const end = start + 180
    const snippet = (start ? '…' : '') + match.slice(start, end) + (match.length > end ? '…' : '')
    return [{ id: entry.id, date: entry.created_at, title, snippet }]
  })
}

export async function loadSearchEntries(chatId: string, signal: AbortSignal, update: (rows: SearchEntry[]) => void) {
  const entries = new Map<string, SearchEntry>()
  for (let offset = 0; !signal.aborted; offset += 50) {
    const response = await fetch('/api/workspace/messages?view=search&chat_id=' + chatId + '&limit=50&offset=' + offset,
      { signal, cache: 'no-store' })
    if (!response.ok) throw new Error('Could not load saved answers.')
    const page: { entries: SearchEntry[]; hasMore: boolean } = await response.json()
    if (signal.aborted) return
    for (const entry of page.entries) entries.set(entry.id, entry)
    update(Array.from(entries.values()))
    if (!page.hasMore || !page.entries.length) return
  }
}

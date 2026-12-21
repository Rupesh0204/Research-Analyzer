import { queryDocument } from './query-document'
import type { ResearchQuery } from '@/types'
import type { createServerSupabase } from './supabase/server'

// Keep the fields used by filters, statistics and titles. Full citations,
// tables and bibliographies are fetched only when a report is opened.
export async function historyPage(db: ReturnType<typeof createServerSupabase>, owner: string, offset: number, limit: number) {
  const { data, error } = await db.from('research_queries')
    .select('id,query,status,error_message,model_used,processing_time_ms,created_at,result->>mode,result->>topic,result->confidence_score,result->papers,documents(title,original_filename)')
    .eq('user_id', owner)
    .order('created_at', { ascending: false }).order('id', { ascending: false })
    .range(offset, offset + limit)
  if (error) throw new Error('History unavailable')
  const queries = data.slice(0, limit).map(({ mode, topic, confidence_score, papers, documents, ...row }) => ({
    ...row,
    documents: queryDocument(documents),
    result: row.status === 'completed' ? {
      mode, topic, confidence_score: typeof confidence_score === 'number' ? confidence_score : null,
      papers: Array.isArray(papers) ? papers : [],
    } : null,
  }))
  return { queries, hasMore: data.length > limit }
}

export type HistoryEntry = Omit<ResearchQuery, 'user_id' | 'document_id' | 'credits_used' | 'result'> & {
  result: Pick<ResearchQuery['result'], 'mode' | 'topic' | 'confidence_score' | 'papers'> | null
}

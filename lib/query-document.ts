import type { ResearchQuery } from '@/types'

type DocumentInfo = ResearchQuery['documents']

export function queryDocument(documents: DocumentInfo | DocumentInfo[]) {
  return Array.isArray(documents) ? documents[0] ?? null : documents
}

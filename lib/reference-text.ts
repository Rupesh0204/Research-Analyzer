import type { ResearchResult } from '@/types'

export function referenceText(result: ResearchResult): string | undefined {
  if (result.mode !== 'insights' || typeof result.references !== 'string') return
  if (result.references_incomplete) {
    return [result.references, 'The full text was unavailable. Upload the original again to check all references.']
      .filter(Boolean).join('\n\n')
  }
  return result.references || 'No recognizable reference list was found in the document text.'
}

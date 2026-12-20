import type { ResearchResult } from '@/types'

export function figureLines(result: ResearchResult): string[] {
  if (result.mode !== 'insights' || !result.figures?.length) return []
  return ['FIGURE CAPTIONS', ...result.figures.map(({ label, caption }) => label + ' - ' + caption), '']
}

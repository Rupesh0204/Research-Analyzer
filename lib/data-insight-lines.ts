import type { ResearchResult } from '@/types'

export function dataInsightLines(result: ResearchResult): string[] {
  const data = result.data_insights
  if (result.mode !== 'insights' || !data) return []
  const lines = ['DATA INSIGHTS']
  if (data.measurements.length) {
    lines.push('Reported measurements', ...data.measurements.map(line => '- ' + line))
  }
  for (const table of data.tables) {
    lines.push('', 'Table comparison', ...table.comparisons, 'Source rows', table.source)
  }
  return [...lines, '']
}

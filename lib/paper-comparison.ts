import type { ResearchResult } from '@/types'

export const missingEvidence = 'Not found in the selected passages.'

// combineReports gives every verified entry a paper prefix and global citation
// numbers. Keep those numbers intact, including for previously saved reports.
export function comparisonRows(result: ResearchResult) {
  const papers = result.papers
  if (result.mode !== 'insights' || !papers || papers.length < 2 || papers.length > 3) return []

  function row(label: string, entries: string[], cited = false) {
    const cells = papers.map((_, i) => {
      const prefix = 'Paper ' + (i + 1) + ' — '
      return entries.filter(entry => entry.startsWith(prefix))
        .map(entry => entry.slice(prefix.length)).filter(Boolean)
    })
    return { label, cells, cited }
  }

  const summaries = row('Summary', result.summary.split('\n\n'), true)
  if (summaries.cells.some(cell => cell.length !== 1)) return []
  return [
    summaries,
    row('Purpose', result.purpose?.split('\n') || []),
    row('Objectives', result.objectives || []),
    row('Methods', result.methodology?.split('\n') || [], true),
    row('Key findings', result.key_points || [], true),
    row('Limitations', result.limitations?.split('\n') || [], true),
  ]
}

export function comparisonText(result: ResearchResult, rows: ReturnType<typeof comparisonRows>) {
  const lines = result.papers.map((paper, i) => 'Paper ' + (i + 1) + ' — ' + paper.title)
  for (const row of rows) {
    lines.push('', row.label.toUpperCase())
    row.cells.forEach((items, i) => lines.push('Paper ' + (i + 1) + ' — ' + (items.join('\n  ') || missingEvidence)))
  }
  if (result.citations.length) {
    lines.push('', 'SUPPORTING QUOTES')
    result.citations.forEach((c, i) => lines.push('[' + (i + 1) + '] ' + c.source, c.text))
  }
  return lines.join('\n')
}

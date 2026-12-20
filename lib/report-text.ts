import { relatedPaperLines } from '@/lib/paper-links'
import { figureLines } from '@/lib/figure-lines'
import { dataInsightLines } from '@/lib/data-insight-lines'
import { referenceText } from '@/lib/reference-text'
import { aimSections } from '@/lib/aim-sections'
import type { ResearchResult } from '@/types'

export function reportText(result: ResearchResult) {
  const lines: string[] = []
  if (result.papers?.length > 1) {
    result.papers.forEach((paper, i) => lines.push('Paper ' + (i + 1) + ' — ' + paper.title))
    lines.push('')
  }
  if (result.mode !== 'custom' && result.topic) lines.push('TOPIC', '-'.repeat(40), result.topic, '')
  lines.push(result.mode === 'custom' ? 'ANSWER' : 'SUMMARY', '-'.repeat(40), result.summary)

  for (const section of aimSections(result)) {
    lines.push('', section.title.toUpperCase(), '-'.repeat(40), section.text)
  }

  if (result.key_points?.length) {
    lines.push('', 'KEY POINTS', '-'.repeat(40),
      ...result.key_points.map((p, i) => `${i + 1}. ${p}`))
  }
  if (result.insights?.length) {
    lines.push('', 'INSIGHTS', '-'.repeat(40),
      ...result.insights.map((ins) => `\u2022 ${ins}`))
  }

  if (result.methodology) lines.push('', 'METHODOLOGY', '-'.repeat(40), result.methodology)
  if (result.limitations) lines.push('', 'LIMITATIONS', '-'.repeat(40), result.limitations)
  if (result.evidence_note) lines.push('', result.evidence_note)

  if (result.citations?.length > 0) {
    lines.push(``, `CITATIONS`, `${'-'.repeat(40)}`)
    result.citations.forEach((c, i) => {
      lines.push(`[${i + 1}] ${c.source}`)
      lines.push(`    "${c.text}"`)
    })
  }

  const dataLines = dataInsightLines(result)
  if (dataLines.length) lines.push('', ...dataLines)

  const figures = figureLines(result)
  if (figures.length) lines.push('', ...figures)

  const related = relatedPaperLines(result)
  if (related.length) lines.push('', ...related)

  const references = referenceText(result)
  if (references) lines.push('', 'REFERENCES FROM THE PAPER', '-'.repeat(40), references)

  if (Number.isFinite(result.confidence_score)) {
    lines.push('', 'Confidence: ' + Math.round(result.confidence_score * 100) + '%')
  }
  return lines.join('\n')
}

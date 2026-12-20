import type { ResearchResult } from '@/types'

export type Turn = { question: string; answer: string }
export type ChatContext = { history: Turn[]; paperSizes: number[] }

type Previous = { document_id: string | null; query: string; summary: unknown; papers?: unknown }

// Rows arrive newest first. Only reuse turns whose paper numbering still matches.
export function recentTurns(rows: Previous[], ids: string[]): Turn[] {
  return rows.flatMap(row => {
    const sources = Array.isArray(row.papers) ? row.papers.map(p => p?.id) : [row.document_id]
    if (typeof row.summary !== 'string' || !row.summary || sources.length !== ids.length || sources.some((id, i) => id !== ids[i])) return []
    return [{ question: row.query.slice(0, 400), answer: row.summary.slice(0, 800) }]
  }).slice(0, 4).reverse()
}

export function combineReports(topic: string, reports: ResearchResult[]): ResearchResult {
  const citations: ResearchResult['citations'] = []
  const parts = reports.map((report, i) => {
    const prefix = 'Paper ' + (i + 1) + ' — '
    const offset = citations.length
    const label = (text: string) => prefix + text.replace(/\[(\d+)\]/g, (_, n) => '[' + (Number(n) + offset) + ']')
    citations.push(...report.citations.map(c => ({ ...c, source: prefix + c.source })))
    return {
      summary: label(report.summary),
      purpose: prefix + (report.purpose || 'No explicit purpose found.'),
      objectives: report.objectives?.map(item => prefix + item) || [],
      key_points: report.key_points.map(label),
      insights: report.insights.map(label),
      methodology: report.methodology && label(report.methodology),
      limitations: report.limitations && label(report.limitations),
    }
  })
  return {
    mode: 'insights', topic, citations,
    summary: parts.map(p => p.summary).join('\n\n'),
    purpose: parts.map(p => p.purpose).join('\n'),
    objectives: parts.flatMap(p => p.objectives),
    key_points: parts.flatMap(p => p.key_points),
    insights: parts.flatMap(p => p.insights),
    methodology: parts.map(p => p.methodology).filter(Boolean).join('\n'),
    limitations: parts.map(p => p.limitations).filter(Boolean).join('\n'),
    evidence_note: reports.find(r => r.evidence_note)?.evidence_note,
    confidence_score: Math.min(...reports.map(r => r.confidence_score)),
  }
}

import type { RelatedPaper, ResearchResult } from '@/types'

// Construct links from provider identifiers, including when reading History.
export function paperUrl(paper: RelatedPaper) {
  if (typeof paper?.id !== 'string') return
  if (paper.source === 'Semantic Scholar' && /^[a-f0-9]{40}$/i.test(paper.id)) {
    return 'https://www.semanticscholar.org/paper/' + paper.id
  }
  if (paper.source === 'Crossref' && /^10\.\d{4,9}\/[-._;()/:a-z0-9]+$/i.test(paper.id)
      && !paper.id.split('/').some(part => part === '.' || part === '..')) {
    return 'https://doi.org/' + paper.id
  }
}

export function relatedPaperLines(result: ResearchResult) {
  if (result.mode !== 'insights' || !result.related?.papers?.length) return []
  const lines = ['RELATED PAPERS']
  for (const paper of result.related.papers) {
    const url = paperUrl(paper)
    if (url) lines.push(paper.title + (paper.year ? ' (' + paper.year + ')' : ''), paper.source + ' - ' + url)
  }
  return [...lines, '']
}

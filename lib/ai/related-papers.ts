import type { PaperSearch, RelatedPaper } from '@/types'
import { paperUrl } from '@/lib/paper-links'

const ignored = new Set(('the and for with from this that into through using based study research paper ' +
  'document summary purpose analysis findings objectives results overview impact effects role main').split(' '))

function words(text: string) {
  return text.toLowerCase().replace(/\S*(?:@|https?:\/\/|www\.)\S*/gi, ' ')
    .split(/[^a-z0-9]+/).filter(word => /^[a-z][a-z0-9]{1,23}$/.test(word) && !ignored.has(word))
}

async function lookup(source: RelatedPaper['source'], query: string) {
  const semantic = source === 'Semantic Scholar'
  const url = new URL(semantic
    ? 'https://api.semanticscholar.org/graph/v1/paper/search'
    : 'https://api.crossref.org/works')
  url.search = new URLSearchParams(semantic
    ? { query, fields: 'title,year', limit: '10' }
    : { 'query.title': query, rows: '10', filter: 'type:journal-article', select: 'title,DOI,published' }
  ).toString()
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(2500),
  })
  if (!response.ok) throw new Error('Search unavailable')
  const json = await response.json()
  const rows = semantic ? json?.data : json?.message?.items
  if (!Array.isArray(rows)) throw new Error('Invalid search response')

  const papers: RelatedPaper[] = []
  for (const row of rows) {
    const title = semantic ? row?.title : Array.isArray(row?.title) ? row.title[0] : undefined
    const id = semantic ? row?.paperId : row?.DOI
    const year = semantic ? row?.year : row?.published?.['date-parts']?.[0]?.[0]
    if (typeof title !== 'string' || typeof id !== 'string') continue
    const paper: RelatedPaper = {
      title: title.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(),
      source, id,
      year: Number.isInteger(year) && year > 1000 && year < 3000 ? year : undefined,
    }
    const link = paperUrl(paper)
    if (paper.title && link) papers.push({ ...paper, url: link })
  }
  return papers
}

// Search only the short topic. Keep the document opening local to exclude
// the uploaded paper when its title appears on the first page.
export async function findRelatedPapers(topic: string, opening: string): Promise<PaperSearch> {
  const terms = Array.from(new Set(words(topic.slice(0, 250)))).slice(0, 6)
  if (!terms.length) return { status: 'empty', papers: [] }
  const original = words(opening).join(' ')
  let responded = false
  for (const source of ['Semantic Scholar', 'Crossref'] as const) {
    try {
      const candidates = await lookup(source, terms.join(' '))
      responded = true
      const seen = new Set<string>()
      const papers: RelatedPaper[] = []
      for (const paper of candidates) {
        const tokens = words(paper.title)
        const title = tokens.join(' ')
        const id = paper.id.toLowerCase()
        if (!title || seen.has(title) || seen.has(id) || original.includes(title)) continue
        if (terms.filter(term => tokens.includes(term)).length < Math.min(2, terms.length)) continue
        seen.add(title)
        seen.add(id)
        papers.push(paper)
        if (papers.length === 3) break
      }
      if (papers.length) return { status: 'found', papers }
    } catch {
      // A slow, rate-limited or unavailable database must not fail the report.
    }
  }
  return { status: responded ? 'empty' : 'unavailable', papers: [] }
}

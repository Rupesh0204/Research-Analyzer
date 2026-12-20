import type { ResearchResult } from '@/types'
import { paperUrl } from '@/lib/paper-links'

export default function RelatedPapers({ result }: { result: ResearchResult }) {
  const search = result.related
  if (result.mode !== 'insights' || !search) return null

  return (
    <section style={{ borderTop: '1px solid #333338', paddingTop: 12, fontSize: 13, lineHeight: 1.6 }}>
      <h3 style={{ fontSize: 15, marginBottom: 6 }}>Related papers</h3>
      {search.status === 'unavailable' && <p>Paper search was unavailable when this report was created.</p>}
      {search.status === 'empty' && <p>No close title matches were found for this topic.</p>}
      {search.papers.map(paper => {
        const url = paperUrl(paper)
        if (!url) return null
        return (
          <div key={url} style={{ marginTop: 10 }}>
            <a href={url} target="_blank" rel="noopener noreferrer"
              style={{ color: '#fbbf24', textDecoration: 'underline', overflowWrap: 'anywhere' }}>
              {paper.title}
            </a>
            <div style={{ color: '#b4b4bd', fontSize: 12 }}>
              {paper.source}{paper.year && ' / ' + paper.year}
            </div>
          </div>
        )
      })}
    </section>
  )
}

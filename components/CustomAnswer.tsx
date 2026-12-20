import type { ResearchResult } from '@/types'

export default function CustomAnswer({ result }: { result: ResearchResult }) {
  return (
    <section aria-label="Answer" style={{ fontSize: 14, lineHeight: 1.75, overflowWrap: 'anywhere' }}>
      <div style={{ whiteSpace: 'pre-wrap' }}>{result.summary}</div>
      {result.citations?.length > 0 && (
        <details style={{ marginTop: 14, fontSize: 13 }}>
          <summary style={{ cursor: 'pointer', color: '#fbbf24' }}>
            Supporting quotes ({result.citations.length})
          </summary>
          {result.citations.map((citation, i) => (
            <blockquote key={i} style={{ borderLeft: '2px solid #50505a', paddingLeft: 12, marginTop: 12 }}>
              <div style={{ color: '#b4b4bd', fontSize: 12 }}>{citation.source}</div>
              {citation.text}
            </blockquote>
          ))}
        </details>
      )}
    </section>
  )
}

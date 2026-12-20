import type { ResearchResult } from '@/types'

export default function ReportEvidence({ result }: { result: ResearchResult }) {
  return (
    <>
      {result.methodology && <div style={{ fontSize: 13, lineHeight: 1.7 }}><strong>Methodology</strong> {result.methodology}</div>}
      {result.limitations && <div style={{ fontSize: 13, lineHeight: 1.7 }}><strong>Limitations</strong> {result.limitations}</div>}
      {result.evidence_note && <p style={{ fontSize: 13, color: '#fbbf24' }}>{result.evidence_note}</p>}
      {result.citations?.length > 0 && (
        <section style={{ fontSize: 13, lineHeight: 1.65, overflowWrap: 'anywhere' }}>
          <h3 style={{ fontSize: 15 }}>Citations ({result.citations.length})</h3>
          {result.citations.map((citation, i) => (
            <blockquote key={i} style={{ marginTop: 10, borderLeft: '2px solid #50505a', paddingLeft: 12 }}>
              <div style={{ color: '#fbbf24', fontSize: 12 }}>[{i + 1}] {citation.source}</div>
              {citation.text}
            </blockquote>
          ))}
        </section>
      )}
    </>
  )
}

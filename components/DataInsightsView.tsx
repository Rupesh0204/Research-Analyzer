import type { ResearchResult } from '@/types'

export default function DataInsightsView({ result }: { result: ResearchResult }) {
  const data = result.data_insights
  if (result.mode !== 'insights' || !data) return null

  return (
    <section style={{ fontSize: 13, lineHeight: 1.7, overflowWrap: 'anywhere' }}>
      <h3 style={{ fontSize: 15, marginBottom: 8 }}>Data insights</h3>
      {data.measurements.length > 0 && (
        <>
          <strong>Reported measurements</strong>
          <ul style={{ paddingLeft: 20 }}>
            {data.measurements.map((line, i) => <li key={i} style={{ marginBottom: 6 }}>{line}</li>)}
          </ul>
        </>
      )}
      {data.tables.map((table, i) => (
        <div key={i} style={{ marginTop: 10, background: '#1e1e22', padding: 12, borderRadius: 8 }}>
          <strong>Table comparison</strong>
          {table.comparisons.map((line, j) => <p key={j}>{line}</p>)}
          <details style={{ marginTop: 6 }}>
            <summary style={{ cursor: 'pointer', color: '#fbbf24' }}>View source rows</summary>
            <pre style={{ overflow: 'auto', maxHeight: 240, fontSize: 12, marginTop: 8 }}>{table.source}</pre>
          </details>
        </div>
      ))}
    </section>
  )
}

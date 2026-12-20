import type { ResearchResult } from '@/types'

export default function FigureList({ result }: { result: ResearchResult }) {
  if (result.mode !== 'insights' || !result.figures?.length) return null

  return (
    <details style={{ borderTop: '1px solid #333338', paddingTop: 12, fontSize: 13 }}>
      <summary style={{ cursor: 'pointer', color: '#fbbf24', fontWeight: 600 }}>
        Figure captions ({result.figures.length})
      </summary>
      <dl style={{ maxHeight: 360, overflowY: 'auto', overflowWrap: 'anywhere', lineHeight: 1.65 }}>
        {result.figures.map(({ label, caption }) => (
          <div key={label} style={{ marginTop: 10 }}>
            <dt style={{ fontWeight: 700 }}>{label}</dt>
            <dd style={{ color: '#d4d4db' }}>{caption}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

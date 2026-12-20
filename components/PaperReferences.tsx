import type { ResearchResult } from '@/types'
import { referenceText } from '@/lib/reference-text'

export default function PaperReferences({ result }: { result: ResearchResult }) {
  const text = referenceText(result)
  if (!text) return null

  return (
    <details style={{ borderTop: '1px solid #333338', paddingTop: 12, fontSize: 13 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600, color: '#fbbf24' }}>
        References from the paper
      </summary>
      <div style={{ marginTop: 10, lineHeight: 1.75, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 360, overflowY: 'auto' }}>
        {text}
      </div>
    </details>
  )
}

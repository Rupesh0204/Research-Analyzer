'use client'
import ResultView from '@/components/ResultView'
import { useState } from 'react'
import toast from 'react-hot-toast'

interface Query { id: string; query: string; result: any; status: string; error_message: string | null; model_used: string | null; processing_time_ms: number | null; created_at: string; documents: any }

export default function HistoryView({ queries }: { queries: Query[] }) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'completed' | 'error'>('all')

  const filtered = queries.filter(q => filter === 'all' || q.status === filter)
  const done = queries.filter(q => q.status === 'completed')
  const avgConf = done.length > 0 ? Math.round(done.reduce((s, q) => s + (q.result?.confidence_score || 0), 0) / done.length * 100) : 0

  function dlExport(id: string, fmt: 'json' | 'txt') {
    window.open(`/api/queries/export?id=${id}&format=${fmt}`, '_blank')
    toast.success(`Downloading .${fmt}`)
  }

  const card: React.CSSProperties = { background: '#1a1a1d', border: '1px solid #2e2e34', borderRadius: 10, overflow: 'hidden', marginBottom: 8 }

  return (
    <div className="research-page" style={{ maxWidth: 860 }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Query History</h1>
      <p style={{ color: '#9898a0', fontSize: 13, marginBottom: 20 }}>
        {queries.length} total · {done.length} completed{avgConf > 0 ? ` · ${avgConf}% avg confidence` : ''}
      </p>

      {/* Stats */}
      {queries.length > 0 && (
        <div className="history-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
          {[
            { l: 'Total', v: queries.length, c: '#f1f1f3' },
            { l: 'Completed', v: done.length, c: '#22c55e' },
            { l: 'Failed', v: queries.filter(q => q.status === 'error').length, c: '#ef4444' },
            { l: 'Avg Confidence', v: avgConf > 0 ? `${avgConf}%` : '—', c: avgConf >= 75 ? '#22c55e' : '#f59e0b' },
          ].map(s => (
            <div key={s.l} style={{ background: '#1a1a1d', border: '1px solid #2e2e34', borderRadius: 10, padding: '12px', textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: '#606068', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>{s.l}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: s.c }}>{s.v}</div>
            </div>
          ))}
        </div>
      )}

      {/* Filter */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {(['all', 'completed', 'error'] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            style={{ padding: '6px 14px', borderRadius: 99, border: '1px solid', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', fontWeight: filter === f ? 600 : 400, background: filter === f ? 'rgba(245,158,11,0.1)' : 'transparent', color: filter === f ? '#f59e0b' : '#9898a0', borderColor: filter === f ? 'rgba(245,158,11,0.3)' : '#2e2e34', transition: 'all 0.15s' }}>
            {f.charAt(0).toUpperCase() + f.slice(1)}{f !== 'all' ? ` (${queries.filter(q => q.status === f).length})` : ''}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#606068' }}>
          <div style={{ fontSize: 44, opacity: 0.3, marginBottom: 10 }}>🔍</div>
          <div style={{ fontSize: 14, fontWeight: 500 }}>No queries found</div>
          <div style={{ fontSize: 13, marginTop: 4 }}>{filter !== 'all' ? 'Try a different filter' : 'Upload a document and run your first query'}</div>
        </div>
      ) : filtered.map(q => (
        <div key={q.id} style={card}>
          <div className="history-row" style={{ padding: '14px 18px', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, marginTop: 5, background: q.status === 'completed' ? '#22c55e' : q.status === 'error' ? '#ef4444' : '#f59e0b' }} />
            <button type="button" aria-expanded={expanded === q.id} onClick={() => setExpanded(expanded === q.id ? null : q.id)}
              style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left', overflowWrap: 'anywhere' }}>
              <span style={{ fontSize: 13, display: 'block', fontWeight: 500, marginBottom: 4 }}>{q.result?.mode === 'insights' ? q.result.topic : q.query}</span>
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11, color: '#adadba', fontFamily: 'monospace' }}>
                {q.documents?.title && <span>📄 {q.documents.title}</span>}
                <span>{new Date(q.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                {q.model_used && <span style={{ background: '#1e1e22', padding: '1px 5px', borderRadius: 4 }}>{q.model_used.replace('gemini-1.5-', '')}</span>}
                {q.processing_time_ms && <span>{(q.processing_time_ms / 1000).toFixed(1)}s</span>}
              </span>
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              {expanded !== q.id && q.result?.mode !== 'custom' && q.result?.confidence_score != null && (
                <span style={{ fontSize: 12, fontWeight: 700, fontFamily: 'monospace', color: q.result.confidence_score >= 0.8 ? '#22c55e' : q.result.confidence_score >= 0.6 ? '#f59e0b' : '#ef4444' }}>
                  {Math.round(q.result.confidence_score * 100)}%
                </span>
              )}
              {q.result && expanded !== q.id && (
                <div style={{ display: 'flex', gap: 4 }}>
                  {(['txt', 'json'] as const).map(f => (
                    <button key={f} onClick={e => { e.stopPropagation(); dlExport(q.id, f) }}
                      style={{ fontSize: 11, padding: '3px 7px', border: '1px solid #2e2e34', borderRadius: 5, background: 'transparent', color: '#9898a0', cursor: 'pointer', fontFamily: 'monospace' }}>.{f.toUpperCase()}</button>
                  ))}
                </div>
              )}
              <button type="button" onClick={() => setExpanded(expanded === q.id ? null : q.id)}
                style={{ cursor: 'pointer', border: 0, background: 'transparent', color: '#fbbf24', padding: 4 }}>
                {expanded === q.id ? 'Close' : 'Open'}
              </button>
            </div>
          </div>

          {expanded === q.id && (
            <div style={{ borderTop: '1px solid #2e2e34', padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {q.result ? (
                <ResultView result={q.result} qId={q.id} model={q.model_used} ms={q.processing_time_ms} />
              ) : (
                <div style={{ padding: 12, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, fontSize: 13, color: '#ef4444' }}>
                  Error: {q.error_message || 'Unknown error'}
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

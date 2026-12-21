'use client'
import ResultView from '@/components/ResultView'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import ExportButtons from '@/components/ExportButtons'
import type { ResearchResult } from '@/types'
import type { HistoryEntry as Query } from '@/lib/history'

function SavedAnswer({ query }: { query: Query }) {
  const [result, setResult] = useState<ResearchResult | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    fetch('/api/queries/history?id=' + encodeURIComponent(query.id), { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!data.result) throw new Error()
        if (!controller.signal.aborted) setResult(data.result)
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [query.id, attempt])
  if (failed) return <div className="history-controls" role="alert">
    Could not open this report. <button onClick={() => setAttempt(n => n + 1)}>Retry</button>
  </div>
  if (!result) return <p role="status">Loading saved answer…</p>
  return <ResultView result={result} qId={query.id} model={query.model_used} ms={query.processing_time_ms} />
}

export default function HistoryView({ queries: initial, hasMore = false }: { queries: Query[]; hasMore?: boolean }) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const [filter, setFilter] = useState('all')
  const [mode, setMode] = useState('all')
  const [search, setSearch] = useState('')
  const [older, setOlder] = useState<Query[]>([])
  const [offset, setOffset] = useState(initial.length)
  const [more, setMore] = useState(hasMore)
  const [loading, setLoading] = useState(false)
  const queries = [...initial, ...older]
  const term = search.trim().toLowerCase()
  const filtered = queries.filter(q =>
    (filter === 'all' || q.status === filter) &&
    (mode === 'all' || q.result?.mode === mode) &&
    (!term || [q.query, q.result?.topic, q.documents?.title, q.documents?.original_filename, ...(q.result?.papers || []).map(p => p.title)]
      .some(value => value?.toLowerCase().includes(term)))
  )
  const done = queries.filter(q => q.status === 'completed')
  const scores = done.flatMap(({ result }) =>
    result && result.mode !== 'custom' && Number.isFinite(result.confidence_score) ? [result.confidence_score] : [])
  const avgConf = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 100) : null

  async function loadOlder() {
    setLoading(true)
    try {
      const response = await fetch('/api/queries/history?view=list&limit=25&offset=' + offset, { cache: 'no-store' })
      if (!response.ok) throw new Error()
      const page: { queries: Query[]; hasMore: boolean } = await response.json()
      const seen = new Set(queries.map(q => q.id))
      setOlder([...older, ...page.queries.filter(q => !seen.has(q.id))])
      setOffset(offset + page.queries.length)
      setMore(page.hasMore)
    } catch {
      toast.error('Could not load older reports. Try again.')
    } finally {
      setLoading(false)
    }
  }

  const card: React.CSSProperties = { background: '#1a1a1d', border: '1px solid #2e2e34', borderRadius: 10, overflow: 'hidden', marginBottom: 8 }

  return (
    <div className="research-page" style={{ maxWidth: 860 }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Query History</h1>
      <p style={{ color: '#9898a0', fontSize: 13, marginBottom: 20 }}>
        {queries.length} loaded &middot; Average confidence uses scored reports only.
      </p>

      {/* Stats */}
      {queries.length > 0 && (
        <div className="history-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
          {[
            { l: 'Loaded', v: queries.length, c: '#f1f1f3' },
            { l: 'Completed', v: done.length, c: '#22c55e' },
            { l: 'Failed', v: queries.filter(q => q.status === 'error').length, c: '#ef4444' },
            { l: 'Avg Confidence', v: avgConf !== null ? `${avgConf}%` : '—', c: (avgConf ?? 0) >= 75 ? '#22c55e' : '#f59e0b' },
          ].map(s => (
            <div key={s.l} style={{ background: '#1a1a1d', border: '1px solid #2e2e34', borderRadius: 10, padding: '12px', textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: '#606068', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>{s.l}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: s.c }}>{s.v}</div>
            </div>
          ))}
        </div>
      )}

      <div className="history-controls">
        <input type="search" value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search loaded papers, prompts and topics" aria-label="Search loaded history" />
        <select aria-label="Report type" value={mode} onChange={e => setMode(e.target.value)}>
          <option value="all">All types</option>
          <option value="insights">Insights</option>
          <option value="custom">Custom answers</option>
        </select>
        <select aria-label="Status" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">All statuses</option>
          <option value="completed">Completed</option>
          <option value="error">Failed</option>
          <option value="pending">Pending</option>
          <option value="processing">Processing</option>
        </select>
        <button type="button" onClick={() => { setSearch(''); setMode('all'); setFilter('all') }}>Reset</button>
      </div>
      <p role="status" style={{ marginBottom: 12 }}>{filtered.length} of {queries.length} loaded queries</p>

      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#606068' }}>
          <div style={{ fontSize: 44, opacity: 0.3, marginBottom: 10 }}>🔍</div>
          <div style={{ fontSize: 14, fontWeight: 500 }}>No queries found</div>
          <div style={{ fontSize: 13, marginTop: 4 }}>{queries.length ? 'Try a different search or reset the filters' : 'Upload a document and run your first query'}</div>
        </div>
      ) : filtered.map(q => (
        <div key={q.id} style={card}>
          <div className="history-row" style={{ padding: '14px 18px', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, marginTop: 5, background: q.status === 'completed' ? '#22c55e' : q.status === 'error' ? '#ef4444' : '#f59e0b' }} />
            <button type="button" aria-expanded={expanded === q.id} onClick={() => setExpanded(expanded === q.id ? null : q.id)}
              style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left', overflowWrap: 'anywhere' }}>
              <span style={{ fontSize: 13, display: 'block', fontWeight: 500, marginBottom: 4 }}>{q.result?.mode === 'insights' ? q.result.topic || q.query : q.query}</span>
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11, color: '#adadba', fontFamily: 'monospace' }}>
                <span>{q.status}{q.result?.mode === 'custom' ? ' / Custom answer' : q.result?.mode === 'insights' ? ' / Insights' : ''}</span>
                {(q.result?.papers?.length || q.documents?.title) && <span>📄 {q.result?.papers?.map(p => p.title).join(' · ') || q.documents?.title}</span>}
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
                <div className="history-download"><ExportButtons id={q.id} /></div>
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
                <SavedAnswer key={q.id} query={q} />
              ) : q.status === 'pending' || q.status === 'processing' ? (
                <p>Still processing. Refresh to check again.</p>
              ) : (
                <div style={{ padding: 12, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, fontSize: 13, color: '#ef4444' }}>
                  Error: {q.error_message || 'Unknown error'}
                </div>
              )}
            </div>
          )}
        </div>
      ))}
      {more && <div className="history-controls">
        <button type="button" disabled={loading} onClick={loadOlder}>{loading ? 'Loading...' : 'Load older queries'}</button>
      </div>}
    </div>
  )
}

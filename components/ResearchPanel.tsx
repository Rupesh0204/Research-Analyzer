'use client'
import ResultView from '@/components/ResultView'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import type { GenerateRequest, GenerateResponse, ResearchMode } from '@/types'
import toast from 'react-hot-toast'

interface Doc { id: string; title: string; chunk_count: number; status: string }
interface Profile { plan: string; credits: number }

export default function ResearchPanel({ doc, profile }: { doc: Doc; profile: Profile }) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [searchRelated, setSearchRelated] = useState(false)
  const [pending, setPending] = useState<ResearchMode | null>(null)
  const busy = pending !== null
  const [report, setReport] = useState<GenerateResponse | null>(null)
  const resultArea = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (report && !busy) {
      resultArea.current?.focus({ preventScroll: true })
      resultArea.current?.scrollIntoView({ block: 'start' })
    }
  }, [report, busy])
  const [err, setErr] = useState<string | null>(null)
  const [credits, setCredits] = useState(profile.credits)
  useEffect(() => setCredits(profile.credits), [profile.credits])
  const canQ = credits > 0 && doc.status === 'ready'
  const tooShort = query.trim().length < 10

  async function submit(mode: ResearchMode) {
    if (busy || !canQ || (mode === 'custom' && tooShort)) return
    setReport(null)
    setPending(mode)
    setErr(null)
    const request: GenerateRequest = mode === 'insights'
      ? { mode, document_id: doc.id, search_related: searchRelated }
      : { mode, document_id: doc.id, query: query.trim() }
    try {
      const res = await fetch('/api/queries/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      })
      const data = await res.json().catch(() => null)
      if (res.status === 402) setCredits(0)
      if (res.status === 402 || res.ok) router.refresh()
      if (!res.ok || !data?.result) throw new Error(data?.error || 'Could not load the response. Check History before retrying.')
      setCredits(data.credits_remaining)
      setReport(data)
      toast.success(mode === 'insights' ? 'Insights ready' : 'Answer ready')
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Could not complete your request.')
    } finally {
      setPending(null)
    }
  }

  const button: React.CSSProperties = { width: '100%', padding: 11, border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 14, fontFamily: 'inherit', cursor: busy || !canQ ? 'not-allowed' : 'pointer' }
  const wrap: React.CSSProperties = { background: '#1a1a1d', border: '1px solid #2e2e34', borderRadius: 12, display: 'flex', flexDirection: 'column', minHeight: 520, overflow: 'hidden' }
  const inp: React.CSSProperties = { width: '100%', padding: '10px 14px', background: '#1e1e22', border: '1px solid #2e2e34', borderRadius: 8, color: '#f1f1f3', fontSize: 13, fontFamily: 'inherit', resize: 'vertical', lineHeight: 1.6 }

  return (
    <div style={wrap}>
      {/* Header */}
      <div style={{ padding: '14px 18px', borderBottom: '1px solid #2e2e34', background: '#1e1e22' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
          <span style={{ color: '#f59e0b', fontSize: 14 }}>📄</span>
          <span style={{ fontWeight: 600, fontSize: 14 }}>{doc.title}</span>
          <span style={{ marginLeft: 'auto', fontSize: 11, fontFamily: 'monospace', padding: '2px 8px', borderRadius: 99, background: doc.status === 'ready' ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.1)', color: doc.status === 'ready' ? '#22c55e' : '#f59e0b' }}>
            ● {doc.status}
          </span>
        </div>
        <div style={{ fontSize: 12, color: '#606068', fontFamily: 'monospace' }}>
          {doc.chunk_count} indexed passages &middot; {credits} credits left
        </div>
      </div>

      <div style={{ flex: 1, padding: 18, display: 'flex', flexDirection: 'column', overflow: 'auto' }}>
        <section aria-label="Generate Insights" style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 16 }}>Document overview</h2>
          <p style={{ color: '#b4b4bd', fontSize: 13, lineHeight: 1.6, margin: '6px 0 12px' }}>
            Get a summary, key findings and insights with citations from selected passages.
          </p>
          <details style={{ marginBottom: 14, fontSize: 13, lineHeight: 1.6, color: '#c5c5ce' }}>
            <summary style={{ cursor: 'pointer', color: '#fbbf24', fontWeight: 600 }}>
              What will I get?
            </summary>
            <ul style={{ paddingLeft: 20, margin: '8px 0' }}>
              <li><strong>Summary</strong> explains what the research is about.</li>
              <li><strong>Purpose and objectives</strong> quote what the authors set out to do when the selected passages state it.</li>
              <li><strong>Key findings</strong> highlight the results the authors report.</li>
              <li><strong>Insights</strong> suggest what those findings could mean.</li>
              <li><strong>Data insights</strong> highlight reported measurements and compare readable table columns when available.</li>
              <li><strong>Figure captions</strong> list figure numbers and descriptions found in the document text.</li>
              <li><strong>References</strong> show the bibliography copied from the paper when available.</li>
              <li><strong>Citations</strong> point to supporting text when available.</li>
            </ul>
            <p>
              The AI uses up to five passages and may miss details. Its confidence score is an estimate.
              Match the numbers in brackets to the quotes under Citations. Check their meaning against the original paper.
            </p>
            <p style={{ marginTop: 8 }}>Reading this guide is free. Generating the overview costs 1 credit.</p>
          </details>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, marginBottom: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={searchRelated} disabled={busy || !canQ}
              onChange={event => setSearchRelated(event.target.checked)}
              style={{ marginTop: 3, accentColor: '#f59e0b' }} />
            <span style={{ fontSize: 13, lineHeight: 1.5 }}>
              Find related papers
              <span style={{ display: 'block', color: '#b4b4bd', fontSize: 12 }}>
                Shares topic keywords with Semantic Scholar and, if needed, Crossref. No extra credit.
              </span>
            </span>
          </label>
          <button type="button" disabled={busy || !canQ} onClick={() => submit('insights')}
            style={{ ...button, background: '#f59e0b', color: '#16130c', opacity: busy || !canQ ? 0.5 : 1 }}>
            {pending === 'insights' ? 'Generating insights...' : 'Generate Insights \u00b7 1 credit'}
          </button>
        </section>

        <form onSubmit={e => { e.preventDefault(); submit('custom') }}
          style={{ borderTop: '1px solid #333338', paddingTop: 18, marginBottom: 20 }}>
          <label htmlFor="research-question" style={{ display: 'block', fontSize: 16, fontWeight: 700, marginBottom: 8 }}>
            Custom Prompt
          </label>
          <textarea id="research-question" value={query} onChange={e => setQuery(e.target.value)}
            rows={3} disabled={busy || !canQ} aria-describedby="question-help"
            placeholder="What limitations did the authors identify?"
            style={inp} />
          <div id="question-help" style={{ fontSize: 12, margin: '4px 0 12px', color: '#b4b4bd' }}>
            {tooShort ? 'Enter at least 10 characters.' : 'Get a focused answer based on this document.'}
          </div>
          <button type="submit" disabled={busy || !canQ || tooShort}
            style={{ ...button, cursor: tooShort ? 'not-allowed' : button.cursor, background: '#292931', color: '#f1f1f3', opacity: busy || !canQ || tooShort ? 0.5 : 1 }}>
            {pending === 'custom' ? 'Finding answer...' : 'Ask Question \u00b7 1 credit'}
          </button>
        </form>
        {!canQ && <p role="status" style={{ color: '#fbbf24', fontSize: 13 }}>
          {doc.status !== 'ready' ? 'Wait for the document to finish processing.' : 'No credits left. Upgrade to continue.'}
        </p>}

        {/* Loading */}
        {busy && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <style>{`@keyframes pulse{0%,100%{opacity:.3}50%{opacity:.8}}`}</style>
            {[100, 75, 55, 85, 60].map((w, i) => (
              <div key={i} style={{ height: i === 1 ? 52 : 14, width: w + '%', background: '#1e1e22', borderRadius: 6, animation: 'pulse 1.4s ease-in-out infinite', animationDelay: i * 0.08 + 's' }} />
            ))}
            <div style={{ fontSize: 12, color: '#606068', textAlign: 'center', marginTop: 4 }}>Reading selected passages...</div>
          </div>
        )}

        {/* Error */}
        {err && !busy && (
          <div role="alert" style={{ padding: 14, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, fontSize: 13, color: '#ef4444' }}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>⚠ Failed</div>{err}
          </div>
        )}

        {/* Result */}
        {report && !busy && (
          <div ref={resultArea} tabIndex={-1} aria-label="Research result" role="region" style={{ scrollMarginTop: 16 }}>
            <ResultView result={report.result} qId={report.query_id} ms={report.processing_time_ms} model={report.model_used} />
          </div>
        )}
      </div>
    </div>
  )
}

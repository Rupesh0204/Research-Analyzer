'use client'
import CustomAnswer from '@/components/CustomAnswer'
import DataInsightsView from '@/components/DataInsightsView'
import RelatedPapers from '@/components/RelatedPapers'
import FigureList from '@/components/FigureList'
import PaperReferences from '@/components/PaperReferences'
import { relatedPaperLines } from '@/lib/paper-links'
import { figureLines } from '@/lib/figure-lines'
import { dataInsightLines } from '@/lib/data-insight-lines'
import { referenceText } from '@/lib/reference-text'
import { aimSections } from '@/lib/aim-sections'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { GenerateRequest, GenerateResponse, ResearchMode, ResearchResult } from '@/types'
import toast from 'react-hot-toast'

interface Doc { id: string; title: string; chunk_count: number; status: string }
interface Profile { plan: string; credits: number }

function ConfBar({ score }: { score: number }) {
  const pct = Math.round(score * 100)
  const color = pct >= 80 ? '#22c55e' : pct >= 60 ? '#f59e0b' : '#ef4444'
  const label = pct >= 80 ? 'High' : pct >= 60 ? 'Medium' : 'Low'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ flex: 1, height: 6, background: '#2e2e34', borderRadius: 99, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: pct + '%', background: color, borderRadius: 99, transition: 'width 0.8s ease' }} />
      </div>
      <span style={{ fontSize: 13, fontWeight: 700, color, fontFamily: 'monospace', minWidth: 36 }}>{pct}%</span>
      <span style={{ fontSize: 11, color: '#606068' }}>{label}</span>
    </div>
  )
}

function ResultView({ result, qId, ms, model }: { result: ResearchResult; qId: string; ms?: number; model?: string }) {
  async function copy() {
    const references = referenceText(result)
    const t = result.mode === 'custom' ? result.summary : [
      `Topic: ${result.topic}`,
      `Summary:\n${result.summary}`,
      ...aimSections(result).map(section => section.title + '\n' + section.text),
      `Key Points:\n${result.key_points.map((p, i) => `${i + 1}. ${p}`).join('\n')}`,
      `Insights:\n${result.insights.map(i => `\u2022 ${i}`).join('\n')}`,
      ...dataInsightLines(result),
      ...figureLines(result),
      ...relatedPaperLines(result),
      ...(references ? ['References from the paper\n' + references] : []),
      `Confidence: ${Math.round(result.confidence_score * 100)}%`,
    ].join('\n\n')
    await navigator.clipboard.writeText(t)
    toast.success('Copied!')
  }

  const box: React.CSSProperties = { background: '#1e1e22', border: '1px solid #2e2e34', borderRadius: 8, padding: '12px 14px' }
  const secLbl: React.CSSProperties = { fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#606068', marginBottom: 8 }
  const tagStyle: React.CSSProperties = { fontSize: 11, padding: '2px 8px', borderRadius: 99, fontFamily: 'monospace', background: '#1e1e22', border: '1px solid #2e2e34', color: '#9898a0' }

  const toolbar = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
      <div style={{ display: 'flex', gap: 6 }}>
        {model && <span style={tagStyle}>{model.replace('gemini-1.5-', 'gemini-')}</span>}
        {ms && <span style={tagStyle}>{(ms / 1000).toFixed(1)}s</span>}
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button onClick={copy} style={{ fontSize: 12, padding: '5px 12px', border: '1px solid #2e2e34', borderRadius: 6, background: 'transparent', color: '#9898a0', cursor: 'pointer', fontFamily: 'inherit' }}>Copy</button>
        {(['txt', 'json'] as const).map(f => (
          <button key={f} onClick={() => { window.open(`/api/queries/export?id=${qId}&format=${f}`, '_blank'); toast.success(`.${f} downloading`) }}
            style={{ fontSize: 12, padding: '5px 12px', border: '1px solid #2e2e34', borderRadius: 6, background: 'transparent', color: '#9898a0', cursor: 'pointer', fontFamily: 'inherit' }}>.{f.toUpperCase()}</button>
        ))}
      </div>
    </div>
  )

  if (result.mode === 'custom') {
    return (
      <div style={{ display: 'grid', gap: 16 }}>
        <CustomAnswer result={result} />
        {toolbar}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {toolbar}
      <ConfBar score={result.confidence_score} />

      <div>
        <div style={secLbl}>Topic</div>
        <div style={{ fontSize: 17, fontWeight: 700, color: '#f59e0b', lineHeight: 1.3 }}>{result.topic}</div>
      </div>

      <div>
        <div style={secLbl}>Summary</div>
        <div style={{ ...box, fontSize: 13, lineHeight: 1.75, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{result.summary}</div>
      </div>

      {aimSections(result).map(section => (
        <div key={section.title}>
          <div style={secLbl}>{section.title}</div>
          <div style={{ fontSize: 13, lineHeight: 1.75, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {section.text}
          </div>
        </div>
      ))}

      {result.key_points?.length > 0 && (
        <div>
          <div style={secLbl}>Key Points ({result.key_points.length})</div>
          {result.key_points.map((pt, i) => (
            <div key={i} style={{ display: 'flex', gap: 10, padding: '8px 12px', background: '#1e1e22', border: '1px solid #2e2e34', borderRadius: 8, marginBottom: 6, fontSize: 13 }}>
              <span style={{ color: '#f59e0b', fontWeight: 700, flexShrink: 0 }}>→</span>
              <span>{pt}</span>
            </div>
          ))}
        </div>
      )}

      {result.insights?.length > 0 && (
        <div>
          <div style={secLbl}>Insights</div>
          {result.insights.map((ins, i) => (
            <div key={i} style={{ padding: '10px 14px', background: 'rgba(245,158,11,0.07)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 8, fontSize: 13, marginBottom: 6 }}>
              💡 {ins}
            </div>
          ))}
        </div>
      )}

      {result.citations?.length > 0 && (
        <div>
          <div style={secLbl}>Citations ({result.citations.length})</div>
          {result.citations.map((c: any, i: number) => (
            <div key={i} style={{ ...box, fontSize: 12, marginBottom: 6 }}>
              <div style={{ fontFamily: 'monospace', color: '#606068', marginBottom: 4 }}>
                [{i + 1}] {c.source}
                {c.relevance_score != null && <span style={{ color: '#f59e0b', marginLeft: 8 }}>{Math.round(Number(c.relevance_score) * 100)}% match</span>}
              </div>
              <div style={{ fontStyle: 'italic', color: '#9898a0' }}>&quot;{c.text}&quot;</div>
            </div>
          ))}
        </div>
      )}

      <DataInsightsView result={result} />
      <FigureList result={result} />
      <PaperReferences result={result} />
      <RelatedPapers result={result} />

      {result.limitations && (
        <div style={{ ...box, fontSize: 12, color: '#9898a0', borderColor: '#3e3e45' }}>
          <strong>⚠ Limitations: </strong>{result.limitations}
        </div>
      )}
    </div>
  )
}

export default function ResearchPanel({ doc, profile }: { doc: Doc; profile: Profile }) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [searchRelated, setSearchRelated] = useState(false)
  const [pending, setPending] = useState<ResearchMode | null>(null)
  const busy = pending !== null
  const [report, setReport] = useState<GenerateResponse | null>(null)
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
              Check important claims against the original document.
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
          <ResultView result={report.result} qId={report.query_id} ms={report.processing_time_ms} model={report.model_used} />
        )}
      </div>
    </div>
  )
}

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import ResultView from '@/components/ResultView'
import type { ChatMessage } from '@/lib/workspace'
import type { UserPlan, ResearchMode } from '@/types'
import { askPapers, requestJson, type Paper } from './client'
import Papers from './Papers'
import s from './Workspace.module.css'

interface Props {
  chatId: string
  plan: UserPlan
  credits: number
  setCredits: (amount: number) => void
  setWorking: (value: boolean) => void
  onActivity: () => void
}

interface MessagePage { messages: ChatMessage[]; hasMore: boolean }
const pageSize = 8

export default function ChatRoom({ chatId, plan, credits, setCredits, setWorking, onActivity }: Props) {
  const [papers, setPapers] = useState<Paper[]>([])
  const [source, setSource] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [more, setMore] = useState(false)
  const [older, setOlder] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [draft, setDraft] = useState('')
  const [related, setRelated] = useState(false)
  const [progress, setProgress] = useState('')
  const [pending, setPending] = useState<ResearchMode | null>(null)
  const [uploading, setUploading] = useState(false)
  const timeline = useRef<HTMLDivElement>(null)
  const ready = papers.filter(p => p.status === 'ready')
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
  const chosen = ready.find(p => p.id === source)
  const combined = plan === 'premium' && ready.length > 1 && !chosen
  const selected = chosen || ready[0]
  const sources = combined ? ready : [selected]
  const locked = loading || uploading || !!pending || older
  const canAsk = loaded && !locked && !!selected && credits > 0
  const url = '/api/workspace/messages?chat_id=' + chatId + '&limit=' + pageSize
  const list = '/api/documents/list?chat_id=' + chatId

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoaded(false)
    setError('')
    Promise.all([requestJson<{ documents: Paper[] }>(list), requestJson<MessagePage>(url)]).then(([files, page]) => {
      if (!active) return
      setPapers(files.documents)
      setMessages(page.messages)
      setMore(page.hasMore)
      setLoaded(true)
      requestAnimationFrame(() => {
        if (active && timeline.current) timeline.current.scrollTop = timeline.current.scrollHeight
      })
    }).catch(() => { if (active) setError('Could not load this chat. Refresh before continuing.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [url, list, attempt])

  const setFileBusy = useCallback((value: boolean) => {
    setUploading(value)
    setWorking(value)
  }, [setWorking])

  async function loadOlder() {
    setOlder(true)
    try {
      const page = await requestJson<MessagePage>(url + '&offset=' + messages.length / 2)
      const height = timeline.current?.scrollHeight || 0
      const seen = new Set(messages.map(m => m.query_id))
      setMessages(previous => [...page.messages.filter(m => !seen.has(m.query_id)), ...previous])
      setMore(page.hasMore)
      requestAnimationFrame(() => {
        if (timeline.current) timeline.current.scrollTop += timeline.current.scrollHeight - height
      })
    } catch { setError('Could not load earlier messages.') }
    finally { setOlder(false) }
  }

  async function submit(mode: ResearchMode) {
    const question = draft.trim()
    if (!canAsk || (mode === 'custom' && !question)) return
    setWorking(true)
    setProgress('Checking papers and recent messages…')
    setPending(mode)
    setError('')
    const payload = mode === 'custom' ? { query: question } : { search_related: related }
    try {
      const answer = await askPapers({
        ...payload, chat_id: chatId, document_id: selected.id, document_ids: sources.map(p => p.id), mode,
      }, setProgress)
      const common = { query_id: answer.query_id, document_id: selected.id, created_at: new Date().toISOString() }
      setMessages(prev => [...prev, { ...common, role: 'user', text: mode === 'custom' ? question : 'Generate insights' },
        { ...common, role: 'assistant', status: 'completed', result: answer.result, error_message: null,
          model_used: answer.model_used, processing_time_ms: answer.processing_time_ms }])
      if (mode === 'custom') setDraft('')
      setCredits(answer.credits_remaining)
      onActivity()
      requestAnimationFrame(() => timeline.current?.lastElementChild?.scrollIntoView({ block: 'start' }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate a response. Check History before retrying.')
    } finally {
      setWorking(false)
      setPending(null)
    }
  }

  return (
    <>
      <Papers chatId={chatId} plan={plan} papers={papers} disabled={locked || !loaded} setBusy={setFileBusy}
        changed={(next, focus) => { setPapers(next); if (focus) setSource(plan === 'premium' ? '' : focus); onActivity() }} />
      {error && <div className={s.alert} role="alert">{error} <button disabled={locked} onClick={() => setAttempt(a => a + 1)}>Refresh chat</button></div>}
      <div className={s.timeline} ref={timeline} aria-label="Conversation" role="region" tabIndex={0}>
        {loading ? <p role="status">Opening chat…</p> : <>
          {more && <button disabled={locked} onClick={loadOlder}>{older ? 'Loading…' : 'Load earlier messages'}</button>}
          {!messages.length && !error && <div className={s.center}>
            <small>{selected ? 'Ready to explore' : 'Your research chat'}</small>
            <h2>{selected ? 'What would you like to know?' : 'Add your first paper'}</h2>
            <p>{selected ? 'Choose a question to edit or generate an overview of your selected papers.' :
              'Upload a text-based PDF, TXT or Markdown file above. Your questions and answers will be saved here.'}</p>
            {selected && ['What are the main findings?', 'Explain the methodology.', 'List the study limitations.'].map(prompt =>
              <button key={prompt} disabled={locked} onClick={() => setDraft(prompt)}>{prompt}</button>)}
          </div>}
          {messages.map((message, i) => {
            const file = papers.find(p => p.id === message.document_id)
            const next = messages[i + 1]
            const titles = next?.role === 'assistant' && next.result?.papers?.map(p => p.title).join(' · ')
            const overview = next?.role === 'assistant' && next.result?.mode === 'insights'
            return message.role === 'user'
              ? <div className={s.bubble} key={message.query_id + '-q'}>
                <small>You · {titles || file?.title || 'Previous document'}</small>
                <p>{overview ? 'Generate insights' : message.text}</p>
              </div>
              : <div key={message.query_id + '-a'} className={s.answer}>
                <small>ResearchAI · {new Date(message.created_at).toLocaleString('en-IN')}</small>
                {message.result ? <ResultView result={message.result} qId={message.query_id}
                  model={message.model_used} ms={message.processing_time_ms} /> :
                  message.status === 'error' ? <p>{message.error_message || 'Request failed.'}</p> :
                    <button disabled={locked} onClick={() => setAttempt(a => a + 1)}>Processing · Refresh</button>}
              </div>
          })}
        </>}
      </div>
      <form className={s.composer} onSubmit={e => { e.preventDefault(); void submit('custom') }}>
        <div className={s.actions}>
          <label>Answer from
            <select aria-label="Answer from" value={combined ? '' : selected?.id || ''} disabled={locked || !selected}
              onChange={e => setSource(e.target.value)}>
              {!selected && <option value="">No ready paper</option>}
              {plan === 'premium' && ready.length > 1 && <option value="">All ready papers ({ready.length})</option>}
              {ready.map((p, i) => <option value={p.id} key={p.id}>{i + 1}. {p.title}</option>)}
            </select>
          </label>
          <button type="button" disabled={!canAsk} onClick={() => submit('insights')}>Generate Insights</button>
        </div>
        <details><summary>Insight options &amp; sources</summary>
          <p>Includes purpose, findings, methods, limitations and available figures, measurements and references.
            Check quotes against the original. Up to five passages per paper are used. Follow-ups can use four recent answers for the same papers.</p>
          <label><input type="checkbox" checked={related} onChange={e => setRelated(e.target.checked)} disabled={locked} />
            Find related papers by sharing topic keywords with Semantic Scholar and Crossref. No extra credit.</label>
        </details>
        <textarea aria-label="Research question" rows={2} value={draft} disabled={!canAsk}
          placeholder={combined ? 'Ask about these papers or compare them…' : 'Ask a question or follow up…'} onChange={e => setDraft(e.target.value)} />
        <div className={s.actions}>
          <span role="status">{pending ? progress : credits <= 0 ? <Link href="/upgrade">Out of credits · View plans</Link> :
            '1 credit per answer'}</span>
          <button className={s.primary} disabled={!canAsk || !draft.trim()}>Ask question ↑</button>
        </div>
      </form>
    </>
  )
}

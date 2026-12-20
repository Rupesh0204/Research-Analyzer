'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { ResearchMode } from '@/types'
import type { ChatMessage } from '@/lib/workspace'
import ResultView from '@/components/ResultView'
import { requestJson } from './client'
import { loadSearchEntries, searchMatches, type SearchEntry } from './search'
import s from './Workspace.module.css'

export default function ChatSearch({ chatId, disabled }: { chatId: string; disabled: boolean }) {
  const [open, setOpen] = useState(false)
  return <>
    <button disabled={disabled} onClick={() => setOpen(true)} aria-haspopup="dialog">Find</button>
    {open && <SearchDialog chatId={chatId} close={() => setOpen(false)} />}
  </>
}

function SearchDialog({ chatId, close }: { chatId: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [term, setTerm] = useState('')
  const [mode, setMode] = useState<ResearchMode | ''>('')
  const [entries, setEntries] = useState<SearchEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [limit, setLimit] = useState(20)
  const [opening, setOpening] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [answer, setAnswer] = useState<Extract<ChatMessage, { role: 'assistant' }>>()
  const matches = useMemo(() => searchMatches(entries, term, mode), [entries, term, mode])

  useEffect(() => {
    dialog.current?.showModal()
    input.current?.focus()
    const controller = new AbortController()
    setFailed(false)
    setLoading(true)
    loadSearchEntries(chatId, controller.signal, setEntries)
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [chatId, retry])

  async function read(id: string) {
    setOpening(true)
    setUnavailable(false)
    try {
      const page = await requestJson<{ messages: ChatMessage[] }>(
        '/api/workspace/messages?chat_id=' + chatId + '&id=' + id)
      const saved = page.messages[1]
      if (saved?.role !== 'assistant' || !saved.result || saved.query_id !== id) throw new Error()
      setAnswer(saved)
    } catch { setUnavailable(true) }
    finally { setOpening(false) }
  }

  return (
    <dialog className={s.searchDialog} ref={dialog} aria-label="Find in this chat" onCancel={close}>
      <div className={s.actions}>
        {answer ? <button onClick={() => setAnswer(undefined)}>← Results</button> : <strong>Find in this chat</strong>}
        <button onClick={close}>Close</button>
      </div>
      <div hidden={!!answer}>
        <div className={s.actions}>
          <input ref={input} type="search" aria-label="Search saved answers" placeholder="Question, finding or paper title"
            value={term} maxLength={120} onChange={e => { setTerm(e.target.value); setLimit(20) }} />
          <select aria-label="Answer type" value={mode}
            onChange={e => { setMode(e.target.value as ResearchMode | ''); setLimit(20) }}>
            <option value="">All answers</option>
            <option value="insights">Insights</option>
            <option value="custom">Questions</option>
          </select>
        </div>
        <p role="status">{opening ? 'Opening answer…' : loading ? 'Searching saved answers…' :
          matches.length + (matches.length === 1 ? ' match' : ' matches')}</p>
        {failed && <p role="alert">Some answers could not load. <button onClick={() => setRetry(n => n + 1)}>Retry</button></p>}
        {unavailable && <p role="alert">Could not open this answer. Try again.</p>}
        <div className={s.matches}>
          {matches.slice(0, limit).map(match => (
            <button key={match.id} disabled={opening} onClick={() => read(match.id)}>
              <small>{new Date(match.date).toLocaleDateString('en-IN')}</small>
              <strong>{match.title}</strong>
              {match.title !== match.snippet && <span>{match.snippet}</span>}
            </button>
          ))}
          {matches.length > limit && <button onClick={() => setLimit(n => n + 20)}>Show more matches</button>}
        </div>
      </div>
      {answer && <div className={s.answer}>
        <h3>{matches.find(m => m.id === answer.query_id)?.title}</h3>
        <ResultView result={answer.result} qId={answer.query_id} model={answer.model_used} ms={answer.processing_time_ms} />
      </div>}
    </dialog>
  )
}

'use client'
import { useEffect, useState } from 'react'

export default function FeedbackForm({ queryId = null }: { queryId?: string | null }) {
  const [rating, setRating] = useState<number | null>(null)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(Boolean(queryId))
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!queryId) return
    const controller = new AbortController()
    fetch('/api/feedback?id=' + encodeURIComponent(queryId), { signal: controller.signal, cache: 'no-store' })
      .then(async res => {
        if (!res.ok) throw new Error()
        const saved = await res.json()
        if (saved) {
          setRating(saved.rating)
          setComment(saved.comment)
        }
      })
      .catch(() => { if (!controller.signal.aborted) setMessage('Could not load your rating.') })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [queryId])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ queryId, rating, comment }),
      })
      const result = await response.json()
      if (!response.ok || !result.saved) throw new Error()
      if (!queryId) setComment('')
      setMessage(queryId ? 'Rating saved. You can update it here.' : 'Thank you for your suggestion.')
    } catch {
      setMessage('Could not save feedback. Please try again.')
    } finally { setBusy(false) }
  }

  return (
    <form className="feedback-form" onSubmit={submit}>
      {queryId && <div role="group" aria-label="Was this helpful?">
        <strong>Was this helpful?</strong>
        {[1, -1].map(value => <button key={value} type="button" disabled={busy} aria-pressed={rating === value}
          onClick={() => { setRating(value); setMessage('') }}>{value === 1 ? '👍 Yes' : '👎 No'}</button>)}
      </div>}
      {(!queryId || rating !== null) && <>
        <label>{queryId ? 'Comment (optional)' : 'What could we improve?'}
          <textarea rows={3} maxLength={1000} value={comment} disabled={busy} required={!queryId}
            placeholder="Please leave out personal or confidential details."
            onChange={e => { setComment(e.target.value); setMessage('') }} />
        </label>
        <button disabled={busy || (!queryId && !comment.trim())}>{queryId ? 'Save feedback' : 'Send suggestion'}</button>
      </>}
      <span role="status">{message}</span>
    </form>
  )
}

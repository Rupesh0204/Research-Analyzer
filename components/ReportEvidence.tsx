import { useState } from 'react'
import type { ResearchResult } from '@/types'
import styles from './ResultView.module.css'

export function CitedText({ text, result }: { text: string; result: ResearchResult }) {
  const [selected, setSelected] = useState<number | null>(null)
  const quote = selected != null ? result.citations[selected - 1] : null
  return (
    <>
      <p>
        {text.split(/(\[\d+\])/g).map((part, i) => {
          if (i % 2 === 0) return part
          const number = Number(part.slice(1, -1))
          if (!result.citations?.[number - 1]) return part
          return (
            <button type="button" className={styles.cite} key={i} aria-label={`Citation ${number}`}
              aria-expanded={selected === number} onClick={() => setSelected(selected === number ? null : number)}>
              {part}
            </button>
          )
        })}
      </p>
      {quote && (
        <blockquote className={styles.quote}>
          <strong>[{selected}] {quote.source}</strong>
          {quote.text}
        </blockquote>
      )}
    </>
  )
}

export default function ReportEvidence({ result }: { result: ResearchResult }) {
  if (!result.citations?.length) return null
  return (
    <section>
      <h3>Citations ({result.citations.length})</h3>
      {result.citations.map((citation, i) => (
        <blockquote key={i} className={styles.quote}>
          <strong>[{i + 1}] {citation.source}</strong>
          {citation.text}
        </blockquote>
      ))}
    </section>
  )
}

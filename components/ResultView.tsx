'use client'
import ReportEvidence, { CitedText } from '@/components/ReportEvidence'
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
import { useState } from 'react'
import type { ResearchResult } from '@/types'
import toast from 'react-hot-toast'
import styles from './ResultView.module.css'

export default function ResultView({ result, qId, ms, model }: { result: ResearchResult; qId: string; ms?: number | null; model?: string | null }) {
  async function copy() {
    const references = referenceText(result)
    const t = result.mode === 'custom' ? result.summary : [
      `Topic: ${result.topic}`,
      `Summary:\n${result.summary}`,
      ...aimSections(result).map(section => section.title + '\n' + section.text),
      `Key Points:\n${result.key_points.map((p, i) => `${i + 1}. ${p}`).join('\n')}`,
      `Insights:\n${result.insights.map(i => `\u2022 ${i}`).join('\n')}`,
      ...(result.methodology ? ['Methodology\n' + result.methodology] : []),
      ...(result.limitations ? ['Limitations\n' + result.limitations] : []),
      ...(result.evidence_note ? [result.evidence_note] : []),
      ...result.citations.map((citation, i) => '[' + (i + 1) + '] ' + citation.source + '\n' + citation.text),
      ...dataInsightLines(result),
      ...figureLines(result),
      ...relatedPaperLines(result),
      ...(references ? ['References from the paper\n' + references] : []),
      `Confidence: ${Math.round(result.confidence_score * 100)}%`,
    ].join('\n\n')
    try {
      await navigator.clipboard.writeText(t)
      toast.success('Copied!')
    } catch {
      toast.error('Could not copy. Select the text to copy it manually.')
    }
  }

  const [section, setSection] = useState('Overview')
  const sections = ['Overview']
  if (result.key_points?.length || result.insights?.length) sections.push('Findings')
  if (result.data_insights || result.figures?.length) sections.push('Data & figures')
  if (result.citations?.length || result.references !== undefined || result.related) sections.push('Sources')

  const toolbar = (
    <div className={styles.toolbar}>
      <div className={styles.meta}>
        {model && <span>{model}</span>}
        {ms != null && <span>{(ms / 1000).toFixed(1)}s</span>}
      </div>
      <div className={styles.actions}>
        <button type="button" onClick={copy}>Copy</button>
        {(['txt', 'json'] as const).map(format => (
          <a key={format} href={`/api/queries/export?id=${encodeURIComponent(qId)}&format=${format}`}
            download aria-label={`Download ${format.toUpperCase()}`}>{format.toUpperCase()}</a>
        ))}
      </div>
    </div>
  )

  if (result.mode === 'custom') {
    return (
      <article className={styles.report}>
        <CustomAnswer result={result} />
        {toolbar}
      </article>
    )
  }

  const confidence = Math.round(result.confidence_score * 100)
  return (
    <article className={styles.report} aria-label="Research report">
      <header className={styles.header}>
        <div className={styles.eyebrow}>Research report</div>
        <h2>{result.topic}</h2>
        <div className={styles.metrics}>
          <span>AI confidence <strong>{confidence}%</strong></span>
          <span>{result.key_points?.length || 0} key points</span>
          <span>{result.citations?.length || 0} citations</span>
        </div>
      </header>
      {toolbar}
      {result.evidence_note && <p className={styles.warning}>{result.evidence_note}</p>}

      {sections.length > 1 && (
        <div className={styles.navigation} role="group" aria-label="Report sections">
          {sections.map(name => (
            <button type="button" key={name} aria-pressed={section === name} onClick={() => setSection(name)}>
              {name}
            </button>
          ))}
        </div>
      )}

      <div hidden={section !== 'Overview'}>
        <section className={styles.summary}>
          <h3>Summary</h3>
          <CitedText text={result.summary} result={result} />
        </section>
        <div className={styles.aims}>
          {aimSections(result).map(({ title, text }) => (
            <section key={title}><h3>{title}</h3><p>{text}</p></section>
          ))}
        </div>
        {result.methodology && <section><h3>Methodology</h3><CitedText text={result.methodology} result={result} /></section>}
        {result.limitations && <section><h3>Limitations</h3><CitedText text={result.limitations} result={result} /></section>}
      </div>

      <div hidden={section !== 'Findings'}>
        {!!result.key_points?.length && (
          <section>
            <h3>Key findings</h3>
            <ol className={styles.findings}>
              {result.key_points.map((text, i) => <li key={i}><CitedText text={text} result={result} /></li>)}
            </ol>
          </section>
        )}
        {!!result.insights?.length && (
          <section>
            <h3>Interpretations</h3>
            {result.insights.map((text, i) => (
              <div key={i} className={styles.interpretation}><CitedText text={text} result={result} /></div>
            ))}
          </section>
        )}
      </div>

      <div hidden={section !== 'Data & figures'}>
        <DataInsightsView result={result} />
        <FigureList result={result} />
      </div>

      <div hidden={section !== 'Sources'}>
        <ReportEvidence result={result} />
        <PaperReferences result={result} />
        <RelatedPapers result={result} />
      </div>
    </article>
  )
}

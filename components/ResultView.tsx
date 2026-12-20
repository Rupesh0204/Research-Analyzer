'use client'
import ReportEvidence, { CitedText } from '@/components/ReportEvidence'
import CustomAnswer from '@/components/CustomAnswer'
import DataInsightsView from '@/components/DataInsightsView'
import RelatedPapers from '@/components/RelatedPapers'
import FigureList from '@/components/FigureList'
import PaperReferences from '@/components/PaperReferences'
import PaperComparison from '@/components/PaperComparison'
import { comparisonRows } from '@/lib/paper-comparison'
import { reportText } from '@/lib/report-text'
import ExportButtons from '@/components/ExportButtons'
import FeedbackForm from '@/components/FeedbackForm'
import { aimSections } from '@/lib/aim-sections'
import { useState } from 'react'
import type { ResearchResult } from '@/types'
import toast from 'react-hot-toast'
import styles from './ResultView.module.css'

export default function ResultView({ result, qId, ms, model }: { result: ResearchResult; qId: string; ms?: number | null; model?: string | null }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(result.mode === 'custom' && !(result.papers?.length > 1) ? result.summary : reportText(result))
      toast.success('Copied!')
    } catch {
      toast.error('Could not copy. Select the text to copy it manually.')
    }
  }

  const [section, setSection] = useState('Overview')
  const sections = ['Overview']
  const comparison = comparisonRows(result)
  if (comparison.length) sections.push('Compare')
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
        <ExportButtons id={qId} />
      </div>
    </div>
  )

  const paperList = result.papers && result.papers.length > 1 && (
    <div className={styles.meta}>
      {result.papers.map((paper, i) => <span key={paper.id}>Paper {i + 1} · {paper.title}</span>)}
    </div>
  )

  if (result.mode === 'custom') {
    return (
      <article className={styles.report}>
        {paperList}
        <CustomAnswer result={result} />
        {result.evidence_note && <p className={styles.warning}>{result.evidence_note}</p>}
        {toolbar}
        <FeedbackForm key={qId} queryId={qId} />
      </article>
    )
  }

  const confidence = Math.round(result.confidence_score * 100)
  return (
    <article className={styles.report} aria-label="Research report">
      <header className={styles.header}>
        <div className={styles.eyebrow}>Research report</div>
        <h2>{result.topic}</h2>
        {paperList}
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

      {section === 'Compare' && comparison.length > 0 && <PaperComparison result={result} rows={comparison} />}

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
      <FeedbackForm key={qId} queryId={qId} />
    </article>
  )
}

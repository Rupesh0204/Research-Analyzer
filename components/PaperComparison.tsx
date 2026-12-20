import { comparisonRows, comparisonText, missingEvidence } from '@/lib/paper-comparison'
import type { ResearchResult } from '@/types'
import { CitedText } from './ReportEvidence'
import styles from './ResultView.module.css'
import toast from 'react-hot-toast'

export default function PaperComparison({ result, rows }: {
  result: ResearchResult
  rows: ReturnType<typeof comparisonRows>
}) {
  async function copyComparison() {
    try {
      await navigator.clipboard.writeText(comparisonText(result, rows))
      toast.success('Comparison copied with supporting quotes.')
    } catch {
      toast.error('Could not copy. Select the table text to copy it manually.')
    }
  }

  return (
    <section>
      <div className={styles.toolbar}>
        <h3>Compare papers</h3>
        <button type="button" onClick={copyComparison}>Copy comparison</button>
      </div>
      <p className={styles.meta}>Select a citation to check the quote. Missing details may appear elsewhere in the paper.</p>
      <div className={styles.comparison} role="region" tabIndex={0} aria-label="Scrollable paper comparison">
        <table aria-label="Paper comparison">
          <thead><tr>
            <th scope="col">Study details</th>
            {result.papers.map((paper, i) => (
              <th scope="col" key={paper.id}><span>Paper {i + 1}</span>{paper.title}</th>
            ))}
          </tr></thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                {row.cells.map((items, i) => (
                  <td key={result.papers[i].id}>
                    {!items.length && <span>{missingEvidence}</span>}
                    {items.map((item, j) => row.cited
                      ? <CitedText key={j} result={result} text={item} />
                      : <p key={j}>{item}</p>)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

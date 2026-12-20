import type { DataInsights } from '@/types'
import { isReferenceHeading } from './references'

// Require a measured quantity, sample size or statistical result. A bare
// number (e.g. a year, citation or page number) is not evidence on its own.
const quantity = /\b\d[\d,.]*\s*(?:%|(?:percent|participants?|patients?|subjects?|respondents?|researchers?|samples?|observations?|cases?|trials?|hours?|minutes?|seconds?|ms|kg|mg|mm|cm|km|mL|Hz)\b)|\b(?:n|p|r|mean|median|accuracy|precision|recall|F1)\s*(?:=|<|>|<=|>=|:|was|of)\s*[-+]?\d*\.?\d+/i
const value = /^([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(%|ms|s|kg|mg|mm|cm|km|mL|Hz)?$/
const labelColumn = /^(?:group|model|method|treatment|condition|cohort|dataset|category|sample|metric|year|arm|class|system|region)$/i
const metadata = /^(?:id|year|date|page|no|number|rank|index|reference|doi)\b/i

function cells(line: string, pipes: boolean) {
  if (pipes) return line.replace(/^\||\|$/g, '').split('|').map(cell => cell.trim())
  return line.split(/\s+/)
}

// Only compare values within one column. Keep the original rows available
// so readers can check the labels, units and direction of the comparison.
function readTable(lines: string[], start: number) {
  const header = lines[start]
  const pipes = header.includes('|')
  const labels = cells(header, pipes)
  if (labels.length < 2 || labels.length > 12 || labels.some(label => !label)) return
  const rows: string[][] = []
  let end = start + 1
  if (pipes && /^[|:\s-]+$/.test(lines[end] || '')) end++
  while (end < lines.length && lines[end] && lines[end].includes('|') === pipes) {
    const row = cells(lines[end], pipes)
    // PDF text often uses spaces for both column gaps and multi-word labels.
    if (!pipes && row.length > labels.length) {
      const label = row.splice(0, row.length - labels.length + 1)
      if (label.some(part => value.test(part))) break
      row.unshift(label.join(' '))
    }
    if (row.length !== labels.length || !row[0] || !row.slice(1).some(cell => value.test(cell))) break
    rows.push(row)
    end++
  }
  if (rows.length < 2) return
  const comparisons: string[] = []
  for (let col = 1; col < labels.length; col++) {
    const label = labels[col]
    if (!/[a-zA-Z]/.test(label) || metadata.test(label)) continue
    if (rows.every(row => /^(?:18|19|20)\d{2}$/.test(row[col]))) continue
    const numbers = rows.map(row => value.exec(row[col]))
    if (numbers.some(match => !match || match[2] !== numbers[0]?.[2])) continue
    const values = numbers.map(match => Number(match[1].replace(/,/g, '')))
    if (!values.every(Number.isFinite)) continue
    let low = 0
    let high = 0
    for (let i = 1; i < values.length; i++) {
      if (values[i] < values[low]) low = i
      if (values[i] > values[high]) high = i
    }
    if (values[low] === values[high]) continue
    comparisons.push(label + ' ranged from ' + rows[low][col] + ' (' + rows[low][0] +
      ') to ' + rows[high][col] + ' (' + rows[high][0] + ').')
  }
  return { end, comparisons, source: lines.slice(start, end).join('\n') }
}

export function extractDataInsights(text: string): DataInsights | undefined {
  const lines = text.split(/\r?\n/).map(line => line.trim())
  const findings = new Set<string>()
  const tables: DataInsights['tables'] = []
  let paragraph = ''

  function collectMeasurements() {
    for (const sentence of paragraph.split(/(?<=[.!?])\s+/)) {
      if (findings.size >= 5) break
      if (sentence.length > 600 || !quantity.test(sentence)) continue
      if (/https?:\/\/|doi:|^\[\d+\]|^(?:table|figure|page)\s+\d/i.test(sentence)) continue
      if (/[a-z]{3,}/i.test(sentence) || /\b[npr]\s*[=<>]/i.test(sentence)) findings.add(sentence)
    }
    paragraph = ''
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (isReferenceHeading(line) || (findings.size >= 5 && tables.length >= 3)) break
    const table = line && (line.includes('|') || labelColumn.test(line.split(/\s+/, 1)[0]))
      ? readTable(lines, i) : undefined
    if (table) {
      collectMeasurements()
      if (table.comparisons.length && tables.length < 3) {
        tables.push({ comparisons: table.comparisons, source: table.source })
      }
      i = table.end - 1
    } else if (!line || line.includes('|') || /^#|^(?:table|figure|page)\s+\d/i.test(line)) {
      collectMeasurements()
    } else if (findings.size < 5) {
      paragraph += (paragraph ? ' ' : '') + line
    }
  }
  collectMeasurements()
  if (findings.size || tables.length) return { measurements: Array.from(findings), tables }
}

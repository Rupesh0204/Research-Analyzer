import type { PaperFigure } from '@/types'
import { isReferenceHeading } from './references'

// Only recognize labels at the start of a line. Preserve numbering such as
// Fig. 2a, Figure 3.1 and Supplementary Figure S1.
const labelPattern = /^((?:supplementary\s+)?fig(?:ure)?\.?\s*([a-z]?\.?\d+(?:\.\d+)*(?:[a-z]|\([a-z]\))?))(?=$|[\s.:|\u2013\u2014-])/i
const separator = /^[.:|\u2013\u2014-]\s*/
const mention = /^(?:also\s+)?(?:shows?|illustrates?|depicts?|presents?|displays?|demonstrates?|provides?|summari[sz]es?|compares?|represents?|describes?|indicates?|reveals?|contains?|reports?|is|was|has|can|will|and|or|in|of|for|above|below)\b/i
const section = /^(?:(?:appendix|appendices|supplementary (?:figures|material|information)|figure (?:captions|legends))\b|(?:abstract|introduction|methods|results|discussion|conclusions?)[:.]?$)/i

function captionLine(line: string) {
  return line.trim().replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '').trim()
}

export function extractFigures(text: string): PaperFigure[] | undefined {
  const figures = new Map<string, PaperFigure>()
  const lines = text.split(/\r?\n/)
  let inReferences = false

  for (let i = 0; i < lines.length; i++) {
    const line = captionLine(lines[i])
    if (isReferenceHeading(line)) {
      inReferences = true
      continue
    }
    if (section.test(line)) inReferences = false
    if (inReferences) continue

    const match = labelPattern.exec(line)
    if (!match || /\.{3,}\s*\d+$/.test(line)) continue
    const [, label, number] = match
    const rest = line.slice(label.length).trim()
    let caption = rest.replace(separator, '')
    if (/^[-\u2013\u2014]\d+\b/.test(rest)) continue
    // Without a separator require a title-like opening to avoid prose.
    if (caption && !separator.test(rest) && !/^[A-Z0-9(]/.test(caption)) continue

    // Follow wrapped lines conservatively. Stop before another caption, a
    // section heading, a table, a page number or a new paragraph.
    for (let j = i + 1; j < lines.length && !/[.!?]$/.test(caption); j++) {
      const next = lines[j].trim()
      if (!next || /^(?:#|\||table\s+\d|page\s+\d|\d+$)/i.test(next)) break
      if (labelPattern.test(captionLine(next)) || isReferenceHeading(next) || section.test(next)) break
      if (caption && !/^[a-z(]/.test(next) && !/\b(?:of|by|and|for|in|with|to|on)$/i.test(caption)) break
      if (caption.length + next.length > 800) break
      caption = caption ? caption + ' ' + next : next
    }

    if (!caption || mention.test(caption) || !/[a-z]/i.test(caption)) continue
    const key = (/^supplementary/i.test(label) ? 'supp-' : '') + number.toLowerCase()
    if (!figures.has(key)) figures.set(key, { label, caption })
  }
  return figures.size ? Array.from(figures.values()) : undefined
}

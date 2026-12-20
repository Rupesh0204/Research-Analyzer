// Preserve the source's numbering, wrapped lines and author order. A heading
// must occupy its own line so prose and dotted contents entries do not match.
const heading = /^(?:references(?:\s+cited)?|bibliography|works cited|literature cited|reference list|cited literature)\s*[:.]?$/i
const endHeading = /^(?:appendix|appendices|supplementary (?:material|information|data)|supplemental material|acknowledg(?:e)?ments?|author (?:biographies|contributions)|about the authors|funding|conflicts? of interest|data availability|glossary|index)\b/i
const bodyHeading = /^(?:abstract|introduction|table of contents|contents|methods|results|discussion|conclusions?)[:.]?$/i
const citation = /^(?:\[\d+\]|\(\d+\)|\d+[.)]\s)|\b(?:18|19|20)\d{2}[a-z]?\b|\bdoi\s*:|10\.\d{4,9}\/|https?:\/\//i

function headingText(line: string) {
  return line.trim().replace(/^#{1,6}\s*/, '').replace(/^\*\*(.+)\*\*$/, '$1')
    .replace(/^(?:\d+(?:\.\d+)*|[ivxlcdm]+)[.)]?\s+/i, '')
}

export function isReferenceHeading(line: string): boolean {
  return heading.test(headingText(line))
}

export function extractReferences(text: string): string {
  let section: string[] | undefined
  let foundEntry = false
  for (const line of text.split(/\r?\n/)) {
    if (isReferenceHeading(line)) {
      // Discard a contents page match, but keep entries across repeated PDF headers.
      if (!foundEntry) section = []
      continue
    }
    if (!section) continue
    const title = headingText(line)
    if (/^#{1,6}\s/.test(line.trim()) || bodyHeading.test(title) ||
        (title.length < 100 && endHeading.test(title) && !citation.test(title))) {
      if (foundEntry) break
      section = undefined
      continue
    }
    if (citation.test(line.trim())) foundEntry = true
    section.push(line)
  }
  return foundEntry && section ? section.join('\n').trim() : ''
}

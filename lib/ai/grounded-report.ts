import type { Citation, ResearchResult } from '@/types'

function clean(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

// Match complete number tokens, including signs and percentages, so 5
// cannot be justified by 15, 5% or -5. Do not perform implied calculations.
const numberToken = /[+\u2212-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*%)?/g

function numbers(text: string): string[] {
  return (text.match(numberToken) || []).map(token => token.replace(/\u2212/g, '-').replace(/[,\s]/g, ''))
}

// A substring may start inside a number but also appear intact later.
export function quotePassage(passages: string[], text: string): number {
  if (!text) return -1
  return passages.findIndex(passage => {
    let start = passage.indexOf(text)
    if (start < 0) return false
    const tokens = Array.from(passage.matchAll(numberToken))
    const insideNumber = (position: number) => tokens.some(token =>
      token.index < position && position < token.index + token[0].length)
    while (start >= 0) {
      if (!insideNumber(start) && !insideNumber(start + text.length)) return true
      start = passage.indexOf(text, start + 1)
    }
    return false
  })
}

// Require a shared content word to reject an unrelated quote paired with a
// claim. This is a wording check, not a proof that the claim follows.
const common = new Set('the and for with from that this these those were are was has have had not study paper researchers authors results findings show shows reported'.split(' '))

function sharesTerm(text: string, quote: string): boolean {
  const terms = (value: string) => (value.toLowerCase().match(/[a-z]{3,}/g) || [])
    .filter(word => !common.has(word))
  const words = terms(text)
  if (!words.length) return true
  const source = new Set(terms(quote))
  return words.some(word => source.has(word))
}

// Reject obvious reversals even if the entities and numbers match.
// Mixed comparisons still need the reader to check which group is which.
const increase = /\b(?:increas\w*|ris[ei]\w*|rose|higher|greater|grew|gained)\b/i
const decrease = /\b(?:decreas\w*|reduc\w*|declin\w*|fell|lower|less|fewer|dropped)\b/i
const negative = /\b(?:no|not|never|neither|without|insignificant|nonsignificant)\b/i

function conflicts(text: string, quote: string): boolean {
  if (negative.test(text) !== negative.test(quote)) return true
  if (increase.test(text) && decrease.test(quote) && !increase.test(quote)) return true
  if (decrease.test(text) && increase.test(quote) && !decrease.test(quote)) return true
  return false
}

export function groundedReport(
  raw: Record<string, unknown>,
  chunks: string[],
  mode?: 'insights'
): ResearchResult {
  const passages = chunks.map(clean)
  const citations: Citation[] = []
  let omitted = false

  function verifiedQuote(value: unknown) {
    const text = clean(value)
    if (!text) return null
    const index = quotePassage(passages, text)
    return index < 0 ? null : { text, source: 'Passage ' + (index + 1) }
  }

  function claim(value: unknown): string | undefined {
    const item = value as { text?: unknown; quote?: unknown }
    const text = clean(item?.text)
    const quote = verifiedQuote(item?.quote)
    const supported = new Set(numbers(quote?.text || ''))
    if (!text || !quote || quote.text.length < 12 || !sharesTerm(text, quote.text) ||
        conflicts(text, quote.text) || /\[\d+\]/.test(text) ||
        numbers(text).some(number => !supported.has(number))) {
      omitted = true
      return
    }
    let index = citations.findIndex(c => c.text === quote.text)
    if (index < 0) index = citations.push(quote) - 1
    return text + ' [' + (index + 1) + ']'
  }

  function claims(items: unknown): string[] {
    if (!Array.isArray(items)) return []
    return Array.from(new Set(items.map(claim).filter((s): s is string => !!s)))
  }

  const summary = claims(raw.summary).join(' ')
  if (!summary) throw new Error('No supported summary was returned')
  const result: ResearchResult = {
    mode,
    topic: clean(raw.topic),
    summary,
    key_points: claims(raw.key_points),
    insights: claims(raw.insights),
    methodology: raw.methodology ? claim(raw.methodology) : undefined,
    limitations: raw.limitations ? claim(raw.limitations) : undefined,
    citations,
    confidence_score: typeof raw.confidence_score === 'number' && Number.isFinite(raw.confidence_score)
      ? Math.max(0, Math.min(1, raw.confidence_score)) : 0,
  }
  if (mode === 'insights') {
    result.purpose = verifiedQuote(raw.purpose)?.text || null
    const objectives = Array.isArray(raw.objectives) ? raw.objectives : []
    result.objectives = Array.from(new Set(objectives.map(item => verifiedQuote(item)?.text)
      .filter((text): text is string => !!text && text !== result.purpose)))
  }
  if (omitted) result.evidence_note = 'Some statements were omitted because their supporting text or numbers could not be matched.'
  return result
}

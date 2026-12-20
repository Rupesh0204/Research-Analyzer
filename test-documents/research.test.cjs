const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

// Run local TypeScript modules in this isolated test process without starting Next.
require.extensions['.ts'] = (module, file) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  })
  module._compile(outputText, file)
}
const { selectSections, sectionPassages } = require('../lib/ai/sections')
const { generateResearchReport } = require('../lib/ai/llm')
const { extractFigures } = require('../lib/ai/figures')
const { extractDataInsights } = require('../lib/ai/data-insights')
const { extractReferences } = require('../lib/ai/references')
const { groundedReport, quotePassage } = require('../lib/ai/grounded-report')

const survey = fs.readFileSync(path.join(__dirname, 'sample-research-paper.txt'), 'utf8')
// Fictional examples with known answers.
const transit = `Transit reliability
1. Methods
We timed buses on two routes for 12 hours.
2. Results
Delays fell by 15.5% during the trial.
Table 1. Trip duration
Group | Duration (minutes)
North | 30
South | 40
Figure 1. Delays by route.
References
[1] Transit handbook. 2020. Appendix on 99 participants.`
const interviews = `Library access
## Methods
We interviewed library visitors.
## Findings
Visitors preferred quiet rooms.
## Limitations
Only daytime visitors were interviewed.`

// Exercise the real prompt builder and response checks with a fixed provider reply.
async function ask(t, paper, question, quote, answer) {
  const labels = await selectSections(question, async () => { throw new Error('offline') })
  const passages = sectionPassages(paper, labels, question)
  assert.ok(passages.length)
  process.env.GEMINI_API_KEY = 'offline-placeholder'
  let prompt
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    prompt = JSON.parse(options.body).contents[0].parts[0].text
    const text = JSON.stringify({ topic: 'Test', summary: answer, supported: true,
      citations: [{ text: quote }], confidence_score: 0.9 })
    return Response.json({ candidates: [{ content: { parts: [{ text }] } }] })
  })
  const { result } = await generateResearchReport(question, passages, 'free', 'custom')
  assert.ok(prompt.includes(JSON.stringify(question)))
  assert.ok(prompt.includes(passages[0]))
  return result
}

for (const [paper, question, quote, answer] of [
  [survey, 'From the introduction, how many researchers were surveyed? Number only.', '1,200 researchers across 45 institutions', '1,200'],
  [transit, 'What duration is stated in Methods?', 'We timed buses on two routes for 12 hours.', '12 hours'],
  [transit, 'What change in delays do the results show?', 'Delays fell by 15.5% during the trial.', '15.5% decrease'],
  [interviews, 'Give one limitation in one sentence.', 'Only daytime visitors were interviewed.', 'Only daytime visitors were interviewed.'],
]) {
  test(question, async t => {
    const result = await ask(t, paper, question, quote, answer)
    assert.equal(result.summary, answer)
    assert.deepEqual(result.citations, [{ text: quote, source: 'Passage 1' }])
  })
}

test('Missing budget evidence leaves no verified answer', async t => {
  const result = await ask(t, interviews, 'What budget is reported in Methods?', 'The budget was $500.', '$500')
  assert.equal(result.confidence_score, 0)
  assert.deepEqual(result.citations, [])
  assert.doesNotMatch(result.summary, /500/)
})

test('A partial percentage cannot support a custom answer', async t => {
  const result = await ask(t, transit, 'What decrease is in Results?', '5.5% during the trial.', '5.5%')
  assert.deepEqual(result.citations, [])
})

test('Quote boundaries preserve punctuation, signs, groups and repeated values', () => {
  assert.equal(quotePassage(['15% fell, then 5% fell.'], '5% fell'), 0)
  assert.equal(quotePassage(['Total: 1,200.'], 'Total: 1,200'), 0)
  assert.equal(quotePassage(['Total: 1,200.'], 'Total: 1'), -1)
  assert.equal(quotePassage(['Change: -5 %'], '5 %'), -1)
  assert.equal(quotePassage(['Change: -5 %'], '-5'), -1)
})

test('Insights omit reversed findings and truncated decimals', () => {
  const quote = 'Delays fell by 15.5% during the trial.'
  const report = groundedReport({
    topic: 'Delays', summary: [{ text: quote, quote }],
    key_points: [
      { text: 'Delays rose by 15.5%', quote },
      { text: 'Delays fell by 15', quote: 'Delays fell by 15' },
    ],
  }, [transit], 'insights')
  assert.equal(report.summary, quote + ' [1]')
  assert.deepEqual(report.key_points, [])
  assert.ok(report.evidence_note)
})

test('Table comparisons preserve group names and skip mixed units', () => {
  const data = extractDataInsights(transit)
  assert.deepEqual(data.tables[0].comparisons, ['Duration (minutes) ranged from 30 (North) to 40 (South).'])
  const mixed = transit.replace('| 30', '| 30s').replace('| 40', '| 40ms')
  assert.deepEqual(extractDataInsights(mixed).tables, [])
})

test('Measurements and captions exclude the bibliography', () => {
  const data = extractDataInsights(transit)
  assert.match(data.measurements.join(' '), /15\.5%/)
  assert.doesNotMatch(data.measurements.join(' '), /99 participants/)
  assert.match(extractReferences(transit), /Transit handbook/)
  assert.equal(extractFigures(transit)[0].caption, 'Delays by route.')
  assert.equal(extractDataInsights(interviews), undefined)
  assert.equal(extractFigures(interviews), undefined)
})

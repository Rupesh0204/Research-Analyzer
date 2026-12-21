const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const { createHmac } = require('node:crypto')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

// Each test supplies its own session and database. No network or credentials needed.
function load(file, deps = {}) {
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
      esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
  const result = {}
  new Function('exports', 'require', source)(result, name => deps[name] || require(name))
  return result
}
const checkout = load('lib/monthly-checkout.ts')

test('Failed embedding requests keep private provider response text out of logs and errors', async t => {
  const logs = []
  const previous = process.env.GEMINI_API_KEY
  process.env.GEMINI_API_KEY = 'offline'
  t.after(() => {
    if (previous === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = previous
  })
  t.mock.method(console, 'error', (...messages) => logs.push(...messages))
  t.mock.method(globalThis, 'fetch', async () => new Response('private paper contents', { status: 400 }))
  const { generateEmbedding } = load('lib/ai/embeddings.ts')
  await assert.rejects(generateEmbedding('private paper contents'), { message: 'Gemini embedding error (400)' })
  assert.deepEqual(logs, ['Gemini embedding error (400)'])
})

const comparison = load('lib/paper-comparison.ts')
function comparisonFixture(count) {
  const { combineReports } = load('lib/ai/chat-context.ts')
  const papers = Array.from({ length: count }, (_, i) => ({ id: String(i), title: 'Study ' + i }))
  const result = combineReports('Transit', papers.map((paper, i) => ({
    summary: paper.title + ' results [1]',
    purpose: 'Study travel times [23]',
    methodology: i === 1 ? 'Timed buses [1]' : undefined,
    limitations: i === 0 ? 'One route [1]' : undefined,
    insights: [], key_points: ['Travel duration [1]'],
    citations: [{ source: 'Passage 1', text: 'Original quote ' + i }],
    confidence_score: 0.8,
  })))
  return { ...result, papers }
}

test('Comparison preserves citation offsets and missing fields across three saved papers', () => {
  const result = comparisonFixture(3)
  const rows = comparison.comparisonRows(result)
  assert.deepEqual(rows.find(r => r.label === 'Methods').cells, [[], ['Timed buses [2]'], []])
  assert.deepEqual(rows.find(r => r.label === 'Limitations').cells, [['One route [1]'], [], []])
  const text = comparison.comparisonText(result, rows)
  assert.match(text, /Paper 3 — Travel duration \[3\]/)
  assert.match(text, /\[3\] Paper 3 — Passage 1\nOriginal quote 2/)
  assert.ok(text.includes(comparison.missingEvidence))
})

test('Comparison leaves custom, single-paper and unlabelled reports alone', () => {
  const result = comparisonFixture(2)
  for (const item of [comparisonFixture(1), { ...result, papers: undefined },
    { ...result, mode: 'custom' }, { ...result, summary: 'Unlabelled' }]) {
    assert.deepEqual(comparison.comparisonRows(item), [])
  }
})

test('Two-paper comparison renders accessible headers and keeps original bibliography numbers plain', () => {
  const css = { './ResultView.module.css': {} }
  const view = load('components/PaperComparison.tsx', {
    ...css, '@/lib/paper-comparison': comparison,
    './ReportEvidence': load('components/ReportEvidence.tsx', css),
  }).default
  const result = comparisonFixture(2)
  const html = renderToStaticMarkup(React.createElement(view, { result, rows: comparison.comparisonRows(result) }))
  assert.match(html, /scope="row">Methods/)
  assert.match(html, /scope="col"><span>Paper 2<\/span>Study 1/)
  assert.match(html, /aria-label="Citation 2"/)
  assert.match(html, /Study travel times \[23\]/)
  assert.match(html, /Copy comparison/)
})

test('Workspace restricts papers before charging and streams one saved answer for one credit', async t => {
  const ids = [1, 2].map(n => '11111111-1111-1111-1111-11111111111' + n)
  const chat = '22222222-2222-2222-2222-222222222222'
  const profile = { credits: 7, total_queries: 0, plan: 'free' }
  const files = ids.map(id => ({ id, title: id, status: 'ready' })).reverse()
  const saves = []
  const db = {
    auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) },
    from(table) {
      const filters = {}
      let update
      return {
        select() { return this },
        eq(k, v) { filters[k] = v; return this },
        in(k, values) { assert.deepEqual(values, ids); return this },
        order() { return this },
        limit() {
          assert.deepEqual(filters, { user_id: 'me', chat_id: chat, status: 'completed' })
          return { data: [] }
        },
        then(resolve) {
          assert.equal(table, 'documents')
          assert.deepEqual(filters, { user_id: 'me', chat_id: chat })
          resolve({ data: files })
        },
        insert() { return this },
        update(row) { update = row; return this },
        maybeSingle() {
          if (update) Object.assign(profile, update)
          return { data: { ...profile } }
        },
        single() {
          if (update) saves.push(update)
          return { data: { id: 'one-answer' } }
        },
      }
    },
  }
  const { POST } = load('app/api/queries/generate/route.ts', {
    '@/lib/operations': load('lib/operations.ts'),
    '@/lib/supabase/server': { createServerSupabase: () => db, createAdminSupabase: () => db },
    '@/lib/workspace': { ...load('lib/workspace.ts'), workspaceEnabled: () => true },
    '@/lib/monthly-events': { checkDueAccess: async () => true },
    '@/lib/ai/document-processor': {}, '@/lib/ai/related-papers': {}, '@/lib/ai/figures': {},
    '@/lib/ai/data-insights': {}, '@/lib/ai/references': {},
    '@/lib/ai/chat-context': load('lib/ai/chat-context.ts'),
    '@/lib/ai/rag-pipeline': { runRAGPipeline: async (query, owner, primary, plan, mode, rest) => {
      assert.deepEqual([primary, ...rest], ids)
      return { result: { summary: 'Combined' }, chunksUsed: 2, model: 'offline' }
    } },
  })
  const payload = { mode: 'custom', query: 'Why?', chat_id: chat, document_id: ids[0], document_ids: ids }
  const send = (body, headers = {}) => POST(new Request('https://test.invalid/', { method: 'POST', body, headers }))
  assert.equal((await send(JSON.stringify(payload))).status, 403)
  profile.plan = 'premium'
  assert.equal((await send(JSON.stringify({ ...payload, document_ids: [ids[0], ids[0]] }))).status, 400)
  const missing = files.pop()
  assert.equal((await send(JSON.stringify(payload))).status, 404)
  files.push(missing)
  missing.status = 'processing'
  assert.equal((await send(JSON.stringify(payload))).status, 422)
  missing.status = 'ready'
  assert.equal(profile.credits, 7)
  t.mock.method(globalThis, 'fetch', async (_, options) => send(options.body, options.headers))
  const { askPapers } = load('components/workspace/client.ts')
  const progress = []
  const response = await askPapers(payload, message => progress.push(message))
  assert.equal(progress.length, 2)
  assert.equal(response.credits_remaining, 6)
  assert.equal(profile.total_queries, 1)
  assert.equal(saves.length, 1)
  assert.equal(saves[0].credits_used, 1)
  assert.deepEqual(response.result.papers.map(p => p.id), ids)
})

test('Combined retrieval embeds once and searches each paper independently', async () => {
  let embeddings = 0
  const { runRAGPipeline } = load('lib/ai/rag-pipeline.ts', {
    '@/lib/supabase/server': { createAdminSupabase: () => ({
      rpc: async (_, params) => {
        assert.equal(params.match_user_id, 'me')
        return { data: [{ content: params.match_document_id }] }
      },
    }) },
    './embeddings': { generateEmbedding: async () => { embeddings++; return [1] } },
    './sections': { selectSections: async () => [] }, './chunker': {},
    './llm': { generateResearchReport: async (_, chunks, plan, mode, context) => {
      assert.deepEqual(chunks, ['a', 'b', 'c'])
      assert.deepEqual(context.paperSizes, [1, 1, 1])
      return { result: {}, model: 'offline' }
    } },
  })
  const answer = await runRAGPipeline('Compare', 'me', 'a', 'premium', 'custom', ['b', 'c'])
  assert.equal(embeddings, 1)
  assert.equal(answer.chunksUsed, 3)
})

test('Workspace filters, pins, chat names and plan slots work together', () => {
  const { visibleChats, remainingSlots, newChatTitle } = load('components/workspace/client.ts')
  const chats = [
    { title: 'New chat', project_id: null, updated_at: '2026-01-01', pinned: false },
    { title: 'Wind', project_id: 'energy', updated_at: '2026-02-01', pinned: false },
    { title: 'Solar', project_id: 'energy', updated_at: '2026-01-01', pinned: true },
  ]
  assert.equal(newChatTitle(chats), 'New chat 2')
  assert.deepEqual(visibleChats(chats, 'energy', '').map(c => c.title), ['Solar', 'Wind'])
  assert.equal(visibleChats(chats, 'none', '')[0].title, 'New chat')
  assert.equal(visibleChats(chats, '', '  SOl ')[0].title, 'Solar')
  const papers = [{ status: 'ready' }, { status: 'processing' }, { status: 'error' }]
  assert.equal(remainingSlots(papers, 1), 0)
  assert.equal(remainingSlots(papers, 3), 1)
})

test('Workspace loads all pages of chats and removes repeated IDs', async t => {
  const { loadList } = load('components/workspace/client.ts')
  t.mock.method(globalThis, 'fetch', async url => {
    const offset = new URL('https://app.test' + url).searchParams.get('offset')
    const ids = offset === '0' ? [1, 2] : [2, 3]
    return Response.json({ chats: ids.map(id => ({ id })), hasMore: offset === '0' })
  })
  assert.deepEqual((await loadList('chats')).map(c => c.id), [1, 2, 3])
})

test('Upload helper keeps legacy requests unchanged and binds workspace uploads to their chat', async t => {
  const bodies = []
  const supabase = {
    auth: { getSession: async () => ({ data: { session: { user: { id: uid } } } }) },
    storage: { from: () => ({ upload: async () => ({ error: null }) }) },
  }
  const { uploadPaper } = load('lib/upload-paper.ts', { '@/lib/supabase/client': { supabase } })
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/documents/upload')
    bodies.push(JSON.parse(options.body))
    return Response.json({ document: { id: 'doc' } })
  })
  await uploadPaper({ name: 'legacy.pdf' }, () => {})
  await uploadPaper({ name: 'new.pdf' }, () => {}, queryId)
  assert.deepEqual(Object.keys(bodies[0]).sort(), ['filename', 'storagePath'])
  assert.equal(bodies[1].chat_id, queryId)
  assert.ok(bodies[1].storagePath.startsWith(uid + '/'))
})

test('Private preview checks the account, paper and chat before creating a temporary link', async () => {
  const { deps, state, db } = setup()
  const filters = {}
  db.from = () => ({
    select() { return this }, eq(k, v) { filters[k] = v; return this },
    maybeSingle() { return { data: state.paper } },
  })
  db.storage = { from: () => ({ createSignedUrl(path, seconds) {
    assert.equal(path, uid + '/sample.pdf')
    assert.equal(seconds, 300)
    return { data: { signedUrl: 'https://example.test/preview' } }
  } }) }
  const { GET } = load('app/api/documents/preview/route.ts', {
    ...deps, '@/lib/workspace': { ...load('lib/workspace.ts'), workspaceEnabled: () => true },
  })
  const request = { nextUrl: new URL('https://app.test/api/documents/preview?id=' + queryId + '&chat_id=' + uid) }
  state.paper = { storage_path: 'other/sample.pdf', file_type: 'pdf' }
  assert.equal((await GET(request)).status, 404)
  state.paper.storage_path = uid + '/sample.pdf'
  const res = await GET(request)
  assert.deepEqual(filters, { id: queryId, chat_id: uid, user_id: uid })
  assert.equal(res.status, 200)
  assert.match(res.headers.get('cache-control'), /no-store/)
})

test('Premium queue keeps indexing after a failed paper and refreshes the final list', async t => {
  let zone, finish
  const uploaded = []
  const result = new Promise(resolve => { finish = resolve })
  const Papers = load('components/workspace/Papers.tsx', {
    '@/types': load('types/index.ts'), './Workspace.module.css': {}, './client': load('components/workspace/client.ts'),
    'react-dropzone': { useDropzone(options) { zone = options; return { getRootProps: () => ({}), getInputProps: () => ({}) } } },
    '@/lib/upload-paper': { uploadPaper: async (file, step, chat) => {
      assert.equal(chat, queryId)
      uploaded.push(file.name)
      if (file.name === 'bad.pdf') throw new Error('Failed paper')
      return { document: { id: 'second' } }
    } },
  }).default
  t.mock.method(globalThis, 'fetch', async () => Response.json({ documents: [{ id: 'second' }] }))
  const props = { chatId: queryId, plan: 'premium', papers: [{ id: 'first', status: 'ready' }],
    disabled: false, setBusy() {}, changed(papers, id) { finish({ papers, id }) } }
  renderToStaticMarkup(React.createElement(Papers, props))
  assert.equal(zone.maxFiles, 2)
  assert.equal(zone.maxSize, 20 * 1048576)
  zone.onDrop([{ name: 'bad.pdf' }, { name: 'good.pdf' }], [])
  assert.deepEqual(await result, { papers: [{ id: 'second' }], id: 'second' })
  assert.deepEqual(uploaded, ['bad.pdf', 'good.pdf'])
  renderToStaticMarkup(React.createElement(Papers, { ...props, plan: 'free' }))
  assert.equal(zone.disabled, true)
  assert.equal(zone.maxSize, 5 * 1048576)
})

test('Workspace is opt-in and never accepts a client-supplied owner', async t => {
  const previous = process.env.WORKSPACE_ENABLED
  t.after(() => {
    if (previous === undefined) delete process.env.WORKSPACE_ENABLED
    else process.env.WORKSPACE_ENABLED = previous
  })
  const helpers = load('lib/workspace.ts')
  const { state, deps } = setup()
  const route = load('app/api/workspace/[resource]/route.ts', { ...deps, '@/lib/workspace': helpers })
  const ctx = { params: { resource: 'chats' } }
  const request = { method: 'POST', nextUrl: new URL('https://app.test/api/workspace/chats'),
    json: async () => ({ user_id: 'ignored', title: '  Review  ', pinned: true }) }
  process.env.WORKSPACE_ENABLED = 'false'
  assert.equal((await route.POST(request, ctx)).status, 404)
  process.env.WORKSPACE_ENABLED = 'true'
  state.user = null
  assert.equal((await route.POST(request, ctx)).status, 401)
  state.user = { id: uid }
  let saved
  deps['@/lib/supabase/server'].createAdminSupabase = () => ({
    from(table) {
      assert.equal(table, 'chats')
      return {
        insert(row) { saved = row; return this },
        select() { return this },
        maybeSingle() { return { data: { id: queryId, title: saved.title } } },
      }
    },
  })
  assert.equal((await route.POST(request, ctx)).status, 201)
  assert.deepEqual(saved, { title: 'Review', user_id: uid, pinned: true })
  assert.equal(helpers.workspaceFields('chats', { project_id: 'invalid' }, false), null)
  assert.equal(helpers.workspaceFields('projects', { title: '  ' }, true), null)
  assert.deepEqual(helpers.workspaceFields('chats', { project_id: null }, false), { project_id: null })
  assert.equal((await route.POST(request, { params: { resource: 'messages' } })).status, 405)
})

test('Find searches literal text, paper names and saved report sections by answer type', () => {
  const { searchMatches } = load('components/workspace/search.ts')
  const rows = [
    { id: '1', mode: 'insights', topic: 'Transit', papers: [{ title: 'Bus.pdf' }],
      summary: 'Delays fell', key_points: ['15% lower'], methodology: 'Survey', limitations: 'Only daytime' },
    { id: '2', mode: 'custom', query: 'Why delays?', summary: 'x'.repeat(250) + 'Rain [1]' },
  ]
  for (const term of ['bus.PDF', ' 15% ', 'survey', 'DAYTIME', 'transit']) {
    assert.deepEqual(searchMatches(rows, term, '').map(row => row.id), ['1'])
  }
  assert.equal(searchMatches(rows, 'delays', 'custom')[0].id, '2')
  assert.equal(searchMatches(rows, 'why', 'insights').length, 0)
  assert.match(searchMatches(rows, '[1]', '')[0].snippet, /^….*Rain/)
  assert.equal(searchMatches(rows, '', '').length, 2)
})

test('Find includes older pages, deduplicates overlapping IDs and stops when closed', async t => {
  const { loadSearchEntries } = load('components/workspace/search.ts')
  const offsets = []
  t.mock.method(globalThis, 'fetch', async url => {
    const offset = new URL(url, 'https://app.test').searchParams.get('offset')
    offsets.push(offset)
    return Response.json({ entries: offset === '0' ? [{ id: 'a' }] : [{ id: 'a' }, { id: 'b' }], hasMore: offset === '0' })
  })
  const controller = new AbortController()
  let latest
  await loadSearchEntries(queryId, controller.signal, rows => { latest = rows })
  assert.deepEqual(latest.map(row => row.id), ['a', 'b'])
  await loadSearchEntries(queryId, controller.signal, () => controller.abort())
  assert.deepEqual(offsets, ['0', '50', '0'])
})

test('Find and opening one result both restrict reads to the current owner and chat', async () => {
  const { deps, db } = setup()
  const filters = []
  db.from = table => {
    assert.equal(table, 'research_queries')
    const fields = {}
    filters.push(fields)
    return {
      select() { return this },
      eq(key, value) { fields[key] = value; return this },
      order() { return this },
      range(start, end) {
        assert.deepEqual([start, end], [0, 1])
        return { data: [{ id: queryId, query: 'Why?' }, { id: 'older' }] }
      },
    }
  }
  const { GET } = load('app/api/workspace/[resource]/route.ts', { ...deps,
    '@/lib/workspace': { ...load('lib/workspace.ts'), workspaceEnabled: () => true } })
  const chat = '99999999-9999-4999-8999-999999999999'
  const get = params => GET({ method: 'GET',
    nextUrl: new URL('https://app.test/api/workspace/messages?limit=1&chat_id=' + chat + '&' + params) },
    { params: { resource: 'messages' } })
  assert.equal((await get('id=bad')).status, 400)
  const page = await (await get('view=search')).json()
  assert.equal(page.entries.length, 1)
  assert.equal(page.hasMore, true)
  const detail = await (await get('id=' + queryId)).json()
  assert.equal(detail.messages[1].query_id, queryId)
  assert.deepEqual(filters, [
    { user_id: uid, chat_id: chat, status: 'completed' },
    { user_id: uid, chat_id: chat, id: queryId },
  ])
})

test('Chat timeline keeps the original result and query ID, including failed questions', () => {
  const { chatMessages } = load('lib/workspace.ts')
  const result = { summary: 'Survey', citations: [{ text: '45 institutions' }] }
  const turns = [
    { id: '1', query: 'How many?', result, status: 'completed' },
    { id: '2', query: 'Why?', result: null, status: 'error', error_message: 'Try again' },
  ]
  const messages = chatMessages(turns)
  assert.deepEqual(messages.map(m => m.role), ['user', 'assistant', 'user', 'assistant'])
  assert.equal(messages[1].result, result)
  assert.equal(messages[0].text, 'How many?')
  assert.equal(messages[1].query_id, '1')
  assert.equal(messages[3].error_message, 'Try again')
})

test('Legacy document listing needs no chat column and an explicit chat never falls back to all files', async () => {
  const { deps, db, state } = setup()
  const helpers = load('lib/workspace.ts')
  let enabled = false
  const filters = []
  db.from = () => ({
    select(fields) { assert(!fields.includes('chat_id')); return this },
    eq(k, v) { filters.push([k,v]); return this },
    order() { return { data: [] } },
  })
  const { GET } = load('app/api/documents/list/route.ts', { ...deps,
    '@/lib/workspace': { ...helpers, workspaceEnabled: () => enabled } })
  const request = { nextUrl: new URL('https://app.test/api/documents/list') }
  assert.equal((await GET(request)).status, 200)
  assert.deepEqual(filters, [['user_id', state.user.id]])
  request.nextUrl.searchParams.set('chat_id', queryId)
  assert.equal((await GET(request)).status, 400)
  enabled = true
  assert.equal((await GET(request)).status, 200)
  assert.deepEqual(filters.slice(-2), [['user_id', uid], ['chat_id', queryId]])
})

test('Confirmation email returns to login without setting a session, including across browsers', async () => {
  const { NextRequest } = require('next/server')
  const template = fs.readFileSync('supabase/emails/confirm-signup.html', 'utf8')
  const links = [...template.matchAll(/href="([^"]+)"/g)].map(match => match[1]
    .replace('{{ .SiteURL }}', 'https://app.test').replace('{{ .TokenHash }}', 'example').replace('&amp;', '&'))
  assert.equal(links.length, 2)
  assert.equal(links[0], links[1])
  const success = { data: { user: { email_confirmed_at: '2026-01-01' } }, error: null }
  const { GET } = load('app/auth/confirm/route.ts', {
    '@supabase/ssr': { createServerClient: (_, __, opts) => ({ auth: {
      verifyOtp({ token_hash, type }) {
        assert.equal(type, 'email')
        assert.deepEqual(opts.cookies.getAll(), [])
        if (token_hash === 'offline') throw new Error('offline')
        return token_hash === 'example' ? success : { error: { status: 403 } }
      },
      exchangeCodeForSession: () => success,
    } }) },
  })
  for (const [url, status] of [
    [links[0], 'success'], ['https://app.test/auth/confirm?code=sample', 'success'],
    [links[0].replace('example', 'expired'), 'invalid'], ['https://app.test/auth/confirm', 'invalid'],
    [links[0].replace('example', 'offline'), 'unavailable'],
  ]) {
    const response = await GET(new NextRequest(url))
    assert.equal(response.status, 303)
    assert.equal(response.headers.get('location'), 'https://app.test/login?confirmation=' + status)
    assert.equal(response.headers.get('set-cookie'), null)
    assert.match(response.headers.get('cache-control'), /no-store/)
  }
})

test('Inbox and login show signup instructions and recovery messages', () => {
  const { InboxCard, ConfirmationNotice } = load('components/SignupConfirmation.tsx', {
    '@/lib/supabase/client': { supabase: {} }, './SignupConfirmation.module.css': {},
  })
  const render = (component, props) => renderToStaticMarkup(React.createElement(component, props))
  const html = render(InboxCard, { email: 'sample@example.test' })
  assert.match(html, /sample@example.test/)
  assert.match(html, /Resend email in 60s/)
  assert.match(html, /href="\/login"/)
  assert.match(render(ConfirmationNotice, { status: 'success' }), /Email confirmed/)
  assert.match(render(ConfirmationNotice, { status: 'invalid' }), /expired/)
  assert.equal(render(ConfirmationNotice, {}), '')
})
const uid = '11111111-1111-1111-1111-111111111111'
const queryId = '22222222-2222-2222-2222-222222222222'
const now = Math.floor(Date.now() / 1000)

function setup() {
  const saved = { subscription_id: 'sub_test', plan_id: 'plan_test', total_cycles: 12, currency: 'INR', amount_paise: 900 }
  const sub = { id: 'sub_test', status: 'active', current_end: now + 5000, plan_id: 'plan_test', total_count: 12 }
  const invoice = { subscription_id: 'sub_test', payment_id: 'pay_test', status: 'paid', amount_paid: 900,
    currency: 'INR', billing_start: now - 2000, billing_end: sub.current_end }
  const state = { user: { id: uid }, sub, saved, invoices: [invoice], calls: [], filters: {}, writes: [] }
  const db = {
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from(table) {
      const filters = {}
      state.filters[table] = filters
      return {
        select() { return this },
        eq(k, v) { filters[k] = v; return this },
        is(k, v) { return this.eq(k, v) },
        maybeSingle() {
          if (table === 'monthly_events') return { data: state.duplicate }
          if (table === 'monthly_subscriptions') return { data: saved }
          if (table === 'research_queries') return { data: state.report }
          return { data: null }
        },
        insert(row) { state.writes.push(row); return {} },
        upsert(row) { return this.insert(row) },
        update(row) { state.writes.push(row); return this },
      }
    },
    rpc(name, args) { state.calls.push({ name, args }); return { error: state.failed } },
  }
  const provider = async (path, body) => {
    if (path.endsWith('/cancel')) { state.cancel = body; return sub }
    if (path.startsWith('subscriptions/')) return sub
    if (path.startsWith('invoices?')) return { items: state.invoices }
    if (path === 'payments/pay_test') return { id: 'pay_test', status: 'captured', amount: 900, currency: 'INR', amount_refunded: 0 }
    throw new Error('Unexpected request')
  }
  const events = load('lib/monthly-events.ts', { './monthly-checkout': { ...checkout, razorpay: provider } })
  const deps = {
    '@/lib/supabase/server': { createServerSupabase: () => db, createAdminSupabase: () => db },
    '@/lib/monthly-events': events,
    '@/lib/monthly-checkout': { monthlyEnabled: () => true },
    '@/lib/one-time-payment': load('lib/one-time-payment.ts'),
  }
  return { state, db, events, deps }
}

test('History requests only list fields, keeps paper names and detects another page', async () => {
  const { historyPage } = load('lib/history.ts', { './query-document': load('lib/query-document.ts') })
  const { createClient } = require('@supabase/supabase-js')
  const db = createClient('https://offline.invalid', 'offline', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async url => {
      const params = new URL(url).searchParams
      assert.equal(params.get('user_id'), 'eq.' + uid)
      assert.equal(params.get('offset'), '25')
      assert.equal(params.get('limit'), '3')
      assert.equal(params.get('order'), 'created_at.desc,id.desc')
      assert.ok(!params.get('select').split(',').includes('result'))
      assert.match(params.get('select'), /result->papers/)
      return Response.json([
        { id: queryId, mode: 'insights', status: 'completed', topic: 'Solar', confidence_score: 0,
          papers: [{ title: 'Solar' }, { title: 'Wind' }], documents: [{ title: 'Solar' }] },
        { id: 'failed', status: 'error', documents: null },
        { id: 'next' },
      ])
    } },
  })
  const page = await historyPage(db, uid, 25, 2)
  assert.equal(page.hasMore, true)
  assert.equal(page.queries.length, 2)
  assert.equal(page.queries[0].documents.title, 'Solar')
  assert.equal(page.queries[0].result.papers[1].title, 'Wind')
  assert.equal(page.queries[0].result.confidence_score, 0)
  assert.equal(page.queries[1].result, null)
})

test('Saved answers are private, authenticated, scoped to their owner and fetched individually', async () => {
  const { state, deps } = setup()
  const { GET } = load('app/api/queries/history/route.ts', {
    ...deps, '@/lib/query-document': load('lib/query-document.ts'), '@/lib/history': {},
    '@/lib/workspace': load('lib/workspace.ts'), '@/lib/operations': load('lib/operations.ts'),
  })
  const get = id => GET({ url: 'https://offline.invalid/api/queries/history?id=' + id })
  assert.equal((await get('invalid')).status, 400)
  assert.equal((await get(queryId)).status, 404)
  state.report = { result: { summary: 'Original', citations: [{ text: 'Source' }] } }
  const response = await get(queryId)
  assert.deepEqual(state.filters.research_queries, { id: queryId, user_id: uid })
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await response.json(), state.report)
  state.user = null
  assert.equal((await get(queryId)).status, 401)
})

test('Monitoring records only the operation, duration and status and groups errors separately', t => {
  const { trackOperation } = load('lib/operations.ts')
  const events = []
  for (const level of ['info', 'warn', 'error']) {
    t.mock.method(console, level, line => events.push([level, JSON.parse(line)]))
  }
  for (const status of [200, 404, 503]) trackOperation('history.open')(status)
  assert.deepEqual(events.map(([level]) => level), ['info', 'warn', 'error'])
  for (const [, event] of events) {
    assert.deepEqual(Object.keys(event).sort(), ['duration_ms', 'event', 'operation', 'status'])
    assert.equal(event.operation, 'history.open')
    assert.ok(event.duration_ms >= 0)
  }
})

test('Dashboard uses an exact count and shows per-chat limits even with many uploaded papers', async () => {
  const { state, db, deps } = setup()
  db.from = table => ({
    select(fields, options) {
      if (table === 'documents') assert.deepEqual(options, { head: true, count: 'exact' })
      return this
    },
    eq(name, value) {
      if (name === 'user_id') assert.equal(value, state.user.id)
      return name === 'status' ? { count: 17 } : this
    },
    order() { return this },
    limit() { return { data: [
      { id: 'a', status: 'completed', mode: 'custom', confidence_score: 1 },
      { id: 'b', status: 'completed', mode: 'insights', confidence_score: 0.7 },
    ] } },
  })
  deps['@/lib/supabase/server'].getOrCreateProfile = async () => ({
    full_name: 'Local', plan: 'premium', credits: 60, total_queries: 2,
  })
  const view = load('app/dashboard/page.tsx', {
    ...deps, '@/components/DashLayout': ({ children }) => children, 'next/link': 'a',
    '@/lib/workspace': { workspaceEnabled: () => true }, '@/lib/operations': load('lib/operations.ts'),
  }).default
  const html = renderToStaticMarkup(await view())
  assert.match(html, />17</)
  assert.match(html, />70%</)
  assert.match(html, /Up to 3 files per chat/)
  assert.match(html, /href="\/workspace"/)
  assert.doesNotMatch(html, /-14 slots/)
})

test('Home and loading screens describe available features without exposing payment test data', () => {
  for (const enabled of [true, false]) {
    const home = load('app/page.tsx', { 'next/link': 'a', '@/lib/workspace': { workspaceEnabled: () => enabled } }).default
    const html = renderToStaticMarkup(React.createElement(home))
    assert.equal(html.includes('Compare studies'), enabled)
    assert.doesNotMatch(html, /Test card|CVV|OTP/)
  }
  const skeleton = load('components/PageSkeleton.tsx').default
  assert.match(renderToStaticMarkup(React.createElement(skeleton)), /aria-label="Loading page"/)
  const error = load('app/error.tsx').default
  const html = renderToStaticMarkup(React.createElement(error, { error: { message: 'Private details', digest: 'ABC' } }))
  assert.match(html, /Reference ABC/)
  assert.doesNotMatch(html, /Private details/)
})

function webhook(secret, type = 'subscription.charged') {
  const body = JSON.stringify({ event: type, created_at: now, payload: { subscription: { entity: { id: 'sub_test' } } } })
  return new Request('https://test.invalid/api/webhook', { method: 'POST', body, headers: {
    'x-razorpay-event-id': 'evt_1', 'x-razorpay-signature': createHmac('sha256', secret).update(body).digest('hex'),
  } })
}

test('Webhook checks its own secret, credits a verified invoice and skips duplicates', async () => {
  process.env.RAZORPAY_WEBHOOK_SECRET = 'offline-webhook'
  process.env.RAZORPAY_KEY_SECRET = 'offline-checkout'
  const { state, deps } = setup()
  const { POST } = load('app/api/webhook/route.ts', deps)
  assert.equal((await POST(webhook('offline-checkout'))).status, 400)
  assert.equal(state.calls.length, 0)
  assert.equal((await POST(webhook('offline-webhook'))).status, 200)
  assert.equal(state.calls[0].name, 'sync_monthly_subscription')
  assert.equal(state.calls[0].args.p_charge.payment_id, 'pay_test')
  state.duplicate = { event_id: 'evt_1' }
  assert.equal((await POST(webhook('offline-webhook'))).status, 200)
  assert.equal(state.calls.length, 1)
  state.duplicate = null
  state.failed = true
  assert.equal((await POST(webhook('offline-webhook'))).status, 500)
})

test('Unconfirmed renewals retry and unpaid statuses grant no credits', async () => {
  const { events, state, db } = setup()
  state.invoices = []
  await assert.rejects(events.syncSubscription(db, state.saved), /Awaiting invoice/)
  for (const status of ['pending', 'halted', 'cancelled', 'completed', 'expired']) {
    state.sub.status = status
    await events.syncSubscription(db, state.saved)
    const { args } = state.calls.at(-1)
    assert.equal(args.p_status, status)
    assert.equal(args.p_charge, null)
  }
})

test('Daily reconciliation requires the configured scheduler and visits due records', async () => {
  const { deps, db, state } = setup()
  process.env.CRON_SECRET = 'offline-scheduler'
  let cursor
  db.from = () => ({
    update() { return this }, like() { return this }, is() { return this }, lt() { return {} },
    select() { return this }, or() { return this }, order() { return this },
    gt(_, value) { cursor = value; return this },
    limit() { return { data: cursor ? [] : [state.saved] } },
  })
  const { GET } = load('app/api/billing/reconcile/route.ts', deps)
  assert.equal((await GET({ headers: new Headers() })).status, 401)
  const response = await GET({ headers: new Headers({ authorization: 'Bearer offline-scheduler' }) })
  assert.deepEqual(await response.json(), { checked: 1, failed: 0 })
  assert.equal(state.calls[0].args.p_event, null)
})

test('Expired access is checked before a paid operation', async () => {
  const { db, state } = setup()
  const { checkDueAccess } = load('lib/monthly-events.ts', { './monthly-checkout': {
    ...checkout, monthlyEnabled: () => true, razorpay: async path => path.includes('invoices') ? { items: [] } : state.sub,
  } })
  db.from = () => ({
    select() { return this }, eq() { return this }, is() { return this }, not() { return this },
    lte() { return this }, maybeSingle() { return { data: state.saved } },
  })
  assert.equal(await checkDueAccess(db, uid), false)
  state.sub.status = 'cancelled'
  assert.equal(await checkDueAccess(db, uid), true)
  assert.equal(state.calls[0].args.p_charge, null)
})

test('Cancellation uses the signed-in owner and preserves the current paid cycle', async () => {
  const { state, deps } = setup()
  const { POST } = load('app/api/payment/cancel/route.ts', deps)
  assert.equal((await POST()).status, 200)
  assert.deepEqual(state.cancel, { cancel_at_cycle_end: true })
  assert.equal(state.filters.monthly_subscriptions.user_id, uid)
  assert.equal(state.writes[0].cancel_at_cycle_end, true)
  state.user = null
  assert.equal((await POST()).status, 401)
})

test('Feedback requires an owned completed report or a nonempty suggestion', async () => {
  const { state, deps } = setup()
  const { POST } = load('app/api/feedback/route.ts', deps)
  const send = body => POST({ json: async () => body })
  const vote = { queryId, rating: 1, comment: 'Useful', user_id: 'ignored' }
  assert.equal((await send(vote)).status, 404)
  assert.equal(state.filters.research_queries.user_id, uid)
  assert.equal(state.filters.research_queries.status, 'completed')
  state.report = { id: queryId }
  assert.equal((await send(vote)).status, 200)
  assert.equal(state.writes[0].user_id, uid)
  assert.equal((await send({ ...vote, rating: 0 })).status, 400)
  assert.equal((await send({ ...vote, comment: 'a'.repeat(1001) })).status, 400)
  const suggestion = { queryId: null, rating: null, comment: ' ' }
  assert.equal((await send(suggestion)).status, 400)
  assert.equal((await send({ ...suggestion, comment: 'Add filters' })).status, 200)
  state.user = null
  assert.equal((await send(vote)).status, 401)
})

test('Report and suggestion forms render separately and private review requires the configured admin', async () => {
  const form = load('components/FeedbackForm.tsx').default
  assert.match(renderToStaticMarkup(React.createElement(form, { queryId })), /Was this helpful/)
  assert.match(renderToStaticMarkup(React.createElement(form)), /Send suggestion/)
  const { deps } = setup()
  process.env.FEEDBACK_ADMIN_USER_ID = 'someone-else'
  const page = load('app/admin/feedback/page.tsx', { ...deps, '@/components/DashLayout': () => null,
    'next/navigation': { notFound() { throw new Error('Not found') } } }).default
  await assert.rejects(page({ searchParams: {} }), /Not found/)
})

test('One-time orders wait for the SQL migration and require the saved payment details', async t => {
  const { db, deps } = setup()
  process.env.RAZORPAY_MONTHLY_ENABLED = 'false'
  process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_local'
  process.env.RAZORPAY_KEY_SECRET = 'offline'
  process.env.NEXT_PUBLIC_PREMIUM_PRICE_PAISE = '100'
  const network = t.mock.method(globalThis, 'fetch', async () => { throw new Error('No provider call expected') })
  const order = { user_id: uid, status: 'created', amount: 100, currency: 'INR' }
  db.from = table => ({
    select() { return this }, eq() { return this },
    single() { return { data: { plan: 'free' } } },
    maybeSingle() { assert.equal(table, 'transactions'); return { data: order } },
  })
  db.rpc = async name => {
    assert.equal(name, 'one_time_checkout_ready')
    return { error: 'migration missing' }
  }
  const create = load('app/api/payment/create-order/route.ts', deps)
  assert.equal((await create.POST()).status, 503)
  assert.equal(network.mock.callCount(), 0)
  const { confirmOrder } = deps['@/lib/one-time-payment']
  const payment = { id: 'pay_demo', order_id: 'order_demo', amount: 100, currency: 'INR', status: 'captured', amount_refunded: 0 }
  assert.equal(await confirmOrder(db, payment, 'different'), false)
  assert.equal(await confirmOrder(db, { ...payment, amount: 200 }, uid), false)
  db.rpc = async (name, args) => {
    assert.equal(name, 'confirm_one_time_order')
    assert.equal(args.p_user, uid)
    return { data: true }
  }
  assert.equal(await confirmOrder(db, payment, uid), true)
})

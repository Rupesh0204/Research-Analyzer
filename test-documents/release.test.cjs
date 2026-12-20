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

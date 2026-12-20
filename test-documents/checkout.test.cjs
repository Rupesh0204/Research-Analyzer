const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createHmac } = require('node:crypto')
const fs = require('node:fs')
const ts = require('typescript')

require.extensions['.ts'] = (module, file) => {
  module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, file)
}
const { monthlyOffer, startCheckout, verifyCheckout } = require('../lib/monthly-checkout')

function fixture(t) {
  Object.assign(process.env, {
    RAZORPAY_MONTHLY_ENABLED: 'true', RAZORPAY_MONTHLY_PLAN_ID: 'plan_demo',
    RAZORPAY_MONTHLY_CYCLES: '12', NEXT_PUBLIC_RAZORPAY_KEY_ID: 'rzp_test_demo',
    RAZORPAY_KEY_SECRET: 'offline',
  })
  const now = Math.floor(Date.now() / 1000)
  const plan = { id: 'plan_demo', period: 'monthly', interval: 1, item: { amount: 10000, currency: 'INR' } }
  const subscription = { id: 'sub_demo', plan_id: plan.id, status: 'created', total_count: 12 }
  const invoice = { payment_id: 'pay_demo', subscription_id: subscription.id, status: 'paid',
    amount_paid: 10000, currency: 'INR', billing_start: now - 60, billing_end: now + 2591940 }
  const payment = { id: invoice.payment_id, status: 'captured', amount: 10000, amount_refunded: 0, currency: 'INR' }
  const response = { razorpay_payment_id: payment.id, razorpay_subscription_id: subscription.id,
    razorpay_signature: createHmac('sha256', 'offline').update('pay_demo|sub_demo').digest('hex') }
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = url.split('/v1/')[1]
    requests.push(path)
    if (options.method === 'POST') {
      const body = JSON.parse(options.body)
      assert.equal(body.plan_id, plan.id)
      assert.equal(body.total_count, 12)
    }
    return Response.json({
      'plans/plan_demo': plan, subscriptions: subscription, 'subscriptions/sub_demo': subscription,
      'payments/pay_demo': payment, 'invoices?subscription_id=sub_demo': { items: [invoice] },
    }[path])
  })
  let row
  const charges = []
  const db = {
    from(table) {
      const filters = {}
      let patch
      return {
        select() { return this },
        eq(k, v) { filters[k] = v; return this },
        is(k, v) { return this.eq(k, v) },
        insert(data) { row = { ...data, currency: 'INR', closed_at: null }; return {} },
        update(data) { patch = data; return this },
        maybeSingle() { return this.single() },
        single() {
          if (table === 'profiles') return { data: { plan: 'free' } }
          if (!row || Object.keys(filters).some(k => row[k] !== filters[k])) return { data: null }
          if (patch) Object.assign(row, patch)
          return { data: row }
        },
      }
    },
    rpc(name, args) {
      assert.equal(name, 'apply_monthly_charge')
      charges.push(args)
      return { data: 'applied' }
    },
  }
  return { db, invoice, response, payment, plan, requests, charges }
}

test('Monthly checkout refuses live keys, non-monthly plans and stale prices', async t => {
  const { db, plan, requests } = fixture(t)
  const offer = await monthlyOffer()
  plan.item.amount++
  await assert.rejects(startCheckout(db, 'user', offer), /changed/)
  plan.period = 'weekly'
  await assert.rejects(monthlyOffer(), /monthly INR/)
  process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_live_disabled'
  await assert.rejects(monthlyOffer(), /Test Mode/)
  assert.equal(requests.includes('subscriptions'), false)
})

test('Repeated checkout reuses the same subscription and confirms its paid period', async t => {
  const { db, requests, response, invoice, charges } = fixture(t)
  const offer = await monthlyOffer()
  const first = await startCheckout(db, 'user', offer)
  assert.deepEqual(first, { subscription_id: 'sub_demo', key_id: 'rzp_test_demo' })
  assert.deepEqual(await startCheckout(db, 'user', offer), first)
  assert.equal(requests.filter(p => p === 'subscriptions').length, 1)
  assert.deepEqual(await verifyCheckout(db, 'user', response), { pending: false })
  assert.equal(charges.length, 1)
  assert.equal(charges[0].p_period_end, new Date(invoice.billing_end * 1000).toISOString())
  assert.equal(charges[0].p_user_id, 'user')
})

test('Only the matching signed checkout and paid invoice can grant credits', async t => {
  const { db, invoice, response, charges, payment } = fixture(t)
  await startCheckout(db, 'user', await monthlyOffer())
  await assert.rejects(verifyCheckout(db, 'other', response), /account/)
  await assert.rejects(verifyCheckout(db, 'user', { ...response, razorpay_signature: '0'.repeat(64) }), /failed/)
  payment.status = 'authorized'
  assert.deepEqual(await verifyCheckout(db, 'user', response), { pending: true })
  payment.status = 'captured'
  invoice.status = 'issued'
  assert.deepEqual(await verifyCheckout(db, 'user', response), { pending: true })
  invoice.status = 'paid'
  invoice.amount_paid = 100
  assert.deepEqual(await verifyCheckout(db, 'user', response), { pending: true })
  assert.equal(charges.length, 0)
})

import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import type { createAdminSupabase } from '@/lib/supabase/server'

type Admin = ReturnType<typeof createAdminSupabase>
export type Offer = { amount: number; cycles: number; planId: string }
export const monthlyEnabled = () => process.env.RAZORPAY_MONTHLY_ENABLED === 'true'

export class CheckoutError extends Error {}

function credentials() {
  const key = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID
  const secret = process.env.RAZORPAY_KEY_SECRET
  // Keep live mandates disabled until lifecycle webhooks and cancellation are ready.
  if (!monthlyEnabled() || !key?.startsWith('rzp_test_') || !secret) {
    throw new CheckoutError('Monthly checkout requires Razorpay Test Mode.')
  }
  return { key, secret }
}

async function razorpay(path: string, body?: object) {
  const { key, secret } = credentials()
  const response = await fetch('https://api.razorpay.com/v1/' + path, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) throw new Error('Razorpay request failed')
  return response.json()
}

export async function monthlyOffer(): Promise<Offer> {
  const planId = process.env.RAZORPAY_MONTHLY_PLAN_ID
  const cycles = Number(process.env.RAZORPAY_MONTHLY_CYCLES)
  if (!planId || !/^plan_\w+$/.test(planId) || !Number.isSafeInteger(cycles) || cycles < 2) {
    throw new CheckoutError('Monthly plan configuration is incomplete.')
  }
  const plan = await razorpay('plans/' + planId)
  if (plan.id !== planId || plan.period !== 'monthly' || plan.interval !== 1 ||
      plan.item?.currency !== 'INR' || !Number.isSafeInteger(plan.item.amount) || plan.item.amount <= 0) {
    throw new CheckoutError('Expected a monthly INR plan.')
  }
  return { planId, cycles, amount: plan.item.amount }
}

export async function startCheckout(db: Admin, userId: string, shown: Offer) {
  const offer = await monthlyOffer()
  if (shown?.planId !== offer.planId || shown.cycles !== offer.cycles || shown.amount !== offer.amount) {
    throw new CheckoutError('Plan details changed. Refresh before subscribing.')
  }
  const { data: profile, error } = await db.from('profiles').select('plan').eq('id', userId).single()
  if (error || profile?.plan !== 'free') throw new CheckoutError('Cannot start another subscription.')

  const table = () => db.from('monthly_subscriptions')
  const { data: open, error: lookupError } = await table().select('*')
    .eq('user_id', userId).is('closed_at', null).maybeSingle()
  if (lookupError) throw lookupError
  const { key } = credentials()
  if (open) {
    if (open.subscription_id.startsWith('creating_')) {
      if (Date.now() - Date.parse(open.created_at) < 120000) {
        throw new CheckoutError('Checkout is being prepared. Please try again shortly.')
      }
    } else {
      const existing = await razorpay('subscriptions/' + encodeURIComponent(open.subscription_id))
      if (existing.id !== open.subscription_id) throw new Error('Unexpected subscription')
      if (existing.status === 'created' && existing.plan_id === offer.planId &&
          existing.total_count === offer.cycles && open.amount_paise === offer.amount &&
          open.plan_id === offer.planId && open.total_cycles === offer.cycles && !open.first_paid_at) {
        return { key_id: key, subscription_id: existing.id }
      }
      if (open.first_paid_at || !['expired', 'cancelled'].includes(existing.status)) {
        throw new CheckoutError('An existing subscription needs confirmation. Do not pay again.')
      }
    }
    const { error: closeError } = await table().update({ closed_at: new Date().toISOString(), status: 'expired' })
      .eq('subscription_id', open.subscription_id).is('first_paid_at', null)
    if (closeError) throw closeError
  }

  // Reserve the unique open slot before asking Razorpay to create a mandate.
  const reservation = 'creating_' + randomUUID()
  const { error: reserveError } = await table().insert({
    user_id: userId, subscription_id: reservation, plan_id: offer.planId,
    amount_paise: offer.amount, total_cycles: offer.cycles,
  })
  if (reserveError) throw new CheckoutError('Could not reserve checkout. Refresh and try again.')
  const sub = await razorpay('subscriptions', {
    plan_id: offer.planId, total_count: offer.cycles, quantity: 1, customer_notify: false,
    expire_by: Math.floor(Date.now() / 1000) + 86400,
  })
  if (!/^sub_\w+$/.test(sub.id) || sub.status !== 'created' || sub.plan_id !== offer.planId ||
      sub.total_count !== offer.cycles) throw new Error('Unexpected subscription')
  const { error: saveError } = await table().update({ subscription_id: sub.id })
    .eq('subscription_id', reservation).is('closed_at', null).select('subscription_id').single()
  if (saveError) throw saveError
  return { key_id: key, subscription_id: sub.id }
}

export async function verifyCheckout(db: Admin, userId: string, response: Record<string, string>) {
  const { razorpay_payment_id: paymentId, razorpay_subscription_id: id, razorpay_signature: signature } = response
  if (typeof paymentId !== 'string' || typeof id !== 'string' || typeof signature !== 'string' ||
      !/^pay_\w+$/.test(paymentId) || !/^sub_\w+$/.test(id) || !/^[a-f0-9]{64}$/i.test(signature)) {
    throw new CheckoutError('Invalid checkout response.')
  }
  const { data: saved, error } = await db.from('monthly_subscriptions').select('*')
    .eq('user_id', userId).eq('subscription_id', id).is('closed_at', null).single()
  if (error || !saved) throw new CheckoutError('Subscription unavailable for this account.')
  const expected = createHmac('sha256', credentials().secret)
    .update(paymentId + '|' + saved.subscription_id).digest()
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) {
    throw new CheckoutError('Subscription confirmation failed.')
  }

  // Approval alone may be a small authorisation payment. Require a paid invoice.
  const [sub, payment, invoices] = await Promise.all([
    razorpay('subscriptions/' + id), razorpay('payments/' + paymentId),
    razorpay('invoices?subscription_id=' + id),
  ])
  const invoice = invoices.items?.find((item: { payment_id: string }) => item.payment_id === paymentId)
  if (sub.id !== id || sub.plan_id !== saved.plan_id || sub.total_count !== saved.total_cycles ||
      payment.id !== paymentId || payment.status !== 'captured' || payment.amount !== saved.amount_paise ||
      payment.currency !== saved.currency || payment.amount_refunded !== 0 ||
      invoice?.subscription_id !== id || invoice.status !== 'paid' || invoice.amount_paid !== saved.amount_paise ||
      invoice.currency !== saved.currency || !Number.isSafeInteger(invoice.billing_start) ||
      !Number.isSafeInteger(invoice.billing_end) || invoice.billing_start > Date.now() / 1000 ||
      invoice.billing_end <= Date.now() / 1000) {
    return { pending: true }
  }
  const { data, error: chargeError } = await db.rpc('apply_monthly_charge', {
    p_subscription_id: id, p_user_id: userId, p_plan_id: saved.plan_id, p_payment_id: paymentId,
    p_amount_paise: payment.amount, p_currency: payment.currency,
    p_period_start: new Date(invoice.billing_start * 1000).toISOString(),
    p_period_end: new Date(invoice.billing_end * 1000).toISOString(),
  })
  if (chargeError || !['applied', 'already_applied'].includes(data)) throw new Error('Charge not confirmed')
  return { pending: false }
}

import type { createAdminSupabase } from '@/lib/supabase/server'
import { currentInvoice, matchesSubscription, monthlyEnabled, paidInvoice, razorpay, type Invoice, type Subscription } from './monthly-checkout'

type Admin = ReturnType<typeof createAdminSupabase>
interface BillingEvent { id: string; type: string; at: string }

// Recheck a just-ended paid period before spending credits or using paid file limits.
export async function checkDueAccess(db: Admin, userId: string) {
  if (!monthlyEnabled()) return true
  try {
    const { data, error } = await db.from('monthly_subscriptions').select('*')
      .eq('user_id', userId).is('closed_at', null).not('free_credits', 'is', null)
      .lte('paid_until', new Date().toISOString()).maybeSingle()
    if (error) return false
    if (data) await syncSubscription(db, data)
    return true
  } catch { return false }
}

// Provider state, not delivery order, decides which period is currently paid.
export async function syncSubscription(db: Admin, saved: Subscription, event: BillingEvent | null = null) {
  const id = saved.subscription_id
  if (!/^sub_\w+$/.test(id)) throw new Error('Invalid subscription')
  const checked = new Date().toISOString()
  const [sub, invoices] = await Promise.all([
    razorpay('subscriptions/' + id),
    razorpay('invoices?subscription_id=' + id + '&count=100'),
  ])
  if (!matchesSubscription(saved, sub) || !Array.isArray(invoices.items)) {
    throw new Error('Subscription state unavailable')
  }
  const invoice: Invoice | undefined = invoices.items.find(currentInvoice)
  let charge = null
  if (invoice) {
    if (!/^pay_\w+$/.test(invoice.payment_id)) throw new Error('Missing payment')
    const payment = await razorpay('payments/' + invoice.payment_id)
    if (!paidInvoice(saved, invoice, payment)) throw new Error('Payment not confirmed')
    charge = {
      payment_id: payment.id, amount: payment.amount, currency: payment.currency,
      starts: new Date(invoice.billing_start * 1000).toISOString(),
      ends: new Date(invoice.billing_end * 1000).toISOString(),
    }
  } else if ((event?.type === 'subscription.charged' && Date.now() - Date.parse(event.at) < 86400000) ||
             (sub.status === 'active' && sub.current_end > Date.now() / 1000)) {
    // A charge notification may precede its invoice. Retry instead of removing access.
    throw new Error('Awaiting invoice')
  }
  const { error } = await db.rpc('sync_monthly_subscription', {
    p_subscription_id: id, p_status: sub.status, p_checked_at: checked, p_event: event, p_charge: charge,
  })
  if (error) throw error
}

export async function cancelAutopay(db: Admin, userId: string) {
  const { data: saved, error } = await db.from('monthly_subscriptions').select('*')
    .eq('user_id', userId).is('closed_at', null).maybeSingle()
  if (error) throw error
  if (!saved || saved.cancel_at_cycle_end || ['cancelled', 'expired', 'completed'].includes(saved.status)) return
  const id = saved.subscription_id
  if (!/^sub_\w+$/.test(id)) throw new Error('Checkout is being prepared')
  const sub = await razorpay('subscriptions/' + id)
  if (!matchesSubscription(saved, sub)) throw new Error('Subscription changed')
  const finished = ['cancelled', 'expired', 'completed'].includes(sub.status)
  if (!finished) {
    const result = await razorpay('subscriptions/' + id + '/cancel', {
      cancel_at_cycle_end: sub.status === 'active' && sub.current_end > Date.now() / 1000,
    })
    if (result.id !== id) throw new Error('Cancellation not confirmed')
  }
  const updated = await db.from('monthly_subscriptions').update({ cancel_at_cycle_end: true })
    .eq('user_id', userId).eq('subscription_id', id)
  if (updated.error) throw updated.error
  // Never shorten an already-paid period or issue a refund here.
  await syncSubscription(db, saved)
}

export async function handleSubscriptionEvent(db: Admin, id: string, event: BillingEvent) {
  const prior = await db.from('monthly_events').select('event_id').eq('event_id', event.id).maybeSingle()
  if (prior.error) throw prior.error
  if (prior.data) return
  const { data, error } = await db.from('monthly_subscriptions').select('*')
    .eq('subscription_id', id).is('closed_at', null).maybeSingle()
  if (error) throw error
  if (data) await syncSubscription(db, data, event)
}

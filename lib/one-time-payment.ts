import type { createAdminSupabase } from '@/lib/supabase/server'

interface Payment {
  id: string
  order_id: string
  amount: number
  currency: string
  status: string
  amount_refunded: number
}

// Both the signed webhook and checkout confirmation can arrive first.
export async function confirmOrder(db: ReturnType<typeof createAdminSupabase>, payment: Payment, owner?: string) {
  if (!payment.order_id || !payment.id || payment.status !== 'captured' || payment.amount_refunded !== 0) return false
  const { data: order, error } = await db.from('transactions').select('user_id, status, amount, currency, razorpay_payment_id')
    .eq('razorpay_order_id', payment.order_id).maybeSingle()
  if (error) throw error
  if (!order || (owner && owner !== order.user_id) || payment.amount !== order.amount ||
      payment.currency !== order.currency) return false
  if (order.status === 'paid') return order.razorpay_payment_id === payment.id
  if (order.status !== 'created') return false
  const { data, error: updateError } = await db.rpc('confirm_one_time_order', {
    p_order: payment.order_id, p_payment: payment.id, p_user: order.user_id,
    p_amount: payment.amount, p_currency: payment.currency,
  })
  if (updateError) throw updateError
  return data === true
}

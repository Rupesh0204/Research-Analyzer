// POST /api/payment/verify
import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/supabase/server'
import { createAdminSupabase } from '@/lib/supabase/server'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { confirmOrder } from '@/lib/one-time-payment'

export async function POST(request: NextRequest) {
  if (process.env.RAZORPAY_MONTHLY_ENABLED === 'true') {
    return NextResponse.json({ error: 'One-time checkout is disabled.' }, { status: 409 })
  }
  try {
    const supabase = createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body

    if (typeof razorpay_order_id !== 'string' || !/^order_\w+$/.test(razorpay_order_id) ||
        typeof razorpay_payment_id !== 'string' || !/^pay_\w+$/.test(razorpay_payment_id) ||
        typeof razorpay_signature !== 'string' || !/^[a-f0-9]{64}$/i.test(razorpay_signature)) {
      return NextResponse.json({ error: 'Missing payment details' }, { status: 400 })
    }

    // Verify Razorpay signature (HMAC-SHA256)
    const secret = process.env.RAZORPAY_KEY_SECRET!
    const body_str = `${razorpay_order_id}|${razorpay_payment_id}`
    const expectedSignature = createHmac('sha256', secret)
      .update(body_str)
      .digest()

    if (!timingSafeEqual(expectedSignature, Buffer.from(razorpay_signature, 'hex'))) {
      return NextResponse.json({ error: 'Invalid payment signature' }, { status: 400 })
    }

    const adminSupabase = createAdminSupabase()

    const auth = Buffer.from(process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID + ':' + secret).toString('base64')
    const response = await fetch('https://api.razorpay.com/v1/payments/' + razorpay_payment_id, {
      headers: { Authorization: 'Basic ' + auth }, cache: 'no-store', signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error()
    const payment = await response.json()
    if (payment.order_id !== razorpay_order_id || payment.id !== razorpay_payment_id) throw new Error()
    if (payment.status === 'authorized') return NextResponse.json({ pending: true }, { status: 202 })
    if (!await confirmOrder(adminSupabase, payment, user.id)) throw new Error()

    return NextResponse.json({
      success: true,
      message: 'Payment verified! Your account has been upgraded to Premium.',
      plan: 'premium',
    })
  } catch {
    return NextResponse.json({
      error: 'Payment verification failed. Please check again.',
    }, { status: 500 })
  }
}

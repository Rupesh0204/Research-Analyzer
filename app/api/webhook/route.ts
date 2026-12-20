// POST /api/webhook — Razorpay webhook handler
import { NextRequest, NextResponse } from 'next/server'
import { createAdminSupabase } from '@/lib/supabase/server'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { monthlyEnabled } from '@/lib/monthly-checkout'
import { handleSubscriptionEvent } from '@/lib/monthly-events'
import { confirmOrder } from '@/lib/one-time-payment'

export async function POST(request: NextRequest) {
  try {
    const body = await request.text()
    const signature = request.headers.get('x-razorpay-signature')

    if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
    }

    // Verify Razorpay webhook signature
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET
    if (!secret || secret === process.env.RAZORPAY_KEY_SECRET) {
      return NextResponse.json({ error: 'Configure a separate webhook secret' }, { status: 503 })
    }
    const expectedSignature = createHmac('sha256', secret)
      .update(body)
      .digest()

    if (!timingSafeEqual(Buffer.from(signature, 'hex'), expectedSignature)) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
    }

    let event
    try { event = JSON.parse(body) } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
    }
    if (typeof event?.event !== 'string') {
      return NextResponse.json({ error: 'Invalid event' }, { status: 400 })
    }
    const supabase = createAdminSupabase()

    if (event?.event?.startsWith('subscription.')) {
      if (!monthlyEnabled()) return NextResponse.json({ received: true, ignored: true })
      const id = event.payload?.subscription?.entity?.id
      const eventId = request.headers.get('x-razorpay-event-id')
      if (!eventId || typeof id !== 'string' || !/^sub_\w+$/.test(id) || !Number.isSafeInteger(event.created_at)) {
        return NextResponse.json({ error: 'Incomplete subscription event' }, { status: 400 })
      }
      await handleSubscriptionEvent(supabase, id, {
        id: eventId, type: event.event, at: new Date(event.created_at * 1000).toISOString(),
      })
      return NextResponse.json({ received: true })
    }

    if (event.event === 'payment.captured') {
      await confirmOrder(supabase, event.payload.payment.entity)
    }

    return NextResponse.json({ received: true })
  } catch {
    return NextResponse.json({ error: 'Webhook failed' }, { status: 500 })
  }
}

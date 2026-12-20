import { NextResponse } from 'next/server'
import { createAdminSupabase } from '@/lib/supabase/server'
import { monthlyEnabled } from '@/lib/monthly-checkout'
import { syncSubscription } from '@/lib/monthly-events'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Daily backstop for missed webhooks and subscriptions whose paid period ended.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!monthlyEnabled()) return NextResponse.json({ skipped: true })
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const db = createAdminSupabase()
  // Never leave an interrupted creation blocking another checkout or account deletion.
  const stale = await db.from('monthly_subscriptions').update({ status: 'expired', closed_at: new Date().toISOString() })
    .like('subscription_id', 'creating_%').is('closed_at', null).is('first_paid_at', null)
    .lt('created_at', new Date(Date.now() - 120000).toISOString())
  if (stale.error) return NextResponse.json({ error: 'Could not expire checkout reservations' }, { status: 503 })
  let cursor = ''
  let checked = 0
  let failed = 0
  const now = new Date().toISOString()
  while (true) {
    const { data, error } = await db.from('monthly_subscriptions').select('*')
      .is('closed_at', null).like('subscription_id', 'sub%')
      .or('paid_until.is.null,paid_until.lte.' + now)
      .gt('subscription_id', cursor).order('subscription_id').limit(4)
    if (error) return NextResponse.json({ error: 'Could not read subscriptions' }, { status: 503 })
    if (!data.length) break
    await Promise.all(data.map(async sub => {
      try {
        await syncSubscription(db, sub)
        checked++
      } catch { failed++ }
    }))
    cursor = data[data.length - 1].subscription_id
  }
  return NextResponse.json({ checked, failed }, { status: failed ? 503 : 200 })
}

import { NextResponse } from 'next/server'
import { createAdminSupabase, createServerSupabase } from '@/lib/supabase/server'
import { CheckoutError, monthlyEnabled, startCheckout, verifyCheckout } from '@/lib/monthly-checkout'

export async function POST(request: Request) {
  if (!monthlyEnabled()) return NextResponse.json({ error: 'Monthly billing is disabled.' }, { status: 404 })
  const { data: { user }, error } = await createServerSupabase().auth.getUser()
  if (!user || error) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 })
  const body = await request.json().catch(() => null)
  try {
    if (body?.action === 'start') {
      return NextResponse.json(await startCheckout(createAdminSupabase(), user.id, body.offer))
    }
    if (body?.action === 'verify' && body.response) {
      const result = await verifyCheckout(createAdminSupabase(), user.id, body.response)
      return NextResponse.json(result, { status: result.pending ? 202 : 200 })
    }
    return NextResponse.json({ error: 'Invalid checkout request.' }, { status: 400 })
  } catch (error) {
    if (error instanceof CheckoutError) return NextResponse.json({ error: error.message }, { status: 409 })
    return NextResponse.json({ error: 'Could not confirm checkout. Please try again shortly.' }, { status: 503 })
  }
}

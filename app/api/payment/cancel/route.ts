import { NextResponse } from 'next/server'
import { createAdminSupabase, createServerSupabase } from '@/lib/supabase/server'
import { cancelAutopay } from '@/lib/monthly-events'
import { monthlyEnabled } from '@/lib/monthly-checkout'

export async function POST() {
  if (!monthlyEnabled()) return NextResponse.json({ error: 'Monthly billing is disabled.' }, { status: 404 })
  const { data: { user }, error } = await createServerSupabase().auth.getUser()
  if (error || !user) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 })
  try {
    await cancelAutopay(createAdminSupabase(), user.id)
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: 'Unable to confirm cancellation. Refresh and check your plan.' }, { status: 503 })
  }
}

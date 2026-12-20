import DashLayout from '@/components/DashLayout'
import { createAdminSupabase, createServerSupabase, getOrCreateProfile } from '@/lib/supabase/server'
import { monthlyEnabled } from '@/lib/monthly-checkout'
import { redirect } from 'next/navigation'
import SettingsView from '@/components/SettingsView'

export const metadata = { title: 'Settings' }

async function billingFor(userId: string) {
  if (!monthlyEnabled()) return null
  const admin = createAdminSupabase()
  const [sub, charges] = await Promise.all([
    admin.from('monthly_subscriptions').select('status, paid_until, cancel_at_cycle_end, amount_paise')
      .eq('user_id', userId).is('closed_at', null).maybeSingle(),
    admin.from('monthly_charges')
      .select('payment_id, amount_paise, recorded_at, monthly_subscriptions!inner(user_id)')
      .eq('monthly_subscriptions.user_id', userId).order('recorded_at', { ascending: false }).limit(10),
  ])
  return {
    subscription: sub.data, unavailable: Boolean(sub.error || charges.error),
    history: (charges.data || []).map(row => ({
      id: row.payment_id, amount: row.amount_paise, status: 'paid', plan_upgraded_to: 'monthly',
      credits_added: 50, created_at: row.recorded_at,
    })),
  }
}

export default async function Page() {
  const supabase = createServerSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const [billing, profile, { data: transactions }] = await Promise.all([
    billingFor(user.id),
    getOrCreateProfile(supabase, user),
    supabase.from('transactions').select('id, amount, status, plan_upgraded_to, credits_added, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(10),
  ])
  if (!profile) redirect('/login')
  return (
    <DashLayout profile={profile}>
      <SettingsView profile={profile} admin={user.id === process.env.FEEDBACK_ADMIN_USER_ID}
        subscription={billing?.subscription} billingError={billing?.unavailable}
        transactions={[...(transactions || []), ...(billing?.history || [])]
          .sort((a,b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0,10)} />
    </DashLayout>
  )
}

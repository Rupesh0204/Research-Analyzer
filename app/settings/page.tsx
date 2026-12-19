import DashLayout from '@/components/DashLayout'
import { createServerSupabase, getOrCreateProfile } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import SettingsView from '@/components/SettingsView'

export const metadata = { title: 'Settings' }

export default async function Page() {
  const supabase = createServerSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const [profile, { data: transactions }] = await Promise.all([
    getOrCreateProfile(supabase, user),
    supabase.from('transactions').select('id, amount, status, plan_upgraded_to, credits_added, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(10),
  ])
  if (!profile) redirect('/login')
  return (
    <DashLayout profile={profile}>
      <SettingsView profile={profile} transactions={transactions || []} />
    </DashLayout>
  )
}
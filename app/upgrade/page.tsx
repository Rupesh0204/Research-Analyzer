import DashLayout from '@/components/DashLayout'
import { createServerSupabase, getOrCreateProfile } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import UpgradeView from '@/components/UpgradeView'
import { monthlyEnabled, monthlyOffer } from '@/lib/monthly-checkout'
import { workspaceEnabled } from '@/lib/workspace'

export const metadata = { title: 'Upgrade' }

export default async function Page() {
  const supabase = createServerSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const profile = await getOrCreateProfile(supabase, user)
  if (!profile) redirect('/login')
  const monthly = monthlyEnabled()
  const offer = monthly && profile.plan === 'free' ? await monthlyOffer().catch(() => null) : null
  return (
    <DashLayout profile={profile}>
      <UpgradeView profile={profile} monthly={monthly} offer={offer} workspace={workspaceEnabled()}
        testMode={process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.startsWith('rzp_test_') ?? false}
        oneTimeAmount={Number(process.env.NEXT_PUBLIC_PREMIUM_PRICE_PAISE || '100')} />
    </DashLayout>
  )
}

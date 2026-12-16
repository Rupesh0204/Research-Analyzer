import { createServerSupabase, getOrCreateProfile } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import DashSidebar from '@/components/DashSidebar'
import { Profile } from '@/types'

// Pages that already loaded the profile pass it in (profile prop), which saves
// two database round trips on every page load. Without it, the layout loads it itself.
export default async function DashLayout({
  children,
  profile: profileProp,
}: {
  children: React.ReactNode
  profile?: Profile
}) {
  let profile = profileProp

  if (!profile) {
    const supabase = createServerSupabase()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) redirect('/login')

    const loaded = await getOrCreateProfile(supabase, user)
    if (!loaded) redirect('/login')
    profile = loaded
  }

  return (
    <div style={{
      display: 'flex',
      minHeight: '100vh',
      background: '#0f0f11',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    }}>
      <DashSidebar profile={profile} />
      <main style={{ flex: 1, overflow: 'auto', minWidth: 0, color: '#f1f1f3' }}>
        {children}
      </main>
    </div>
  )
}
import { historyPage } from '@/lib/history'
import { trackOperation } from '@/lib/operations'
import DashLayout from '@/components/DashLayout'
import { createServerSupabase, getOrCreateProfile } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import HistoryView from '@/components/HistoryView'

export const metadata = { title: 'History' }

export default async function Page() {
  const supabase = createServerSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const finish = trackOperation('history.list')
  const [profile, page] = await Promise.all([
    getOrCreateProfile(supabase, user),
    historyPage(supabase, user.id, 0, 100).catch(() => null),
  ])
  finish(page && profile ? 200 : 503)
  if (!profile) redirect('/login')
  return (
    <DashLayout profile={profile}>
      {page ? <HistoryView queries={page.queries} hasMore={page.hasMore} /> :
        <p role="alert">Could not load history. Refresh the page to try again.</p>}
    </DashLayout>
  )
}

import { queryDocument } from '@/lib/query-document'
import DashLayout from '@/components/DashLayout'
import { createServerSupabase, getOrCreateProfile } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import HistoryView from '@/components/HistoryView'

export const metadata = { title: 'History' }

export default async function Page() {
  const supabase = createServerSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const [profile, { data: queries, error }] = await Promise.all([
    getOrCreateProfile(supabase, user),
    supabase
      .from('research_queries')
      .select('id,query,result,status,error_message,model_used,processing_time_ms,created_at,documents(title,original_filename)')
      .eq('user_id', user.id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(101),
  ])
  if (!profile) redirect('/login')
  return (
    <DashLayout profile={profile}>
      {error ? <p role="alert">Could not load history. Refresh the page to try again.</p> : (
        <HistoryView
          queries={(queries || []).slice(0, 100).map(q => ({ ...q, documents: queryDocument(q.documents) }))}
          hasMore={(queries?.length || 0) > 100}
        />
      )}
    </DashLayout>
  )
}

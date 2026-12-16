import DashLayout from '@/components/DashLayout'
import { createServerSupabase, getOrCreateProfile } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import DocumentsPage from '@/components/DocumentsPage'

export const metadata = { title: 'Documents' }

export default async function Page() {
  const supabase = createServerSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const [profile, { data: docs }] = await Promise.all([
    getOrCreateProfile(supabase, user),
    // Only the columns the screen needs (the full saved text is large and slow to send)
    supabase
      .from('documents')
      .select('id, title, original_filename, file_type, file_size, chunk_count, status, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
  ])
  if (!profile) redirect('/login')
  return (
    <DashLayout profile={profile}>
      <DocumentsPage profile={profile} initialDocs={docs || []} maxDocs={profile.plan === 'premium' ? 3 : 1} />
    </DashLayout>
  )
}
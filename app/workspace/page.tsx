import { notFound, redirect } from 'next/navigation'
import Workspace from '@/components/workspace/Workspace'
import { workspaceEnabled } from '@/lib/workspace'
import { createServerSupabase, getOrCreateProfile } from '@/lib/supabase/server'

export const metadata = { title: 'Research workspace' }
export const dynamic = 'force-dynamic'

export default async function WorkspacePage() {
  if (!workspaceEnabled()) notFound()
  const db = createServerSupabase()
  const { data: { user } } = await db.auth.getUser()
  if (!user) redirect('/login')
  const profile = await getOrCreateProfile(db, user)
  if (!profile) redirect('/login')
  return <Workspace plan={profile.plan} initialCredits={profile.credits} />
}

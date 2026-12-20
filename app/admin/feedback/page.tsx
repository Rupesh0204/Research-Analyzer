import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createAdminSupabase, createServerSupabase, getOrCreateProfile } from '@/lib/supabase/server'
import DashLayout from '@/components/DashLayout'

export const metadata = { title: 'Feedback review', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function Page({ searchParams }: { searchParams: { page?: string } }) {
  const client = createServerSupabase()
  const { data: { user }, error } = await client.auth.getUser()
  if (error || !user || user.id !== process.env.FEEDBACK_ADMIN_USER_ID) notFound()
  const profile = await getOrCreateProfile(client, user)
  if (!profile) notFound()
  const page = Number(searchParams.page ?? 1)
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) notFound()
  const start = (page - 1) * 25
  const { data, error: loadError } = await createAdminSupabase().from('feedback')
    .select('id, rating, comment, updated_at').order('updated_at', { ascending: false })
    .order('id', { ascending: false }).range(start, start + 25)
  return (
    <DashLayout profile={profile}>
      <div className="research-page" style={{ maxWidth: 760 }}>
        <h1>Feedback review</h1>
        <p style={{ color: '#ababba', margin: '8px 0 20px' }}>Latest ratings and suggestions · Page {page}</p>
        {loadError ? <p role="alert">Could not load feedback.</p> : !data?.length && <p>No feedback yet.</p>}
        {data?.slice(0, 25).map(row => (
          <article key={row.id} style={{ padding: 16, marginBottom: 12, background: '#1a1a1d', borderRadius: 10 }}>
            <strong>{row.rating === 1 ? 'Helpful' : row.rating === -1 ? 'Not helpful' : 'Suggestion'}</strong>
            <time dateTime={row.updated_at} style={{ color: '#ababba', marginLeft: 12, fontSize: 12 }}>
              {new Date(row.updated_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
            </time>
            {row.comment && <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: 10 }}>{row.comment}</p>}
          </article>
        ))}
        <nav style={{ display: 'flex', gap: 18, color: '#fbbf24' }}>
          {page > 1 && <Link href={'/admin/feedback?page=' + (page - 1)}>Newer</Link>}
          {(data?.length || 0) > 25 && <Link href={'/admin/feedback?page=' + (page + 1)}>Older</Link>}
          <Link href="/settings">Settings</Link>
        </nav>
      </div>
    </DashLayout>
  )
}

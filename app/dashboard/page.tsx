import DashLayout from '@/components/DashLayout'
import { createServerSupabase, getOrCreateProfile } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { workspaceEnabled } from '@/lib/workspace'
import { trackOperation } from '@/lib/operations'

export const metadata = { title: 'Dashboard' }

export default async function DashboardPage() {
  const supabase = createServerSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const finish = trackOperation('dashboard.load')
  const workspace = workspaceEnabled()
  const [profile, { count: readyDocs, error: docError }, { data: queries, error: queryError }] = await Promise.all([
    getOrCreateProfile(supabase, user),
    supabase.from('documents').select('id', { head: true, count: 'exact' }).eq('user_id', user.id).eq('status', 'ready'),
    supabase.from('research_queries').select('id,query,status,mode:result->>mode,confidence_score:result->confidence_score,model_used').eq('user_id', user.id).order('created_at', { ascending: false }).limit(6),
  ])

  finish(!profile || docError || queryError ? 503 : 200)
  if (!profile) redirect('/login')

  const maxDocs = profile.plan === 'premium' ? 3 : 1
  const maxCred = profile.plan === 'premium' ? 50 : 10
  const credPct = Math.min(100, Math.round((profile.credits / maxCred) * 100))
  const freeSlots = Math.max(0, maxDocs - (readyDocs || 0))
  const scores = (queries || []).flatMap(q => q.status === 'completed' && q.mode !== 'custom' &&
    typeof q.confidence_score === 'number' ? [q.confidence_score] : [])
  const avgConf = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 100) : null

  const card: React.CSSProperties = { background: '#1a1a1d', border: '1px solid #2e2e34', borderRadius: 12, padding: 20 }

  return (
  <DashLayout profile={profile}>
    <div className="research-page" style={{ maxWidth: 960 }}>

        <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>
          Welcome back, <span style={{ color: '#f59e0b' }}>{profile.full_name?.split(' ')[0] || profile.email.split('@')[0]}</span> 👋
        </h1>
        <p style={{ color: '#9898a0', fontSize: 14, marginBottom: 28 }}>Your AI research workspace</p>

        <div className="dashboard-stats" style={{ display: 'grid', gap: 14, marginBottom: 24 }}>
          {[
            { label: 'Credits Left', value: profile.credits, sub: profile.plan === 'premium' ? 'Available balance' : `${credPct}% of ${maxCred}`, color: credPct <= 20 ? '#ef4444' : '#f59e0b' },
            { label: 'Documents', value: readyDocs ?? '—', sub: docError ? 'Count unavailable' : 'Indexed papers', color: '#f1f1f3' },
            { label: 'Total Queries', value: profile.total_queries, sub: 'all time', color: '#f1f1f3' },
            { label: 'Avg Confidence', value: avgConf !== null ? `${avgConf}%` : '—', sub: 'Recent scored reports', color: avgConf >= 75 ? '#22c55e' : '#f59e0b' },
          ].map(s => (
            <div key={s.label} style={card}>
              <div style={{ fontSize: 11, color: '#606068', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>{s.label}</div>
              <div style={{ fontSize: 30, fontWeight: 700, color: s.color, marginBottom: 2 }}>{s.value}</div>
              <div style={{ fontSize: 12, color: '#606068' }}>{s.sub}</div>
            </div>
          ))}
        </div>

        <div style={{ ...card, marginBottom: 24 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Credit Usage</span>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: '#9898a0', fontFamily: 'monospace' }}>{profile.credits}{profile.plan === 'free' && '/' + maxCred} remaining</span>
              {profile.plan === 'free' && <Link href="/upgrade" style={{ fontSize: 12, fontWeight: 700, background: '#f59e0b', color: '#000', padding: '4px 12px', borderRadius: 99 }}>Upgrade →</Link>}
            </div>
          </div>
          <div style={{ height: 8, background: '#2e2e34', borderRadius: 99, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${Math.max(2, credPct)}%`, background: credPct <= 20 ? '#ef4444' : credPct <= 50 ? '#f59e0b' : '#22c55e', borderRadius: 99 }} />
          </div>
        </div>

        <div className="dashboard-columns" style={{ display: 'grid', gap: 20 }}>
          <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #2e2e34', display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 600, fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#9898a0' }}>Recent Queries</span>
              <Link href="/history" style={{ fontSize: 12, color: '#f59e0b' }}>View all →</Link>
            </div>
            {queryError ? <p role="alert" style={{ padding: 20 }}>Recent questions could not load. Refresh to try again.</p> : !queries || queries.length === 0 ? (
              <div style={{ padding: '40px 20px', textAlign: 'center', color: '#606068' }}>
                <div style={{ fontSize: 32, marginBottom: 8 }}>🔍</div>
                <div style={{ fontSize: 14, fontWeight: 500, marginBottom: 12 }}>No queries yet</div>
                <Link href="/documents" style={{ fontSize: 13, fontWeight: 700, background: '#f59e0b', color: '#000', padding: '8px 18px', borderRadius: 8 }}>Upload Document →</Link>
              </div>
            ) : (queries as any[]).map((q: any) => (
              <div key={q.id} style={{ padding: '12px 20px', borderBottom: '1px solid #2e2e34', display: 'flex', gap: 12 }}>
                <div style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, marginTop: 5, background: q.status === 'completed' ? '#22c55e' : q.status === 'error' ? '#ef4444' : '#f59e0b' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginBottom: 3 }}>{q.query}</div>
                  <div style={{ fontSize: 11, color: '#606068', fontFamily: 'monospace', display: 'flex', gap: 8 }}>
                    {q.model_used && <span style={{ background: '#1e1e22', padding: '1px 5px', borderRadius: 4 }}>{q.model_used.replace('gemini-1.5-', '')}</span>}
                    {q.confidence_score != null && <span style={{ color: '#f59e0b' }}>{Math.round(q.confidence_score * 100)}% conf</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid #2e2e34' }}>
                <span style={{ fontWeight: 600, fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#9898a0' }}>Quick Actions</span>
              </div>
              <div style={{ padding: 12 }}>
                {[
                  { href: workspace ? '/workspace' : '/documents', emoji: '📄', label: workspace ? 'Open Workspace' : 'Upload Document',
                    sub: workspace ? `Up to ${maxDocs} file${maxDocs === 1 ? '' : 's'} per chat` : docError ? 'View documents' : `${freeSlots} slot${freeSlots === 1 ? '' : 's'} free`,
                    disabled: !workspace && !docError && freeSlots === 0 },
                  { href: '/documents', emoji: '🧠', label: 'Research Query', sub: `${profile.credits} credits left`, disabled: profile.credits <= 0 },
                  { href: '/history', emoji: '📋', label: 'View History', sub: `${profile.total_queries} total`, disabled: false },
                ].map(a => (
                  <Link key={a.label} href={a.disabled ? '/upgrade' : a.href} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', marginBottom: 6, background: '#1e1e22', border: '1px solid #2e2e34', borderRadius: 8, opacity: a.disabled ? 0.5 : 1 }}>
                    <span style={{ fontSize: 18, width: 24, textAlign: 'center' }}>{a.emoji}</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 500 }}>{a.label}</div>
                      <div style={{ fontSize: 11, color: '#606068' }}>{a.sub}</div>
                    </div>
                    <span style={{ color: '#f59e0b' }}>→</span>
                  </Link>
                ))}
              </div>
            </div>
            <div style={{ ...card, background: profile.plan === 'premium' ? 'rgba(245,158,11,0.06)' : '#1a1a1d', borderColor: profile.plan === 'premium' ? 'rgba(245,158,11,0.3)' : '#2e2e34' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <span style={{ fontWeight: 600, fontSize: 14 }}>{profile.plan === 'premium' ? '★ Premium' : 'Free Plan'}</span>
                <span style={{ fontSize: 10, fontWeight: 700, fontFamily: 'monospace', padding: '2px 7px', borderRadius: 99, background: profile.plan === 'premium' ? '#f59e0b' : '#1e1e22', color: profile.plan === 'premium' ? '#000' : '#9898a0', border: profile.plan === 'free' ? '1px solid #2e2e34' : 'none' }}>
                  {profile.plan.toUpperCase()}
                </span>
              </div>
              {[profile.credits + ' credits available', maxDocs + (maxDocs === 1 ? ' document' : ' documents') + (workspace ? ' per chat' : ''), 'AI analysis', 'Export reports'].map(f => (
                <div key={f} style={{ fontSize: 13, color: '#9898a0', padding: '3px 0', display: 'flex', gap: 8 }}><span style={{ color: '#f59e0b' }}>✓</span>{f}</div>
              ))}
              {profile.plan === 'free' && <Link href="/upgrade" style={{ display: 'block', textAlign: 'center', padding: '9px', background: '#f59e0b', color: '#000', borderRadius: 8, fontWeight: 700, fontSize: 13, marginTop: 14 }}>Upgrade to Premium →</Link>}
            </div>
          </div>
        </div>
      </div>
    </DashLayout>
  )
}

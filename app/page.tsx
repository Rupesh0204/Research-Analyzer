import Link from 'next/link'
import { workspaceEnabled } from '@/lib/workspace'

export default function Home() {
  const workspace = workspaceEnabled()
  return (
    <div style={{ background: '#0f0f11', minHeight: '100vh', color: '#f1f1f3', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}>
      <nav style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', justifyContent: 'space-between', padding: '20px clamp(16px, 5vw, 40px)', borderBottom: '1px solid #2e2e34' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: '#f59e0b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ color: '#000', fontWeight: 800, fontSize: 14 }}>R</span>
          </div>
          <span style={{ fontWeight: 700, fontSize: 16 }}>ResearchAI</span>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <Link href="/login" style={{ padding: '8px 16px', color: '#9898a0', fontSize: 14 }}>Sign In</Link>
          <Link href="/signup" style={{ padding: '8px 20px', background: '#f59e0b', color: '#000', borderRadius: 8, fontWeight: 700, fontSize: 14 }}>
            Get Started Free
          </Link>
        </div>
      </nav>

      <div style={{ maxWidth: 800, margin: '0 auto', padding: 'clamp(36px, 8vw, 80px) 20px', textAlign: 'center' }}>
        <h1 style={{ fontSize: 'clamp(32px, 6vw, 48px)', fontWeight: 800, lineHeight: 1.15, marginBottom: 20, letterSpacing: '-1px' }}>
          Ask your papers a question.<br /><span style={{ color: '#f59e0b' }}>Check the evidence.</span>
        </h1>
        <p style={{ fontSize: 18, color: '#9898a0', marginBottom: 40, lineHeight: 1.7 }}>
          Upload a text-based PDF, TXT or Markdown file. Explore findings and open the passages behind each cited claim.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center', marginBottom: 60 }}>
          <Link href="/signup" style={{ padding: '14px 32px', background: '#f59e0b', color: '#000', borderRadius: 10, fontWeight: 700, fontSize: 16 }}>
            Start Free — 10 Credits
          </Link>
          <Link href="/login" style={{ padding: '14px 32px', color: '#9898a0', border: '1px solid #2e2e34', borderRadius: 10, fontSize: 16 }}>
            Sign In →
          </Link>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(210px, 100%), 1fr))', gap: 16 }}>
          {[
            { icon: '📄', title: 'Organize your reading', desc: workspace ? 'Group chats by project and return to saved questions and answers.' : 'Find saved reports by topic, question or paper title in History.' },
            { icon: '🔍', title: 'Verify a claim', desc: 'Open numbered citations to read the original words in context.' },
            workspace ? { icon: '📊', title: 'Compare studies', desc: 'Review methods, findings and limitations across up to three papers with Premium.' }
              : { icon: '📊', title: 'Explore findings', desc: 'Review methods, measurements and study limitations in one report.' },
          ].map(f => (
            <div key={f.title} style={{ background: '#1a1a1d', border: '1px solid #2e2e34', borderRadius: 12, padding: 20, textAlign: 'left' }}>
              <div style={{ fontSize: 28, marginBottom: 10 }}>{f.icon}</div>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 6 }}>{f.title}</div>
              <div style={{ fontSize: 13, color: '#9898a0', lineHeight: 1.6 }}>{f.desc}</div>
            </div>
          ))}
        </div>

        <p style={{ marginTop: 28, fontSize: 13, color: '#babac6' }}>One credit per answer{workspace && ', including a combined report'}. Check important claims against the original papers.</p>
      </div>
    </div>
  )
}

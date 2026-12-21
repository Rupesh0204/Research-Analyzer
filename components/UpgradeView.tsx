'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import Link from 'next/link'
import type { Offer } from '@/lib/monthly-checkout'

declare global { interface Window { Razorpay: any } }

interface Profile { email: string; full_name: string | null; plan: string }

interface Props {
  workspace: boolean
  profile: Profile
  monthly: boolean
  offer: Offer | null
  oneTimeAmount: number
  testMode: boolean
}

export default function UpgradeView({ profile, monthly, offer, oneTimeAmount, testMode, workspace }: Props) {
  const [loading, setLoading] = useState(false)
  const [confirmation, setConfirmation] = useState<Record<string, string> | null>(null)
  const router = useRouter()
  const amount = monthly ? offer?.amount : oneTimeAmount
  const price = amount ? '₹' + (amount / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : ''
  const unavailable = monthly && !offer

  async function confirmPayment(response: Record<string, string>) {
    setLoading(true)
    setConfirmation(response)
    try {
      const res = await fetch(monthly ? '/api/payment/subscription' : '/api/payment/verify', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(monthly ? { action: 'verify', response } : response),
      })
      const result = await res.json()
      if (!res.ok) throw new Error(result.error)
      if (result.pending) {
        toast('Waiting for a paid invoice. Check again shortly.')
        return
      }
      toast.success(monthly ? 'Premium confirmed. Your unused credits carry over.' : 'Upgraded to Premium!')
      router.push('/dashboard')
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not confirm payment.')
    } finally {
      setLoading(false)
    }
  }

  async function handleUpgrade() {
    if (confirmation) return confirmPayment(confirmation)
    if (profile.plan === 'premium') { toast('Already on Premium! 🎉'); return }
    setLoading(true)
    try {
      // Load Razorpay script
      if (!window.Razorpay) {
        await new Promise<void>((res, rej) => {
          const s = document.createElement('script')
          s.src = 'https://checkout.razorpay.com/v1/checkout.js'
          s.onload = () => res(); s.onerror = () => rej(new Error('Could not load Razorpay'))
          document.head.appendChild(s)
        })
      }
      const r = monthly ? await fetch('/api/payment/subscription', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start', offer }),
      }) : await fetch('/api/payment/create-order', { method: 'POST' })
      const order = await r.json()
      if (!r.ok) throw new Error(order.error)

      new window.Razorpay({
        key: order.key_id,
        ...(monthly ? { subscription_id: order.subscription_id } :
          { amount: order.amount, currency: order.currency, order_id: order.order_id }),
        name: 'ResearchAI', description: monthly ? 'Monthly Premium autopay' : 'Upgrade to Premium',
        prefill: { email: profile.email, name: profile.full_name || '' },
        theme: { color: '#f59e0b' },
        handler: confirmPayment,
        modal: { ondismiss: () => setLoading(false) },
      }).open()
    } catch (e: any) { toast.error(e.message); setLoading(false) }
  }

  const card: React.CSSProperties = { background: '#1a1a1d', border: '1px solid #2e2e34', borderRadius: 14, padding: 24 }
  const feat = (t: string) => (
    <div key={t} style={{ display: 'flex', gap: 8, fontSize: 13, color: '#9898a0', padding: '3px 0' }}>
      <span style={{ color: '#f59e0b' }}>✓</span>{t}
    </div>
  )

  return (
    <div className="research-page" style={{ maxWidth: 680 }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>
        {profile.plan === 'premium' ? '★ You\'re on Premium!' : 'Upgrade to Premium'}
      </h1>
      <p style={{ color: '#9898a0', fontSize: 13, marginBottom: 24 }}>
        {profile.plan === 'premium' ? 'Full access to all features' : 'Get more credits and upload more documents'}
        {monthly && <> · <Link style={{ color: '#fbbf24' }} href="/settings">Manage billing</Link></>}
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(245px, 100%), 1fr))', gap: 16, marginBottom: 20 }}>
        {/* Free */}
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <span style={{ fontWeight: 700, fontSize: 16 }}>Free</span>
            {profile.plan === 'free' && <span style={{ fontSize: 10, fontWeight: 700, fontFamily: 'monospace', padding: '2px 7px', borderRadius: 99, background: '#1e1e22', color: '#9898a0', border: '1px solid #2e2e34' }}>CURRENT</span>}
          </div>
          <div style={{ fontSize: 34, fontWeight: 800, marginBottom: 16 }}>₹0</div>
          {['10 starting credits', workspace ? '1 file per chat' : '1 document', 'Up to 5 MB per file', 'AI analysis and reports'].map(feat)}
        </div>

        {/* Premium */}
        <div style={{ ...card, background: 'rgba(245,158,11,0.06)', borderColor: 'rgba(245,158,11,0.35)', boxShadow: '0 0 24px rgba(245,158,11,0.08)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <span style={{ fontWeight: 700, fontSize: 16 }}>Premium</span>
            <span style={{ fontSize: 10, fontWeight: 700, fontFamily: 'monospace', padding: '2px 7px', borderRadius: 99, background: profile.plan === 'premium' ? '#f59e0b' : 'rgba(245,158,11,0.2)', color: profile.plan === 'premium' ? '#000' : '#f59e0b' }}>
              {profile.plan === 'premium' ? 'ACTIVE' : 'BEST VALUE'}
            </span>
          </div>
          {profile.plan === 'free' && (unavailable ? (
            <p role="status">Monthly checkout is temporarily unavailable.</p>
          ) : (
            <>
              <div style={{ fontSize: 30, fontWeight: 800, color: '#f59e0b' }}>{price}{monthly && ' / month'}</div>
              <p style={{ fontSize: 13, color: '#d1d1d8', marginBottom: 16 }}>
                {offer ? `Autopay for ${offer.cycles} monthly payments. Unused credits roll over each paid month.` : 'One-time payment'}
              </p>
            </>
          ))}
          {[...(profile.plan === 'free' ? [monthly ? '50 credits added per paid month' : '50 credits'] : []),
            workspace ? '3 files per chat' : '3 documents', 'Up to 20 MB per file',
            workspace ? 'Compare papers in one report' : 'AI analysis', 'Export JSON or TXT'].map(feat)}
          {confirmation && <p role="status">Confirmation pending. Check again without paying twice.</p>}
          {profile.plan === 'free' && (
            <button onClick={handleUpgrade} disabled={loading || unavailable}
              style={{ width: '100%', padding: '11px', background: '#f59e0b', color: '#000', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 14, cursor: loading ? 'not-allowed' : 'pointer', fontFamily: 'inherit', marginTop: 20, opacity: loading ? 0.6 : 1, transition: 'opacity 0.15s' }}>
              {loading ? 'Please wait…' : confirmation ? 'Check payment' : monthly ? 'Set up monthly autopay' : 'Upgrade Now — ' + price}
            </button>
          )}
        </div>
      </div>

      {/* Test card info */}
      {testMode && <div style={{ background: '#1a1a1d', border: '1px solid #2e2e34', borderRadius: 12, padding: '16px 20px' }}>
        <div style={{ fontWeight: 600, color: '#f59e0b', marginBottom: 10, fontSize: 13 }}>🧪 Razorpay Test Mode</div>
        {monthly ? <p>Test subscription only. No real charges.</p> : <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '5px 16px', fontSize: 13 }}>
          {[['Card', '4100 2800 0000 1007'], ['Expiry', 'Any future (e.g. 12/27)'], ['CVV', 'Any 3 digits'], ['OTP', '1234']].map(([k, v]) => (
            <>
              <span key={'k-' + k} style={{ color: '#9898a0' }}>{k}</span>
              <span key={'v-' + k} style={{ fontFamily: 'monospace', color: '#f1f1f3' }}>{v}</span>
            </>
          ))}
        </div>}
      </div>}
    </div>
  )
}

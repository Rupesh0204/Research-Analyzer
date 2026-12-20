'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import styles from './SignupConfirmation.module.css'

export function ResendButton({ email, delay = 0 }: { email: string; delay?: number }) {
  const [seconds, setSeconds] = useState(delay)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!seconds) return
    const timer = window.setTimeout(() => setSeconds(seconds - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [seconds])

  async function resend() {
    setBusy(true)
    setMessage('')
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup', email, options: { emailRedirectTo: window.location.origin + '/auth/confirm' },
      })
      if (error && error.status !== 429) throw error
      setSeconds(60)
      setMessage(error ? 'Please wait before requesting another email.' : 'Check your inbox for the latest link.')
    } catch {
      setMessage('Could not resend the email. Please try again later.')
    } finally { setBusy(false) }
  }

  return (
    <div className={styles.resend}>
      <button type="button" onClick={resend} disabled={busy || seconds > 0}>
        {busy ? 'Sending…' : seconds ? 'Resend email in ' + seconds + 's' : 'Resend confirmation email'}
      </button>
      <div role="status">{message}</div>
    </div>
  )
}

export function InboxCard({ email, edit }: { email: string; edit: () => void }) {
  return (
    <main className={styles.screen}>
      <section className={styles.card} aria-labelledby="inbox-title">
        <Link className={styles.brand} href="/"><span>R</span>ResearchAI</Link>
        <div className={styles.seal} aria-hidden="true">
          <svg width="44" height="44" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round">
            <rect x="4" y="10" width="40" height="29" rx="5" />
            <path d="M6 13l18 14 18-14M6 37l13-13m23 13L29 24" />
          </svg>
        </div>
        <div role="status">
          <h1 id="inbox-title">Check your inbox</h1>
          <p>Look for a confirmation email at</p>
          <strong>{email}</strong>
          <p>Open the email and select <b>Confirm my email</b>. You’ll return to the sign-in page to access your 10 free research credits.</p>
        </div>
        <Link className={styles.primary} href="/login">Go to sign in →</Link>
        <button className={styles.edit} type="button" onClick={edit}>Use a different email</button>
        <footer>Can’t find it? Check your spam folder.</footer>
        <ResendButton email={email} delay={60} />
      </section>
    </main>
  )
}

export function ConfirmationNotice({ status, authError }: { status?: string; authError?: string }) {
  if (status === 'success') return (
    <div className={styles.success} role="status">
      <strong>✓ Email confirmed</strong>
      Your account is ready. Sign in to start your research.
    </div>
  )
  if (authError === 'auth_failed' || status === 'invalid' || status === 'unavailable') return (
    <div className={styles.warning} role="alert">
      <strong>{status === 'unavailable' ? 'Couldn’t verify your email just now' : 'This link may have expired or already been used'}</strong>
      {authError === 'auth_failed' ? 'Try signing in or request a new link.' :
        'Try signing in below. If your email still needs confirmation, you can request a new link here.'}
    </div>
  )
  return null
}

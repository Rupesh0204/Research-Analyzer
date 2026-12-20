import { createServerClient } from '@supabase/ssr'
import { NextRequest, NextResponse } from 'next/server'

// Keep signup verification separate from password recovery. Do not write the
// temporary session to browser cookies, so the user can sign in on /login.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const token = params.get('token_hash')
  const code = params.get('code')
  let status = 'invalid'
  try {
    const client = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} } }
    )
    const result = token && params.get('type') === 'email'
      ? await client.auth.verifyOtp({ type: 'email', token_hash: token })
      : code && !token ? await client.auth.exchangeCodeForSession(code) : null
    if (result && !result.error && result.data.user?.email_confirmed_at) status = 'success'
    else if (result?.error && (result.error.status || 0) >= 500) status = 'unavailable'
  } catch {
    status = 'unavailable'
  }
  const response = NextResponse.redirect(new URL('/login?confirmation=' + status, request.url), 303)
  response.headers.set('Cache-Control', 'private, no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}

import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/supabase/server'

const destinations = new Set(['/dashboard', '/documents', '/history', '/settings', '/upgrade'])

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  if (code) {
    const supabase = createServerSupabase()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      const next = searchParams.get('next') || '/dashboard'
      return NextResponse.redirect(new URL(destinations.has(next) ? next : '/dashboard', origin))
    }
  }
  return NextResponse.redirect(`${origin}/login?error=auth_failed`)
}

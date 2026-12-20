import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Pages that need a logged-in user
const PROTECTED_PREFIXES = ['/dashboard', '/documents', '/history', '/settings', '/upgrade', '/workspace']

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request })

  const path = request.nextUrl.pathname
  const isProtected = PROTECTED_PREFIXES.some((p) => path.startsWith(p))
  const isAuthPage = path === '/login' || path === '/signup'

  // Every other page (home page, API routes, etc.) needs no login check here.
  // API routes and pages check the user themselves.
  if (!isProtected && !isAuthPage) return response

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Protected pages: quick check using the login cookie (no network call unless
  // the token has expired and needs refreshing). It is only a fast gate:
  // each page still verifies the user with Supabase before showing any data.
  if (isProtected) {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      return NextResponse.redirect(new URL('/login', request.url))
    }
    return response
  }

  // Login / signup pages: fully verified check, so a stale cookie can never
  // cause a redirect loop between /login and /dashboard.
  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}

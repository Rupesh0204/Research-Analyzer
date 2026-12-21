// Inspect names and configuration only. Never print values or call external services.
function configurationErrors(env) {
  const errors = []
  const requireValues = names => {
    for (const name of names) {
      if (!env[name]?.trim()) errors.push('Missing ' + name)
    }
  }
  for (const name of Object.keys(env)) {
    if (/^NEXT_PUBLIC_.*(SECRET|SERVICE_ROLE|PRIVATE_KEY|GEMINI_API_KEY|GROQ_API_KEY)/i.test(name)) {
      errors.push('Remove server-only setting from public variables: ' + name)
    }
  }
  if (env.SUPABASE_SERVICE_ROLE_KEY && env.SUPABASE_SERVICE_ROLE_KEY === env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    errors.push('The public Supabase key must differ from the service role key.')
  }
  if (env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.startsWith('sb_secret_')) {
    errors.push('Use a publishable or anon key for NEXT_PUBLIC_SUPABASE_ANON_KEY.')
  }
  if (env.VERCEL_ENV !== 'production') return errors

  requireValues(['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY', 'GEMINI_API_KEY'])
  for (const flag of ['WORKSPACE_ENABLED', 'RAZORPAY_MONTHLY_ENABLED', 'RAZORPAY_ALLOW_LIVE']) {
    if (env[flag] && !['true', 'false'].includes(env[flag])) errors.push('Use true or false for ' + flag)
  }
  if (env.RAZORPAY_MONTHLY_ENABLED === 'true') {
    const secrets = ['RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'CRON_SECRET']
    requireValues(['NEXT_PUBLIC_RAZORPAY_KEY_ID', ...secrets])
    if (new Set(secrets.map(name => env[name])).size !== secrets.length) {
      errors.push('Use separate checkout, webhook and cron secrets.')
    }
    const key = env.NEXT_PUBLIC_RAZORPAY_KEY_ID || ''
    if (!key.startsWith('rzp_test_') && !(key.startsWith('rzp_live_') && env.RAZORPAY_ALLOW_LIVE === 'true')) {
      errors.push('Check NEXT_PUBLIC_RAZORPAY_KEY_ID and the permitted payment mode.')
    }
    if (!/^plan_\w+$/.test(env.RAZORPAY_MONTHLY_PLAN_ID || '')) errors.push('Invalid RAZORPAY_MONTHLY_PLAN_ID')
    const cycles = Number(env.RAZORPAY_MONTHLY_CYCLES)
    if (!Number.isSafeInteger(cycles) || cycles < 2) errors.push('Invalid RAZORPAY_MONTHLY_CYCLES')
  }
  return errors
}

if (require.main === module) {
  const errors = configurationErrors(process.env)
  for (const message of errors) console.error(message)
  if (errors.length) process.exitCode = 1
}

module.exports = { configurationErrors }

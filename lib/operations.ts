// Only fixed operation names, durations and HTTP statuses reach runtime logs.
export function trackOperation(operation: 'history.list' | 'history.open' | 'research.generate' | 'dashboard.load') {
  const start = Date.now()
  return (status: number) => {
    const event = JSON.stringify({ event: 'researchai.operation', operation, status, duration_ms: Date.now() - start })
    if (status >= 500) console.error(event)
    else if (status >= 400) console.warn(event)
    else console.info(event)
  }
}

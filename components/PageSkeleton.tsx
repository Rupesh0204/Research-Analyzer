// Instant loading screen shown while a dashboard page fetches its data.
// Same layout as the real pages (sidebar + content), so nothing jumps when data arrives.

const pulse: React.CSSProperties = {
  background: '#1a1a1d',
  border: '1px solid #2e2e34',
  borderRadius: 12,
  animation: 'pulse 1.4s ease-in-out infinite',
}

export default function PageSkeleton() {
  return (
    <div className="page-skeleton" role="status" aria-label="Loading page" style={{ display: 'flex', minHeight: '100vh', background: '#0f0f11' }}>
      <aside style={{ width: 240, flexShrink: 0, background: '#131316', borderRight: '1px solid #2e2e34' }} />
      <main style={{ flex: 1, minWidth: 0, padding: 32 }}>
        <div style={{ maxWidth: 960, margin: '0 auto' }}>
          <div style={{ ...pulse, height: 30, width: 260, marginBottom: 12 }} />
          <div style={{ ...pulse, height: 14, width: 180, marginBottom: 28 }} />
          <div className="dashboard-stats" style={{ display: 'grid', gap: 14, marginBottom: 24 }}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} style={{ ...pulse, height: 96 }} />
            ))}
          </div>
          <div style={{ ...pulse, height: 260 }} />
        </div>
      </main>
    </div>
  )
}

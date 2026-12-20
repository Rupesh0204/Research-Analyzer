import DashSidebar from '@/components/DashSidebar'
import { Profile } from '@/types'
import { workspaceEnabled } from '@/lib/workspace'

export default function DashLayout({ children, profile }: {
  children: React.ReactNode
  profile: Profile
}) {
  return (
    <div className="dash-layout" style={{
      display: 'flex',
      minHeight: '100vh',
      background: '#0f0f11',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    }}>
      <DashSidebar profile={profile} workspace={workspaceEnabled()} />
      <main style={{ flex: 1, overflow: 'auto', minWidth: 0, color: '#f1f1f3' }}>
        {children}
      </main>
    </div>
  )
}

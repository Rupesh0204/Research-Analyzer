
export default function MaintenanceBanner() {
  return (
    <div
      style={{
        width: '100%',
        background: 'rgba(245, 158, 11, 0.10)',
        border: '1px solid rgba(245, 158, 11, 0.30)',
        color: '#fbbf24',
        padding: '12px 20px',
        textAlign: 'center',
        fontSize: 13,
        borderRadius: 8,
        marginBottom: 24,
      }}
    >
      ⚠️ We&apos;re currently resolving some issues with PDF processing.
      Some features may not work as expected. Thank you for your patience!
    </div>
  )
}

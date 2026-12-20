'use client'
import { useState } from 'react'
import toast from 'react-hot-toast'

export default function ExportButtons({ id }: { id: string }) {
  const [busy, setBusy] = useState(false)

  async function download(format: 'txt' | 'json') {
    setBusy(true)
    try {
      const response = await fetch('/api/queries/export?' + new URLSearchParams({ id, format }))
      const filename = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1]
      if (!response.ok || !filename) throw new Error()
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    } catch {
      toast.error('Could not download the report. Refresh the page and try again.')
    } finally {
      setBusy(false)
    }
  }

  return <>{(['txt', 'json'] as const).map(format => (
    <button key={format} type="button" disabled={busy} onClick={() => download(format)}
      aria-label={'Download ' + format.toUpperCase()}>{format.toUpperCase()}</button>
  ))}</>
}

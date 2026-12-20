'use client'

import { useEffect, useRef, useState } from 'react'
import { useDropzone } from 'react-dropzone'
import { PLAN_LIMITS, type UserPlan } from '@/types'
import { uploadPaper } from '@/lib/upload-paper'
import { remainingSlots, requestJson, type Paper } from './client'
import s from './Workspace.module.css'

interface Props {
  chatId: string
  plan: UserPlan
  papers: Paper[]
  disabled: boolean
  setBusy: (value: boolean) => void
  changed: (papers: Paper[], focus?: string) => void
}

function Preview({ file, chatId, close }: { file: Paper; chatId: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    dialog.current?.showModal()
    requestJson<{ url: string; type: string }>('/api/documents/preview?id=' + file.id + '&chat_id=' + chatId)
      .then(async result => {
        if (result.type !== 'pdf') {
          const response = await fetch(result.url, { cache: 'no-store' })
          if (!response.ok) throw new Error()
          const content = await response.text()
          if (active) setText(content)
        }
        if (active) setUrl(result.url)
      }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [file.id, chatId])
  return (
    <dialog ref={dialog} className={s.preview} aria-label="File preview" onCancel={close}>
      <div className={s.actions}><strong>{file.original_filename}</strong>
        {url && file.file_type === 'pdf' && <a href={url} target="_blank" rel="noreferrer">Open PDF ↗</a>}
        <button onClick={close}>Close</button>
      </div>
      {error ? <p role="alert">The original file is unavailable.</p> : !url ? <p>Loading preview…</p> :
        file.file_type === 'pdf' ? <iframe referrerPolicy="no-referrer" title={file.title} src={url} /> : <pre>{text}</pre>}
    </dialog>
  )
}

export default function Papers({ chatId, plan, papers, changed, disabled, setBusy }: Props) {
  const [preview, setPreview] = useState<Paper | null>(null)
  const [step, setStep] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const limit = PLAN_LIMITS[plan]
  const slots = remainingSlots(papers, limit.max_documents)
  const running = useRef(false)

  async function update(actions: { label: string; run: () => Promise<string | undefined> }[]) {
    if (running.current || disabled) return
    running.current = true
    setBusy(true)
    setErrors([])
    let focus: string | undefined
    const failures: string[] = []
    try {
      for (const action of actions) {
        setStep(action.label)
        try { focus = await action.run() }
        catch (err) { failures.push(action.label + ' — ' + (err instanceof Error ? err.message : 'Please retry.')) }
      }
      // Reload after partial failures too, so failed indexing can be retried.
      const data = await requestJson<{ documents: Paper[] }>('/api/documents/list?chat_id=' + chatId)
      changed(data.documents, focus)
    } catch { failures.push('Could not refresh files. Reload this chat before retrying.') }
    finally {
      setStep('')
      setErrors(failures)
      running.current = false
      setBusy(false)
    }
  }

  const drop = useDropzone({
    accept: { 'application/pdf': ['.pdf'], 'text/plain': ['.txt'], 'text/markdown': ['.md'] },
    disabled: disabled || !slots,
    maxSize: limit.max_file_size_mb * 1048576,
    maxFiles: slots,
    onDrop(files, rejected) {
      if (files.length + rejected.length > slots) {
        setErrors(['Only ' + slots + ' more file(s) fit in this chat. Choose fewer files.'])
        return
      }
      if (rejected.length) {
        setErrors(['Select PDF, TXT or Markdown files up to ' + limit.max_file_size_mb + ' MB each. Nothing was uploaded.'])
        return
      }
      if (files.length) void update(files.map((file, index) => {
        const label = (index + 1) + '/' + files.length + ' · ' + file.name
        return { label, run: async () => {
          const result = await uploadPaper(file, progress => setStep(label + ' · ' + progress), chatId)
          return result.document.id
        } }
      }))
    },
  })

  function retry(file: Paper) {
    void update([{ label: 'Retrying ' + file.title, run: async () => {
      await requestJson('/api/documents/retry', 'POST', { id: file.id })
      return file.id
    } }])
  }

  function remove(file: Paper) {
    if (!confirm('Delete “' + file.title + '” and its original file? Saved answers will remain.')) return
    void update([{ label: 'Deleting ' + file.title, run: async () => {
      await requestJson('/api/documents/list?id=' + file.id, 'DELETE')
      return undefined
    } }])
  }

  return (
    <section className={s.files} aria-label="Chat files">
      <div className={s.actions}>
        <strong>Papers · {papers.filter(p => p.status !== 'error').length}/{limit.max_documents}</strong>
        <span>PDF, TXT, MD · {limit.max_file_size_mb} MB each</span>
        <button disabled={disabled} onClick={() => update([])}>Refresh</button>
      </div>
      {slots > 0 && <div {...drop.getRootProps({ className: s.drop, role: 'button', 'aria-label': 'Upload papers' })}>
        <input {...drop.getInputProps()} />
        {drop.isDragActive ? 'Drop to upload' : '＋ Drop files here or browse'}
      </div>}
      {papers.map(file => <div className={s.paper} key={file.id}>
        <button title={'Preview ' + file.original_filename} onClick={() => setPreview(file)}>{file.original_filename}</button>
        <small data-state={file.status}>{file.status}</small>
        {file.status === 'error' && <button disabled={disabled || !slots} onClick={() => retry(file)}>Retry</button>}
        <button disabled={disabled || file.status === 'processing'} aria-label={'Delete ' + file.title}
          onClick={() => remove(file)}>×</button>
      </div>)}
      {step && <p role="status">{step}</p>}
      {errors.map((error, i) => <p role="alert" key={i}>{error}</p>)}
      {preview && <Preview file={preview} chatId={chatId} close={() => setPreview(null)} />}
    </section>
  )
}

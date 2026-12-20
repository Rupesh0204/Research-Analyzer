'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import type { Chat, Project } from '@/lib/workspace'
import type { UserPlan } from '@/types'
import { PLAN_LIMITS } from '@/types'
import { loadList, newChatTitle, requestJson, visibleChats } from './client'
import ChatRoom from './ChatRoom'
import ChatSearch from './ChatSearch'
import s from './Workspace.module.css'

type Editor = { kind: 'projects' | 'chats'; item?: Project | Chat }

export default function Workspace({ plan, initialCredits }: { plan: UserPlan; initialCredits: number }) {
  const router = useRouter()
  const selected = useSearchParams().get('chat')
  const [credits, setCredits] = useState(initialCredits)
  const [projects, setProjects] = useState<Project[]>([])
  const [chats, setChats] = useState<Chat[]>([])
  const [folder, setFolder] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [saving, setSaving] = useState(false)
  const [working, setWorking] = useState(false)
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const current = chats.find(c => c.id === selected)
  const visible = visibleChats(chats, folder, search)
  const projectName = projects.find(p => p.id === current?.project_id)?.title

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([loadList('projects'), loadList('chats')]).then(([folders, rooms]) => {
      if (active) { setProjects(folders); setChats(rooms) }
    }).catch(() => { if (active) setError('Could not open your workspace.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt])

  useEffect(() => {
    if (editor) dialog.current?.showModal()
    else dialog.current?.close()
  }, [editor])

  function visit(id?: string) {
    setOpen(false)
    router.push(id ? '/workspace?chat=' + id : '/workspace', { scroll: false })
  }

  function touch() {
    setChats(list => list.map(c => c.id === selected ? { ...c, updated_at: new Date().toISOString() } : c))
  }

  async function change({ kind, item }: Editor, fields?: object) {
    if (saving || working) return
    const removing = fields === undefined
    const isChat = kind === 'chats'
    if (removing && !confirm(isChat
      ? 'Delete this chat? Its papers and saved answers will remain in Documents and History.'
      : 'Delete this project? Its chats will move to Unfiled.')) return
    setSaving(true)
    setError('')
    try {
      const url = '/api/workspace/' + kind + (item ? '?id=' + item.id : '')
      const response = await requestJson<{ item: Chat }>(url, removing ? 'DELETE' : item ? 'PATCH' : 'POST', fields)
      if (isChat) {
        setChats(list => {
          const rest = list.filter(c => c.id !== item?.id)
          return removing ? rest : [response.item, ...rest]
        })
        if (removing) {
          if (selected === item?.id) visit()
        } else if (!item || editor) {
          setSearch('')
          if (folder) setFolder(response.item.project_id || 'none')
          visit(response.item.id)
        }
      } else {
        setProjects(list => {
          const rest = list.filter(p => p.id !== item?.id)
          return removing ? rest : [response.item, ...rest]
        })
        if (removing) {
          setChats(list => list.map(c => c.project_id === item?.id ? { ...c, project_id: null } : c))
          if (folder === item?.id) setFolder('none')
        } else if (!item) {
          setFolder(response.item.id)
          setSearch('')
          visit()
        }
      }
      setEditor(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save changes.')
    } finally { setSaving(false) }
  }

  const blocked = saving || working || loading
  function newChat() {
    void change({ kind: 'chats' }, {
      title: newChatTitle(chats), project_id: folder && folder !== 'none' ? folder : null,
    })
  }
  function filter(value: string) {
    setFolder(value)
    setSearch('')
    if (current && value && (current.project_id || 'none') !== value) visit()
  }

  return (
    <div className={s.shell}>
      <header className={s.top}>
        <Link href="/dashboard" className={s.brand}><b>R</b>ResearchAI</Link>
        <nav aria-label="Main">
          <Link href="/dashboard">Dashboard</Link><Link href="/documents">Documents</Link>
          <Link href="/history">History</Link><Link href="/settings">Settings</Link>
        </nav>
        <Link className={s.credit} href="/upgrade">{credits} credits · {plan === 'free' ? 'Free' : 'Premium'}</Link>
      </header>
      <button type="button" className={s.toggle} aria-expanded={open} aria-controls="rooms"
        onClick={() => setOpen(!open)}>{open ? 'Close chats ×' : '☰  Projects and chats'}</button>
      <aside id="rooms" className={s.sidebar + (open ? ' ' + s.open : '')}>
        {open && error && !editor && <p role="alert">{error}</p>}
        <button className={s.primary} onClick={newChat} disabled={blocked}>＋ New chat</button>
        <div className={s.label}>Projects
          <button disabled={blocked} onClick={() => { setError(''); setEditor({ kind: 'projects' }) }}>＋ Create</button>
        </div>
        <div className={s.folders}>
          {[{ id: '', title: 'All chats' }, { id: 'none', title: 'Unfiled' }, ...projects].map(p => (
            <div key={p.id} className={s.row} data-active={folder === p.id}>
              <button disabled={blocked} aria-pressed={folder === p.id} onClick={() => filter(p.id)}>
                <span aria-hidden="true">{p.id ? '▱' : '▤'}</span> {p.title}
              </button>
              {p.id && p.id !== 'none' && <button disabled={blocked} aria-label={'Manage project ' + p.title}
                onClick={() => { setError(''); setEditor({ kind: 'projects', item: p as Project }) }}>•••</button>}
            </div>
          ))}
        </div>
        <div className={s.label}>Chats <span>{visible.length}</span></div>
        <input aria-label="Search chats" type="search" placeholder="Search chats" value={search}
          onChange={e => setSearch(e.target.value)} />
        <div className={s.rooms}>
          {visible.map(c => <div className={s.row} key={c.id} data-active={c.id === selected}>
            <button disabled={blocked} aria-current={selected === c.id ? 'page' : undefined}
              title={c.title} onClick={() => visit(c.id)}>{c.pinned ? '★ ' : ''}{c.title}</button>
            <button disabled={blocked} aria-label={'Manage chat ' + c.title}
              onClick={() => { setError(''); setEditor({ kind: 'chats', item: c }) }}>•••</button>
          </div>)}
          {!loading && !visible.length && <p>{search ? 'No matching chats.' : 'No chats here yet.'}</p>}
        </div>
      </aside>
      <main className={s.main}>
        {error && !editor && <div className={s.alert} role="alert">{error} <button onClick={() => setAttempt(n => n + 1)}>Reload</button></div>}
        {loading ? <p className={s.center}>Opening workspace…</p> : current ? <>
          <header className={s.heading}>
            <div><small>{projectName || 'Unfiled'}</small><h1>{current.title}</h1></div>
              <ChatSearch key={current.id} chatId={current.id} disabled={blocked} />
            <button disabled={blocked} onClick={() => change({ kind: 'chats', item: current }, { pinned: !current.pinned })}>
              {current.pinned ? '★ Unpin' : '☆ Pin'}
            </button>
            <button disabled={blocked} onClick={() => { setError(''); setEditor({ kind: 'chats', item: current }) }}>Manage</button>
          </header>
          <ChatRoom key={current.id} chatId={current.id} plan={plan} credits={credits}
            setCredits={setCredits} onActivity={touch} setWorking={setWorking} />
        </> : <div className={s.center}>
          <small>Research workspace</small>
          <h1>{selected ? 'Chat unavailable' : projects.find(p => p.id === folder)?.title || 'Start with a paper'}</h1>
          <p>Create a chat to keep your papers, questions and answers together. Attach up to {PLAN_LIMITS[plan].max_documents}
            {plan === 'free' ? ' file' : ' files'} per chat.</p>
          <button disabled={blocked} className={s.primary} onClick={newChat}>＋ New chat</button>
          <button className={s.toggle} onClick={() => setOpen(true)}>Browse existing chats</button>
        </div>}
      </main>
      <dialog className={s.dialog} ref={dialog} aria-label="Workspace settings"
        onCancel={e => { e.preventDefault(); if (!saving) { setEditor(null); setError('') } }}>
        {editor && <form onSubmit={e => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          const title = String(form.get('title')).trim()
          if (!title) { setError('Enter a name.'); return }
          void change(editor, { title, ...(editor.kind === 'chats' ? { project_id: form.get('project') || null } : {}) })
        }}>
          <h2>{editor.item ? 'Manage' : 'Create'} {editor.kind === 'projects' ? 'project' : 'chat'}</h2>
          <label>Name<input name="title" defaultValue={editor.item?.title} maxLength={120} required /></label>
          {editor.kind === 'chats' && <label>Project
            <select name="project" defaultValue={(editor.item as Chat)?.project_id || ''}>
              <option value="">Unfiled</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </label>}
          {error && <p role="alert">{error}</p>}
          <div className={s.actions}>
            {editor.item && <button className={s.danger} type="button" disabled={saving} onClick={() => change(editor)}>Delete</button>}
            <button type="button" disabled={saving} onClick={() => { setError(''); setEditor(null) }}>Cancel</button>
            <button disabled={saving} className={s.primary}>{editor.item ? 'Save' : 'Create'}</button>
          </div>
        </form>}
      </dialog>
    </div>
  )
}

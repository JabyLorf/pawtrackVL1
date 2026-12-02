import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bell, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { ago } from '../lib/utils'
import { Avatar } from './Avatar'
import { refreshUnread } from './useUnread'

type Note = {
  id: string
  kind: 'like' | 'comment' | 'follow' | 'reply' | 'repost'
  created_at: string
  is_read: boolean
  username: string
  display_name: string
  avatar_url: string
  post_id: string | null
  post_photo: string | null
  post_text: string | null
  comment_text: string | null
}

const what = (n: Note) =>
  n.kind === 'like' ? 'liked your post.'
    : n.kind === 'repost' ? 'reposted your post.'
      : n.kind === 'follow' ? 'started following you.'
        : n.kind === 'reply' ? `replied: "${n.comment_text || ''}"`
          : `commented: "${n.comment_text || ''}"`

/**
 * The bell in the website header (wide screens): opens a drop-down with the
 * latest notifications instead of leaving the page. Clicking one opens the
 * post (or the person, for a follow), the same as on the Notifications page.
 */
export function NotificationMenu({ unread, active }: { unread: number; active: boolean }) {
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState<Note[] | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return
    setNotes(null)
    supabase.rpc('my_notifications', { p_limit: 12 }).then(async ({ data }) => {
      setNotes((data as Note[]) || [])
      await supabase.rpc('mark_notifications_read')
      refreshUnread()
    })
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  function go(n: Note) {
    setOpen(false)
    navigate(n.kind === 'follow' || !n.post_id ? `/community/u/${n.username}` : `/community/p/${n.post_id}`)
  }

  return (
    <div className="note-menu" ref={box}>
      <button
        className={'nav-icon' + (open || active ? ' on' : '')}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Notifications${unread ? `, ${unread} new` : ''}`}
        onClick={() => setOpen((o) => !o)}
      >
        <Bell size={20} />
        {unread ? <span className="hdr-badge">{unread > 99 ? '99+' : unread}</span> : null}
      </button>
      {open ? (
        <div className="note-drop" role="dialog" aria-label="Notifications">
          <div className="note-drop-head"><b>Notifications</b></div>
          <div className="note-drop-list">
            {notes === null ? <p className="empty"><Loader2 size={16} className="spin" /> Loading…</p> : notes.length === 0 ? (
              <p className="muted note-drop-empty">When people like your posts, comment, or follow you, you'll see it here.</p>
            ) : notes.map((n) => (
              <button key={n.id} type="button" className={'note-drop-item' + (n.is_read ? '' : ' unread')} onClick={() => go(n)}>
                <Avatar src={n.avatar_url} name={n.display_name} size={36} />
                <span className="note-drop-text">
                  <b>{n.display_name}</b> {what(n)}
                  <small>{ago(n.created_at)}</small>
                </span>
                {n.post_id && n.post_photo ? <img className="note-drop-thumb" src={n.post_photo} alt="" /> : null}
              </button>
            ))}
          </div>
          <Link className="note-drop-all" to="/community/notifications" onClick={() => setOpen(false)}>See all notifications</Link>
        </div>
      ) : null}
    </div>
  )
}

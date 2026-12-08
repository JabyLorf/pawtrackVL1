// PawTrack — phone notifications (Android app) through Firebase Cloud Messaging.
//
// Called by database triggers (see supabase/push-notifications.sql) with
//   {"source": "inbox_messages" | "notifications" | "messages", "id": "<row id>"}
// The function loads that row itself and pushes it once (public.push_log), and
// only if it is less than 10 minutes old, so calling it from outside can't send
// anything that didn't really happen. Deployed without JWT check for the trigger.
//
// Secret (Supabase dashboard → Edge Functions → Secrets):
//   FCM_SERVICE_ACCOUNT   the Firebase service account JSON (Project settings →
//                         Service accounts → Generate new private key).

import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

type Push = { userIds: string[]; title: string; body: string; url: string }
type ServiceAccount = { project_id: string; client_email: string; private_key: string; token_uri?: string }

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const short = (s: unknown, n = 140) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim()
  return t.length > n ? t.slice(0, n - 1) + '…' : t
}

const INBOX_TITLE: Record<string, string> = {
  adoption: 'New adoption application',
  donation: 'New donation to confirm',
  contact: 'New message',
  staff: 'New staff application',
  report: 'New community report',
}

const NOTIF_TEXT: Record<string, string> = {
  like: 'liked your post.',
  comment: 'commented on your post.',
  reply: 'replied to your comment.',
  follow: 'started following you.',
  repost: 'reposted your post.',
}

// ---- Google access token (cached while the function stays warm) -------------
let cached: { token: string; until: number } | null = null

const b64url = (data: ArrayBuffer | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function accessToken(sa: ServiceAccount) {
  if (cached && cached.until > Date.now() + 60_000) return cached.token
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const now = Math.floor(Date.now() / 1000)
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token'
  const unsigned = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64url(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: tokenUri,
    iat: now,
    exp: now + 3600,
  }))
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned))
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` }),
  })
  const data = await res.json()
  if (!res.ok || !data.access_token) throw new Error(`Google token error ${res.status}: ${JSON.stringify(data).slice(0, 200)}`)
  cached = { token: data.access_token, until: Date.now() + (Number(data.expires_in) || 3600) * 1000 }
  return cached.token
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  let input: { source?: string; id?: string }
  try {
    input = await req.json()
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }
  const source = String(input.source || '')
  const id = String(input.id || '')
  if (!['inbox_messages', 'notifications', 'messages'].includes(source) || !/^[0-9a-f-]{36}$/i.test(id)) {
    return json({ error: 'Bad request' }, 400)
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: row } = await db.from(source).select('*').eq('id', id).maybeSingle()
  if (!row) return json({ skipped: 'not found' })
  if (Date.now() - new Date(row.created_at).getTime() > 10 * 60_000) return json({ skipped: 'too old' })

  // Work out who gets what.
  let push: Push | null = null
  if (source === 'inbox_messages') {
    const { data: staff } = await db.from('profiles').select('id').in('role', ['staff', 'admin']).eq('status', 'active')
    push = {
      userIds: (staff || []).map((s) => s.id),
      title: INBOX_TITLE[row.kind] || 'New inbox message',
      body: short(row.subject || row.name || row.body),
      url: '/ops/inbox',
    }
  } else if (source === 'notifications') {
    if (row.actor_id && row.actor_id === row.user_id) return json({ skipped: 'self' })
    const { data: actor } = await db.from('profiles').select('display_name, username').eq('id', row.actor_id).maybeSingle()
    const who = actor?.display_name || 'Someone'
    push = {
      userIds: [row.user_id],
      title: 'PawTrack Community',
      body: `${who} ${NOTIF_TEXT[row.kind] || 'interacted with you.'}`,
      url: row.kind === 'follow' || !row.post_id ? `/community/u/${actor?.username || ''}` : `/community/p/${row.post_id}`,
    }
  } else {
    const [{ data: members }, { data: sender }, { data: convo }] = await Promise.all([
      db.from('conversation_members').select('user_id').eq('conversation_id', row.conversation_id),
      db.from('profiles').select('display_name').eq('id', row.sender_id).maybeSingle(),
      db.from('conversations').select('is_group, title').eq('id', row.conversation_id).maybeSingle(),
    ])
    const name = sender?.display_name || 'New message'
    push = {
      userIds: (members || []).map((m) => m.user_id).filter((u) => u !== row.sender_id),
      title: convo?.is_group && convo.title ? `${name} · ${convo.title}` : name,
      body: row.kind === 'post' ? 'Shared a post with you.' : short(row.body) || 'Sent you a message.',
      url: `/messages/${row.conversation_id}`,
    }
  }
  if (!push.userIds.length) return json({ skipped: 'no recipients' })

  const { data: tokens } = await db.from('device_tokens').select('token').in('user_id', push.userIds)
  if (!tokens?.length) return json({ skipped: 'no phones' })

  // Push each row only once.
  const { error: dup } = await db.from('push_log').insert({ source, row_id: id })
  if (dup) return json({ skipped: 'already sent' })

  let sa: ServiceAccount
  try {
    sa = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') || '')
  } catch {
    console.error('send-push: FCM_SERVICE_ACCOUNT is missing or not valid JSON')
    return json({ error: 'Push is not set up' }, 500)
  }

  let sent = 0
  try {
    const bearer = await accessToken(sa)
    for (const { token } of tokens) {
      const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: push.title, body: push.body },
            data: { url: push.url },
            android: { priority: 'high', notification: { channel_id: 'pawtrack', sound: 'default' } },
          },
        }),
      })
      if (res.ok) { sent++; continue }
      const err = await res.text()
      // The app was uninstalled or the phone signed out: forget this phone.
      if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/i.test(err)) {
        await db.from('device_tokens').delete().eq('token', token)
      } else {
        console.error(`send-push: FCM ${res.status}: ${err.slice(0, 300)}`)
      }
    }
  } catch (e) {
    console.error('send-push:', e instanceof Error ? e.message : e)
    return json({ error: 'Push failed' }, 500)
  }
  console.log(`send-push: ${source} ${id} → ${sent}/${tokens.length} phones`)
  return json({ sent })
})

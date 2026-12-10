// PawTrack — email for the staff inbox.
//
// Two jobs, one function (deployed without JWT check; each job checks access):
//
//  1. {"id": "<inbox message id>"}  — sent by a database trigger for every new
//     inbox message. Emails it to the admin with Reply-To set to the sender.
//     Only real, not-yet-emailed rows are sent, so it can't be used for spam.
//
//  2. {"action": "reply", "message_id": "...", "body": "..."}  — sent by the
//     staff Inbox with the signed-in user's token. Emails the reply to the
//     person who wrote in and records it in public.inbox_replies.
//     Only active staff/admins can do this.
//
//  3. {"donation_id": "...", "event": "received" | "confirmed"}  — sent by a
//     database trigger. Emails the donor a thank-you (once per event).
//
// Secrets (Supabase dashboard → Edge Functions → Secrets):
//   GMAIL_APP_PASSWORD  App password of the admin Gmail (recommended). Emails
//                       are sent through smtp.gmail.com as ADMIN_EMAIL, so both
//                       notifications and replies work.
//   ADMIN_EMAIL         optional, default pawtrackoso@gmail.com
//   RESEND_API_KEY      optional fallback for notifications only (Resend
//                       without a domain can only email its own account).
//   SITE_URL            optional, default https://pawtrackoso.com (logo, links, buttons).

import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import nodemailer from 'npm:nodemailer@6.9.16'

type Mail = { to: string; subject: string; text: string; html: string; replyTo?: string }

// Read on every request so changed secrets apply without a redeploy.
const env = () => ({
  ADMIN_EMAIL: (Deno.env.get('ADMIN_EMAIL') || 'pawtrackoso@gmail.com').trim(),
  GMAIL_APP_PASSWORD: (Deno.env.get('GMAIL_APP_PASSWORD') || '').replace(/\s+/g, ''),
  RESEND_API_KEY: (Deno.env.get('RESEND_API_KEY') || '').trim(),
  SITE_URL: (Deno.env.get('SITE_URL') || 'https://pawtrackoso.com').trim().replace(/\/$/, ''),
})

const KIND_LABEL: Record<string, string> = {
  contact: 'Contact message',
  adoption: 'Adoption application',
  donation: 'Donation',
  staff: 'Staff application',
  report: 'Community report',
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const short = (s: unknown, n = 120) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim()
  return t.length > n ? t.slice(0, n - 1) + '…' : t
}

const looksLikeEmail = (s: string | null | undefined) => !!s && /^[^\s@]+@[^\s@]+$/.test(s.trim())

async function sendMail(mail: Mail): Promise<string | null> {
  const { ADMIN_EMAIL, GMAIL_APP_PASSWORD, RESEND_API_KEY } = env()
  if (GMAIL_APP_PASSWORD) {
    try {
      const transport = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: { user: ADMIN_EMAIL, pass: GMAIL_APP_PASSWORD },
      })
      await transport.sendMail({ from: `Ormoc Strays Oasis · PawTrack <${ADMIN_EMAIL}>`, ...mail })
      return null
    } catch (e) {
      return `Gmail: ${e instanceof Error ? e.message : String(e)}`
    }
  }
  if (RESEND_API_KEY && mail.to.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${RESEND_API_KEY}` },
      body: JSON.stringify({
        from: 'PawTrack <onboarding@resend.dev>',
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
      }),
    })
    return res.ok ? null : `Resend ${res.status}: ${await res.text()}`
  }
  return 'Email is not set up: add the GMAIL_APP_PASSWORD secret (Edge Functions → Secrets).'
}

// ---- Email design ------------------------------------------------------------
// Table layout with inline styles: the only kind Gmail, Outlook and phone mail
// apps all show the same way.
const C = { brand: '#0f766e', brandDark: '#0b5952', light: '#e7f3f1', accent: '#f59e0b', ink: '#101c1a', soft: '#3e4f4b', muted: '#667873', line: '#e3e8e6', bg: '#f5f7f6' }
const FONT = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif"

type Layout = {
  label: string          // small line above the title
  title: string
  preheader: string      // preview text shown in the inbox list
  inner: string          // body HTML
  button?: { text: string; url: string }
  foot?: string          // extra footer line (HTML)
}

function layout({ label, title, preheader, inner, button, foot }: Layout) {
  const { SITE_URL, ADMIN_EMAIL } = env()
  const cta = button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 4px"><tr><td style="border-radius:8px;background:${C.brand}">
         <a href="${esc(button.url)}" style="display:inline-block;padding:12px 22px;${FONT};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px">${esc(button.text)}</a>
       </td></tr></table>`
    : ''
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${C.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}"><tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px">
    <tr><td style="padding:0 4px 14px">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="vertical-align:middle"><img src="${SITE_URL}/icon-192.png" width="40" height="40" alt="PawTrack" style="display:block;border:0;border-radius:10px"></td>
        <td style="vertical-align:middle;padding-left:12px;${FONT}">
          <div style="font-size:17px;font-weight:700;color:${C.ink};line-height:1.2">Ormoc Strays Oasis</div>
          <div style="font-size:12px;color:${C.muted};line-height:1.4">PawTrack · Shelter Management System</div>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="background:#ffffff;border:1px solid ${C.line};border-top:4px solid ${C.brand};border-radius:12px;padding:30px 32px;${FONT};font-size:15px;line-height:1.6;color:${C.soft}">
      <div style="font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${C.brand};margin:0 0 6px">${esc(label)}</div>
      <h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;font-weight:700;color:${C.ink}">${esc(title)}</h1>
      ${inner}
      ${cta}
    </td></tr>
    <tr><td style="padding:20px 8px 0;${FONT};font-size:12px;line-height:1.6;color:${C.muted};text-align:center">
      ${foot ? `<div style="margin:0 0 8px">${foot}</div>` : ''}
      <div><b style="color:${C.soft}">Ormoc Strays Oasis</b> · Ormoc City Dog Pound, Brgy. Cagbuhangin, Ormoc City, Leyte</div>
      <div><a href="${SITE_URL}" style="color:${C.brand};text-decoration:none">${SITE_URL.replace(/^https?:\/\//, '')}</a> · <a href="mailto:${ADMIN_EMAIL}" style="color:${C.brand};text-decoration:none">${ADMIN_EMAIL}</a></div>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`
}

const p = (html: string) => `<p style="margin:0 0 14px">${html}</p>`

const box = (text: string) =>
  `<div style="background:${C.bg};border:1px solid ${C.line};border-radius:10px;padding:16px 18px;margin:0 0 4px;color:${C.ink};white-space:pre-wrap">${esc(text)}</div>`

/** Label / value rows, like a receipt. Values are escaped. */
const details = (rows: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px;border:1px solid ${C.line};border-radius:10px;border-collapse:separate">
    ${rows.map(([k, v], i) => `<tr>
      <td style="padding:10px 16px;${i ? `border-top:1px solid ${C.line};` : ''}font-size:13px;color:${C.muted};width:38%;vertical-align:top">${esc(k)}</td>
      <td style="padding:10px 16px;${i ? `border-top:1px solid ${C.line};` : ''}font-size:14px;color:${C.ink};font-weight:600;vertical-align:top">${esc(v)}</td>
    </tr>`).join('')}
  </table>`

const signature = () =>
  `<p style="margin:20px 0 0">With gratitude,<br><b style="color:${C.ink}">The Ormoc Strays Oasis Team</b></p>`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  let input: Record<string, unknown>
  try {
    input = await req.json()
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }

  const { ADMIN_EMAIL, SITE_URL } = env()
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  // ---- 2. Staff reply -------------------------------------------------------
  if (input.action === 'reply') {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    const { data: auth } = await db.auth.getUser(token)
    if (!auth?.user) return json({ error: 'Please sign in again.' }, 401)
    const { data: me } = await db.from('profiles').select('id, display_name, role, status').eq('id', auth.user.id).maybeSingle()
    if (!me || me.status !== 'active' || !['staff', 'admin'].includes(me.role)) {
      return json({ error: 'Only staff can reply.' }, 403)
    }

    const messageId = String(input.message_id || '')
    const body = String(input.body || '').trim()
    if (!body) return json({ error: 'Write a reply first.' }, 400)
    if (body.length > 5000) return json({ error: 'The reply is too long.' }, 400)

    const { data: msg } = await db.from('inbox_messages').select('*').eq('id', messageId).maybeSingle()
    if (!msg) return json({ error: 'Message not found.' }, 404)
    if (!looksLikeEmail(msg.email)) return json({ error: 'This person did not leave an email address.' }, 400)

    const quoted = String(msg.body).split('\n').map((l) => '> ' + l).join('\n')
    const subject = /^re:/i.test(msg.subject) ? msg.subject : `Re: ${msg.subject}`
    const err = await sendMail({
      to: msg.email.trim(),
      replyTo: ADMIN_EMAIL,
      subject,
      text: `${body}\n\n${me.display_name}\nOrmoc Strays Oasis\n${SITE_URL}\n\nOn ${new Date(msg.created_at).toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' })}, you wrote:\n${quoted}`,
      html: layout({
        label: 'Reply from Ormoc Strays Oasis',
        title: subject,
        preheader: short(body, 120),
        inner: `<div style="color:${C.ink};white-space:pre-wrap;margin:0 0 6px">${esc(body)}</div>
          <p style="margin:20px 0 0">Kind regards,<br><b style="color:${C.ink}">${esc(me.display_name)}</b><br><span style="font-size:13px;color:${C.muted}">Ormoc Strays Oasis</span></p>
          <div style="margin:26px 0 0;padding:16px 0 0;border-top:1px solid ${C.line}">
            <div style="font-size:12px;color:${C.muted};margin:0 0 6px">On ${esc(new Date(msg.created_at).toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }))}, you wrote:</div>
            <div style="border-left:3px solid ${C.line};padding-left:12px;font-size:14px;color:${C.muted};white-space:pre-wrap">${esc(msg.body)}</div>
          </div>`,
        foot: 'Simply reply to this email to continue the conversation.',
      }),
    })
    if (err) return json({ error: err }, 502)

    const { data: saved } = await db
      .from('inbox_replies')
      .insert({ message_id: msg.id, body, sent_by: me.id, sent_by_name: me.display_name })
      .select('*')
      .single()
    await db.from('inbox_messages').update({ read: true }).eq('id', msg.id)
    return json({ sent: true, reply: saved })
  }

  // ---- 3. Thank-you email to a donor --------------------------------------
  if (input.donation_id) {
    const donationId = String(input.donation_id)
    const event = input.event === 'confirmed' ? 'confirmed' : 'received'
    const column = event === 'confirmed' ? 'confirmed_email_at' : 'thanked_at'
    // Claim it so each email goes out once, and only in the right state.
    let q = db.from('donations').update({ [column]: new Date().toISOString() }).eq('id', donationId).is(column, null)
    q = event === 'confirmed' ? q.eq('status', 'confirmed') : q.neq('status', 'rejected')
    const { data: d, error: claimErr } = await q.select('*').maybeSingle()
    if (claimErr) return json({ error: claimErr.message }, 500)
    if (!d) return json({ skipped: true })
    if (!looksLikeEmail(d.email)) return json({ skipped: true })

    const goods = d.method === 'In-kind Donation'
    const amount = '₱' + Number(d.amount).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    const who = d.anonymous || !d.name || d.name === 'Anonymous' ? 'Friend' : String(d.name).split(' ')[0]
    const confirmed = event === 'confirmed'
    const how = d.delivery === 'Pick up'
      ? 'Our staff will contact you to arrange the pick-up.'
      : d.delivery === 'Drop off'
        ? 'You may drop it off at the Ormoc City Dog Pound, Brgy. Cagbuhangin, any day from 9:00 AM to 10:00 PM.'
        : ''
    const subject = confirmed
      ? 'Your donation to Ormoc Strays Oasis has been confirmed'
      : 'Thank you for your donation to Ormoc Strays Oasis'
    const dated = new Date(d.created_at || Date.now()).toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' })
    const rows: [string, string][] = goods
      ? [['Donation', d.items || 'Food and supplies'], ['Delivery', d.delivery || '—'], ['Date', dated], ['Status', confirmed ? 'Received' : 'Awaiting delivery']]
      : [['Amount', amount], ['Payment method', d.method], ...(d.reference_no ? [['Reference no.', String(d.reference_no)] as [string, string]] : []),
         ['Purpose', d.purpose || 'General support'], ['Date', dated], ['Status', confirmed ? 'Confirmed' : 'Being verified']]
    const intro = confirmed
      ? goods
        ? 'We are happy to let you know that we have received your donation. It goes straight to the dogs in our care.'
        : 'We are happy to let you know that your donation has been verified and recorded. Here are the details for your records:'
      : goods
        ? `Thank you for pledging food and supplies for our dogs. ${how} We will email you again once the items are received.`.trim()
        : 'Thank you for supporting our shelter. We have recorded your donation, and our staff will verify it against the payment record shortly. We will email you again once it is confirmed.'
    const closing = 'Your generosity helps us feed, treat and rehome the dogs at the Ormoc City Dog Pound. Because of you, they get a second chance at a loving home.'
    const text = [
      `Dear ${who},`, '', intro, '',
      ...rows.map(([k, v]) => `${k}: ${v}`), '',
      closing, '',
      'With gratitude,', 'The Ormoc Strays Oasis Team', SITE_URL,
    ].join('\n')
    const err = await sendMail({
      to: d.email.trim(),
      replyTo: ADMIN_EMAIL,
      subject,
      text,
      html: layout({
        label: confirmed ? 'Donation confirmed' : 'Donation received',
        title: confirmed ? 'Your donation is confirmed' : 'Thank you for your kindness',
        preheader: confirmed ? `We have confirmed your donation${goods ? '' : ` of ${amount}`}. Thank you!` : 'We have recorded your donation and will confirm it shortly.',
        inner: p(`Dear ${esc(who)},`) + p(esc(intro)) + details(rows) + p(esc(closing)) + signature(),
        button: { text: 'Meet our dogs', url: `${SITE_URL}/adopt` },
        foot: 'Questions about your donation? Just reply to this email.',
      }),
    })
    if (err) {
      await db.from('donations').update({ [column]: null }).eq('id', donationId)
      return json({ error: err }, 502)
    }
    return json({ sent: true })
  }

  // ---- 1. New message notification -----------------------------------------
  const id = String(input.id || '')
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Missing id' }, 400)

  // Claim the row so it is emailed once, even if called twice.
  const { data: msg, error } = await db
    .from('inbox_messages')
    .update({ notified_at: new Date().toISOString() })
    .eq('id', id)
    .is('notified_at', null)
    .select('*')
    .maybeSingle()
  if (error) return json({ error: error.message }, 500)
  if (!msg) return json({ skipped: true })

  const kind = KIND_LABEL[msg.kind] || 'Message'
  const sender = looksLikeEmail(msg.email) ? msg.email.trim() : ''
  const isReport = msg.kind === 'report'
  const received = new Date(msg.created_at || Date.now()).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })

  const err = await sendMail({
    to: ADMIN_EMAIL,
    replyTo: sender || undefined,
    subject: `[PawTrack] ${msg.subject}`,
    text: [`${kind} from ${msg.name}`, `Email: ${sender || '(not given)'}`, `Received: ${received}`, '', msg.body, '', `${SITE_URL}${isReport ? '/ops/reports' : '/ops/inbox'}`].join('\n'),
    html: layout({
      label: `New ${kind.toLowerCase()}`,
      title: msg.subject,
      preheader: `${msg.name}: ${short(msg.body, 110)}`,
      inner: details([['From', msg.name || '—'], ['Email', sender || 'Not given'], ['Received', received]]) + box(msg.body),
      button: { text: isReport ? 'Review on the Reports page' : 'Open the staff inbox', url: `${SITE_URL}${isReport ? '/ops/reports' : '/ops/inbox'}` },
      foot: sender ? 'Reply to this email to answer them directly.' : 'They did not leave an email address.',
    }),
  })

  if (err) {
    // Let a later retry send it.
    await db.from('inbox_messages').update({ notified_at: null }).eq('id', id)
    return json({ error: err }, 502)
  }
  return json({ sent: true })
})

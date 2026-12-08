// PawTrack — name ideas for a new intake (staff only).
//
// POST {"photo"?: "<base64 jpeg>", "photo_url"?: "https://…", "sex"?, "age"?, "color"?, "size"?}
// with the signed-in staff member's token. Returns {"names": [...], "source": "ai" | "list"}.
//
// Names already used in the Pet Register or Intake are never suggested again.
// The AI only gets the dog's photo and the basic form fields (no personal data).
// The AI is Google Gemini (free tier). If GEMINI_API_KEY is not set, or the AI
// is unavailable, names come from a built-in list instead, so the button still works.
//
// Secrets (Supabase dashboard → Edge Functions → Secrets):
//   GEMINI_API_KEY   optional; key from Google AI Studio, turns on photo-based ideas.
//   GEMINI_MODEL     optional; defaults to Google's current Flash-Lite model.

import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const COUNT = 5

const FALLBACK = [
  'Mais', 'Bantay', 'Kisses', 'Tisoy', 'Ganda', 'Tala', 'Bituin', 'Ulan', 'Bayani', 'Bunso',
  'Kape', 'Choco', 'Mocha', 'Mango', 'Ube', 'Biko', 'Puto', 'Siopao', 'Turon', 'Kalamansi',
  'Mabuhay', 'Ligaya', 'Dalisay', 'Liwayway', 'Sinag', 'Hiraya', 'Amihan', 'Habagat', 'Alon', 'Isla',
  'Lucky', 'Buddy', 'Bella', 'Max', 'Luna', 'Coco', 'Milo', 'Daisy', 'Rocky', 'Bruno',
  'Peanut', 'Cookie', 'Ginger', 'Pepper', 'Hazel', 'Maple', 'Honey', 'Biscuit', 'Toffee', 'Nutmeg',
  'Shadow', 'Storm', 'Sunny', 'Sky', 'Snow', 'Smokey', 'Rusty', 'Copper', 'Blaze', 'Ash',
  'Tiny', 'Chunky', 'Patches', 'Freckles', 'Spot', 'Socks', 'Boots', 'Scout', 'Ranger', 'Hope',
  'Joy', 'Faith', 'Chance', 'Brave', 'Happy', 'Pogi', 'Ormy', 'Lakas', 'Tapang', 'Saya',
]

const shuffle = <T,>(a: T[]) => {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

const key = (s: string) => s.trim().toLowerCase()
const clean = (s: unknown, max = 40) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  const { data: auth } = await db.auth.getUser(token)
  if (!auth?.user) return json({ error: 'Please sign in again.' }, 401)
  const { data: me } = await db.from('profiles').select('role, status').eq('id', auth.user.id).maybeSingle()
  if (!me || me.status !== 'active' || !['staff', 'admin'].includes(me.role)) {
    return json({ error: 'Only staff can use name suggestions.' }, 403)
  }

  let input: Record<string, unknown>
  try {
    input = await req.json()
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }

  // Every name already in the Pet Register or Intake.
  const [dogs, intakes] = await Promise.all([
    db.from('dogs').select('name'),
    db.from('intakes').select('name'),
  ])
  const used = new Set<string>(
    [...(dogs.data || []), ...(intakes.data || [])].map((r: { name: string }) => key(r.name || '')).filter(Boolean),
  )
  const fresh = (names: string[]) => {
    const seen = new Set<string>()
    return names.filter((n) => {
      const k = key(n)
      if (!k || used.has(k) || seen.has(k)) return false
      seen.add(k)
      return true
    })
  }
  const fromList = () => fresh(shuffle(FALLBACK)).slice(0, COUNT)

  const apiKey = (Deno.env.get('GEMINI_API_KEY') || '').trim()
  if (!apiKey) return json({ names: fromList(), source: 'list' })

  const details = [
    ['Sex', clean(input.sex)], ['Age', clean(input.age)], ['Color', clean(input.color)], ['Size', clean(input.size)],
  ].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n')

  // The photo: the newly picked one (base64), or the saved one from our own storage.
  let photo = typeof input.photo === 'string' ? input.photo.replace(/^data:[^,]+,/, '') : ''
  if (photo.length > 4_000_000) photo = ''
  const storage = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/dog-photos/`
  if (!photo && typeof input.photo_url === 'string' && input.photo_url.startsWith(storage)) {
    try {
      const r = await fetch(input.photo_url)
      if (r.ok) {
        const bytes = new Uint8Array(await r.arrayBuffer())
        if (bytes.length < 3_000_000) {
          let bin = ''
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
          photo = btoa(bin)
        }
      }
    } catch { /* no photo then */ }
  }

  const prompt =
    `Suggest ${COUNT + 5} short, friendly names for this rescued dog at Ormoc Strays Oasis, a dog shelter in Ormoc City, Philippines.` +
    (photo ? ' Base them on how the dog looks in the photo.' : '') +
    (details ? `\n\nWhat staff entered:\n${details}` : '') +
    '\n\nMix English and Filipino/Visayan names. One or two words each, easy to call out. No offensive or joke names.' +
    `\nDo not use any of these names, they are already taken: ${[...used].slice(0, 400).join(', ') || '(none)'}`

  const parts: unknown[] = []
  if (photo) parts.push({ inline_data: { mime_type: 'image/jpeg', data: photo } })
  parts.push({ text: prompt })
  // Quick answers: name ideas don't need Gemini's slower "thinking" mode.
  const request = (fast: boolean) => JSON.stringify({
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: { type: 'OBJECT', properties: { names: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['names'] },
      ...(fast ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    },
  })
  const started = Date.now()

  // GEMINI_MODEL (optional secret) overrides; otherwise Google's current Flash model.
  const models = [(Deno.env.get('GEMINI_MODEL') || '').trim(), 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest'].filter(Boolean)
  const attempts = models.flatMap((model) => [{ model, fast: true }, { model, fast: false }])
  const skipSlow = (model: string) => {
    const i = attempts.findIndex((a) => a.model === model && !a.fast)
    if (i >= 0) attempts.splice(i, 1)
  }
  for (const { model, fast } of attempts) {
    const left = 25_000 - (Date.now() - started)
    if (left < 3_000) break
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: request(fast),
        signal: AbortSignal.timeout(Math.min(left, 10_000)),
      })
      if (!r.ok) {
        const msg = (await r.text()).slice(0, 300)
        console.error(`suggest-names: ${model}${fast ? ' (fast)' : ''} returned ${r.status}: ${msg}`)
        // Model not available, or busy right now: try the next one.
        if (r.status === 404 || r.status === 429 || r.status === 503) { if (fast) skipSlow(model); continue }
        if (r.status === 400 && fast) continue // this model may not accept the thinking setting
        break // bad key, quota used up, etc.
      }
      const data = await r.json()
      const text = (data?.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || '').join('')
      const parsed = JSON.parse(text) as { names?: unknown[] }
      const names = fresh((parsed.names || []).map((n) => clean(n, 30)).filter((n) => n.length >= 2)).slice(0, COUNT)
      if (!names.length) break
      if (names.length < COUNT) names.push(...fromList().filter((n) => !names.some((m) => key(m) === key(n))).slice(0, COUNT - names.length))
      console.log(`suggest-names: ${model} answered in ${Date.now() - started} ms`)
      return json({ names, source: 'ai' })
    } catch (e) {
      const timedOut = e instanceof Error && /timed out|abort/i.test(e.name + e.message)
      console.error(`suggest-names: ${model}${fast ? ' (fast)' : ''} failed:`, e instanceof Error ? e.message : e)
      if (timedOut) { if (fast) skipSlow(model); continue }
      break
    }
  }
  return json({ names: fromList(), source: 'list' })
})

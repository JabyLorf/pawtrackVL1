import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { isoDay } from '../lib/csv'
import { DownloadButton, monthOf } from '../components/DownloadButton'
import { ago, calendarDaysSince, dogMatches, localDate, inCare, isListed, peso, statusClass, textMatches } from '../lib/utils'
import type { Activity, Adoption, Dog, DogStatus, Donation, InboxMessage, Profile } from '../types'
import { ADD_STATUSES, AGES, DEATH_CAUSES, INTAKE_REASONS, SEXES, SIZES, type DeathCause, type Intake, type IntakeReason } from '../types'
import { DogPeek } from '../components/DogPeek'
import { SquareCropper } from '../components/SquareCropper'
import { SummaryReport } from '../components/SummaryReport'
import { DogPhoto } from '../components/DogCard'
import { useDevice } from '../context/DeviceContext'
import { useAuth } from '../context/AuthContext'
import { Modal } from '../components/Modal'
import { ConfirmDialog, useConfirm } from '../components/ConfirmDialog'
import { useLeaveGuard } from '../components/useLeaveGuard'
import { ClipboardList, FileBarChart, HandCoins, Lightbulb, Package, HeartHandshake, Inbox, PawPrint, Stethoscope, Tag, UserCheck, UserX, X, Reply, Users, Check, Loader2, Send, Trash2, RotateCcw, Plus, CheckCircle2, Image as ImageIcon, Pencil, Sparkles } from 'lucide-react'

function Kpi({ icon, n, l, tone, to }: { icon: ReactNode; n: ReactNode; l: string; tone?: 'warn' | 'muted'; to?: string }) {
  const cls = 'kpi' + (tone ? ' ' + tone : '') + (to ? ' kpi-link' : '')
  const inner = (
    <>
      <span className="kpi-icon">{icon}</span>
      <div className="n">{n}</div>
      <div className="l">{l}</div>
    </>
  )
  return to ? <Link className={cls} to={to}>{inner}</Link> : <div className={cls}>{inner}</div>
}

export function DashboardPage() {
  const [dogs, setDogs] = useState<Dog[]>([])
  const [adoptions, setAdoptions] = useState<Adoption[]>([])
  const [donations, setDonations] = useState<Donation[]>([])
  const [unread, setUnread] = useState(0)
  const [log, setLog] = useState<Activity[]>([])
  const [openIntakes, setOpenIntakes] = useState<Intake[]>([])
  const [showSummary, setShowSummary] = useState(false)

  useEffect(() => {
    supabase.from('intakes').select('*').is('moved_at', null).then(({ data }) => setOpenIntakes((data as Intake[]) || []))
    supabase.from('dogs').select('*').then(({ data }) => setDogs((data as Dog[]) || []))
    supabase.from('adoptions').select('*').then(({ data }) => setAdoptions((data as Adoption[]) || []))
    supabase.from('donations').select('*').then(({ data }) => setDonations((data as Donation[]) || []))
    supabase.rpc('my_unread_inbox').then(({ data }) => setUnread(Number(data) || 0))
    supabase.from('activity_log').select('*').order('created_at', { ascending: false }).limit(6).then(({ data }) => setLog((data as Activity[]) || []))
  }, [])

  const care = dogs.filter(inCare)
  const available = dogs.filter((d) => d.status === 'Available').length
  // Intake records plus registered dogs that can't be adopted right now (surrendered, fostered, hidden).
  const inIntake = openIntakes.length + care.filter((d) => !isListed(d)).length
  const adopted = dogs.filter((d) => d.status === 'Adopted').length
  const deceased = dogs.filter((d) => d.status === 'Deceased').length
  const pendingApps = adoptions.filter((a) => a.status === 'pending').length
  const donated = donations.filter((d) => d.status === 'confirmed' && d.method !== 'In-kind Donation').reduce((s, d) => s + Number(d.amount), 0)
  const counts: Record<string, number> = {}
  dogs.forEach((d) => { counts[d.status] = (counts[d.status] || 0) + 1 })
  const max = Math.max(1, ...Object.values(counts))

  // ---- Decision support: turn the records into things to act on ----------
  const noRabies = care.filter((d) => !d.anti_rabies).length + openIntakes.filter((i) => !i.anti_rabies).length
  const notSpayed = care.filter((d) => !d.spayed).length + openIntakes.filter((i) => !i.spayed).length
  const waiting = dogs.filter((d) => d.status === 'Available').sort((a, b) => (a.intake_at < b.intake_at ? -1 : 1)).slice(0, 3)
  const approved = adoptions.filter((a) => a.status === 'approved') as (Adoption & { decided_at: string | null })[]
  const stays = approved.map((a) => {
    const d = dogs.find((x) => x.id === a.dog_id)
    return d && a.decided_at ? calendarDaysSince(d.intake_at) - calendarDaysSince(a.decided_at) : null
  }).filter((n): n is number => n !== null && n >= 0)
  const avgStay = stays.length ? Math.round(stays.reduce((a, b) => a + b, 0) / stays.length) : null
  // Arrivals (dogs + open intakes) and adoptions for the last 6 months.
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (5 - i))
    return { key: isoDay(d).slice(0, 7), label: d.toLocaleDateString('en-PH', { month: 'short' }) }
  })
  const trend = months.map((m) => ({
    ...m,
    arrived: dogs.filter((d) => !d.recorded_from && isoDay(d.intake_at).startsWith(m.key)).length + openIntakes.filter((i) => isoDay(i.intake_at).startsWith(m.key)).length,
    adopted: approved.filter((a) => isoDay(a.decided_at).startsWith(m.key)).length
      + dogs.filter((d) => d.status === 'Adopted' && !approved.some((a) => a.dog_id === d.id) && isoDay(d.adopted_at).startsWith(m.key)).length,
  }))
  const trendMax = Math.max(1, ...trend.flatMap((t) => [t.arrived, t.adopted]))
  const arrived6 = trend.reduce((n, t) => n + t.arrived, 0)
  const adopted6 = trend.reduce((n, t) => n + t.adopted, 0)
  const insights: { tone: 'warn' | 'ok' | 'info'; text: string; to?: string; cta?: string }[] = []
  if (noRabies) insights.push({ tone: 'warn', text: `${noRabies} dog${noRabies === 1 ? '' : 's'} in the shelter (including intake) ${noRabies === 1 ? 'has' : 'have'} no anti-rabies vaccine on record.` })
  if (pendingApps) insights.push({ tone: 'warn', text: `${pendingApps} adoption application${pendingApps === 1 ? ' is' : 's are'} waiting for a decision.`, to: '/ops/adoptions', cta: 'Review' })
  if (notSpayed) insights.push({ tone: 'info', text: `${notSpayed} dog${notSpayed === 1 ? '' : 's'} in the shelter (including intake) ${notSpayed === 1 ? 'is' : 'are'} not yet spayed or neutered. Consider them for the next spay/neuter schedule.` })
  if (waiting.length && calendarDaysSince(waiting[0].intake_at) >= 30) insights.push({ tone: 'info', text: `Longest waiting for a home: ${waiting.map((d) => `${d.name} (${calendarDaysSince(d.intake_at)} days)`).join(', ')}. Consider featuring them on the Community feed.`, to: '/community/new', cta: 'Post' })
  if (arrived6 > adopted6 && arrived6 > 0) insights.push({ tone: 'info', text: `In the last 6 months, ${arrived6} dog${arrived6 === 1 ? '' : 's'} arrived and ${adopted6} ${adopted6 === 1 ? 'was' : 'were'} adopted. The shelter is filling up faster than dogs go home; plan space, food and adoption drives.` })
  if (!insights.length) insights.push({ tone: 'ok', text: 'Nothing needs attention right now. Vaccinations, applications and adoptions are up to date.' })

  return (
    <div>
      <div className="page-head-row">
        <h1 className="page-h1">Dashboard</h1>
        <button className="btn btn-primary btn-sm" type="button" onClick={() => setShowSummary(true)}><FileBarChart size={16} /> Summary report</button>
      </div>
      <p className="page-sub">A quick look at the shelter today.</p>
      {showSummary ? <SummaryReport onClose={() => setShowSummary(false)} /> : null}
      <div className="kpi-grid">
        {/* Every dog at the shelter: the Pet Register plus dogs still on the Intake list. */}
        <Kpi icon={<PawPrint size={18} />} n={care.length + openIntakes.length} l="Dogs in care" to="/ops/intake" />
        <Kpi icon={<Tag size={18} />} n={available} l="Available for adoption" to="/ops/dogs" />
        <Kpi icon={<ClipboardList size={18} />} n={pendingApps} l="Pending applications" tone="warn" to="/ops/adoptions" />
        <Kpi icon={<ClipboardList size={18} />} n={inIntake} l="In intake" to="/ops/intake" />
        <Kpi icon={<HeartHandshake size={18} />} n={adopted} l="Adopted" to="/ops/adopted" />
        <Kpi icon={<Stethoscope size={18} />} n={deceased} l="Mortality records" tone="muted" to="/ops/mortality" />
        <Kpi icon={<HandCoins size={18} />} n={peso(donated)} l="Confirmed donations" to="/ops/donations" />
        <Kpi icon={<Inbox size={18} />} n={unread} l="Unread messages" tone="warn" to="/ops/inbox" />
      </div>
      <div className="panel decision">
        <h3><Lightbulb size={18} /> Decision support</h3>
        <div className="decision-grid">
          <ul className="insights">
            {insights.map((i, n) => (
              <li key={n} className={'insight ' + i.tone}>
                <span>{i.text}</span>
                {i.to ? <Link className="link" to={i.to}>{i.cta}</Link> : null}
              </li>
            ))}
          </ul>
          <div className="trend">
            <div className="trend-head">
              <b>Arrivals vs adoptions</b>
              <span className="legend"><i className="arrived" /> Arrived <i className="adopted" /> Adopted</span>
            </div>
            <div className="trend-bars" role="img" aria-label={trend.map((t) => `${t.label}: ${t.arrived} arrived, ${t.adopted} adopted`).join('; ')}>
              {trend.map((t) => (
                <div className="trend-col" key={t.key}>
                  <div className="trend-pair">
                    <span className="bar-v arrived" style={{ height: `${(t.arrived / trendMax) * 100}%` }} title={`${t.arrived} arrived`}>{t.arrived || ''}</span>
                    <span className="bar-v adopted" style={{ height: `${(t.adopted / trendMax) * 100}%` }} title={`${t.adopted} adopted`}>{t.adopted || ''}</span>
                  </div>
                  <small>{t.label}</small>
                </div>
              ))}
            </div>
            <div className="trend-stats">
              <div><b>{avgStay === null ? '—' : `${avgStay} days`}</b><small>Average stay before adoption</small></div>
              <div><b>{dogs.length ? `${Math.round((adopted / Math.max(1, dogs.length)) * 100)}%` : '—'}</b><small>Of all dogs recorded were adopted</small></div>
            </div>
          </div>
        </div>
      </div>
      <div className="dash-grid">
        <div className="panel">
          <h3>Shelter population by status</h3>
          {Object.entries(counts).map(([k, n]) => (
            <div className="bar-row" key={k}><span>{k}</span><div className="bar"><i style={{ width: `${Math.round((n / max) * 100)}%` }} /></div><b>{n}</b></div>
          ))}
        </div>
        <div className="panel">
          <h3>Activity log</h3>
          {log.length ? log.map((a) => <div className="attn" key={a.id}><div>{a.text}<div className="muted">{ago(a.created_at)}</div></div></div>) : <p className="empty">No activity yet.</p>}
        </div>
      </div>
    </div>
  )
}

function DogTable({
  list,
  extra,
  openId,
  onChanged,
  onView,
  sub,
}: {
  list: Dog[]
  extra?: (d: Dog) => ReactNode
  openId?: string | null
  onChanged?: () => void
  /** Replaces the default dog preview when View is tapped. */
  onView?: (d: Dog) => void
  /** Extra line under the dog's name (phones) or in its row. */
  sub?: (d: Dog) => ReactNode
}) {
  const [peek, setPeek] = useState<string | null>(openId || null)
  const [confirm, setConfirm] = useState<Dog | null>(null)
  const [undo, setUndo] = useState<Dog | null>(null)
  const { kind } = useDevice()
  const { isAdmin } = useAuth()

  useEffect(() => { if (openId) setPeek(openId) }, [openId])

  async function remove(d: Dog) {
    const { error } = await supabase.rpc('delete_dog', { p_id: d.id })
    if (error) return error.message
    setConfirm(null)
    setUndo(d)
    onChanged?.()
    return null
  }

  async function restore(d: Dog) {
    await supabase.rpc('restore_dog', { p_id: d.id })
    setUndo(null)
    onChanged?.()
  }

  const actions = (d: Dog) => (
    <>
      <button className="btn btn-ghost" type="button" onClick={() => (onView ? onView(d) : setPeek(d.id))}>View</button>
      <Link className="btn btn-ghost" to={`/ops/dogs/${d.id}`}>Edit</Link>
      {extra?.(d)}
      {isAdmin ? (
        <button className="btn btn-remove" type="button" onClick={() => setConfirm(d)} aria-label={`Delete ${d.name}`}>
          <Trash2 size={14} /> Delete
        </button>
      ) : null}
    </>
  )

  const banner = undo ? (
    <div className="flash" role="status">
      <Trash2 size={16} />
      <span><b>{undo.name}</b> moved to Recently deleted.</span>
      <button className="link" type="button" onClick={() => restore(undo)}>Undo</button>
      <button className="flash-x" type="button" aria-label="Dismiss" onClick={() => setUndo(null)}><X size={16} /></button>
    </div>
  ) : null

  const extras = (
    <>
      {confirm ? (
        <ConfirmDialog
          title={`Delete ${confirm.name}?`}
          confirmLabel="Delete dog"
          busyLabel="Deleting…"
          danger
          onClose={() => setConfirm(null)}
          onConfirm={() => remove(confirm)}
        >
          {confirm.name}'s profile will be hidden from the website and the staff desk and moved to <b>Recently deleted</b>.
          You can restore it there for 7 days, then it is deleted for good.
        </ConfirmDialog>
      ) : null}
      {peek ? <DogPeek dogId={peek} staffView onClose={() => setPeek(null)} /> : null}
    </>
  )

  if (kind === 'phone') {
    return (
      <>
        {banner}
        <div className="dog-list">
          {list.length ? list.map((d) => (
            <div className="dog-row" key={d.id}>
              <button className="dog-row-main" type="button" onClick={() => (onView ? onView(d) : setPeek(d.id))} aria-label={`View ${d.name}`}>
                <DogPhoto dog={d} className="dog-row-photo" />
                <div className="dog-row-info">
                  <div className="dog-row-top">
                    <b>{d.name}</b>
                    <span className={`status ${statusClass(d.status)}`}>{d.status}</span>
                  </div>
                  <div className="dog-row-meta">{d.sex} · {d.age} · {d.breed}</div>
                  {d.color ? <div className="dog-row-meta">{d.color}</div> : null}
                  {sub ? <div className="dog-row-meta">{sub(d)}</div> : null}
                </div>
              </button>
              <div className="dog-row-actions">{actions(d)}</div>
            </div>
          )) : <p className="empty panel">No records.</p>}
        </div>
        {extras}
      </>
    )
  }

  return (
    <>
      {banner}
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Sex</th><th>Age</th><th>Color</th><th>Breed</th><th>Status</th><th>Action</th></tr>
          </thead>
          <tbody>
            {list.length ? list.map((d) => (
              <tr key={d.id}>
                <td><b>{d.name}</b>{sub ? <div className="muted intake-note">{sub(d)}</div> : null}</td>
                <td>{d.sex}</td>
                <td>{d.age}</td>
                <td>{d.color || '—'}</td>
                <td>{d.breed}</td>
                <td><span className={`status ${statusClass(d.status)}`}>{d.status}</span></td>
                <td><div className="inline">{actions(d)}</div></td>
              </tr>
            )) : <tr><td colSpan={7} className="empty">No records.</td></tr>}
          </tbody>
        </table>
      </div>
      {extras}
    </>
  )
}

function Flash({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className="flash ok" role="status">
      <CheckCircle2 size={16} />
      <span>{text}</span>
      <button className="flash-x" type="button" aria-label="Dismiss" onClick={onClose}><X size={16} /></button>
    </div>
  )
}

/** Cause of death picker inside the "Mark deceased" dialogs (Natural cause by default). */
function CausePick({ pick }: { pick: { current: DeathCause } }) {
  const [value, setValue] = useState<DeathCause>(pick.current)
  return (
    <label className="cause-pick">
      Cause of death
      <select value={value} onChange={(e) => { pick.current = e.target.value as DeathCause; setValue(pick.current) }}>
        {DEATH_CAUSES.map((c) => <option key={c}>{c}</option>)}
      </select>
    </label>
  )
}

export function DogsPage() {
  const { confirm, dialog } = useConfirm()
  const [dogs, setDogs] = useState<Dog[]>([])
  const [q, setQ] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const [flash, setFlash] = useState<string>((location.state as { flash?: string } | null)?.flash || '')

  async function load() {
    const { data } = await supabase.from('dogs').select('*').order('name')
    setDogs((data as Dog[]) || [])
  }
  useEffect(() => { load() }, [])

  const cause = useRef<DeathCause>('Natural cause')
  async function mark(id: string, status: DogStatus) {
    const patch: Partial<Dog> = { status }
    if (status === 'Deceased') { patch.died_at = new Date().toISOString(); patch.death_cause = cause.current }
    if (status === 'Adopted') patch.adopted_at = new Date().toISOString()
    if (status === 'Available') { patch.died_at = null; patch.death_cause = null; patch.adopted_at = null }
    await supabase.from('dogs').update(patch).eq('id', id)
    load()
  }

  // Only dogs up for adoption; dogs that can't be adopted yet are on the Intake page.
  const rows = dogs.filter((d) => inCare(d) && isListed(d)).filter((d) => dogMatches(d, q))
  return (
    <div>
      <h1 className="page-h1">Pet Register</h1>
      <p className="page-sub">Dogs in care that are up for adoption. Surrendered, fostered, or hidden dogs are on the Intake page; adopted and mortality records have their own pages.</p>
      {flash ? <Flash text={flash} onClose={() => setFlash('')} /> : null}
      <div className="staff-toolbar">
        <input className="staff-search" placeholder="Search by name, age, color, or sex" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn-primary" type="button" onClick={() => navigate('/ops/dogs/new')}><Plus size={16} /> Add a dog</button>
      </div>
      <DogTable
        list={rows}
        openId={params.get('open')}
        onChanged={load}
        extra={(d) => (
          <>
            <button className="btn btn-ghost" type="button" onClick={() => confirm({
              title: `Mark ${d.name} as adopted?`,
              body: `${d.name} moves to the Adopted list and is no longer listed for adoption.`,
              confirmLabel: 'Mark adopted',
              action: () => mark(d.id, 'Adopted'),
            })}>Mark adopted</button>
            <button className="btn btn-ghost" type="button" onClick={() => { cause.current = 'Natural cause'; confirm({
              title: `Mark ${d.name} as deceased?`,
              body: <>{d.name} moves to Mortality records and is removed from the adoption list.<CausePick pick={cause} /></>,
              confirmLabel: 'Mark deceased',
              danger: true,
              action: () => mark(d.id, 'Deceased'),
            }) }}>Mark deceased</button>
          </>
        )}
      />
      {dialog}
    </div>
  )
}

const yes = (b: boolean | undefined) => (b ? 'Yes' : 'No')

export function IntakePage() {
  const { confirm, dialog } = useConfirm()
  const navigate = useNavigate()
  const location = useLocation()
  const { kind } = useDevice()
  const [rows, setRows] = useState<Intake[]>([])
  const [loaded, setLoaded] = useState(false)
  // Registered dogs that also can't be adopted right now (e.g. fell sick later).
  const [other, setOther] = useState<Dog[]>([])
  const [q, setQ] = useState('')
  const [flash, setFlash] = useState<string>((location.state as { flash?: string } | null)?.flash || '')

  async function load() {
    const [{ data }, { data: dogs }] = await Promise.all([
      supabase.from('intakes').select('*').is('moved_at', null).order('intake_at', { ascending: false }),
      supabase.from('dogs').select('*').order('name'),
    ])
    setRows((data as Intake[]) || [])
    setOther(((dogs as Dog[]) || []).filter((d) => inCare(d) && !isListed(d)))
    setLoaded(true)
  }
  useEffect(() => { load() }, [])

  const cause = useRef<DeathCause>('Natural cause')
  async function finish(r: Intake, outcome: 'Available' | 'Deceased') {
    const { data, error } = await supabase.rpc('finish_intake', { p_id: r.id, p_outcome: outcome, p_cause: cause.current })
    if (error) return error.message
    if (outcome === 'Available') {
      navigate(`/ops/dogs?open=${data}`, {
        state: { flash: `${r.name} is now up for adoption. Edit the profile to add a story for adopters.` },
      })
    } else {
      setFlash(`${r.name} was moved to Mortality records.`)
      load()
    }
    return null
  }

  const since = (when: string) => {
    const n = calendarDaysSince(when)
    return n === 0 ? 'Arrived today' : `${n} day${n === 1 ? '' : 's'}`
  }

  // Registered dogs on this page: surrendered, fostered, hidden (or an older "Under Treatment").
  const dogReason = (d: Dog) => (d.status === 'Available' || d.status === 'Pending Adoption' ? 'Hidden' : d.status)
  async function setDog(d: Dog, status: 'Available' | 'Deceased') {
    const patch: Partial<Dog> = status === 'Available'
      ? { status, visible: true, surrendered_at: null }
      : { status, died_at: new Date().toISOString(), death_cause: cause.current, surrendered_at: null }
    const { error } = await supabase.from('dogs').update(patch).eq('id', d.id)
    if (error) return error.message
    if (status === 'Available') {
      navigate(`/ops/dogs?open=${d.id}`, { state: { flash: `${d.name} is up for adoption again.` } })
    } else {
      setFlash(`${d.name} was moved to Mortality records.`)
      load()
    }
    return null
  }

  type Row = {
    key: string; name: string; note: string; sex: string; age: string; color: string; breed: string; reason: string; found: string
    since: string; editTo: string; photo: Pick<Dog, 'name' | 'photo_url'>; finish: (o: 'Available' | 'Deceased') => Promise<string | null>
    readyBody: string; deadBody: string
  }
  const all: Row[] = [
    ...rows.map((r) => ({
      key: 'i' + r.id, name: r.name, note: r.notes, sex: r.sex, age: r.age, color: r.color, breed: r.breed, reason: r.reason, found: r.found_at,
      since: since(r.intake_at), editTo: `/ops/intake/${r.id}`, photo: r, finish: (o: 'Available' | 'Deceased') => finish(r, o),
      readyBody: `${r.name} moves from Intake to the Pet Register and appears on the public Adopt page.`,
      deadBody: `${r.name} moves from Intake to Mortality records.`,
    })),
    ...other.map((d) => ({
      key: 'd' + d.id, name: d.name, note: d.temperament, sex: d.sex, age: d.age, color: d.color, breed: d.breed, reason: dogReason(d), found: d.found_at || '',
      since: since(d.surrendered_at || d.intake_at), editTo: `/ops/dogs/${d.id}`, photo: d, finish: (o: 'Available' | 'Deceased') => setDog(d, o),
      readyBody: `${d.name} becomes Available and appears on the public Adopt page again.`,
      deadBody: `${d.name} moves from Intake to Mortality records.`,
    })),
  ]
  const list = all.filter((r) => textMatches([r.name, r.color, r.sex, r.breed, r.age, r.reason, r.found], q))

  const actions = (r: Row) => (
    <>
      <Link className="btn btn-ghost" to={r.editTo}>Edit</Link>
      <button className="btn btn-ghost" type="button" onClick={() => confirm({
        title: `Put ${r.name} up for adoption?`,
        body: r.readyBody,
        confirmLabel: 'Yes, ready for adoption',
        busyLabel: 'Moving…',
        action: () => r.finish('Available'),
      })}>Ready for adoption</button>
      <button className="btn btn-ghost" type="button" onClick={() => { cause.current = 'Natural cause'; confirm({
        title: `Mark ${r.name} as deceased?`,
        body: <>{r.deadBody}<CausePick pick={cause} /></>,
        confirmLabel: 'Mark deceased',
        busyLabel: 'Moving…',
        danger: true,
        action: () => r.finish('Deceased'),
      }) }}>Mark deceased</button>
    </>
  )

  return (
    <div>
      <div className="page-head-row">
        <h1 className="page-h1">Intake</h1>
        <DownloadButton name="pawtrack-intake" dateLabel="date of intake" build={async (month) => {
          const { data } = await supabase.from('intakes').select('*').order('intake_at', { ascending: false })
          const list = ((data as Intake[]) || []).filter((r) => !month || monthOf(r.intake_at) === month)
          return {
            headers: ['Name', 'Sex', 'Age', 'Breed', 'Color', 'Size', 'Reason', 'Date of intake', 'Days in intake', 'Where found', 'Rescued / brought in by',
              'Condition & treatment notes', 'Temperament', '5-in-1 vaccine', 'Anti-rabies', 'Dewormed', 'Spayed / neutered', 'Status', 'Left intake on'],
            rows: list.map((r) => [r.name, r.sex, r.age, r.breed, r.color, r.size, r.reason, isoDay(r.intake_at),
              r.moved_at ? '' : calendarDaysSince(r.intake_at), r.found_at, r.rescued_by, r.notes, r.temperament,
              yes(r.vax_5in1), yes(r.anti_rabies), yes(r.dewormed), yes(r.spayed),
              !r.moved_at ? 'In intake' : r.moved_to === 'Deceased' ? 'Died' : 'Moved to adoption', isoDay(r.moved_at)]),
          }
        }} />
      </div>
      <p className="page-sub">
        Dogs that just arrived or were surrendered, and can't be adopted yet. Staff only: they are not on the website until they're marked ready for adoption.
      </p>
      {flash ? <Flash text={flash} onClose={() => setFlash('')} /> : null}
      <div className="staff-toolbar">
        <input className="staff-search" placeholder="Search by name, color, sex, breed, reason, or where found" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn-primary" type="button" onClick={() => navigate('/ops/dogs/new?kind=intake')}><Plus size={16} /> Add to Intake</button>
      </div>
      {!loaded ? <p className="empty">Loading…</p> : kind === 'phone' ? (
        <div className="dog-list">
          {list.length ? list.map((r) => (
            <div className="dog-row" key={r.key}>
              <Link className="dog-row-main" to={r.editTo} aria-label={`Edit ${r.name}`}>
                <DogPhoto dog={r.photo} className="dog-row-photo" />
                <div className="dog-row-info">
                  <div className="dog-row-top">
                    <b>{r.name}</b>
                    <span className="status pending">{r.reason}</span>
                  </div>
                  <div className="dog-row-meta">{r.sex} · {r.age} · {r.since}</div>
                  {r.found ? <div className="dog-row-meta">Found: {r.found}</div> : null}
                </div>
              </Link>
              <div className="dog-row-actions">{actions(r)}</div>
            </div>
          )) : <p className="empty panel">{q ? 'No intake records match your search.' : 'No dogs in intake right now.'}</p>}
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Name</th><th>Sex / Age</th><th>Reason</th><th>Found</th><th>In intake</th><th>Action</th></tr>
            </thead>
            <tbody>
              {list.length ? list.map((r) => (
                <tr key={r.key}>
                  <td><b>{r.name}</b>{r.note ? <div className="muted intake-note">{r.note.length > 60 ? r.note.slice(0, 60) + '…' : r.note}</div> : null}</td>
                  <td>{r.sex} · {r.age}</td>
                  <td><span className="status pending">{r.reason}</span></td>
                  <td>{r.found || '—'}</td>
                  <td>{r.since}</td>
                  <td><div className="inline">{actions(r)}</div></td>
                </tr>
              )) : <tr><td colSpan={6} className="empty">{q ? 'No intake records match your search.' : 'No dogs in intake right now.'}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {dialog}
    </div>
  )
}

type Approved = Adoption & { decided_at: string | null }

/** Every detail of an adoption application, for the staff desk. */
function AdoptionDetails({ a, dogName }: { a: Adoption; dogName?: string | null }) {
  const [idUrl, setIdUrl] = useState('')
  useEffect(() => {
    if (!a.id_photo_url) { setIdUrl(''); return }
    supabase.storage.from('id-photos').createSignedUrl(a.id_photo_url, 60).then(({ data }) => setIdUrl(data?.signedUrl || ''))
  }, [a.id_photo_url])
  const when = (s?: string | null) => (s ? new Date(s).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' }) : '—')
  const rows: [string, ReactNode][] = [
    ['Dog', dogName || '—'],
    ['Status', <span className={`status ${statusClass(a.status)}`}>{a.status}</span>],
    ['Applied on', when(a.created_at)],
    [a.status === 'approved' ? 'Adopted on' : 'Decided on', when(a.decided_at)],
    ['Applicant', a.applicant],
    ['Telephone', a.phone ? <a href={`tel:${a.phone}`}>{a.phone}</a> : '—'],
    ['Email', a.email ? <a href={`mailto:${a.email}`}>{a.email}</a> : '—'],
    ['Address', a.address || '—'],
    ['Type of home', a.home || '—'],
    ['Other pets', a.pets || '—'],
    ['Monthly income', a.monthly_income || 'Not asked (older application)'],
    ['Who wants to adopt', a.note || '—'],
    ['Terms and conditions', a.terms_accepted_at ? `Accepted ${when(a.terms_accepted_at)}` : 'Not shown (older application)'],
  ]
  return (
    <>
      <div className="adopt-review adopt-details">
        {rows.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
      </div>
      <h4 className="adopt-id-h">Valid ID</h4>
      {idUrl ? <div className="adopt-id-preview on"><img src={idUrl} alt="Valid ID" /></div> : <p className="muted">No ID photo.</p>}
    </>
  )
}

export function AdoptedPage() {
  const { confirm, dialog } = useConfirm()
  const [dogs, setDogs] = useState<Dog[]>([])
  const [adopters, setAdopters] = useState<Map<string, Approved>>(new Map())
  const [q, setQ] = useState('')
  const [view, setView] = useState<Dog | null>(null)
  async function load() {
    const [{ data }, { data: a }] = await Promise.all([
      supabase.from('dogs').select('*').eq('status', 'Adopted').order('name'),
      supabase.from('adoptions').select('*').eq('status', 'approved').order('decided_at', { ascending: false }),
    ])
    setDogs((data as Dog[]) || [])
    const map = new Map<string, Approved>()
    ;((a as Approved[]) || []).forEach((x) => { if (!map.has(x.dog_id)) map.set(x.dog_id, x) })
    setAdopters(map)
  }
  useEffect(() => { load() }, [])
  async function restore(id: string) {
    await supabase.from('dogs').update({ status: 'Available' }).eq('id', id)
    load()
  }
  // Search by dog name, OSO ID or breed, or by the adopter's name, phone or e-mail.
  const term = q.trim().toLowerCase()
  const digits = term.replace(/\D/g, '')
  const list = term ? dogs.filter((d) => {
    const ad = adopters.get(d.id)
    return [d.name, d.oso_id, d.breed, ad?.applicant, ad?.email, ad?.address].some((v) => (v || '').toLowerCase().includes(term))
      || (digits.length >= 3 && (ad?.phone || '').replace(/\D/g, '').includes(digits))
  }) : dogs
  const viewing = view ? adopters.get(view.id) : undefined
  return (
    <div>
      <div className="page-head-row">
        <h1 className="page-h1">Adopted</h1>
        <DownloadButton name="pawtrack-adopted" dateLabel="adoption date" build={async (month) => {
          const [{ data: d }, { data: a }] = await Promise.all([
            supabase.from('dogs').select('*').eq('status', 'Adopted').order('name'),
            supabase.from('adoptions').select('*').eq('status', 'approved'),
          ])
          const by = new Map(((a as Approved[]) || []).map((x) => [x.dog_id, x]))
          return {
            headers: ['OSO ID', 'Name', 'Sex', 'Age', 'Breed', 'Color', 'Size', 'Date of intake', 'Adopted on', 'Adopted by', 'Phone', 'Email', 'Address', 'Home', 'Other pets', 'Monthly income'],
            rows: ((d as Dog[]) || []).filter((x) => !month || monthOf(by.get(x.id)?.decided_at || x.adopted_at) === month).map((x) => {
              const ad = by.get(x.id)
              return [x.oso_id, x.name, x.sex, x.age, x.breed, x.color, x.size, isoDay(x.intake_at), isoDay(ad?.decided_at || x.adopted_at),
                ad?.applicant, ad?.phone, ad?.email, ad?.address, ad?.home, ad?.pets, ad?.monthly_income]
            }),
          }
        }} />
      </div>
      <p className="page-sub">Dogs that have been adopted. Tap View to see the dog and the person who adopted it.</p>
      <div className="staff-toolbar">
        <input className="staff-search" type="search" placeholder="Search by dog, OSO ID, adopter name, phone or e-mail" value={q} onChange={(e) => setQ(e.target.value)} />
        {term ? <span className="muted small">{list.length} of {dogs.length}</span> : null}
      </div>
      <DogTable
        list={list}
        onChanged={load}
        onView={setView}
        sub={(d) => {
          const ad = adopters.get(d.id)
          if (ad) return `Adopted by ${ad.applicant}`
          return d.adopted_at ? `Adopted ${new Date(d.adopted_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })} · adopter not recorded` : 'Adopter not recorded'
        }}
        extra={(d) => <button className="btn btn-ghost" type="button" onClick={() => confirm({
          title: `Make ${d.name} available again?`,
          body: `${d.name} goes back to the Pet Register and the adoption list.`,
          confirmLabel: 'Make available',
          action: () => restore(d.id),
        })}>Back to available</button>}
      />
      {view ? (
        <Modal onClose={() => setView(null)}>
          <div className="create-head"><b>{view.name}</b><button className="chat-x" type="button" onClick={() => setView(null)} aria-label="Close"><X size={18} /></button></div>
          <div className="adopt-card-body">
            <div className="adopted-dog">
              <DogPhoto dog={view} className="adopted-dog-photo" />
              <div className="adopt-review adopt-details">
                <div><span>OSO ID</span><b>{view.oso_id || '—'}</b></div>
                <div><span>Sex · Age</span><b>{view.sex} · {view.age}</b></div>
                <div><span>Breed · Color</span><b>{view.breed || '—'}{view.color ? ` · ${view.color}` : ''}</b></div>
                <div><span>Size</span><b>{view.size}</b></div>
                <div><span>Date of intake</span><b>{view.intake_at ? new Date(view.intake_at).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' }) : '—'}</b></div>
                <div><span>Health</span><b>{[view.vax_5in1 && '5-in-1', view.anti_rabies && 'Anti-rabies', view.dewormed && 'Dewormed', view.spayed && 'Spayed/neutered'].filter(Boolean).join(', ') || 'None recorded'}</b></div>
              </div>
            </div>
            <h3 className="adopted-h">Adopted by</h3>
            {viewing ? <AdoptionDetails a={viewing} dogName={view.name} /> : <p className="muted">No approved application is linked to this dog (it may have been marked Adopted by hand).</p>}
          </div>
        </Modal>
      ) : null}
      {dialog}
    </div>
  )
}

export function MortalityPage() {
  const { confirm, dialog } = useConfirm()
  const [dogs, setDogs] = useState<Dog[]>([])
  const [q, setQ] = useState('')
  async function load() {
    const { data } = await supabase.from('dogs').select('*').eq('status', 'Deceased').order('died_at', { ascending: false })
    setDogs((data as Dog[]) || [])
  }
  useEffect(() => { load() }, [])
  async function restore(id: string) {
    await supabase.from('dogs').update({ status: 'Available', died_at: null, death_cause: null }).eq('id', id)
    load()
  }
  return (
    <div>
      <div className="page-head-row">
        <h1 className="page-h1">Mortality</h1>
        <DownloadButton name="pawtrack-mortality" dateLabel="date of death" build={async (month) => {
          const { data } = await supabase.from('dogs').select('*').eq('status', 'Deceased').order('died_at', { ascending: false })
          return {
            headers: ['OSO ID', 'Name', 'Sex', 'Age', 'Breed', 'Color', 'Size', 'Date of intake', 'Date of death', 'Cause of death', 'Days in care', '5-in-1 vaccine', 'Anti-rabies', 'Dewormed', 'Spayed / neutered', 'Recorded from'],
            rows: ((data as Dog[]) || []).filter((x) => !month || monthOf(x.died_at) === month).map((x) => [x.oso_id, x.name, x.sex, x.age, x.breed, x.color, x.size, isoDay(x.intake_at), isoDay(x.died_at), x.death_cause || 'Natural cause',
              x.died_at ? Math.max(0, Math.round((new Date(x.died_at).getTime() - new Date(x.intake_at).getTime()) / 86400000)) : '',
              yes(x.vax_5in1), yes(x.anti_rabies), yes(x.dewormed), yes(x.spayed), x.recorded_from || '']),
          }
        }} />
      </div>
      <p className="page-sub">Deceased dogs are kept here and are not listed for adoption.</p>
      <div className="staff-toolbar">
        <input className="staff-search" type="search" placeholder="Search by name, color, sex, breed, or cause of death" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <DogTable list={dogs.filter((d) => textMatches([d.name, d.color, d.sex, d.breed, d.age, d.oso_id, d.death_cause || 'Natural cause'], q))} onChanged={load}
        sub={(d) => `Died ${d.died_at ? new Date(d.died_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : ''} · ${d.death_cause || 'Natural cause'}`}
        extra={(d) => <button className="btn btn-ghost" type="button" onClick={() => confirm({
        title: `Make ${d.name} available again?`,
        body: `${d.name} goes back to the Pet Register and the adoption list.`,
        confirmLabel: 'Make available',
        action: () => restore(d.id),
      })}>Back to available</button>} />
      {dialog}
    </div>
  )
}

type DeletedDog = Pick<Dog, 'id' | 'name' | 'oso_id' | 'sex' | 'age' | 'breed' | 'status' | 'photo_url'> & {
  deleted_at: string
  deleted_by_name: string
}

function daysLeft(deletedAt: string) {
  const ms = new Date(deletedAt).getTime() + 7 * 86400000 - Date.now()
  const d = Math.ceil(ms / 86400000)
  return d <= 0 ? 'Deleted for good tonight' : d === 1 ? '1 day left' : `${d} days left`
}

export function DeletedDogsPage() {
  const { confirm, dialog } = useConfirm()
  const { isAdmin } = useAuth()
  const [rows, setRows] = useState<DeletedDog[]>([])
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [purge, setPurge] = useState<DeletedDog | null>(null)
  const [flash, setFlash] = useState('')

  async function load() {
    const { data } = await supabase.rpc('deleted_dogs')
    setRows((data as DeletedDog[]) || [])
    setLoaded(true)
  }
  useEffect(() => { if (isAdmin) load() }, [isAdmin])

  async function restore(d: DeletedDog) {
    if (busy) return
    setBusy(d.id)
    const { error } = await supabase.rpc('restore_dog', { p_id: d.id })
    setBusy(null)
    if (error) { setFlash(error.message); return }
    setFlash(`${d.name} was restored.`)
    load()
  }

  async function purgeNow(d: DeletedDog) {
    const { error } = await supabase.rpc('purge_dog', { p_id: d.id })
    if (error) return error.message
    setPurge(null)
    setFlash(`${d.name} was deleted for good.`)
    load()
    return null
  }

  if (!isAdmin) return <p className="empty">Only administrators can see deleted dogs.</p>
  return (
    <div>
      <h1 className="page-h1">Recently deleted</h1>
      <p className="page-sub">Deleted dog profiles stay here for 7 days so you can restore them. After that they are deleted for good.</p>
      {flash ? <Flash text={flash} onClose={() => setFlash('')} /> : null}
      {loaded && !rows.length ? <p className="empty panel">Nothing here. Deleted dogs show up here for 7 days.</p> : null}
      <div className="dog-list">
        {rows.map((d) => (
          <div className="dog-row" key={d.id}>
            <div className="dog-row-main">
              <DogPhoto dog={d} className="dog-row-photo" />
              <div className="dog-row-info">
                <div className="dog-row-top">
                  <b>{d.name}</b>
                  <span className="status dead">{daysLeft(d.deleted_at)}</span>
                </div>
                <div className="dog-row-meta">{d.sex} · {d.age} · {d.breed} · {d.status}</div>
                <div className="dog-row-meta">Deleted {ago(d.deleted_at)}{d.deleted_by_name ? ` by ${d.deleted_by_name}` : ''}</div>
              </div>
            </div>
            <div className="dog-row-actions">
              <button className="btn btn-primary btn-sm" type="button" disabled={busy === d.id} onClick={() => confirm({
                title: `Restore ${d.name}?`,
                body: `${d.name}'s profile goes back to the staff desk and the website.`,
                confirmLabel: 'Restore',
                action: () => restore(d),
              })}>
                {busy === d.id ? <><Loader2 size={15} className="spin" /> Restoring…</> : <><RotateCcw size={15} /> Restore</>}
              </button>
              <button className="btn btn-remove" type="button" disabled={busy === d.id} onClick={() => setPurge(d)}>
                <Trash2 size={14} /> Delete now
              </button>
            </div>
          </div>
        ))}
      </div>
      {purge ? (
        <ConfirmDialog
          title={`Delete ${purge.name} for good?`}
          confirmLabel="Delete for good"
          busyLabel="Deleting…"
          danger
          onClose={() => setPurge(null)}
          onConfirm={() => purgeNow(purge)}
        >
          This can't be undone. {purge.name}'s profile and adoption applications will be removed permanently.
        </ConfirmDialog>
      ) : null}
      {dialog}
    </div>
  )
}

export function DogEditPage() {
  const { confirm, dialog } = useConfirm()
  const { id, intakeId } = useParams()
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const isNew = !intakeId && (!id || id === 'new')
  // New dogs go either up for adoption (dogs table) or into intake (intakes table).
  const [kind, setKind] = useState<'adoption' | 'intake'>(intakeId || search.get('kind') === 'intake' ? 'intake' : 'adoption')
  const isIntake = kind === 'intake'
  const [intake, setIntake] = useState({
    reason: 'Surrendered' as IntakeReason,
    found_at: '',
    rescued_by: '',
    notes: '',
    intake_at: localDate(),
  })
  const [dog, setDog] = useState<Partial<Dog>>({
    name: '', sex: 'Female', age: 'Young Adult', breed: 'Aspin', color: '', size: 'Medium',
    status: 'Available', vax_5in1: true, anti_rabies: true, dewormed: true, spayed: false,
    temperament: '', story: '',
  })
  const [file, setFile] = useState<File | null>(null)
  // The photo as picked (kept so it can be cropped again) and the cropped preview.
  const [rawPhoto, setRawPhoto] = useState<File | null>(null)
  const [cropping, setCropping] = useState(false)
  const [preview, setPreview] = useState('')
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  const [error, setError] = useState('')
  const [pups, setPups] = useState<Dog[]>([])
  const [pupName, setPupName] = useState('')
  const [saving, setSaving] = useState(false)
  const [addingPup, setAddingPup] = useState(false)
  // A ref blocks a second tap before React re-renders the disabled button.
  const busy = useRef(false)
  const { isAdmin } = useAuth()
  const [confirmDelete, setConfirmDelete] = useState(false)
  // AI name ideas for intakes (never a name already in the register).
  const [nameIdeas, setNameIdeas] = useState<string[]>([])
  const [suggesting, setSuggesting] = useState(false)
  const [suggestNote, setSuggestNote] = useState('')
  // What the form looked like when it opened, to tell if anything was typed.
  const [original, setOriginal] = useState(() => JSON.stringify(dog))
  const [originalIntake, setOriginalIntake] = useState(() => JSON.stringify(intake))
  // Date of intake for dogs up for adoption: kept as saved unless staff change it.
  const [arrived, setArrived] = useState(localDate())
  const [originalArrived, setOriginalArrived] = useState(localDate())
  const dirty = JSON.stringify(dog) !== original || JSON.stringify(intake) !== originalIntake || arrived !== originalArrived || !!file || !!pupName.trim()
  const { leaveDialog, allowLeave } = useLeaveGuard(dirty, {
    what: isNew ? (isIntake ? 'this intake' : 'adding this dog') : isIntake ? 'editing this intake' : 'editing this dog',
  })

  useEffect(() => {
    if (!intakeId) return
    supabase.from('intakes').select('*').eq('id', intakeId).maybeSingle().then(({ data }) => {
      if (!data) return
      const r = data as Intake
      const d: Partial<Dog> = {
        name: r.name, sex: r.sex, age: r.age, breed: r.breed, color: r.color, size: r.size, photo_url: r.photo_url,
        vax_5in1: r.vax_5in1, anti_rabies: r.anti_rabies, dewormed: r.dewormed, spayed: r.spayed, temperament: r.temperament,
      }
      const i = { reason: r.reason, found_at: r.found_at, rescued_by: r.rescued_by, notes: r.notes, intake_at: localDate(new Date(r.intake_at)) }
      setDog(d); setOriginal(JSON.stringify(d))
      setIntake(i); setOriginalIntake(JSON.stringify(i))
    })
  }, [intakeId])

  useEffect(() => {
    if (isNew || intakeId) return
    supabase.from('dogs').select('*').eq('id', id).maybeSingle().then(({ data }) => {
      if (!data) return
      setDog(data as Dog); setOriginal(JSON.stringify(data))
      const day = (data as Dog).intake_at ? localDate(new Date((data as Dog).intake_at)) : localDate()
      setArrived(day); setOriginalArrived(day)
    })
    supabase.from('dogs').select('*').eq('mother_id', id).then(({ data }) => setPups((data as Dog[]) || []))
  }, [id, isNew])

  async function suggestNames() {
    setSuggesting(true)
    setSuggestNote('')
    const photo = file
      ? await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => res(''); r.readAsDataURL(file) })
      : ''
    const { data, error: err } = await supabase.functions.invoke('suggest-names', {
      body: { photo, photo_url: photo ? '' : dog.photo_url || '', sex: dog.sex, age: dog.age, color: dog.color, size: dog.size },
    })
    setSuggesting(false)
    const names = ((data as { names?: string[] } | null)?.names || []).filter(Boolean)
    if (err || !names.length) { setSuggestNote('Could not get name ideas right now. Please type a name.'); return }
    setNameIdeas(names)
    setSuggestNote((data as { source?: string }).source === 'ai'
      ? 'AI suggestions based on the photo and details. Tap one to use it.'
      : 'Name ideas from the shelter list. Tap one to use it.')
  }

  /** Fields marked * on the form; returns what is missing, or ''. */
  function requiredMissing() {
    if (!dog.name?.trim()) return 'Name is required.'
    if (!isIntake && (!arrived || arrived > localDate())) return 'Pick the date of intake (not a future date).'
    if (isIntake) {
      if (!intake.intake_at) return 'Date of intake is required.'
      if (!intake.found_at.trim()) return 'Please enter where the dog was found.'
      if (!intake.rescued_by.trim()) return 'Please enter who rescued or brought in the dog.'
    }
    return ''
  }

  async function save() {
    if (busy.current) return
    const missing = requiredMissing()
    if (missing) { setError(missing); return }
    busy.current = true
    setSaving(true)
    setError('')
    try {
      await saveDog()
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  async function saveDog() {
    let photo_url = dog.photo_url || ''
    if (file) {
      const path = `${crypto.randomUUID()}-${file.name.replace(/\s+/g, '-')}`
      const { error: upErr } = await supabase.storage.from('dog-photos').upload(path, file)
      if (upErr) { setError(upErr.message); return }
      photo_url = supabase.storage.from('dog-photos').getPublicUrl(path).data.publicUrl
    }
    if (isIntake) {
      const record = {
        name: dog.name!.trim(),
        sex: dog.sex,
        age: dog.age,
        breed: dog.breed || 'Aspin',
        color: dog.color || '',
        size: dog.size || 'Medium',
        vax_5in1: !!dog.vax_5in1,
        anti_rabies: !!dog.anti_rabies,
        dewormed: !!dog.dewormed,
        spayed: !!dog.spayed,
        temperament: dog.temperament || '',
        photo_url,
        reason: intake.reason,
        found_at: intake.found_at.trim(),
        rescued_by: intake.rescued_by.trim(),
        notes: intake.notes.trim(),
        // Noon local time, so the date doesn't shift a day in other time zones.
        intake_at: new Date(`${intake.intake_at}T12:00:00`).toISOString(),
      }
      const { error: err } = intakeId
        ? await supabase.from('intakes').update(record).eq('id', intakeId)
        : await supabase.from('intakes').insert(record)
      if (err) { setError(err.message); return }
      allowLeave()
      navigate('/ops/intake', { state: { flash: intakeId ? `Changes to ${record.name} were saved.` : `${record.name} was added to Intake.` } })
      return
    }
    const payload = {
      name: dog.name!.trim(),
      sex: dog.sex,
      age: dog.age,
      breed: dog.breed || 'Aspin',
      color: dog.color || '',
      size: dog.size || 'Medium',
      status: dog.status || 'Available',
      // When the dog was surrendered (kept while it stays Surrendered).
      found_at: (dog.found_at || '').trim(),
      death_cause: dog.status === 'Deceased' ? dog.death_cause || 'Natural cause' : null,
      rescued_by: (dog.rescued_by || '').trim(),
      surrendered_at: dog.status === 'Surrendered' ? dog.surrendered_at || new Date().toISOString() : null,
      vax_5in1: !!dog.vax_5in1,
      anti_rabies: !!dog.anti_rabies,
      dewormed: !!dog.dewormed,
      spayed: !!dog.spayed,
      temperament: dog.temperament || '',
      story: dog.story || '',
      photo_url,
      // Only written when new or changed, so editing a dog never moves its date.
      ...(isNew || arrived !== originalArrived ? { intake_at: new Date(`${arrived}T12:00:00`).toISOString() } : {}),
    }
    // Dogs that can't be adopted yet live on the Intake page.
    const saved = { visible: true, ...dog, ...payload } as Dog
    const listPage = inCare(saved) && !isListed(saved) ? '/ops/intake' : '/ops/dogs'
    if (isNew) {
      const { data, error: err } = await supabase.from('dogs').insert(payload).select('id').single()
      if (err) { setError(err.message); return }
      allowLeave()
      navigate(`${listPage}?open=${data.id}`, { state: { flash: `${payload.name} was added to the ${listPage === '/ops/dogs' ? 'Pet Register' : 'Intake list'}.` } })
    } else {
      const { error: err } = await supabase.from('dogs').update(payload).eq('id', id)
      if (err) { setError(err.message); return }
      allowLeave()
      navigate(`${listPage}?open=${id}`, { state: { flash: `Changes to ${payload.name} were saved.` } })
    }
  }

  async function addPuppy() {
    if (!id || isNew || !pupName.trim() || busy.current) return
    busy.current = true
    setAddingPup(true)
    await supabase.from('dogs').insert({
      name: pupName, sex: 'Female', age: 'Puppy', breed: dog.breed || 'Aspin', size: 'Small',
      status: 'Available', mother_id: id, story: `${pupName} is a puppy of ${dog.name}.`,
    })
    setPupName('')
    const { data } = await supabase.from('dogs').select('*').eq('mother_id', id)
    setPups((data as Dog[]) || [])
    busy.current = false
    setAddingPup(false)
  }

  const locked = dog.status === 'Adopted' || dog.status === 'Deceased'
  const femaleAdult = dog.sex === 'Female' && ['Young Adult', 'Adult', 'Senior'].includes(dog.age || '')

  return (
    <div>
      <button className="link" type="button" onClick={() => navigate(-1)}>← Back</button>
      <h1 className="page-h1">{isNew ? 'Add a dog' : intakeId ? `Edit intake: ${dog.name || 'dog'}` : `Edit ${dog.name || 'dog'}`}</h1>
      <form
        className="admin-form"
        aria-busy={saving}
        onSubmit={(e) => {
          e.preventDefault()
          const missing = requiredMissing()
          if (missing) { setError(missing); return }
          const adding = isNew
          confirm({
            title: adding ? `Add ${dog.name.trim()} to ${isIntake ? 'Intake' : 'adoption'}?` : `Save changes to ${dog.name.trim()}?`,
            body: isIntake
              ? `${adding ? 'The dog will be added to the Intake list' : 'The intake record will be updated'}. It stays off the website until it's marked ready for adoption.`
              : adding ? 'The dog will be added to the Pet Register and shown on the Adopt page.' : 'The profile will be updated on the staff desk and the website.',
            confirmLabel: adding ? (isIntake ? 'Add to Intake' : 'Add dog') : 'Save changes',
            busyLabel: 'Saving…',
            action: save,
          })
        }}
      >
        <fieldset className="plain" disabled={saving}>
        {isNew ? (
          <div className="kind-choice" role="radiogroup" aria-label="Where does this dog go?">
            <label className={'kind-opt' + (!isIntake ? ' on' : '')}>
              <input type="radio" name="kind" checked={!isIntake} onChange={() => setKind('adoption')} />
              <span><b>For adoption</b><small>Healthy and ready. Shown on the public Adopt page.</small></span>
            </label>
            <label className={'kind-opt' + (isIntake ? ' on' : '')}>
              <input type="radio" name="kind" checked={isIntake} onChange={() => setKind('intake')} />
              <span><b>Intake</b><small>Just arrived: surrendered, caught or sick. Staff only, not for adoption yet.</small></span>
            </label>
          </div>
        ) : null}
        <label>Photo</label>
        <div className="photo-pick">
          {preview || dog.photo_url ? <img className="photo-pick-img" src={preview || dog.photo_url} alt="" /> : <span className="photo-pick-img empty"><ImageIcon size={28} /></span>}
          <div className="photo-pick-actions">
            <label className="btn btn-light btn-sm photo-pick-btn">
              <ImageIcon size={15} /> {preview || dog.photo_url ? 'Change photo' : 'Choose photo'}
              <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setRawPhoto(f); setCropping(true) } }} />
            </label>
            {rawPhoto ? <button className="btn btn-ghost btn-sm" type="button" onClick={() => setCropping(true)}><Pencil size={14} /> Crop again</button> : null}
            <small className="muted">Photos are cropped to a square (1:1).</small>
          </div>
        </div>
        {cropping && rawPhoto ? (
          <Modal onClose={() => setCropping(false)}>
            <div className="dialog">
              <SquareCropper
                file={rawPhoto}
                size={1024}
                fileName="dog.jpg"
                title="Crop the dog's photo"
                onCancel={() => setCropping(false)}
                onDone={(cropped) => { setFile(cropped); setPreview(URL.createObjectURL(cropped)); setCropping(false) }}
              />
            </div>
          </Modal>
        ) : null}
        <p className="muted small">Fields marked * are required.</p>
        <div className="form-grid">
          <div className={isNew ? 'name-field' : undefined}>
            <label>Name *</label>
            <input required value={dog.name || ''} onChange={(e) => setDog({ ...dog, name: e.target.value })} />
            {isNew ? (
              <div className="name-ideas">
                <button className="btn btn-light btn-sm" type="button" onClick={suggestNames} disabled={suggesting}>
                  {suggesting ? <><Loader2 size={14} className="spin" /> Thinking…</> : <><Sparkles size={14} /> {nameIdeas.length ? 'More names' : 'Suggest a name'}</>}
                </button>
                {nameIdeas.map((n) => (
                  <button key={n} type="button" className={'name-chip' + (dog.name === n ? ' on' : '')} onClick={() => setDog({ ...dog, name: n })}>{n}</button>
                ))}
                {suggestNote ? <small className="muted">{suggestNote}</small> : null}
              </div>
            ) : null}
          </div>
          {isIntake ? (
            <div>
              <label>Reason for intake *</label>
              <select value={intake.reason} onChange={(e) => setIntake({ ...intake, reason: e.target.value as IntakeReason })}>
                {(INTAKE_REASONS as readonly string[]).concat((INTAKE_REASONS as readonly string[]).includes(intake.reason) ? [] : [intake.reason]).map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
          ) : isNew ? null : (
          <div>
            <label>Status</label>
            {locked ? <p className="muted">{dog.status}</p> : (
              <select value={dog.status} onChange={(e) => setDog({ ...dog, status: e.target.value as DogStatus })}>
                {ADD_STATUSES.concat(dog.status && !ADD_STATUSES.includes(dog.status as DogStatus) ? [dog.status as DogStatus] : []).map((s) => <option key={s}>{s}</option>)}
              </select>
            )}
          </div>
          )}
          {dog.status === 'Deceased' ? (
            <div>
              <label>Cause of death</label>
              <select value={dog.death_cause || 'Natural cause'} onChange={(e) => setDog({ ...dog, death_cause: e.target.value as DeathCause })}>
                {DEATH_CAUSES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
          ) : null}
          <div><label>Sex *</label><select value={dog.sex} onChange={(e) => setDog({ ...dog, sex: e.target.value as Dog['sex'] })}>{SEXES.concat(SEXES.includes(dog.sex as Dog['sex']) || !dog.sex ? [] : [dog.sex as Dog['sex']]).map((s) => <option key={s}>{s}</option>)}</select></div>
          <div><label>Age *</label><select value={dog.age} onChange={(e) => setDog({ ...dog, age: e.target.value as Dog['age'] })}>{AGES.map((s) => <option key={s}>{s}</option>)}</select></div>
          <div><label>Breed</label><input value={dog.breed || ''} onChange={(e) => setDog({ ...dog, breed: e.target.value })} /></div>
          <div><label>Color</label><input value={dog.color || ''} onChange={(e) => setDog({ ...dog, color: e.target.value })} /></div>
          <div><label>Size *</label><select value={dog.size} onChange={(e) => setDog({ ...dog, size: e.target.value as Dog['size'] })}>{SIZES.concat(SIZES.includes(dog.size as Dog['size']) || !dog.size ? [] : [dog.size as Dog['size']]).map((s) => <option key={s}>{s}</option>)}</select></div>
          <div><label>Temperament</label><input value={dog.temperament || ''} onChange={(e) => setDog({ ...dog, temperament: e.target.value })} /></div>
          {isIntake ? null : (
            <div><label>Date of intake *</label><input type="date" required value={arrived} max={localDate()} onChange={(e) => setArrived(e.target.value)} /></div>
          )}
          {isIntake ? null : (
            <div>
              <label>Where it was found <span className="muted">(staff only)</span></label>
              <input maxLength={200} placeholder="e.g. Brgy. Cogon market" value={dog.found_at || ''} onChange={(e) => setDog({ ...dog, found_at: e.target.value })} />
            </div>
          )}
          {isIntake ? null : (
            <div>
              <label>Rescued / brought in by <span className="muted">(staff only)</span></label>
              <input maxLength={200} value={dog.rescued_by || ''} onChange={(e) => setDog({ ...dog, rescued_by: e.target.value })} />
            </div>
          )}
          {isIntake ? (
            <>
              <div><label>Date of intake *</label><input type="date" required value={intake.intake_at} max={localDate()} onChange={(e) => setIntake({ ...intake, intake_at: e.target.value })} /></div>
              <div><label>Where it was found *</label><input required placeholder="e.g. Brgy. Cogon market" value={intake.found_at} onChange={(e) => setIntake({ ...intake, found_at: e.target.value })} /></div>
              <div><label>Rescued / brought in by *</label><input required value={intake.rescued_by} onChange={(e) => setIntake({ ...intake, rescued_by: e.target.value })} /></div>
              <div className="full"><label>Condition and treatment notes (staff only)</label><textarea rows={4} value={intake.notes} onChange={(e) => setIntake({ ...intake, notes: e.target.value })} /></div>
            </>
          ) : (
            <div className="full"><label>Story</label><textarea rows={4} value={dog.story || ''} onChange={(e) => setDog({ ...dog, story: e.target.value })} /></div>
          )}
        </div>
        <fieldset className="check-group">
          <legend>Health</legend>
          <label className="check"><input type="checkbox" checked={!!dog.vax_5in1} onChange={(e) => setDog({ ...dog, vax_5in1: e.target.checked })} /> 5-in-1 vaccine</label>
          <label className="check"><input type="checkbox" checked={!!dog.anti_rabies} onChange={(e) => setDog({ ...dog, anti_rabies: e.target.checked })} /> Anti-rabies</label>
          <label className="check"><input type="checkbox" checked={!!dog.dewormed} onChange={(e) => setDog({ ...dog, dewormed: e.target.checked })} /> Dewormed</label>
          <label className="check"><input type="checkbox" checked={!!dog.spayed} onChange={(e) => setDog({ ...dog, spayed: e.target.checked })} /> Spayed / Neutered</label>
        </fieldset>
        </fieldset>
        {error ? <p className="err">{error}</p> : null}
        <button className="btn btn-primary btn-block" type="submit" disabled={saving}>
          {saving ? <><Loader2 size={17} className="spin" /> {file ? 'Uploading photo and saving…' : 'Saving…'}</> : isNew ? (isIntake ? 'Add to Intake' : 'Add dog') : 'Save changes'}
        </button>
      </form>
      {intakeId && isAdmin ? (
        <div className="danger-zone">
          <div>
            <b>Delete this intake record</b>
            <p className="muted">Use this only for a record added by mistake. It is deleted for good.</p>
          </div>
          <button className="btn btn-remove" type="button" disabled={saving} onClick={() => confirm({
            title: `Delete ${dog.name || 'this intake record'}?`,
            body: `${dog.name}'s intake record will be permanently deleted. This can't be undone.`,
            confirmLabel: 'Delete for good',
            busyLabel: 'Deleting…',
            danger: true,
            action: async () => {
              const { error: err } = await supabase.from('intakes').delete().eq('id', intakeId)
              if (err) return err.message
              allowLeave()
              navigate('/ops/intake', { state: { flash: `${dog.name}'s intake record was deleted.` } })
              return null
            },
          })}><Trash2 size={15} /> Delete record</button>
        </div>
      ) : null}
      {!isNew && !intakeId && isAdmin ? (
        <div className="danger-zone">
          <div>
            <b>Delete this dog</b>
            <p className="muted">Moves the profile to Recently deleted. You can restore it for 7 days.</p>
          </div>
          <button className="btn btn-remove" type="button" disabled={saving} onClick={() => setConfirmDelete(true)}><Trash2 size={15} /> Delete dog</button>
        </div>
      ) : null}
      {confirmDelete ? (
        <ConfirmDialog
          title={`Delete ${dog.name || 'this dog'}?`}
          confirmLabel="Delete dog"
          busyLabel="Deleting…"
          danger
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            const { error: err } = await supabase.rpc('delete_dog', { p_id: id })
            if (err) return err.message
            allowLeave()
            navigate('/ops/dogs', { state: { flash: `${dog.name} moved to Recently deleted. Restore it there within 7 days if this was a mistake.` } })
            return null
          }}
        >
          {dog.name}'s profile will be hidden from the website and the staff desk and moved to <b>Recently deleted</b>.
          You can restore it there for 7 days, then it is deleted for good.
        </ConfirmDialog>
      ) : null}
      {!isNew && !intakeId && femaleAdult ? (
        <div className="panel" style={{ marginTop: 16, maxWidth: 720 }}>
          <h3>Her puppies</h3>
          {pups.map((p) => <p key={p.id}><Link to={`/ops/dogs/${p.id}`}>{p.name}</Link> · {p.status}</p>)}
          <form
            className="row wrap"
            style={{ marginTop: 10 }}
            onSubmit={(e) => {
              e.preventDefault()
              if (!pupName.trim()) return
              confirm({
                title: `Add puppy ${pupName.trim()}?`,
                body: `${pupName.trim()} will be added as ${dog.name}'s puppy.`,
                confirmLabel: 'Add puppy',
                action: addPuppy,
              })
            }}
          >
            <input placeholder="Puppy name" value={pupName} onChange={(e) => setPupName(e.target.value)} disabled={addingPup} />
            <button className="btn btn-primary" type="submit" disabled={addingPup}>{addingPup ? <><Loader2 size={16} className="spin" /> Adding…</> : 'Add puppy'}</button>
          </form>
        </div>
      ) : null}
      {dialog}
      {leaveDialog}
    </div>
  )
}

export function AdoptionsPage() {
  const { confirm, dialog } = useConfirm()
  const [rows, setRows] = useState<(Adoption & { dogs?: { name: string } | null })[]>([])
  const [peek, setPeek] = useState<(Adoption & { dogs?: { name: string } | null }) | null>(null)
  const [q, setQ] = useState('')

  async function load() {
    const { data } = await supabase.from('adoptions').select('*, dogs(name)').order('created_at', { ascending: false })
    setRows((data as typeof rows) || [])
  }
  useEffect(() => { load() }, [])

  async function decide(id: string, how: 'approve' | 'reject') {
    const fn = how === 'approve' ? 'approve_adoption' : 'reject_adoption'
    await supabase.rpc(fn, { p_id: id })
    load()
  }

  function open(a: Adoption & { dogs?: { name: string } | null }) {
    setPeek(a)
  }

  const { kind } = useDevice()

  function table(list: typeof rows, pending: boolean, empty: string) {
    if (kind === 'phone') {
      return (
        <div className="dog-list">
          {list.length ? list.map((a) => (
            <div className="dog-row" key={a.id}>
              <div className="dog-row-main">
                <span className="person-avatar">{a.applicant.slice(0, 1).toUpperCase()}</span>
                <div className="dog-row-info">
                  <div className="dog-row-top">
                    <b>{a.applicant}</b>
                    <span className={`status ${statusClass(a.status)}`}>{a.status}</span>
                  </div>
                  <div className="dog-row-meta">Wants to adopt <b>{a.dogs?.name || 'a dog'}</b></div>
                  <div className="dog-row-meta"><a href={`tel:${a.phone}`}>{a.phone}</a> · {ago(a.created_at)} · {a.id_photo_url ? 'ID attached' : 'No ID'}</div>
                  {a.note ? <div className="dog-row-note">{a.note}</div> : null}
                </div>
              </div>
              <div className="dog-row-actions">
                <button className="btn btn-ghost" type="button" onClick={() => open(a)}>View</button>
                {pending ? (
                  <>
                    <button className="btn btn-primary btn-sm" type="button" onClick={() => confirm({
                      title: `Approve ${a.applicant}'s application?`,
                      body: `${a.dogs?.name || 'The dog'} will be marked as adopted, and any other pending requests for this dog will be closed.`,
                      confirmLabel: 'Approve',
                      action: () => decide(a.id, 'approve'),
                    })}>Approve</button>
                    <button className="btn btn-remove" type="button" onClick={() => confirm({
                      title: `Reject ${a.applicant}'s application?`,
                      body: `The application for ${a.dogs?.name || 'this dog'} will be marked as rejected.`,
                      confirmLabel: 'Reject',
                      danger: true,
                      action: () => decide(a.id, 'reject'),
                    })}>Reject</button>
                  </>
                ) : null}
              </div>
            </div>
          )) : <p className="empty panel">{empty}</p>}
        </div>
      )
    }
    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Applicant</th><th>Dog</th><th>Telephone</th><th>Who wants to adopt</th><th>ID</th><th>When</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {list.length ? list.map((a) => (
              <tr key={a.id}>
                <td>{a.applicant}</td>
                <td>{a.dogs?.name || '—'}</td>
                <td>{a.phone}</td>
                <td>{a.note}</td>
                <td><span className={`status ${a.id_photo_url ? 'active' : 'adopted'}`}>{a.id_photo_url ? 'Yes' : 'No'}</span></td>
                <td>{ago(a.created_at)}</td>
                <td><span className={`status ${statusClass(a.status)}`}>{a.status}</span></td>
                <td>
                  <div className="inline">
                    <button className="btn btn-ghost" type="button" onClick={() => open(a)}>View</button>
                    {pending ? (
                      <>
                        <button className="btn btn-coral" type="button" onClick={() => confirm({
                      title: `Approve ${a.applicant}'s application?`,
                      body: `${a.dogs?.name || 'The dog'} will be marked as adopted, and any other pending requests for this dog will be closed.`,
                      confirmLabel: 'Approve',
                      action: () => decide(a.id, 'approve'),
                    })}>Approve</button>
                        <button className="btn btn-ghost" type="button" onClick={() => confirm({
                      title: `Reject ${a.applicant}'s application?`,
                      body: `The application for ${a.dogs?.name || 'this dog'} will be marked as rejected.`,
                      confirmLabel: 'Reject',
                      danger: true,
                      action: () => decide(a.id, 'reject'),
                    })}>Reject</button>
                      </>
                    ) : null}
                  </div>
                </td>
              </tr>
            )) : <tr><td colSpan={8} className="empty">{empty}</td></tr>}
          </tbody>
        </table>
      </div>
    )
  }

  // Search by adopter name, contact number (spaces and dashes ignored), e-mail or dog.
  const term = q.trim().toLowerCase()
  const digits = term.replace(/\D/g, '')
  const found = term ? rows.filter((a) =>
    [a.applicant, a.email, a.dogs?.name, a.address].some((v) => (v || '').toLowerCase().includes(term))
    || (digits.length >= 3 && (a.phone || '').replace(/\D/g, '').includes(digits))) : rows
  const pending = found.filter((a) => a.status === 'pending')
  const approved = found.filter((a) => a.status === 'approved')
  const rejected = found.filter((a) => a.status === 'rejected')
  const none = term ? 'No matches.' : ''

  return (
    <div>
      <div className="page-head-row">
        <h1 className="page-h1">Adoptions</h1>
        <DownloadButton name="pawtrack-adoption-applications" dateLabel="date the application was sent" build={async (month) => {
          const { data } = await supabase.from('adoptions').select('*, dogs(name, oso_id)').order('created_at', { ascending: false })
          const list = ((data as (Adoption & { decided_at: string | null; dogs?: { name: string; oso_id: string } | null })[]) || [])
            .filter((x) => !month || monthOf(x.created_at) === month)
          return {
            headers: ['Applied on', 'Dog', 'OSO ID', 'Applicant', 'Phone', 'Email', 'Address', 'Home', 'Other pets', 'Monthly income', 'Who wants to adopt / note', 'Status', 'Decided on'],
            rows: list.map((x) => [isoDay(x.created_at), x.dogs?.name, x.dogs?.oso_id, x.applicant, x.phone, x.email, x.address, x.home, x.pets, x.monthly_income, x.note,
              x.status === 'approved' ? 'Approved' : x.status === 'rejected' ? 'Rejected' : 'Pending', isoDay(x.decided_at)]),
          }
        }} />
      </div>
      <div className="staff-toolbar">
        <input className="staff-search" type="search" placeholder="Search by adopter name, contact number, e-mail or dog" value={q} onChange={(e) => setQ(e.target.value)} />
        {term ? <span className="muted small">{found.length} of {rows.length} application{rows.length === 1 ? '' : 's'}</span> : null}
      </div>
      <h3 className="table-h">Pending</h3>
      {table(pending, true, none || 'No pending applications.')}
      <h3 className="table-h">Approved</h3>
      {table(approved, false, none || 'No approved adoptions yet.')}
      <h3 className="table-h">Rejected</h3>
      {table(rejected, false, none || 'No rejected applications.')}
      {peek ? (
        <Modal onClose={() => setPeek(null)}>
          <div className="create-head"><b>Adoption application</b><button className="chat-x" type="button" onClick={() => setPeek(null)} aria-label="Close"><X size={18} /></button></div>
          <div className="adopt-card-body">
            <AdoptionDetails a={peek} dogName={peek.dogs?.name} />
          </div>
        </Modal>
      ) : null}
      {dialog}
    </div>
  )
}

type DonationEdit = { amount: number; method: string; reference: string; name: string; email: string; purpose: string }

const DONATION_METHODS = ['GCash', 'GoTyme', 'Bank Transfer', 'Cash / Walk-in', 'In-kind Donation']
const DONATION_PURPOSES = ['General Fund', 'Dog Food & Supplies', 'Veterinary Care', 'Spay & Neuter Program', 'Shelter Upkeep']

/** Staff record a donation by hand: saved as confirmed, dated the day it was received, no email sent. */
function AddDonation({ onClose, onSaved }: { onClose: () => void; onSaved: (msg: string) => void }) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'money' | 'goods'>('money')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('Cash / Walk-in')
  const [purpose, setPurpose] = useState('General Fund')
  const [reference, setReference] = useState('')
  const [items, setItems] = useState('')
  const [received, setReceived] = useState(localDate())
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const goods = kind === 'goods'

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!goods && !/^[1-9]\d{0,5}$/.test(amount)) { setError('Amount must be a whole number from 1 to 999,999.'); return }
    if (goods && !items.trim()) { setError('List the food or supplies donated.'); return }
    if (!received || received > localDate()) { setError('Pick the date the donation was received (not a future date).'); return }
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('record_donation', {
      p_name: name.trim(),
      p_amount: goods ? Number(amount || 0) : Number(amount),
      p_method: goods ? 'In-kind Donation' : method,
      p_purpose: goods ? 'Dog Food & Supplies' : purpose,
      p_received: received,
      p_reference: goods ? '' : reference.trim(),
      p_items: goods ? items.trim() : '',
      p_message: note.trim(),
    })
    setBusy(false)
    if (error) { setError(error.message); return }
    onSaved(`${goods ? 'Food & supplies' : peso(Number(amount))} from ${name.trim() || 'Anonymous'} recorded.`)
  }

  return (
    <Modal onClose={onClose}>
      <div className="create-head"><b>Add a donation</b><button className="chat-x" type="button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
      <form className="adopt-card-body" onSubmit={save}>
        <p className="muted">For donations received at the shelter or from past records. It is saved as confirmed and counts in the totals right away. No email is sent.</p>
        <div className="seg" role="tablist" aria-label="Donation type" style={{ marginBottom: 12 }}>
          <button type="button" role="tab" aria-selected={!goods} className={'seg-btn' + (!goods ? ' on' : '')} onClick={() => setKind('money')}>Money</button>
          <button type="button" role="tab" aria-selected={goods} className={'seg-btn' + (goods ? ' on' : '')} onClick={() => setKind('goods')}>Food & supplies</button>
        </div>
        <div className="form-grid">
          <div>
            <label htmlFor="a-name">Donor name <span className="muted">(blank = Anonymous)</span></label>
            <input id="a-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label htmlFor="a-date">Date received *</label>
            <input id="a-date" type="date" value={received} max={localDate()} onChange={(e) => setReceived(e.target.value)} />
          </div>
          {goods ? (
            <>
              <div className="full">
                <label htmlFor="a-items">Items donated *</label>
                <textarea id="a-items" rows={2} maxLength={500} value={items} placeholder="e.g. 2 sacks of dog food, 1 box of dewormer" onChange={(e) => setItems(e.target.value)} />
              </div>
              <div>
                <label htmlFor="a-value">Estimated value <span className="muted">(optional)</span></label>
                <div className="peso-input">
                  <span aria-hidden="true">₱</span>
                  <input id="a-value" inputMode="numeric" value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 6))} />
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="a-amount">Amount *</label>
                <div className="peso-input">
                  <span aria-hidden="true">₱</span>
                  <input id="a-amount" inputMode="numeric" value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 6))} />
                </div>
              </div>
              <div>
                <label htmlFor="a-method">Paid with</label>
                <select id="a-method" value={method} onChange={(e) => setMethod(e.target.value)}>
                  {DONATION_METHODS.filter((m) => m !== 'In-kind Donation').map((m) => <option key={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="a-ref">Reference no. <span className="muted">(optional)</span></label>
                <input id="a-ref" value={reference} maxLength={80} onChange={(e) => setReference(e.target.value)} />
              </div>
              <div>
                <label htmlFor="a-purpose">Purpose</label>
                <select id="a-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)}>
                  {DONATION_PURPOSES.map((p) => <option key={p}>{p}</option>)}
                </select>
              </div>
            </>
          )}
          <div className="full">
            <label htmlFor="a-note">Note <span className="muted">(optional)</span></label>
            <input id="a-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        {error ? <p className="err">{error}</p> : null}
        <div className="dialog-actions">
          <button className="btn btn-light" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Add donation'}</button>
        </div>
      </form>
    </Modal>
  )
}

function EditDonation({ d, onClose, onSave }: { d: Donation; onClose: () => void; onSave: (next: DonationEdit) => void }) {
  const [amount, setAmount] = useState(String(Math.round(Number(d.amount))))
  const [method, setMethod] = useState<string>(d.method)
  const [reference, setReference] = useState(d.reference_no || '')
  const [name, setName] = useState(d.anonymous || d.name === 'Anonymous' ? '' : d.name)
  const [email, setEmail] = useState(d.email || '')
  const [purpose, setPurpose] = useState(d.purpose)
  const [error, setError] = useState('')

  return (
    <Modal onClose={onClose}>
      <div className="create-head"><b>Edit donation</b><button className="chat-x" type="button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
      <form
        className="adopt-card-body"
        onSubmit={(e) => {
          e.preventDefault()
          if (!/^[1-9]\d{0,5}$/.test(amount)) { setError('Amount must be a whole number from 1 to 999,999.'); return }
          setError('')
          onSave({ amount: Number(amount), method, reference: reference.trim(), name: name.trim(), email: email.trim(), purpose })
        }}
      >
        <p className="muted">Fix a mistake in what the donor entered. Changes are recorded in the activity log.</p>
        <label htmlFor="e-amount">Amount *</label>
        <div className="peso-input">
          <span aria-hidden="true">₱</span>
          <input id="e-amount" inputMode="numeric" value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 6))} />
        </div>
        <div className="form-grid">
          <div>
            <label htmlFor="e-method">Paid with</label>
            <select id="e-method" value={method} onChange={(e) => setMethod(e.target.value)}>
              {DONATION_METHODS.map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="e-ref">Reference no.</label>
            <input id="e-ref" value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
          <div>
            <label htmlFor="e-name">Donor name <span className="muted">(blank = Anonymous)</span></label>
            <input id="e-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label htmlFor="e-email">Email</label>
            <input id="e-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="full">
            <label htmlFor="e-purpose">Purpose</label>
            <select id="e-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)}>
              {DONATION_PURPOSES.map((p) => <option key={p}>{p}</option>)}
            </select>
          </div>
        </div>
        {error ? <p className="err">{error}</p> : null}
        <div className="dialog-actions">
          <button className="btn btn-light" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit">Save changes</button>
        </div>
      </form>
    </Modal>
  )
}

const isGoods = (d: Donation) => d.method === 'In-kind Donation'
const shortGift = (d: Donation) => (isGoods(d) ? 'food & supplies' : peso(Number(d.amount)))
const goodsLine = (d: Donation) => [
  d.delivery === 'Pick up' ? 'Pick up' : d.delivery === 'Drop off' ? 'Drop off' : '',
  d.preferred_date ? new Date(`${d.preferred_date}T12:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) : '',
  d.phone || '',
  Number(d.amount) > 0 ? `≈ ${peso(Number(d.amount))}` : '',
].filter(Boolean).join(' · ')

export function DonationsPage() {
  const { confirm, dialog } = useConfirm()
  const [rows, setRows] = useState<Donation[]>([])
  const { isAdmin } = useAuth()
  const [editing, setEditing] = useState<Donation | null>(null)
  const [adding, setAdding] = useState(false)
  const [reject, setReject] = useState<Donation | null>(null)
  const [receiptUrl, setReceiptUrl] = useState('')
  const [flash, setFlash] = useState('')
  const { kind } = useDevice()

  async function load() {
    const { data } = await supabase.from('donations').select('*').order('created_at', { ascending: false })
    setRows((data as Donation[]) || [])
  }
  useEffect(() => { load() }, [])

  async function decide(d: Donation, confirm: boolean) {
    const { error } = await supabase.rpc('decide_donation', { p_id: d.id, p_confirm: confirm })
    if (error) return error.message
    setFlash(confirm ? `${shortGift(d)} from ${d.name} confirmed.` : `${shortGift(d)} from ${d.name} rejected.`)
    load()
    return null
  }

  async function openReceipt(d: Donation) {
    const { data } = await supabase.storage.from('donation-receipts').createSignedUrl(d.receipt_path, 120)
    setReceiptUrl(data?.signedUrl || '')
  }

  const pending = rows.filter((d) => d.status === 'pending')
  const confirmed = rows.filter((d) => d.status === 'confirmed')
  const rejected = rows.filter((d) => d.status === 'rejected')
  // Money totals only; food & supplies are counted separately.
  const total = confirmed.filter((d) => !isGoods(d)).reduce((s, d) => s + Number(d.amount), 0)
  const waiting = pending.filter((d) => !isGoods(d)).reduce((s, d) => s + Number(d.amount), 0)
  const goodsReceived = confirmed.filter(isGoods).length

  const card = (d: Donation, actions: boolean) => (
    <div className="dog-row" key={d.id}>
      <div className="dog-row-main">
        <span className="person-avatar">{isGoods(d) ? <Package size={18} /> : <HandCoins size={18} />}</span>
        <div className="dog-row-info">
          <div className="dog-row-top">
            <b>{d.name}</b>
            <span className="amount">{isGoods(d) ? 'Food & supplies' : peso(Number(d.amount))}</span>
          </div>
          {isGoods(d) ? (
            <>
              <div className="dog-row-note">{d.items}</div>
              {goodsLine(d) ? <div className="dog-row-meta">{goodsLine(d)}</div> : null}
            </>
          ) : (
            <div className="dog-row-meta">{d.method}{d.reference_no ? ` · Ref ${d.reference_no}` : ''} · {d.purpose}</div>
          )}
          <div className="dog-row-meta">{ago(d.created_at)}{d.email ? ` · ${d.email}` : ''}</div>
          {d.message ? <div className="dog-row-note">{d.message}</div> : null}
        </div>
      </div>
      {actions || d.receipt_path || isAdmin ? (
        <div className="dog-row-actions">
          {d.receipt_path ? <button className="btn btn-ghost" type="button" onClick={() => openReceipt(d)}><ImageIcon size={14} /> Receipt</button> : null}
          {actions ? (
            <>
              <button className="btn btn-primary btn-sm" type="button" onClick={() => confirm({
                title: `Confirm ${shortGift(d)} from ${d.name}?`,
                body: isGoods(d)
                  ? <>Only confirm once these items have reached the shelter: <b>{d.items}</b>.{d.email ? ' The donor will get a thank-you email.' : ''}</>
                  : <>Only confirm if you found this payment{d.reference_no ? <> with reference <b>{d.reference_no}</b></> : null} in {d.method}. It will be added to the totals{d.email ? ' and the donor will get a thank-you email' : ''}.</>,
                confirmLabel: 'Confirm donation',
                action: () => decide(d, true),
              })}>
                <Check size={15} /> Confirm
              </button>
              <button className="btn btn-remove" type="button" onClick={() => setReject(d)}><X size={14} /> Reject</button>
            </>
          ) : null}
          {isAdmin ? <button className="btn btn-ghost" type="button" onClick={() => setEditing(d)}><Pencil size={14} /> Edit</button> : null}
        </div>
      ) : null}
    </div>
  )

  const table = (list: Donation[], empty: string) => kind === 'phone' ? (
    <div className="dog-list">{list.length ? list.map((d) => card(d, false)) : <p className="empty panel">{empty}</p>}</div>
  ) : (
    <div className="table-wrap">
      <table>
        <thead><tr><th>From</th><th>Amount / items</th><th>Method</th><th>Reference / delivery</th><th>Purpose</th><th>When</th><th></th></tr></thead>
        <tbody>
          {list.length ? list.map((d) => (
            <tr key={d.id}>
              <td>{d.name}</td>
              <td>{isGoods(d) ? <span title={d.items}>{(d.items || '').length > 40 ? d.items!.slice(0, 40) + '…' : d.items}</span> : peso(Number(d.amount))}</td>
              <td>{isGoods(d) ? 'Food & supplies' : d.method}</td>
              <td>{isGoods(d) ? goodsLine(d) || '—' : d.reference_no || '—'}</td>
              <td>{d.purpose}</td><td>{ago(d.created_at)}</td>
              <td>
                <div className="inline">
                  {d.receipt_path ? <button className="btn btn-ghost" type="button" onClick={() => openReceipt(d)}><ImageIcon size={14} /> Receipt</button> : null}
                  {isAdmin ? <button className="btn btn-ghost" type="button" onClick={() => setEditing(d)}><Pencil size={14} /> Edit</button> : null}
                </div>
              </td>
            </tr>
          )) : <tr><td colSpan={7} className="empty">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  )

  return (
    <div>
      <div className="page-head-row">
        <h1 className="page-h1">Donations</h1>
        <DownloadButton name="pawtrack-donations" dateLabel="date the donation was sent" build={async (month) => {
          const { data } = await supabase.from('donations').select('*, dogs(name)').order('created_at', { ascending: false })
          const list = ((data as (Donation & { dogs?: { name: string } | null })[]) || []).filter((x) => !month || monthOf(x.created_at) === month)
          return {
            headers: ['Date sent', 'Type', 'Donor', 'Email', 'Phone', 'Amount (PHP)', 'Method', 'Reference no.', 'Purpose', 'Items (food & supplies)', 'Drop off / pick up', 'Preferred date', 'For dog', 'Message', 'Status', 'Decided on'],
            rows: list.map((x) => {
              const goods = x.method === 'In-kind Donation'
              return [isoDay(x.created_at), goods ? 'Food & supplies' : 'Money', x.anonymous ? 'Anonymous' : x.name, x.email, x.phone || '', goods && !Number(x.amount) ? '' : Number(x.amount).toFixed(2),
                goods ? '' : x.method, x.reference_no, goods ? '' : x.purpose, x.items || '', x.delivery || '', isoDay(x.preferred_date), x.dogs?.name || '', x.message,
                x.status === 'confirmed' ? 'Confirmed' : x.status === 'rejected' ? 'Rejected' : 'Pending', isoDay(x.decided_at)]
            }),
          }
        }} />
      </div>
      <p className="page-sub">Check each donation against GCash or the bank before confirming. Only confirmed donations count in the total.</p>
      {flash ? <Flash text={flash} onClose={() => setFlash('')} /> : null}
      <div className="staff-toolbar">
        <span />
        <button className="btn btn-primary" type="button" onClick={() => setAdding(true)}><Plus size={16} /> Add a donation</button>
      </div>
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
        <Kpi icon={<HandCoins size={18} />} n={peso(total)} l="Confirmed donations" />
        <Kpi icon={<ClipboardList size={18} />} n={`${pending.length} · ${peso(waiting)}`} l="Waiting to confirm" tone="warn" />
        <Kpi icon={<Package size={18} />} n={goodsReceived} l="Food & supplies received" />
      </div>

      <h2 className="table-h">Waiting to confirm {pending.length ? <span className="nav-badge">{pending.length}</span> : null}</h2>
      <div className="dog-list">
        {pending.length ? pending.map((d) => card(d, true)) : <p className="empty panel">Nothing to confirm right now.</p>}
      </div>

      <h2 className="table-h">Confirmed</h2>
      {table(confirmed, 'No confirmed donations yet.')}

      {rejected.length ? (
        <>
          <h2 className="table-h">Rejected</h2>
          {table(rejected, '')}
        </>
      ) : null}

      {reject ? (
        <ConfirmDialog
          title="Reject this donation?"
          confirmLabel="Reject donation"
          busyLabel="Rejecting…"
          danger
          onClose={() => setReject(null)}
          onConfirm={async () => {
            const err = await decide(reject, false)
            if (!err) setReject(null)
            return err
          }}
        >
          {isGoods(reject)
            ? <>Only reject it if these items won't be coming: {reject.items}.</>
            : <>Only reject it if you can't find {peso(Number(reject.amount))}{reject.reference_no ? ` with reference ${reject.reference_no}` : ''} in GCash or the bank.
              It won't be counted in the totals.</>}
        </ConfirmDialog>
      ) : null}
      {receiptUrl ? (
        <Modal onClose={() => setReceiptUrl('')}>
          <div className="create-head"><b>Receipt</b><button className="chat-x" type="button" onClick={() => setReceiptUrl('')} aria-label="Close"><X size={18} /></button></div>
          <div className="adopt-card-body"><img src={receiptUrl} alt="Donation receipt" style={{ width: '100%', borderRadius: 10 }} /></div>
        </Modal>
      ) : null}
      {adding ? <AddDonation onClose={() => setAdding(false)} onSaved={(msg) => { setAdding(false); setFlash(msg); load() }} /> : null}
      {editing ? (
        <EditDonation
          d={editing}
          onClose={() => setEditing(null)}
          onSave={(next) => confirm({
            title: 'Save changes to this donation?',
            body: <>The donation will be updated to <b>{peso(next.amount)}</b> from <b>{next.name || 'Anonymous'}</b>{next.reference ? <> (ref {next.reference})</> : null}. This is recorded in the activity log.</>,
            confirmLabel: 'Save changes',
            busyLabel: 'Saving…',
            action: async () => {
              const { error } = await supabase.rpc('update_donation', {
                p_id: editing.id,
                p_amount: next.amount,
                p_method: next.method,
                p_reference: next.reference,
                p_name: next.name,
                p_email: next.email,
                p_purpose: next.purpose,
              })
              if (error) return error.message
              setEditing(null)
              setFlash('Donation updated.')
              load()
              return null
            },
          })}
        />
      ) : null}
      {dialog}
    </div>
  )
}

const KIND_LABEL: Record<string, string> = { contact: 'Message', adoption: 'Adoption', donation: 'Donation', staff: 'Staff application', report: 'Community report' }
const KIND_CLASS: Record<string, string> = { contact: 'adopted', adoption: 'pending', donation: 'active', staff: 'pending', report: 'dead' }

type InboxReply = { id: string; message_id: string; body: string; sent_by_name: string; created_at: string }

const canEmail = (email: string) => /^[^\s@]+@[^\s@]+$/.test((email || '').trim())

/** Fired after the Inbox marks messages read, so the menu badge updates. */
export const INBOX_READ_EVENT = 'pawtrack:inbox-read'

function MessageCard({ m, replies, onReplied }: {
  m: InboxMessage
  replies: InboxReply[]
  onReplied: (r: InboxReply) => void
}) {
  const { confirm, dialog } = useConfirm()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const busy = useRef(false)

  async function send() {
    if (busy.current || !text.trim()) return
    busy.current = true
    setSending(true)
    setError('')
    const { data, error: err } = await supabase.functions.invoke('notify-admin', {
      body: { action: 'reply', message_id: m.id, body: text.trim() },
    })
    busy.current = false
    setSending(false)
    if (err || data?.error) {
      let msg = data?.error as string | undefined
      if (!msg && err && 'context' in err) {
        try { msg = (await (err as { context: Response }).context.json()).error } catch { /* ignore */ }
      }
      setError(msg || 'The reply could not be sent. Please try again.')
      return
    }
    if (data?.reply) onReplied(data.reply as InboxReply)
    setText('')
    setOpen(false)
    setSent(true)
  }

  return (
    <div className={'panel msg' + (m.read ? '' : ' unread')}>
      <div className="msg-head">
        <span className={`status ${KIND_CLASS[m.kind] || 'adopted'}`}>{KIND_LABEL[m.kind] || m.kind}</span>
        {!m.read ? <span className="msg-new">New</span> : null}
        {replies.length ? <span className="msg-replied"><Check size={12} /> Replied</span> : null}
        <span className="msg-time">{ago(m.created_at)}</span>
      </div>
      <b className="msg-subject">{m.subject}</b>
      <div className="muted msg-from">{m.name}{m.email ? ` · ${m.email}` : ' · no email given'}</div>
      <p className="msg-body">{m.body}</p>

      {replies.map((r) => (
        <div className="msg-reply" key={r.id}>
          <div className="msg-reply-head"><Reply size={13} /> {r.sent_by_name || 'Staff'} replied · {ago(r.created_at)}</div>
          <p>{r.body}</p>
        </div>
      ))}

      {open ? (
        <form
          className="msg-compose"
          onSubmit={(e) => {
            e.preventDefault()
            if (!text.trim()) return
            confirm({
              title: `Send this reply to ${m.name}?`,
              body: `It will be emailed to ${m.email} from the PawTrack email.`,
              confirmLabel: 'Send reply',
              busyLabel: 'Sending…',
              action: send,
            })
          }}
        >
          <label className="sr-only" htmlFor={`reply-${m.id}`}>Reply to {m.name}</label>
          <textarea
            id={`reply-${m.id}`}
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Write your reply to ${m.name}…`}
            disabled={sending}
            autoFocus
          />
          <div className="muted msg-to">Sends from the PawTrack email to {m.email}</div>
          {error ? <p className="err">{error}</p> : null}
          <div className="inline">
            <button className="btn btn-primary btn-sm" type="submit" disabled={sending || !text.trim()}>
              {sending ? <><Loader2 size={15} className="spin" /> Sending…</> : <><Send size={15} /> Send reply</>}
            </button>
            <button className="btn btn-ghost" type="button" disabled={sending} onClick={() => { setOpen(false); setError('') }}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="inline">
          {canEmail(m.email) ? (
            <button className="btn btn-primary btn-sm" type="button" onClick={() => { setOpen(true); setSent(false) }}>
              <Reply size={15} /> Reply
            </button>
          ) : null}
          {m.kind === 'staff' ? <Link className="btn btn-light btn-sm" to="/ops/staff"><Users size={15} /> Review application</Link> : null}
          {sent ? <span className="msg-sent"><Check size={14} /> Reply sent</span> : null}
        </div>
      )}
      {dialog}
    </div>
  )
}

export function InboxPage() {
  const [rows, setRows] = useState<InboxMessage[]>([])
  const [replies, setReplies] = useState<InboxReply[]>([])
  useEffect(() => {
    // Read status is per account: what this person hadn't seen yet is shown
    // as New on this visit, then everything is marked read for them only.
    Promise.all([
      supabase.from('inbox_messages').select('*').order('created_at', { ascending: false }),
      supabase.from('inbox_replies').select('*').order('created_at'),
      supabase.from('inbox_reads').select('message_id'),
    ]).then(async ([{ data }, { data: r }, { data: seen }]) => {
      const mine = new Set(((seen as { message_id: string }[]) || []).map((x) => x.message_id))
      setRows(((data as InboxMessage[]) || []).map((m) => ({ ...m, read: mine.has(m.id) })))
      setReplies((r as InboxReply[]) || [])
      await supabase.rpc('mark_inbox_read')
      window.dispatchEvent(new Event(INBOX_READ_EVENT))
    })
  }, [])
  return (
    <div>
      <h1 className="page-h1">Inbox</h1>
      <p className="page-sub">Messages, adoption applications, donations and staff applications. Each one is also emailed to the admin. Opening the Inbox marks everything as read for your account.</p>
      {rows.length ? rows.map((m) => (
        <MessageCard
          key={m.id}
          m={m}
          replies={replies.filter((r) => r.message_id === m.id)}
          onReplied={(r) => setReplies((cur) => [...cur, r])}
        />
      )) : <p className="empty panel">No messages yet.</p>}
    </div>
  )
}

// ---- Community reports --------------------------------------------------------

type StaffReport = {
  id: string
  target_kind: 'post' | 'comment' | 'user' | 'message'
  target_id: string
  reason: string
  details: string
  status: string
  resolution: string
  created_at: string
  reports: number
  reporter_name: string | null
  reporter_username: string | null
  author_id: string | null
  author_name: string | null
  author_username: string | null
  author_status: string | null
  preview_text: string | null
  preview_photo: string | null
  post_id: string | null
  exists_still: boolean
}

type Suspended = { id: string; username: string; display_name: string; avatar_url: string; created_at: string }

const REPORT_WHAT: Record<StaffReport['target_kind'], string> = { post: 'Post', comment: 'Comment', user: 'Account', message: 'Private message' }

export function ReportsPage() {
  const { isAdmin } = useAuth()
  const { confirm, dialog } = useConfirm()
  const [tab, setTab] = useState<'open' | 'resolved' | 'dismissed'>('open')
  const [rows, setRows] = useState<StaffReport[] | null>(null)
  const [suspended, setSuspended] = useState<Suspended[]>([])

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('staff_reports', { p_status: tab })
    setRows((data as StaffReport[]) || [])
    if (isAdmin) {
      const { data: s } = await supabase.rpc('suspended_members')
      setSuspended((s as Suspended[]) || [])
    }
  }, [tab, isAdmin])
  useEffect(() => { setRows(null); load() }, [load])

  function act(r: StaffReport, action: 'dismiss' | 'remove' | 'suspend') {
    const thing = REPORT_WHAT[r.target_kind].toLowerCase()
    const who = r.author_name || 'this person'
    const text = {
      dismiss: { title: 'Dismiss this report?', body: `Nothing will be removed. All open reports about this ${thing} will be closed.`, label: 'Dismiss', danger: false },
      remove: { title: `Remove this ${thing}?`, body: `The ${thing} by ${who} will be removed for good, and the reports about it closed.`, label: `Remove ${thing}`, danger: true },
      suspend: { title: `Suspend ${who}?`, body: `${who} won't be able to sign in to post, comment or message, and their posts are hidden. You can restore the account later.`, label: 'Suspend account', danger: true },
    }[action]
    confirm({
      title: text.title,
      body: text.body,
      confirmLabel: text.label,
      danger: text.danger,
      action: async () => {
        const { error } = await supabase.rpc('resolve_report', { p_id: r.id, p_action: action })
        if (error) return error.message
        load()
        return null
      },
    })
  }

  const link = (r: StaffReport) =>
    r.target_kind === 'post' || r.target_kind === 'comment' ? (r.post_id ? `/community/p/${r.post_id}` : null)
      : r.target_kind === 'user' && r.author_username ? `/community/u/${r.author_username}` : null

  return (
    <div>
      <h1 className="page-h1">Reports</h1>
      <p className="page-sub">Posts, comments, accounts and messages that Community members reported. Review each one and decide what to do.</p>
      <div className="feed-tabs ops-tabs" role="tablist">
        {(['open', 'resolved', 'dismissed'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} type="button" onClick={() => setTab(t)}>
            {t === 'open' ? 'Open' : t === 'resolved' ? 'Resolved' : 'Dismissed'}
          </button>
        ))}
      </div>
      {rows === null ? <p className="empty">Loading…</p> : rows.length === 0 ? (
        <p className="empty panel">{tab === 'open' ? 'No open reports. All clear!' : 'Nothing here yet.'}</p>
      ) : (
        <div className="report-list">
          {rows.map((r) => {
            const href = link(r)
            return (
              <div key={r.id} className="panel report-card">
                <div className="report-top">
                  <span className="status dead">{r.reason}</span>
                  <b>{REPORT_WHAT[r.target_kind]}</b>
                  {r.reports > 1 ? <span className="status pending">{r.reports} reports</span> : null}
                  <span className="muted small">{ago(r.created_at)} · by {r.reporter_name || 'a member'}</span>
                </div>
                {r.details ? <p className="report-details">"{r.details}"</p> : null}
                <div className="report-preview">
                  {!r.exists_still ? <p className="muted">This was already deleted.</p> : (
                    <>
                      {r.preview_photo ? <img src={r.preview_photo} alt="" /> : null}
                      <div>
                        <p className="muted small">
                          {r.target_kind === 'user' ? 'Account' : 'Written by'}{' '}
                          {r.author_username ? <Link to={`/community/u/${r.author_username}`}>{r.author_name} (@{r.author_username})</Link> : 'a deleted account'}
                          {r.author_status === 'suspended' ? ' · suspended' : ''}
                        </p>
                        {r.preview_text ? <p className="report-text">{r.preview_text}</p> : <p className="muted small">{r.target_kind === 'user' ? 'No bio.' : 'Photo only.'}</p>}
                        {href ? <Link className="small" to={href}>Open on the Community →</Link> : null}
                      </div>
                    </>
                  )}
                </div>
                {r.status === 'open' ? (
                  <div className="report-actions">
                    <button className="btn btn-light btn-sm" type="button" onClick={() => act(r, 'dismiss')}>Dismiss</button>
                    {r.target_kind !== 'user' && r.exists_still ? (
                      <button className="btn btn-remove btn-sm" type="button" onClick={() => act(r, 'remove')}><Trash2 size={14} /> Remove {REPORT_WHAT[r.target_kind].toLowerCase()}</button>
                    ) : null}
                    {isAdmin && r.author_id && r.author_status === 'active' ? (
                      <button className="btn btn-remove btn-sm" type="button" onClick={() => act(r, 'suspend')}><UserX size={14} /> Suspend account</button>
                    ) : null}
                  </div>
                ) : <p className="muted small">{r.resolution}</p>}
              </div>
            )
          })}
        </div>
      )}
      {isAdmin && suspended.length ? (
        <div className="panel" style={{ marginTop: 24 }}>
          <h3>Suspended member accounts</h3>
          {suspended.map((u) => (
            <div key={u.id} className="row wrap" style={{ justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid var(--line)' }}>
              <span>{u.display_name} <span className="muted">@{u.username}</span></span>
              <button className="btn btn-light btn-sm" type="button" onClick={() => confirm({
                title: `Restore ${u.display_name}?`,
                body: `${u.display_name} will be able to post, comment and message again, and their posts will show again.`,
                confirmLabel: 'Restore account',
                action: async () => {
                  const { error } = await supabase.rpc('restore_member', { p_user: u.id })
                  if (error) return error.message
                  load()
                  return null
                },
              })}><RotateCcw size={14} /> Restore</button>
            </div>
          ))}
        </div>
      ) : null}
      {dialog}
    </div>
  )
}

export function StaffAdminPage() {
  const { confirm, dialog } = useConfirm()
  const { isAdmin, profile } = useAuth()
  const [team, setTeam] = useState<Profile[]>([])
  const [apps, setApps] = useState<Profile[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<Profile | null>(null)
  const [flash, setFlash] = useState('')

  async function load() {
    const [{ data: t }, { data: a }] = await Promise.all([
      supabase.from('profiles').select('*').eq('status', 'active').in('role', ['staff', 'admin', 'volunteer']).order('display_name'),
      supabase.rpc('staff_applications'),
    ])
    setTeam((t as Profile[]) || [])
    setApps((a as Profile[]) || [])
  }
  useEffect(() => { if (isAdmin) load() }, [isAdmin])

  async function decide(id: string, approve: boolean) {
    setBusy(id)
    setError('')
    const { error: err } = await supabase.rpc('decide_staff_application', { p_id: id, p_approve: approve })
    setBusy(null)
    if (err) { setError(err.message); return }
    load()
  }

  if (!isAdmin) return <p className="empty">Only administrators can manage staff.</p>
  return (
    <div>
      <h1 className="page-h1">Staff & Volunteers</h1>
      <p className="page-sub">Review staff applications and see who has access to the staff desk.</p>
      {error ? <p className="err">{error}</p> : null}
      {flash ? <Flash text={flash} onClose={() => setFlash('')} /> : null}

      <h2 className="table-h">Pending applications {apps.length ? <span className="nav-badge">{apps.length}</span> : null}</h2>
      {apps.length ? apps.map((u) => (
        <div className="panel person" key={u.id}>
          <span className="person-avatar">{u.display_name.slice(0, 1).toUpperCase()}</span>
          <div className="person-info">
            <b>{u.display_name}</b>
            <div className="muted">@{u.username} · {u.email} · applied {ago(u.created_at)}</div>
          </div>
          <div className="inline">
            <button className="btn btn-primary btn-sm" type="button" disabled={busy === u.id} onClick={() => confirm({
              title: `Approve ${u.display_name}?`,
              body: `${u.display_name} (${u.email}) will be able to sign in to the staff desk.`,
              confirmLabel: 'Approve',
              action: () => decide(u.id, true),
            })}>
              <UserCheck size={15} /> Approve
            </button>
            <button className="btn btn-remove btn-sm" type="button" disabled={busy === u.id} onClick={() => confirm({
              title: `Reject ${u.display_name}?`,
              body: `${u.display_name} won't be able to use the staff desk.`,
              confirmLabel: 'Reject',
              danger: true,
              action: () => decide(u.id, false),
            })}>
              <UserX size={15} /> Reject
            </button>
          </div>
        </div>
      )) : <p className="empty">No applications waiting. People apply from the staff sign-in page.</p>}

      <h2 className="table-h">Active team</h2>
      {team.map((u) => (
        <div className="panel person" key={u.id}>
          <span className="person-avatar">{u.display_name.slice(0, 1).toUpperCase()}</span>
          <div className="person-info">
            <b>{u.display_name}{u.id === profile?.id ? ' (you)' : ''}</b>
            <div className="muted">@{u.username} · {u.email}</div>
          </div>
          <span className={`status ${u.role === 'admin' ? 'pending' : 'active'}`}>{u.role === 'admin' ? 'Administrator' : u.role === 'volunteer' ? 'Volunteer' : 'Staff'}</span>
          {u.role !== 'admin' && u.id !== profile?.id ? (
            <button className="btn btn-remove" type="button" onClick={() => setRemoving(u)} aria-label={`Delete ${u.display_name}`}>
              <Trash2 size={14} /> Delete
            </button>
          ) : null}
        </div>
      ))}
      {removing ? (
        <ConfirmDialog
          title={`Delete ${removing.display_name}'s account?`}
          confirmLabel="Delete account"
          busyLabel="Deleting…"
          danger
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            const { error: err } = await supabase.rpc('delete_staff_account', { p_id: removing.id })
            if (err) return err.message
            setFlash(`${removing.display_name}'s account was deleted.`)
            setRemoving(null)
            load()
            return null
          }}
        >
          <b>{removing.display_name}</b> ({removing.email}) will be signed out and can no longer use the staff desk.
          This can't be undone. They would have to apply again to come back.
        </ConfirmDialog>
      ) : null}
      {dialog}
    </div>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, Loader2, Printer, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { downloadCsv, isoDay } from '../lib/csv'
import { isNativeApp } from '../lib/app'
import { Modal } from './Modal'

type Period = 'weekly' | 'monthly' | 'annually'

type Raw = {
  intakes: { intake_at: string; moved_dog_id: string | null }[]
  dogs: { id: string; intake_at: string; died_at: string | null; deleted_at: string | null; adopted_at: string | null; recorded_from: string }[]
  adoptions: { dog_id: string; created_at: string; decided_at: string | null; status: string }[]
  donations: { created_at: string; amount: number; method: string; status: string }[]
}

type Bucket = { key: string; label: string; start: Date; end: Date }

const COLUMNS = [
  'Dogs arrived',
  'Adoption applications',
  'Dogs adopted',
  'Deaths',
  'Money donations (confirmed)',
  'Amount donated (PHP)',
  'Food & supplies offers',
] as const

const peso = (n: number) => '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const monthBucket = (y: number, m: number): Bucket => {
  const start = new Date(y, m, 1)
  return { key: isoDay(start).slice(0, 7), label: start.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' }), start, end: new Date(y, m + 1, 1) }
}

/** Weekly: the last 12 weeks. Monthly: the one month picked. Annually: each month of the year picked. */
function buckets(period: Period, month: string, year: number): Bucket[] {
  const out: Bucket[] = []
  const now = new Date()
  if (period === 'weekly') {
    // The last 12 weeks, Monday to Sunday.
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7))
    for (let i = 11; i >= 0; i--) {
      const start = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - i * 7)
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7)
      const last = new Date(end.getTime() - 86400000)
      const f = (d: Date) => d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })
      out.push({ key: isoDay(start), label: `${f(start)} – ${f(last)}, ${last.getFullYear()}`, start, end })
    }
  } else if (period === 'monthly') {
    // Each date of the month picked (up to today for the current month).
    const [y, m] = month.split('-').map(Number)
    const days = new Date(y, m, 0).getDate()
    for (let day = 1; day <= days; day++) {
      const start = new Date(y, m - 1, day)
      if (start > now) break
      out.push({ key: isoDay(start), label: start.toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' }), start, end: new Date(y, m - 1, day + 1) })
    }
  } else {
    for (let m = 0; m < 12; m++) out.push(monthBucket(year, m))
  }
  return out
}

/** The first year that has any record, for the year picker. */
function firstYear(raw: Raw) {
  const dates = [
    ...raw.intakes.map((i) => i.intake_at),
    ...raw.dogs.map((d) => d.intake_at),
    ...raw.adoptions.map((a) => a.created_at),
    ...raw.donations.map((d) => d.created_at),
  ].filter(Boolean).map((s) => new Date(s).getTime())
  return new Date(dates.length ? Math.min(...dates) : Date.now()).getFullYear()
}

function summarize(raw: Raw, period: Period, month: string, year: number) {
  const fromIntake = new Set(raw.intakes.map((i) => i.moved_dog_id).filter(Boolean))
  // Dogs marked adopted without an application (e.g. from the paper report) count by adopted_at.
  const withApp = new Set(raw.adoptions.filter((a) => a.status === 'approved').map((a) => a.dog_id))
  const list = buckets(period, month, year)
  const within = (s: string | null | undefined, b: Bucket) => {
    if (!s) return false
    const t = new Date(s).getTime()
    return t >= b.start.getTime() && t < b.end.getTime()
  }
  const rows = list.map((b) => {
    const money = raw.donations.filter((d) => d.method !== 'In-kind Donation' && d.status === 'confirmed' && within(d.created_at, b))
    return {
      label: b.label,
      values: [
        raw.intakes.filter((i) => within(i.intake_at, b)).length
          + raw.dogs.filter((d) => !d.deleted_at && !fromIntake.has(d.id) && !d.recorded_from && within(d.intake_at, b)).length,
        raw.adoptions.filter((a) => within(a.created_at, b)).length,
        raw.adoptions.filter((a) => a.status === 'approved' && within(a.decided_at, b)).length
          + raw.dogs.filter((d) => !d.deleted_at && !withApp.has(d.id) && within(d.adopted_at, b)).length,
        raw.dogs.filter((d) => within(d.died_at, b)).length,
        money.length,
        money.reduce((n, d) => n + Number(d.amount), 0),
        raw.donations.filter((d) => d.method === 'In-kind Donation' && d.status !== 'rejected' && within(d.created_at, b)).length,
      ],
    }
  })
  const totals = COLUMNS.map((_, i) => rows.reduce((n, r) => n + r.values[i], 0))
  return { rows, totals }
}

const nowMonth = () => isoDay(new Date()).slice(0, 7)
const monthName = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
const periodLabel = (p: Period, month: string, year: number) =>
  p === 'weekly' ? 'Weekly (last 12 weeks)' : p === 'monthly' ? `Monthly: ${monthName(month)}, day by day` : `Annually: ${year}, month by month`

/** "Summary report" on the dashboard: shelter totals per week, month or year; download or print. */
export function SummaryReport({ onClose }: { onClose: () => void }) {
  const [raw, setRaw] = useState<Raw | null>(null)
  const [error, setError] = useState('')
  const [period, setPeriod] = useState<Period>('monthly')
  const [note, setNote] = useState('')
  const [month, setMonth] = useState(nowMonth())
  const [year, setYear] = useState(new Date().getFullYear())

  useEffect(() => {
    Promise.all([
      supabase.from('intakes').select('intake_at, moved_dog_id'),
      supabase.from('dogs').select('id, intake_at, died_at, deleted_at, adopted_at, recorded_from'),
      supabase.from('adoptions').select('dog_id, created_at, decided_at, status'),
      supabase.from('donations').select('created_at, amount, method, status'),
    ]).then(([i, d, a, dn]) => {
      const err = [i, d, a, dn].find((r) => r.error)
      if (err?.error) { setError(err.error.message); return }
      setRaw({ intakes: i.data || [], dogs: d.data || [], adoptions: a.data || [], donations: dn.data || [] } as Raw)
    })
  }, [])

  const report = useMemo(() => (raw ? summarize(raw, period, month, year) : null), [raw, period, month, year])
  const years = useMemo(() => {
    const now = new Date().getFullYear()
    const out: number[] = []
    for (let y = now; y >= Math.min(raw ? firstYear(raw) : now, now); y--) out.push(y)
    return out
  }, [raw])
  const showTotal = true
  const fileTag = period === 'monthly' ? month : period === 'annually' ? String(year) : 'weekly'
  const fmt = (v: number, i: number) => (i === 5 ? peso(v) : String(v))

  async function download() {
    if (!report) return
    setNote('')
    const rows = report.rows.map((r) => [r.label, ...r.values.map((v, i) => (i === 5 ? v.toFixed(2) : v))])
    if (showTotal) rows.push(['Total', ...report.totals.map((v, i) => (i === 5 ? v.toFixed(2) : v))])
    const msg = await downloadCsv(`pawtrack-summary-${fileTag}`, ['Period', ...COLUMNS], rows)
    if (msg) setNote(msg)
  }

  function print() {
    if (!report) return
    const head = ['Period', ...COLUMNS].map((h) => `<th>${h}</th>`).join('')
    const body = report.rows.map((r) => `<tr><td>${r.label}</td>${r.values.map((v, i) => `<td>${fmt(v, i)}</td>`).join('')}</tr>`).join('')
    const total = !showTotal ? '' : `<tr class="t"><td>Total</td>${report.totals.map((v, i) => `<td>${fmt(v, i)}</td>`).join('')}</tr>`
    const w = window.open('', '_blank')
    if (!w) { setNote('Allow pop-ups for this site to print the report.'); return }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>PawTrack summary report</title>
      <style>body{font-family:Arial,sans-serif;margin:24px;color:#111}h1{font-size:18px;margin:0}p{margin:4px 0 14px;color:#555;font-size:12px}
      table{border-collapse:collapse;width:100%;font-size:11px}th,td{border:1px solid #999;padding:5px 6px;text-align:right}
      th{background:#e7f3f1}td:first-child,th:first-child{text-align:left}tr.t td{font-weight:bold;background:#f4f4f4}</style></head>
      <body><h1>Ormoc Strays Oasis — PawTrack summary report</h1>
      <p>${periodLabel(period, month, year)} · generated ${new Date().toLocaleString('en-PH')}</p>
      <table><thead><tr>${head}</tr></thead><tbody>${body}${total}</tbody></table></body></html>`)
    w.document.close()
    w.focus()
    w.print()
  }

  return createPortal(
    <Modal onClose={onClose} wide>
      <div className="create-head">
        <b>Summary report</b>
        <button className="chat-x" type="button" onClick={onClose} aria-label="Close"><X size={18} /></button>
      </div>
      <div className="dog-peek-body summary-report">
        <div className="summary-tools">
          <div className="seg" role="tablist" aria-label="Period">
            {(['weekly', 'monthly', 'annually'] as Period[]).map((p) => (
              <button key={p} type="button" role="tab" aria-selected={period === p} className={'seg-btn' + (period === p ? ' on' : '')} onClick={() => setPeriod(p)}>
                {p === 'weekly' ? 'Weekly' : p === 'monthly' ? 'Monthly' : 'Annually'}
              </button>
            ))}
          </div>
          {period === 'monthly' ? (
            <input className="summary-pick" type="month" aria-label="Month" value={month} max={nowMonth()}
              onChange={(e) => e.target.value && setMonth(e.target.value)} />
          ) : period === 'annually' ? (
            <select className="summary-pick" aria-label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          ) : null}
          <div className="summary-actions">
            <button className="btn btn-light btn-sm" type="button" onClick={download} disabled={!report}><Download size={15} /> Download</button>
            {!isNativeApp ? <button className="btn btn-light btn-sm" type="button" onClick={print} disabled={!report}><Printer size={15} /> Print</button> : null}
          </div>
        </div>
        <p className="muted small">{periodLabel(period, month, year)}. Arrivals count intake and directly added dogs once; money totals count confirmed donations only.</p>
        {error ? <p className="err">{error}</p> : null}
        {note ? <p className="muted">{note}</p> : null}
        {!report ? <p className="empty"><Loader2 size={18} className="spin" /> Loading…</p> : (
          <div className="table-wrap">
            <table className="summary-table">
              <thead><tr><th>Period</th>{COLUMNS.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.label}><td>{r.label}</td>{r.values.map((v, i) => <td key={i} className={v ? '' : 'zero'}>{fmt(v, i)}</td>)}</tr>
                ))}
                {showTotal ? <tr className="total"><td>Total</td>{report.totals.map((v, i) => <td key={i}>{fmt(v, i)}</td>)}</tr> : null}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>,
    document.body,
  )
}

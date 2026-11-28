import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { downloadCsv, isoDay } from '../lib/csv'
import { Modal } from './Modal'

type CsvRows = { headers: string[]; rows: (string | number | boolean | null | undefined)[][] }

/** "2026-11" for the month a date falls in (local time), or '' when there's no date. */
export const monthOf = (value?: string | null) => isoDay(value).slice(0, 7)

/** The last 24 months, newest first: [["2026-11", "November 2026"], ...]. */
function recentMonths() {
  const out: Array<[string, string]> = []
  const d = new Date()
  d.setDate(1)
  for (let i = 0; i < 24; i++) {
    out.push([isoDay(d).slice(0, 7), d.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })])
    d.setMonth(d.getMonth() - 1)
  }
  return out
}

/**
 * "Download" button for a staff record list (CSV for Excel / Google Sheets).
 * Staff pick one month or all records; `build` gets "2026-11" or null and
 * keeps only that month's rows (by the date named in `dateLabel`).
 */
export function DownloadButton({ build, name, dateLabel }: {
  name: string
  dateLabel: string
  build: (month: string | null) => Promise<CsvRows>
}) {
  const months = recentMonths()
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState<string>(months[0][0])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  async function go() {
    setBusy(true)
    setNote('')
    try {
      const pick = month === 'all' ? null : month
      const { headers, rows } = await build(pick)
      if (!rows.length) {
        setNote(pick ? `No records for ${months.find(([m]) => m === pick)?.[1]}.` : 'Nothing to download yet.')
        return
      }
      const msg = await downloadCsv(pick ? `${name}-${pick}` : `${name}-all`, headers, rows)
      if (msg) setNote(msg)
      else setOpen(false)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button className="btn btn-light btn-sm" type="button" onClick={() => { setNote(''); setOpen(true) }}>
        <Download size={15} /> Download
      </button>
      {open ? (
        <Modal onClose={() => { if (!busy) setOpen(false) }}>
          <div className="dialog download-dialog">
            <div className="auth-icon"><Download size={22} /></div>
            <h2>Download records</h2>
            <p className="auth-sub">Saves a spreadsheet you can open in Excel or Google Sheets.</p>
            <label htmlFor="dl-month">Which records?</label>
            <select id="dl-month" value={month} onChange={(e) => { setMonth(e.target.value); setNote('') }}>
              {months.map(([m, label]) => <option key={m} value={m}>{label}</option>)}
              <option value="all">All records</option>
            </select>
            <small className="muted">A month uses the {dateLabel}.</small>
            {note ? <p className="err">{note}</p> : null}
            <div className="dialog-actions">
              <button className="btn btn-light" type="button" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
              <button className="btn btn-primary" type="button" onClick={go} disabled={busy}>
                {busy ? <Loader2 size={15} className="spin" /> : <Download size={15} />} Download
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </>
  )
}

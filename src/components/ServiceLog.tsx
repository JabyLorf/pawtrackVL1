import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Loader2, Plus, Syringe, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { localDate } from '../lib/utils'
import { SERVICE_REPEAT_DAYS, SERVICE_TYPES, type ServiceType, type VetService } from '../types'
import { useConfirm } from './ConfirmDialog'

/** "2026-11-28" plus n days, in local time. */
export function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00`)
  d.setDate(d.getDate() + n)
  return localDate(d)
}

/** Days from today until a date (negative = past), in local time. */
export function daysUntil(day: string) {
  const a = new Date(`${localDate()}T12:00:00`).getTime()
  const b = new Date(`${day}T12:00:00`).getTime()
  return Math.round((b - a) / 86400000)
}

/** Label and style for a next-due date: overdue, due soon (14 days), or later. */
export function dueBadge(next?: string | null) {
  if (!next) return null
  const n = daysUntil(next)
  if (n < 0) return { cls: 'status dead', text: `Overdue ${-n} day${n === -1 ? '' : 's'}` }
  if (n === 0) return { cls: 'status pending', text: 'Due today' }
  if (n <= 14) return { cls: 'status pending', text: `Due in ${n} day${n === 1 ? '' : 's'}` }
  return { cls: 'status active', text: `Next: ${fmtDay(next)}` }
}

export function fmtDay(day?: string | null) {
  if (!day) return ''
  return new Date(`${day}T12:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
}

type Target = { dogId?: string; intakeId?: string; petId?: string }

/**
 * Vaccination & service history for one animal (shelter dog, intake dog or a
 * registered pet), with a form to record a new vaccine, deworming, check-up…
 */
export function ServiceLog({ dogId, intakeId, petId, name, onChange, compact }: Target & { name: string; onChange?: () => void; compact?: boolean }) {
  const { confirm, dialog } = useConfirm()
  const [rows, setRows] = useState<VetService[]>([])
  const [loaded, setLoaded] = useState(false)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const blank = { service: 'Anti-rabies vaccine' as ServiceType, given_on: localDate(), next_due: addDays(localDate(), 365), given_by: '', notes: '' }
  const [form, setForm] = useState(blank)

  const column = dogId ? 'dog_id' : intakeId ? 'intake_id' : 'pet_id'
  const target = dogId || intakeId || petId

  const load = useCallback(async () => {
    if (!target) return
    const { data } = await supabase.from('vet_services').select('*').eq(column, target)
      .order('given_on', { ascending: false }).order('created_at', { ascending: false })
    setRows((data as VetService[]) || [])
    setLoaded(true)
  }, [column, target])

  useEffect(() => { load() }, [load])

  function pickService(service: ServiceType) {
    const days = SERVICE_REPEAT_DAYS[service]
    setForm((f) => ({ ...f, service, next_due: days ? addDays(f.given_on, days) : '' }))
  }

  function pickDate(given_on: string) {
    const days = SERVICE_REPEAT_DAYS[form.service]
    setForm((f) => ({ ...f, given_on, next_due: days && given_on ? addDays(given_on, days) : f.next_due }))
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!form.given_on) { setError('Enter the date it was given.'); return }
    if (form.given_on > localDate()) { setError("The date can't be in the future."); return }
    if (form.next_due && form.next_due < form.given_on) { setError('The next due date must be after the date given.'); return }
    setBusy(true)
    setError('')
    const { error: err } = await supabase.from('vet_services').insert({
      [column]: target,
      service: form.service,
      given_on: form.given_on,
      next_due: form.next_due || null,
      given_by: form.given_by.trim(),
      notes: form.notes.trim(),
    })
    setBusy(false)
    if (err) { setError(err.message); return }
    setForm(blank)
    setAdding(false)
    await load()
    onChange?.()
  }

  return (
    <div className={'panel service-log' + (compact ? ' compact' : '')}>
      <div className="service-head">
        <h3><Syringe size={17} /> Vaccination &amp; services</h3>
        {!adding ? <button className="btn btn-light btn-sm" type="button" onClick={() => { setForm(blank); setError(''); setAdding(true) }}><Plus size={15} /> Record</button> : null}
      </div>
      {adding ? (
        <form className="service-form" onSubmit={save}>
          <fieldset className="plain" disabled={busy}>
            <div className="form-grid">
              <div>
                <label>Service</label>
                <select value={form.service} onChange={(e) => pickService(e.target.value as ServiceType)}>
                  {SERVICE_TYPES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div><label>Date given</label><input type="date" value={form.given_on} max={localDate()} onChange={(e) => pickDate(e.target.value)} required /></div>
              <div><label>Next due (optional)</label><input type="date" value={form.next_due} min={form.given_on} onChange={(e) => setForm({ ...form, next_due: e.target.value })} /></div>
              <div><label>Given by (vet / clinic)</label><input maxLength={120} placeholder="e.g. City Veterinary Office" value={form.given_by} onChange={(e) => setForm({ ...form, given_by: e.target.value })} /></div>
              <div className="full"><label>Notes</label><input maxLength={1000} placeholder="Vaccine brand / lot no., diagnosis, medicine given…" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
            </div>
            {error ? <p className="err">{error}</p> : null}
            <div className="row-gap wrap" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button className="btn btn-light" type="button" onClick={() => setAdding(false)}>Cancel</button>
              <button className="btn btn-primary" type="submit">{busy ? <><Loader2 size={15} className="spin" /> Saving…</> : 'Save record'}</button>
            </div>
          </fieldset>
        </form>
      ) : null}
      {!loaded ? <p className="muted">Loading…</p> : rows.length === 0 ? (
        <p className="muted">No vaccination or service records for {name} yet.</p>
      ) : (
        <ul className="service-list">
          {rows.map((r) => {
            const due = dueBadge(r.next_due)
            return (
              <li key={r.id}>
                <div className="service-main">
                  <b>{r.service}</b>
                  <small className="muted">{fmtDay(r.given_on)}{r.given_by ? ` · ${r.given_by}` : ''}</small>
                  {r.notes ? <small>{r.notes}</small> : null}
                </div>
                {due ? <span className={due.cls}>{due.text}</span> : null}
                <button className="icon-btn sm" type="button" aria-label={`Delete ${r.service} record`} onClick={() => confirm({
                  title: `Delete this ${r.service.toLowerCase()} record?`,
                  body: `The ${fmtDay(r.given_on)} record for ${name} will be removed. Checkboxes on the profile stay as they are.`,
                  confirmLabel: 'Delete record',
                  danger: true,
                  action: async () => {
                    const { error: err } = await supabase.from('vet_services').delete().eq('id', r.id)
                    if (err) return err.message
                    await load()
                    onChange?.()
                    return null
                  },
                })}><Trash2 size={15} /></button>
              </li>
            )
          })}
        </ul>
      )}
      {dialog}
    </div>
  )
}

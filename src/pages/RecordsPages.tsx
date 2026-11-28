// Staff pages for Pet Owner Registration (Ormoc City Veterinary Office format)
// and Vaccination & Service Management.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CheckCircle2, ChevronDown, ChevronUp, IdCard, Loader2, Pencil, Plus, Search, ShieldPlus, Trash2, UserPlus, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { isoDay } from '../lib/csv'
import { localDate } from '../lib/utils'
import { useAuth } from '../context/AuthContext'
import { Modal } from '../components/Modal'
import { useConfirm } from '../components/ConfirmDialog'
import { useLeaveGuard } from '../components/useLeaveGuard'
import { DownloadButton, monthOf } from '../components/DownloadButton'
import { ServiceLog, daysUntil, dueBadge, fmtDay } from '../components/ServiceLog'
import { SERVICE_TYPES, type Barangay, type Dog, type Intake, type Pet, type PetOwner, type Species, type VetService } from '../types'

const yes = (b: boolean | undefined) => (b ? 'Yes' : 'No')

function Flash({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className="flash ok" role="status">
      <CheckCircle2 size={16} />
      <span>{text}</span>
      <button className="flash-x" type="button" aria-label="Dismiss" onClick={onClose}><X size={16} /></button>
    </div>
  )
}

function useBarangays() {
  const [list, setList] = useState<Barangay[]>([])
  useEffect(() => {
    supabase.from('barangays').select('*').order('name').then(({ data }) => setList((data as Barangay[]) || []))
  }, [])
  return list
}

type OwnerRow = PetOwner & { pets: Pick<Pet, 'id' | 'name' | 'species' | 'reg_no'>[] }

// ---------------------------------------------------------------------------
// Pet owners list
// ---------------------------------------------------------------------------
export function OwnersPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const barangays = useBarangays()
  const [rows, setRows] = useState<OwnerRow[]>([])
  const [loaded, setLoaded] = useState(false)
  const [q, setQ] = useState('')
  const [brgy, setBrgy] = useState('')
  const [flash, setFlash] = useState<string>((location.state as { flash?: string } | null)?.flash || '')

  useEffect(() => {
    supabase.from('pet_owners').select('*, pets(id, name, species, reg_no)').order('registered_at', { ascending: false }).order('created_at', { ascending: false })
      .then(({ data }) => { setRows((data as OwnerRow[]) || []); setLoaded(true) })
  }, [])

  const term = q.trim().toLowerCase()
  const list = rows.filter((o) => (!brgy || o.barangay === brgy) && (!term
    || o.full_name.toLowerCase().includes(term)
    || o.phone.includes(term)
    || o.pets.some((p) => p.name.toLowerCase().includes(term) || (p.reg_no || '').toLowerCase().includes(term))))
  const petCount = rows.reduce((n, o) => n + o.pets.length, 0)

  return (
    <div>
      <div className="page-head-row">
        <h1 className="page-h1">Pet Owners</h1>
        <DownloadButton name="pawtrack-pet-registry" dateLabel="pet's registration date" build={async (month) => {
          const [{ data: pets }, { data: shots }] = await Promise.all([
            supabase.from('pets').select('*, pet_owners(*)').order('registered_at'),
            supabase.from('vet_services').select('pet_id, given_on').eq('service', 'Anti-rabies vaccine').not('pet_id', 'is', null).order('given_on'),
          ])
          const rabies = new Map<string, string[]>()
          ;((shots as { pet_id: string; given_on: string }[]) || []).forEach((s) => rabies.set(s.pet_id, [...(rabies.get(s.pet_id) || []), s.given_on]))
          const list = ((pets as (Pet & { pet_owners: PetOwner })[]) || []).filter((p) => !month || monthOf(p.registered_at) === month)
          // Same columns as the Barangay Animal Registry Form (Annex 4), plus the registration number.
          return {
            headers: ['Animal Registration No.', 'Name of owner', 'Sitio / Purok', 'Barangay', 'Contact no.', 'Species', 'Name of pet', 'Breed', 'Gender', 'Color',
              'Birthday', 'Microchip no.', 'Spayed / neutered', 'Anti-rabies vaccination dates', 'Date registered'],
            rows: list.map((p) => [p.reg_no, p.pet_owners?.full_name, p.pet_owners?.purok, p.pet_owners?.barangay, p.pet_owners?.phone, p.species, p.name, p.breed, p.sex,
              p.color, isoDay(p.birthday), p.microchip, yes(p.spayed), (rabies.get(p.id) || []).join('; '), isoDay(p.registered_at)]),
          }
        }} />
      </div>
      <p className="page-sub">
        Pet owners and their registered dogs and cats. Each pet gets an Animal Registration No. in the City Veterinary Office format
        (barangay code – species – number – year). {loaded ? `${rows.length} owner${rows.length === 1 ? '' : 's'}, ${petCount} pet${petCount === 1 ? '' : 's'}.` : ''}
      </p>
      {flash ? <Flash text={flash} onClose={() => setFlash('')} /> : null}
      <div className="staff-toolbar">
        <input className="staff-search" placeholder="Search by owner, phone, pet or registration no." value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="brgy-filter" value={brgy} onChange={(e) => setBrgy(e.target.value)} aria-label="Filter by barangay">
          <option value="">All barangays</option>
          {barangays.map((b) => <option key={b.no} value={b.name}>{b.name}</option>)}
        </select>
        <button className="btn btn-primary" type="button" onClick={() => navigate('/ops/owners/new')}><UserPlus size={16} /> Register owner</button>
      </div>
      {!loaded ? <p className="empty">Loading…</p> : list.length === 0 ? (
        <div className="empty panel">
          <p>{rows.length ? 'No owners match your search.' : 'No pet owners registered yet.'}</p>
        </div>
      ) : (
        <div className="owner-list">
          {list.map((o) => (
            <Link key={o.id} className="owner-card" to={`/ops/owners/${o.id}`}>
              <span className="owner-icon"><IdCard size={18} /></span>
              <span className="owner-main">
                <b>{o.full_name}</b>
                <small className="muted">{[o.purok, o.barangay].filter(Boolean).join(', ')}{o.phone ? ` · ${o.phone}` : ''}</small>
                <span className="owner-pets">
                  {o.pets.length ? o.pets.map((p) => <span key={p.id} className="pet-chip">{p.name} <code>{p.reg_no}</code></span>) : <small className="muted">No pets registered yet</small>}
                </span>
              </span>
              <small className="muted owner-date">{fmtDay(o.registered_at)}</small>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Register / edit an owner and their pets
// ---------------------------------------------------------------------------
type OwnerForm = { full_name: string; age: string; gender: PetOwner['gender']; phone: string; barangay: string; purok: string; street: string; notes: string }
const blankOwner: OwnerForm = { full_name: '', age: '', gender: '', phone: '', barangay: '', purok: '', street: '', notes: '' }

type PetForm = { name: string; species: Species; sex: Pet['sex']; age: string; birthday: string; color: string; breed: string; microchip: string; spayed: boolean }
const blankPet: PetForm = { name: '', species: 'Dog', sex: 'Male', age: '', birthday: '', color: '', breed: 'Aspin', microchip: '', spayed: false }

function ownerProblem(f: OwnerForm) {
  if (f.full_name.trim().length < 2) return "Enter the owner's full name, as it appears on a valid ID."
  if (!f.barangay) return 'Choose the barangay.'
  if (f.age && (!/^\d+$/.test(f.age) || +f.age < 15 || +f.age > 120)) return 'Age must be a number from 15 to 120.'
  if (f.phone && !/^[0-9+\-\s()]{7,20}$/.test(f.phone.trim())) return 'Enter a valid contact number, e.g. 0917 123 4567.'
  return ''
}

export function OwnerEditPage() {
  const { ownerId } = useParams()
  const isNew = !ownerId || ownerId === 'new'
  const [search] = useSearchParams()
  const fromDog = isNew ? search.get('dog') : null
  const navigate = useNavigate()
  const location = useLocation()
  const { isAdmin } = useAuth()
  const { confirm, dialog } = useConfirm()
  const barangays = useBarangays()
  const [form, setForm] = useState<OwnerForm>(blankOwner)
  const [original, setOriginal] = useState(JSON.stringify(blankOwner))
  const [adoptedDog, setAdoptedDog] = useState<Dog | null>(null)
  const [adoptionId, setAdoptionId] = useState<string | null>(null)
  const [pets, setPets] = useState<Pet[]>([])
  const [registered, setRegistered] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [missing, setMissing] = useState(false)
  const [petModal, setPetModal] = useState<null | { pet?: Pet }>(null)
  const [openPet, setOpenPet] = useState<string | null>(null)
  const [flash, setFlash] = useState<string>((location.state as { flash?: string } | null)?.flash || '')
  const dirty = JSON.stringify(form) !== original
  const { leaveDialog, allowLeave } = useLeaveGuard(dirty, { what: isNew ? 'this registration' : 'editing this owner' })

  const loadPets = useCallback(async () => {
    if (isNew) return
    const { data } = await supabase.from('pets').select('*').eq('owner_id', ownerId).order('created_at')
    setPets((data as Pet[]) || [])
  }, [isNew, ownerId])

  useEffect(() => {
    if (isNew) return
    supabase.from('pet_owners').select('*').eq('id', ownerId).maybeSingle().then(({ data }) => {
      if (!data) { setMissing(true); return }
      const o = data as PetOwner
      const f: OwnerForm = { full_name: o.full_name, age: o.age ? String(o.age) : '', gender: o.gender, phone: o.phone, barangay: o.barangay, purok: o.purok, street: o.street, notes: o.notes }
      setForm(f); setOriginal(JSON.stringify(f)); setRegistered(o.registered_at)
    })
    loadPets()
  }, [isNew, ownerId, loadPets])

  // "Register owner" from the Adopted page: fill in the adopter and their new dog.
  useEffect(() => {
    if (!fromDog) return
    Promise.all([
      supabase.from('dogs').select('*').eq('id', fromDog).maybeSingle(),
      supabase.from('adoptions').select('id, applicant, phone, address').eq('dog_id', fromDog).eq('status', 'approved').order('created_at', { ascending: false }).limit(1),
    ]).then(([{ data: d }, { data: a }]) => {
      if (d) setAdoptedDog(d as Dog)
      const ad = ((a as { id: string; applicant: string; phone: string; address: string }[]) || [])[0]
      if (ad) {
        setAdoptionId(ad.id)
        setForm((f) => ({ ...f, full_name: ad.applicant || '', phone: ad.phone || '', street: ad.address || '' }))
      }
    })
  }, [fromDog])

  async function save() {
    setSaving(true)
    setError('')
    const record = {
      full_name: form.full_name.trim(),
      age: form.age ? Number(form.age) : null,
      gender: form.gender,
      phone: form.phone.trim(),
      barangay: form.barangay,
      purok: form.purok.trim(),
      street: form.street.trim(),
      notes: form.notes.trim(),
    }
    try {
      if (isNew) {
        const { data, error: err } = await supabase.from('pet_owners').insert({ ...record, adoption_id: adoptionId }).select('id').single()
        if (err) return err.message
        let note = `${record.full_name} was registered. Add their pets below.`
        if (adoptedDog) {
          const { data: pet, error: petErr } = await supabase.from('pets').insert({
            owner_id: data.id, name: adoptedDog.name, species: 'Dog', sex: adoptedDog.sex, age: adoptedDog.age,
            color: adoptedDog.color, breed: adoptedDog.breed || 'Aspin', spayed: adoptedDog.spayed, dog_id: adoptedDog.id,
          }).select('reg_no').single()
          note = petErr
            ? `${record.full_name} was registered, but ${adoptedDog.name} couldn't be added: ${petErr.message}`
            : `${record.full_name} was registered with ${adoptedDog.name} (${pet.reg_no}).`
        }
        allowLeave()
        navigate(`/ops/owners/${data.id}`, { replace: true, state: { flash: note } })
        return null
      }
      const { error: err } = await supabase.from('pet_owners').update(record).eq('id', ownerId)
      if (err) return err.message
      setOriginal(JSON.stringify(form))
      setFlash(`Changes to ${record.full_name} were saved.`)
      return null
    } finally {
      setSaving(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const problem = ownerProblem(form)
    if (problem) { setError(problem); return }
    setError('')
    confirm({
      title: isNew ? `Register ${form.full_name.trim()}?` : `Save changes to ${form.full_name.trim()}?`,
      body: isNew
        ? adoptedDog ? `${form.full_name.trim()} will be registered as a pet owner in ${form.barangay}, and ${adoptedDog.name} will get an Animal Registration No.` : `${form.full_name.trim()} will be registered as a pet owner in ${form.barangay}. You can add their pets next.`
        : 'The owner record will be updated. Registration numbers of their pets do not change.',
      confirmLabel: isNew ? 'Register owner' : 'Save changes',
      busyLabel: 'Saving…',
      action: save,
    })
  }

  if (missing) return <div><Link className="link" to="/ops/owners">← Pet Owners</Link><p className="empty">This owner record was deleted or doesn't exist.</p></div>

  const brgy = barangays.find((b) => b.name === form.barangay)

  return (
    <div>
      <Link className="link" to="/ops/owners">← Pet Owners</Link>
      <h1 className="page-h1">{isNew ? 'Register a pet owner' : form.full_name || 'Pet owner'}</h1>
      {!isNew && registered ? <p className="page-sub">Registered {fmtDay(registered)}</p> : null}
      {flash ? <Flash text={flash} onClose={() => setFlash('')} /> : null}
      {adoptedDog ? (
        <p className="flash info" role="status">Registering the adopter of <b>{adoptedDog.name}</b>. {adoptedDog.name} will be added as their pet with a new Animal Registration No.</p>
      ) : null}
      <form className="admin-form" onSubmit={submit} aria-busy={saving}>
        <fieldset className="plain" disabled={saving}>
          <h3 className="form-h">Owner</h3>
          <div className="form-grid">
            <div className="full"><label>Full name (as on a valid ID) *</label><input maxLength={120} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
            <div><label>Age</label><input inputMode="numeric" maxLength={3} value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value.replace(/\D/g, '') })} /></div>
            <div>
              <label>Gender</label>
              <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value as OwnerForm['gender'] })}>
                <option value="">—</option><option>Male</option><option>Female</option>
              </select>
            </div>
            <div><label>Contact number</label><input inputMode="tel" maxLength={20} placeholder="0917 123 4567" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div>
              <label>Barangay *</label>
              <select value={form.barangay} onChange={(e) => setForm({ ...form, barangay: e.target.value })} disabled={!isNew && pets.length > 0}>
                <option value="">Choose…</option>
                {barangays.map((b) => <option key={b.no} value={b.name}>{b.name} ({b.code})</option>)}
              </select>
              {!isNew && pets.length > 0 ? <small className="muted">Locked: it is part of the pets' registration numbers.</small> : brgy ? <small className="muted">Barangay code {brgy.code}</small> : null}
            </div>
            <div><label>Purok / Sitio</label><input maxLength={120} value={form.purok} onChange={(e) => setForm({ ...form, purok: e.target.value })} /></div>
            <div><label>Street</label><input maxLength={160} value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} /></div>
            <div className="full"><label>Notes (staff only)</label><textarea rows={2} maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
        </fieldset>
        {error ? <p className="err">{error}</p> : null}
        <button className="btn btn-primary btn-block" type="submit" disabled={saving || (!isNew && !dirty)}>
          {saving ? <><Loader2 size={17} className="spin" /> Saving…</> : isNew ? 'Register owner' : dirty ? 'Save changes' : 'Saved'}
        </button>
      </form>

      {!isNew ? (
        <div className="panel pets-panel">
          <div className="service-head">
            <h3>Registered pets</h3>
            <button className="btn btn-light btn-sm" type="button" onClick={() => setPetModal({})}><Plus size={15} /> Add pet</button>
          </div>
          {pets.length === 0 ? <p className="muted">No pets yet. Add each dog or cat this owner has; each one gets its own registration number.</p> : (
            <ul className="pet-list">
              {pets.map((p) => (
                <li key={p.id}>
                  <div className="pet-row">
                    <div className="pet-main">
                      <b>{p.name}</b> <code className="reg-no">{p.reg_no}</code>
                      <small className="muted">
                        {[p.species, p.sex, p.breed, p.color, p.age, p.birthday ? `born ${fmtDay(p.birthday)}` : '', p.spayed ? 'Spayed / neutered' : '', p.microchip ? `Microchip ${p.microchip}` : ''].filter(Boolean).join(' · ')}
                      </small>
                    </div>
                    <div className="row-gap">
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => setOpenPet(openPet === p.id ? null : p.id)} aria-expanded={openPet === p.id}>
                        Services {openPet === p.id ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                      <button className="icon-btn sm" type="button" aria-label={`Edit ${p.name}`} onClick={() => setPetModal({ pet: p })}><Pencil size={15} /></button>
                      {isAdmin ? (
                        <button className="icon-btn sm" type="button" aria-label={`Delete ${p.name}`} onClick={() => confirm({
                          title: `Delete ${p.name}?`,
                          body: `${p.name} (${p.reg_no}) and its vaccination records will be deleted for good. The registration number is not reused.`,
                          confirmLabel: 'Delete pet',
                          danger: true,
                          action: async () => {
                            const { error: err } = await supabase.from('pets').delete().eq('id', p.id)
                            if (err) return err.message
                            await loadPets()
                            return null
                          },
                        })}><Trash2 size={15} /></button>
                      ) : null}
                    </div>
                  </div>
                  {openPet === p.id ? <ServiceLog petId={p.id} name={p.name} compact onChange={loadPets} /> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {!isNew && isAdmin ? (
        <div className="danger-zone">
          <div>
            <b>Delete this owner</b>
            <p className="muted">Deletes the owner, all their pets and the pets' vaccination records for good.</p>
          </div>
          <button className="btn btn-remove" type="button" onClick={() => confirm({
            title: `Delete ${form.full_name}?`,
            body: `${form.full_name} and ${pets.length === 1 ? 'their pet' : `their ${pets.length} pets`} will be deleted for good. This can't be undone.`,
            confirmLabel: 'Delete for good',
            busyLabel: 'Deleting…',
            danger: true,
            action: async () => {
              const { error: err } = await supabase.from('pet_owners').delete().eq('id', ownerId)
              if (err) return err.message
              allowLeave()
              navigate('/ops/owners', { state: { flash: `${form.full_name} was deleted.` } })
              return null
            },
          })}><Trash2 size={15} /> Delete owner</button>
        </div>
      ) : null}

      {petModal && ownerId ? (
        <PetDialog
          ownerId={ownerId}
          pet={petModal.pet}
          onClose={() => setPetModal(null)}
          onSaved={async (msg) => { setPetModal(null); setFlash(msg); await loadPets() }}
        />
      ) : null}
      {dialog}
      {leaveDialog}
    </div>
  )
}

function PetDialog({ ownerId, pet, onClose, onSaved }: { ownerId: string; pet?: Pet; onClose: () => void; onSaved: (msg: string) => void }) {
  const [f, setF] = useState<PetForm>(pet ? {
    name: pet.name, species: pet.species, sex: pet.sex, age: pet.age, birthday: pet.birthday || '', color: pet.color,
    breed: pet.breed, microchip: pet.microchip, spayed: pet.spayed,
  } : blankPet)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!f.name.trim()) { setError("Enter the pet's name."); return }
    if (f.birthday && f.birthday > localDate()) { setError("The birthday can't be in the future."); return }
    setBusy(true)
    setError('')
    const record = {
      name: f.name.trim(), sex: f.sex, age: f.age.trim(), birthday: f.birthday || null, color: f.color.trim(),
      breed: f.breed.trim() || 'Aspin', microchip: f.microchip.trim(), spayed: f.spayed,
    }
    const res = pet
      ? await supabase.from('pets').update(record).eq('id', pet.id).select('reg_no').single()
      : await supabase.from('pets').insert({ ...record, owner_id: ownerId, species: f.species }).select('reg_no').single()
    setBusy(false)
    if (res.error) { setError(res.error.message); return }
    onSaved(pet ? `Changes to ${record.name} were saved.` : `${record.name} was registered as ${res.data.reg_no}.`)
  }

  return (
    <Modal onClose={() => { if (!busy) onClose() }}>
      <form className="dialog pet-dialog" onSubmit={save}>
        <div className="people-head">
          <h2>{pet ? `Edit ${pet.name}` : 'Add a pet'}</h2>
          <button className="icon-btn" type="button" aria-label="Close" onClick={onClose} disabled={busy}><X size={18} /></button>
        </div>
        {pet ? <p className="muted">Registration no. <code className="reg-no">{pet.reg_no}</code> (doesn't change)</p> : <p className="muted">A registration number is given automatically when you save.</p>}
        <fieldset className="plain" disabled={busy}>
          <div className="form-grid">
            <div><label>Name of pet *</label><input maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></div>
            <div>
              <label>Species</label>
              <select value={f.species} onChange={(e) => setF({ ...f, species: e.target.value as Species })} disabled={!!pet}>
                <option>Dog</option><option>Cat</option>
              </select>
            </div>
            <div><label>Gender</label><select value={f.sex} onChange={(e) => setF({ ...f, sex: e.target.value as Pet['sex'] })}><option>Male</option><option>Female</option></select></div>
            <div><label>Age</label><input maxLength={40} placeholder="e.g. 2 years" value={f.age} onChange={(e) => setF({ ...f, age: e.target.value })} /></div>
            <div><label>Birthday (if known)</label><input type="date" max={localDate()} value={f.birthday} onChange={(e) => setF({ ...f, birthday: e.target.value })} /></div>
            <div>
              <label>Breed</label>
              <input list="breed-options" maxLength={80} value={f.breed} onChange={(e) => setF({ ...f, breed: e.target.value })} />
              <datalist id="breed-options">
                {['Aspin', 'Puspin', 'Crossbred', 'Mix', 'Shih Tzu', 'Chihuahua', 'Pug', 'Labrador Retriever', 'German Shepherd', 'Pomeranian', 'Siberian Husky', 'Golden Retriever', 'Poodle', 'American Bully', 'Persian', 'Siamese'].map((b) => <option key={b} value={b} />)}
              </datalist>
            </div>
            <div><label>Color</label><input maxLength={60} placeholder="e.g. White + black, Tri-color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></div>
            <div><label>Microchip no. (if any)</label><input maxLength={40} value={f.microchip} onChange={(e) => setF({ ...f, microchip: e.target.value })} /></div>
          </div>
          <label className="check" style={{ marginTop: 10 }}><input type="checkbox" checked={f.spayed} onChange={(e) => setF({ ...f, spayed: e.target.checked })} /> Spayed / neutered</label>
        </fieldset>
        {error ? <p className="err">{error}</p> : null}
        <div className="dialog-actions">
          <button className="btn btn-light" type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? <><Loader2 size={15} className="spin" /> Saving…</> : pet ? 'Save changes' : 'Register pet'}</button>
        </div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Vaccination & services: everything due, every record, and recording new ones
// ---------------------------------------------------------------------------
type ServiceRow = VetService & {
  dogs: { name: string; oso_id: string; status: string } | null
  intakes: { name: string } | null
  pets: { name: string; reg_no: string; pet_owners: { full_name: string; phone: string } | null } | null
}

function animalOf(r: ServiceRow) {
  if (r.dog_id) return { name: r.dogs?.name || 'Shelter dog', kind: 'Shelter dog', ref: r.dogs?.oso_id || '', owner: '', link: `/ops/dogs/${r.dog_id}` }
  if (r.intake_id) return { name: r.intakes?.name || 'Intake dog', kind: 'Intake', ref: '', owner: '', link: `/ops/intake/${r.intake_id}` }
  return { name: r.pets?.name || 'Pet', kind: 'Registered pet', ref: r.pets?.reg_no || '', owner: r.pets?.pet_owners?.full_name || '', link: '' }
}

/** Only the newest record of each service per animal counts for "due" (a new dose clears the old reminder). */
export function dueList<T extends VetService>(rows: T[], withinDays = 14) {
  const latest = new Map<string, T>()
  for (const r of rows) {
    const key = `${r.dog_id || r.intake_id || r.pet_id}|${r.service}`
    const cur = latest.get(key)
    if (!cur || r.given_on > cur.given_on) latest.set(key, r)
  }
  return [...latest.values()]
    .filter((r) => r.next_due && daysUntil(r.next_due) <= withinDays)
    .sort((a, b) => (a.next_due! < b.next_due! ? -1 : 1))
}

type AnimalPick = { kind: 'dog' | 'intake' | 'pet'; id: string; name: string }

export function ServicesPage() {
  const [rows, setRows] = useState<ServiceRow[]>([])
  const [loaded, setLoaded] = useState(false)
  const [q, setQ] = useState('')
  const [service, setService] = useState('')
  const [recording, setRecording] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.from('vet_services')
      .select('*, dogs(name, oso_id, status), intakes(name), pets(name, reg_no, pet_owners(full_name, phone))')
      .order('given_on', { ascending: false }).order('created_at', { ascending: false })
    setRows((data as ServiceRow[]) || [])
    setLoaded(true)
  }, [])
  useEffect(() => { load() }, [load])

  // Adopted or deceased shelter dogs no longer need reminders here.
  const due = dueList(rows.filter((r) => !r.dog_id || !['Adopted', 'Deceased'].includes(r.dogs?.status || '')))
  const term = q.trim().toLowerCase()
  const list = rows.filter((r) => {
    if (service && r.service !== service) return false
    if (!term) return true
    const a = animalOf(r)
    return [a.name, a.ref, a.owner, r.given_by, r.notes].some((v) => v.toLowerCase().includes(term))
  })

  return (
    <div>
      <div className="page-head-row">
        <h1 className="page-h1">Vaccinations &amp; Services</h1>
        <DownloadButton name="pawtrack-vaccinations-services" dateLabel="date the service was given" build={async (month) => {
          const pickRows = rows.filter((r) => !month || monthOf(r.given_on) === month)
          return {
            headers: ['Date given', 'Animal', 'Type', 'OSO ID / Registration No.', 'Owner', 'Service', 'Given by', 'Next due', 'Notes'],
            rows: pickRows.map((r) => { const a = animalOf(r); return [r.given_on, a.name, a.kind, a.ref, a.owner, r.service, r.given_by, r.next_due || '', r.notes] }),
          }
        }} />
      </div>
      <p className="page-sub">Vaccines, deworming, spay/neuter, check-ups and treatments for shelter dogs, intake dogs and registered pets.</p>
      <div className="staff-toolbar">
        <input className="staff-search" placeholder="Search by animal, registration no., owner or vet" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="brgy-filter" value={service} onChange={(e) => setService(e.target.value)} aria-label="Filter by service">
          <option value="">All services</option>
          {SERVICE_TYPES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <button className="btn btn-primary" type="button" onClick={() => setRecording(true)}><ShieldPlus size={16} /> Record a service</button>
      </div>

      <h3 className="table-h">Due in the next 14 days or overdue</h3>
      {!loaded ? <p className="empty">Loading…</p> : due.length === 0 ? <p className="muted">Nothing is due. 🎉</p> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Animal</th><th>Service</th><th>Last given</th><th>Next due</th><th>Owner / contact</th></tr></thead>
            <tbody>
              {due.map((r) => {
                const a = animalOf(r); const b = dueBadge(r.next_due)
                return (
                  <tr key={r.id}>
                    <td>{a.link ? <Link to={a.link}>{a.name}</Link> : a.name}<div className="muted small">{a.kind}{a.ref ? ` · ${a.ref}` : ''}</div></td>
                    <td>{r.service}</td>
                    <td>{fmtDay(r.given_on)}</td>
                    <td>{fmtDay(r.next_due)} {b ? <span className={b.cls}>{b.text}</span> : null}</td>
                    <td>{a.owner ? <>{a.owner}{r.pets?.pet_owners?.phone ? <div className="muted small">{r.pets.pet_owners.phone}</div> : null}</> : <span className="muted">Shelter</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <h3 className="table-h">All records</h3>
      {!loaded ? null : list.length === 0 ? <p className="muted">{rows.length ? 'No records match.' : 'No records yet. Use “Record a service” to add the first one.'}</p> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Animal</th><th>Service</th><th>Given by</th><th>Next due</th><th>Notes</th></tr></thead>
            <tbody>
              {list.map((r) => {
                const a = animalOf(r)
                return (
                  <tr key={r.id}>
                    <td>{fmtDay(r.given_on)}</td>
                    <td>{a.link ? <Link to={a.link}>{a.name}</Link> : a.name}<div className="muted small">{a.kind}{a.ref ? ` · ${a.ref}` : ''}{a.owner ? ` · ${a.owner}` : ''}</div></td>
                    <td>{r.service}</td>
                    <td>{r.given_by || <span className="muted">—</span>}</td>
                    <td>{r.next_due ? fmtDay(r.next_due) : <span className="muted">—</span>}</td>
                    <td className="notes-cell">{r.notes || <span className="muted">—</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {recording ? <RecordServiceDialog onClose={() => { setRecording(false); load() }} /> : null}
    </div>
  )
}

function RecordServiceDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<AnimalPick['kind']>('dog')
  const [options, setOptions] = useState<AnimalPick[]>([])
  const [q, setQ] = useState('')
  const [chosen, setChosen] = useState<AnimalPick | null>(null)

  useEffect(() => {
    setOptions([])
    setChosen(null)
    if (kind === 'dog') {
      supabase.from('dogs').select('id, name, oso_id, status').is('deleted_at', null).not('status', 'in', '("Adopted","Deceased")').order('name')
        .then(({ data }) => setOptions(((data as Dog[]) || []).map((d) => ({ kind, id: d.id, name: `${d.name} · ${d.oso_id}` }))))
    } else if (kind === 'intake') {
      supabase.from('intakes').select('id, name, reason').is('moved_at', null).order('name')
        .then(({ data }) => setOptions(((data as Intake[]) || []).map((d) => ({ kind, id: d.id, name: `${d.name} · ${d.reason}` }))))
    } else {
      supabase.from('pets').select('id, name, reg_no, pet_owners(full_name)').order('name')
        .then(({ data }) => setOptions(((data as unknown as (Pet & { pet_owners: { full_name: string } | null })[]) || []).map((p) => ({ kind, id: p.id, name: `${p.name} · ${p.reg_no} · ${p.pet_owners?.full_name || ''}` }))))
    }
  }, [kind])

  const term = q.trim().toLowerCase()
  const shown = useMemo(() => options.filter((o) => !term || o.name.toLowerCase().includes(term)).slice(0, 40), [options, term])

  return (
    <Modal onClose={onClose} wide>
      <div className="dialog record-dialog">
        <div className="people-head">
          <h2>{chosen ? chosen.name.split(' · ')[0] : 'Record a service'}</h2>
          <button className="icon-btn" type="button" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>
        {chosen ? (
          <>
            <button className="link" type="button" onClick={() => setChosen(null)}>← Choose another animal</button>
            <ServiceLog
              dogId={chosen.kind === 'dog' ? chosen.id : undefined}
              intakeId={chosen.kind === 'intake' ? chosen.id : undefined}
              petId={chosen.kind === 'pet' ? chosen.id : undefined}
              name={chosen.name.split(' · ')[0]}
              compact
            />
          </>
        ) : (
          <>
            <div className="seg" role="tablist" aria-label="Which animals">
              {([['dog', 'Shelter dogs'], ['intake', 'Intake'], ['pet', 'Registered pets']] as const).map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={kind === k} className={'seg-btn' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>{label}</button>
              ))}
            </div>
            <div className="search-box">
              <Search size={16} />
              <input placeholder="Search by name or number" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
            </div>
            <div className="picker-results">
              {shown.length === 0 ? <p className="muted">{options.length ? 'No match.' : 'Nothing here yet.'}</p> : shown.map((o) => (
                <button key={o.id} type="button" className="pick-row" onClick={() => setChosen(o)}>{o.name}</button>
              ))}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

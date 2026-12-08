import { useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { INCOME_RANGES, type Dog } from '../types'
import { Modal } from './Modal'
import { useLeaveGuard } from './useLeaveGuard'

/** Adoption terms the adopter must accept before applying (set by Ormoc Strays Oasis). */
export const ADOPTION_TERMS = [
  'I will keep the dog as a companion pet in a safe home, with food, clean water, shelter and exercise. I will not keep it chained all day or use it for fighting, breeding or sale.',
  'I will provide veterinary care when needed, keep its anti-rabies vaccination up to date every year, and register the dog with my barangay as required by RA 9482 (Anti-Rabies Act).',
  'I will not sell, give away or abandon the dog. If I can no longer keep it, I will return it to Ormoc Strays Oasis.',
  'I agree to a home visit or follow-up by Ormoc Strays Oasis before or after the adoption.',
  'The information I give is true. False information may cancel my application or the adoption.',
  'Sending an application does not guarantee approval; Ormoc Strays Oasis decides on every application.',
  'My personal information and ID photo are used only to process this adoption, in line with the Data Privacy Act of 2012 (RA 10173).',
]

export function AdoptForm({ dog, onClose }: { dog: Dog; onClose: () => void }) {
  const [step, setStep] = useState<'terms' | 'form' | 'confirm' | 'done'>('terms')
  const [agreed, setAgreed] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [idFile, setIdFile] = useState<File | null>(null)
  const [idPreview, setIdPreview] = useState('')
  const [draft, setDraft] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    home: 'House with yard',
    pets: 'None',
    income: '',
    note: '',
  })

  const dirty = step !== 'done' && !!(draft.name.trim() || draft.email.trim() || draft.phone.trim() || draft.address.trim() || draft.note.trim() || idFile)
  const { leaveDialog, confirmLeave } = useLeaveGuard(dirty, { what: 'this adoption request', onClose })
  const close = () => confirmLeave(onClose)

  function onId(file: File | null) {
    setIdFile(file)
    if (!file) { setIdPreview(''); return }
    const reader = new FileReader()
    reader.onload = () => setIdPreview(String(reader.result))
    reader.readAsDataURL(file)
  }

  function review(e: FormEvent) {
    e.preventDefault()
    if (!draft.name) return setError('Please enter the full name of the person who wants to adopt.')
    if (!draft.phone) return setError('A telephone number is required.')
    if (!draft.address) return setError('Please enter your address.')
    if (!draft.income) return setError('Please choose your monthly income.')
    if (!draft.note) return setError('Please note who wants to adopt this pet.')
    if (!idFile) return setError('Please upload a photo of a valid ID.')
    setError('')
    setStep('confirm')
  }

  async function submit() {
    if (!idFile) return
    setBusy(true)
    setError('')
    const full = `Sorry, ${dog.name} already has 5 adoption requests being reviewed. Please check back later.`
    const { data: open } = await supabase.rpc('adoption_open', { p_dog: dog.id })
    if (open === false) { setBusy(false); setError(full); return }
    const path = `${crypto.randomUUID()}-${idFile.name.replace(/\s+/g, '-')}`
    const { error: upErr } = await supabase.storage.from('id-photos').upload(path, idFile)
    if (upErr) {
      setBusy(false)
      setError(upErr.message)
      return
    }
    const { error: insErr } = await supabase.from('adoptions').insert({
      dog_id: dog.id,
      applicant: draft.name,
      email: draft.email,
      phone: draft.phone,
      address: draft.address,
      home: draft.home,
      pets: draft.pets,
      monthly_income: draft.income,
      note: draft.note,
      id_photo_url: path,
      terms_accepted_at: new Date().toISOString(),
    })
    setBusy(false)
    if (insErr) {
      setError(/row-level security|5 adoption requests/i.test(insErr.message) ? full : insErr.message)
      return
    }
    setStep('done')
  }

  const Row = ({ label, value }: { label: string; value: string }) => (
    <div><span>{label}</span><b>{value || '—'}</b></div>
  )

  return (
    <>
    <Modal onClose={close}>
      <div className="create-head">
        <b>{step === 'done' ? 'Application submitted' : `Adopt ${dog.name}`}</b>
        <button className="chat-x" type="button" onClick={close} aria-label="Close"><X size={18} /></button>
      </div>
      <div className="adopt-card-body">
        {step === 'terms' ? (
          <div>
            <h3 className="adopt-terms-h">Terms and conditions of adoption</h3>
            <p className="muted">Please read these before applying to adopt {dog.name}.</p>
            <ol className="adopt-terms">
              {ADOPTION_TERMS.map((t) => <li key={t}>{t}</li>)}
            </ol>
            <label className="check adopt-agree">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              I have read and agree to the terms and conditions of adoption.
            </label>
            <button className="btn btn-accent btn-block btn-pill" style={{ marginTop: 14 }} type="button" disabled={!agreed} onClick={() => setStep('form')}>
              Continue to application
            </button>
          </div>
        ) : null}
        {step === 'form' ? (
          <form onSubmit={review}>
            <p className="muted">Fields marked * are required, including a photo of a valid ID.</p>
            {error ? <p className="err">{error}</p> : null}
            <label>Full name *</label>
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />
            <div className="form-grid">
              <div>
                <label>Email</label>
                <input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
              </div>
              <div>
                <label>Telephone number *</label>
                <input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} required placeholder="09•• ••• ••••" />
              </div>
              <div className="full">
                <label>Address *</label>
                <input value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} required />
              </div>
              <div>
                <label>Type of home</label>
                <select value={draft.home} onChange={(e) => setDraft({ ...draft, home: e.target.value })}>
                  {['House with yard', 'House', 'Apartment', 'Condo', 'Other'].map((h) => <option key={h}>{h}</option>)}
                </select>
              </div>
              <div>
                <label>Other pets</label>
                <select value={draft.pets} onChange={(e) => setDraft({ ...draft, pets: e.target.value })}>
                  {['None', 'Dogs', 'Cats', 'Dogs and cats', 'Other'].map((h) => <option key={h}>{h}</option>)}
                </select>
              </div>
              <div className="full">
                <label>Monthly income *</label>
                <select value={draft.income} onChange={(e) => setDraft({ ...draft, income: e.target.value })} required>
                  <option value="">Choose a range</option>
                  {INCOME_RANGES.map((h) => <option key={h}>{h}</option>)}
                </select>
                <p className="crop-field-hint">Total monthly income of the household. Used only to check that the dog can be cared for.</p>
              </div>
              <div className="full">
                <label>Who wants to adopt this pet? *</label>
                <p className="crop-field-hint">Name the person who will care for this dog, and your relationship if you are applying for someone else.</p>
                <textarea rows={3} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} required />
              </div>
              <div className="full">
                <label>Photo of valid ID *</label>
                <p className="crop-field-hint">Upload a clear photo of a government-issued ID.</p>
                <input type="file" accept="image/*" onChange={(e) => onId(e.target.files?.[0] || null)} />
                <div className={'adopt-id-preview' + (idPreview ? ' on' : '')}>
                  {idPreview ? <img src={idPreview} alt="Valid ID" /> : <span>No ID photo yet</span>}
                </div>
              </div>
            </div>
            <button className="btn btn-accent btn-block btn-pill" style={{ marginTop: 16 }} type="submit">Review application</button>
          </form>
        ) : null}
        {step === 'confirm' ? (
          <div>
            <p>Confirm you want to adopt <b>{dog.name}</b>.</p>
            {error ? <p className="err">{error}</p> : null}
            <div className="adopt-review">
              <Row label="Name" value={draft.name} />
              <Row label="Telephone" value={draft.phone} />
              <Row label="Email" value={draft.email} />
              <Row label="Address" value={draft.address} />
              <Row label="Type of home" value={draft.home} />
              <Row label="Other pets" value={draft.pets} />
              <Row label="Monthly income" value={draft.income} />
              <Row label="Who wants to adopt" value={draft.note} />
              <Row label="Terms" value="Accepted" />
            </div>
            {idPreview ? <div className="adopt-id-preview on" style={{ marginTop: 12 }}><img src={idPreview} alt="Valid ID" /></div> : null}
            <div className="row wrap" style={{ marginTop: 16 }}>
              <button className="btn btn-light btn-pill" type="button" onClick={() => setStep('form')}>Edit</button>
              <button className="btn btn-accent btn-pill" type="button" disabled={busy} onClick={submit}>
                {busy ? 'Submitting…' : 'Yes, submit application'}
              </button>
            </div>
          </div>
        ) : null}
        {step === 'done' ? (
          <div>
            <h3>Application submitted</h3>
            <p className="muted">Staff will reach you at {draft.phone}. A valid ID photo was attached.</p>
            <button className="btn btn-light btn-pill" type="button" onClick={close}>Close</button>
          </div>
        ) : null}
      </div>
    </Modal>
    {leaveDialog}
    </>
  )
}

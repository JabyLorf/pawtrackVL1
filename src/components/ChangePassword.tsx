import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, KeyRound, Lock, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { passwordOk } from '../lib/utils'
import { Field, PasswordInput, PasswordRules } from '../pages/AuthPages'
import { Modal } from './Modal'

/**
 * "Change password" for someone who is signed in (staff desk and community).
 * Someone who forgot their password uses "Forgot password?" on the sign-in
 * page instead, which sends a code by e-mail.
 */
export function ChangePassword({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!passwordOk(password)) return setError('The new password does not meet all the requirements yet.')
    if (password !== again) return setError('The two passwords do not match.')
    setBusy(true)
    setError('')
    const { error: err } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (err) {
      setError(/reauth|recent|session/i.test(err.message)
        ? 'For your security, sign out and use "Forgot password?" on the sign-in page to set a new password.'
        : /different|same/i.test(err.message) ? 'Choose a password different from your current one.' : err.message)
      return
    }
    setDone(true)
  }

  return createPortal(
    <Modal onClose={() => { if (!busy) onClose() }}>
      <div className="create-head">
        <b>Change password</b>
        <button className="chat-x" type="button" onClick={onClose} aria-label="Close" disabled={busy}><X size={18} /></button>
      </div>
      {done ? (
        <div className="dialog center">
          <div className="auth-icon"><CheckCircle2 size={22} /></div>
          <h2>Password changed</h2>
          <p className="auth-sub">Use your new password the next time you sign in.</p>
          <div className="dialog-actions"><button className="btn btn-primary" type="button" onClick={onClose}>Done</button></div>
        </div>
      ) : (
        <form className="dialog change-pw" onSubmit={submit}>
          <div className="auth-icon"><KeyRound size={20} /></div>
          <p className="auth-sub">Choose a new password for your account.</p>
          <Field label="New password" icon={<Lock size={17} />}>
            <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
          </Field>
          <PasswordRules password={password} />
          <Field label="Confirm new password" icon={<Lock size={17} />}>
            <PasswordInput value={again} onChange={setAgain} autoComplete="new-password" />
          </Field>
          {error ? <p className="err">{error}</p> : null}
          <div className="dialog-actions">
            <button className="btn btn-light" type="button" onClick={onClose} disabled={busy}>Cancel</button>
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
          </div>
        </form>
      )}
    </Modal>,
    document.body,
  )
}

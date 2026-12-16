import { useEffect, useState } from 'react'
import { App } from '@capacitor/app'
import { Download, X } from 'lucide-react'
import { APK_URL, isNativeApp } from '../lib/app'

const LATEST = 'https://api.github.com/repos/JabyLorf/pawtrackVL1/releases/latest'
const SKIP_KEY = 'pawtrack-skip-update'

/** "2.10" > "2.4": compare each number in turn. */
function newer(a: string, b: string) {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0)
    if (d) return d > 0
  }
  return false
}

/**
 * Android app only: when a newer APK is on the GitHub release page, show a
 * banner with a link to download it. Checks when the app opens or comes back
 * to the front. "Later" hides it until the next version.
 */
export function UpdateNotice() {
  const [latest, setLatest] = useState<string | null>(null)

  useEffect(() => {
    if (!isNativeApp) return
    let last = 0
    async function check() {
      if (Date.now() - last < 30 * 60 * 1000) return
      last = Date.now()
      try {
        const [{ version }, res] = await Promise.all([App.getInfo(), fetch(LATEST, { cache: 'no-store' })])
        if (!res.ok) return
        const tag = String((await res.json()).tag_name || '').replace(/^v/i, '')
        if (tag && newer(tag, version) && localStorage.getItem(SKIP_KEY) !== tag) setLatest(tag)
      } catch {
        // Offline or GitHub unreachable: try again next time.
      }
    }
    void check()
    const sub = App.addListener('resume', () => void check())
    return () => { void sub.then((h) => h.remove()) }
  }, [])

  if (!latest) return null
  return (
    <div className="update-notice" role="status">
      <Download size={20} aria-hidden="true" />
      <div className="update-notice-text">
        <strong>PawTrack {latest} is available</strong>
        <span>Download the update, then open it to install.</span>
      </div>
      <a className="btn btn-primary btn-sm" href={APK_URL} onClick={() => setLatest(null)}>Update</a>
      <button className="update-notice-close" type="button" aria-label="Later"
        onClick={() => { localStorage.setItem(SKIP_KEY, latest); setLatest(null) }}>
        <X size={18} />
      </button>
    </div>
  )
}

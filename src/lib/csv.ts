// Spreadsheet (CSV) downloads for staff records. Opens in Excel or Google Sheets.

type Cell = string | number | boolean | null | undefined

function cell(v: Cell) {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)
  // Quote everything that needs it; stop spreadsheet formulas from running.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(headers: string[], rows: Cell[][]) {
  // The BOM tells Excel the file is UTF-8 (₱, ñ and emoji show correctly).
  return '﻿' + [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')
}

/** "2026-11-27", for file names and date columns. */
export function isoDay(value?: string | Date | null) {
  if (!value) return ''
  const d = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Saves the CSV. Browsers download it. Inside the Android app it is saved to
 * the phone (Documents › PawTrack) and the share menu opens, so it can be
 * opened in Sheets/Excel or sent to Drive, Gmail, Messenger, etc.
 * Returns a message to show, or null when nothing is needed.
 */
export async function downloadCsv(name: string, headers: string[], rows: Cell[][]): Promise<string | null> {
  const fileName = `${name}-${isoDay(new Date())}.csv`
  const text = toCsv(headers, rows)
  const { isNativeApp } = await import('./app')
  if (isNativeApp) return saveOnPhone(fileName, text)
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return null
}

async function saveOnPhone(fileName: string, text: string): Promise<string | null> {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
  const { Share } = await import('@capacitor/share')
  let saved = false
  try {
    // Android 10 and older ask once; newer phones answer "granted" straight away.
    const perm = await Filesystem.checkPermissions()
    if (perm.publicStorage !== 'granted') await Filesystem.requestPermissions()
    await Filesystem.writeFile({ path: `PawTrack/${fileName}`, data: text, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true })
    saved = true
  } catch (e) {
    console.warn('Could not save to Documents:', e)
  }
  try {
    // A private copy to hand to other apps (Sheets, Drive, Gmail…).
    const { uri } = await Filesystem.writeFile({ path: fileName, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 })
    await Share.share({ title: fileName, files: [uri], dialogTitle: 'Open or send the file' })
  } catch {
    // Share menu closed, or nothing to share with: the saved copy is enough.
    if (!saved) return 'Could not save the file on this phone. Try again, or download it from the website.'
  }
  return saved ? `Saved on this phone: Documents › PawTrack › ${fileName}` : null
}

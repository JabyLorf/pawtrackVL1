import { useEffect } from 'react'

const FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button]):not([type=submit]), textarea, select'

/**
 * On phones, keeps the field being typed in visible when the on-screen
 * keyboard opens: once the keyboard has resized the screen, the field is
 * scrolled to the middle of what is still visible (inside a pop-up window,
 * the window itself scrolls).
 */
export function KeyboardAware() {
  useEffect(() => {
    if (!window.matchMedia?.('(pointer: coarse)').matches) return
    let timer: number | undefined

    function reveal(el: HTMLElement) {
      if (document.activeElement !== el) return
      const vv = window.visualViewport
      const top = vv ? vv.offsetTop : 0
      const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight
      const r = el.getBoundingClientRect()
      // Leave room for the sticky header above and sticky buttons below.
      if (r.top < top + 72 || r.bottom > bottom - 24) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }

    function onFocus(e: FocusEvent) {
      const el = e.target
      if (!(el instanceof HTMLElement) || !el.matches(FIELD)) return
      window.clearTimeout(timer)
      // The keyboard takes a moment to open; check again when the screen resizes.
      timer = window.setTimeout(() => reveal(el), 320)
      const vv = window.visualViewport
      if (vv) {
        const onResize = () => { vv.removeEventListener('resize', onResize); window.setTimeout(() => reveal(el), 60) }
        vv.addEventListener('resize', onResize)
        window.setTimeout(() => vv.removeEventListener('resize', onResize), 1500)
      }
    }

    document.addEventListener('focusin', onFocus)
    return () => { document.removeEventListener('focusin', onFocus); window.clearTimeout(timer) }
  }, [])
  return null
}

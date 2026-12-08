// Keeps an open app on the newest build. The offline copy (service worker) serves the old build until the page
// reloads, so a phone or a home-screen app left open could show last week's screens for hours, or mix old and
// new files. When a new build takes over this page, reload once: straight away if nobody is typing, else the
// next time the app is hidden (switching apps), so a half-typed form is never thrown away.
// Also asks for a new build when the app comes back to the front and once an hour.

const HOUR = 60 * 60 * 1000

function typing(): boolean {
  const el = document.activeElement as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
}

export function keepFresh(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  // First visit: nothing old to replace, so no reload when the first worker takes over.
  let hadOld = !!sw.controller
  let done = false
  const reload = () => {
    if (done) return
    done = true
    window.location.reload()
  }
  sw.addEventListener('controllerchange', () => {
    if (!hadOld) {
      hadOld = true
      return
    }
    if (!typing() && document.visibilityState === 'visible') reload()
    else document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && reload())
  })
  const check = () => void sw.getRegistration().then((r) => r?.update()).catch(() => undefined)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
  window.setInterval(check, HOUR)
}

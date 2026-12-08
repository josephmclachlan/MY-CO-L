import { Fragment, useEffect, useState, type ReactNode } from 'react'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/700.css'
import './styles/daily.css'
import { takeGoto } from '../lib/face'
import { keyFromHash } from '../lib/xeno'
import { cartFromHash } from '../lib/scan'
import { useFarm } from './data'
import { pageByStation, type SectionId } from './nav/dailyMap'
import { DailyNav, useNav } from './nav/route'
import { PhoneCtx, usePhoneQuery } from './ui/kit'
import { ToastProvider } from './ui/toast'
import { Shell } from './shell/Shell'
import { Landing } from './pages/Other'
import { NATIVE } from './pages/registry'
import { useRole } from '../settings/RoleContext'
import { useSync } from '../store/StoreContext'
import { SignIn } from './pages/SignIn'
import { ownerOnly } from './nav/dailyMap'
import { Page } from './ui/page'
import { Card } from './ui/kit'
import { HarvestForm } from './forms/Harvest'
import { SaleForm } from './forms/Sale'
import { NewLotForm } from './forms/NewLot'
import { SpendingForm } from './forms/Spending'
import { MoveLotForm } from './forms/MoveLot'
import { PaymentForm } from './forms/Payment'

// MY/CO/L Daily: the plain, modern face of the app (plan: /mnt/project-files/app-plans/daily/daily-design-spec.md).
// It sits under the same providers as the Terminal (main.tsx > FaceGate), so both read and write the same
// records with the same lib actions. Every station has a native page (src/daily/pages/registry.tsx).

/** Stations that are a form: the page opens the form over the section. */
const FORM_PAGES: Record<string, 'harvest' | 'sale' | 'newlot'> = { newlot: 'newlot', sale: 'sale' }

function titleOf(page: string): string {
  if (page.startsWith('sec:')) {
    const id = page.slice(4)
    return id.charAt(0).toUpperCase() + id.slice(1)
  }
  return pageByStation(page)?.title ?? 'Today'
}

function Body() {
  const nav = useNav()
  const staff = useRole().role === 'staff'
  const locked = useSync().lamp === 'LOCKED'
  const f = useFarm()
  const page = nav.page
  // New sale and New block lot are forms: opening the page opens the form on top of its section.
  useEffect(() => {
    const k = FORM_PAGES[page]
    if (k) {
      nav.open(k)
      nav.go(`sec:${pageByStation(page)!.section}`)
    }
  }, [page, nav])
  // A scanned label opens straight onto its record (#xeno/c/<id>, #xeno/b/<id>) or its cart (#cart/<code>).
  useEffect(() => {
    const scan = () => {
      const hash = window.location.hash
      const key = keyFromHash(hash)
      const cart = cartFromHash(hash)
      if (!key && !cart) return
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
      if (cart) nav.go('lots', `cart:${cart}`)
      else if (key!.startsWith('b:')) (nav.go('lots'), nav.open({ kind: 'move', lotId: key!.slice(2) }))
      else nav.go('stock', `open:${key}`)
    }
    scan()
    window.addEventListener('hashchange', scan)
    return () => window.removeEventListener('hashchange', scan)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  let content: ReactNode
  if (locked) content = <SignIn />
  else if (page.startsWith('sec:')) content = <Landing id={page.slice(4) as SectionId} f={f} />
  else if (staff && ownerOnly(page))
    content = (
      <Page title={titleOf(page)}>
        <Card title="Owner only">
          <p className="small">This device is locked to staff. The owner can open this page after typing the PIN in Settings, People and access.</p>
        </Card>
      </Page>
    )
  else if (NATIVE[page]) content = NATIVE[page](f)
  else
    content = (
      <Page title={titleOf(page)}>
        <Card title="Page not found">
          <p className="small">This link points to a page Daily does not have. Pick a section on the left, or search at the top.</p>
        </Card>
      </Page>
    )
  const form = nav.form
  return (
    <Shell farm={f} title={titleOf(page)}>
      <Fragment key={nav.visit}>{content}</Fragment>
      {form?.kind === 'harvest' && <HarvestForm f={f} lotId={form.lotId} onClose={nav.close} />}
      {form?.kind === 'sale' && <SaleForm f={f} onClose={nav.close} />}
      {form?.kind === 'newlot' && <NewLotForm f={f} onClose={nav.close} />}
      {form?.kind === 'spend' && <SpendingForm f={f} bill={form.bill} onClose={nav.close} />}
      {form?.kind === 'move' && <MoveLotForm f={f} lotId={form.lotId} onClose={nav.close} />}
      {form?.kind === 'payment' && <PaymentForm f={f} buyer={form.buyer} onClose={nav.close} />}
    </Shell>
  )
}

export default function DailyApp() {
  const phone = usePhoneQuery()
  const [start] = useState(takeGoto)
  useEffect(() => {
    document.documentElement.classList.add('daily-face')
    const meta = document.querySelector('meta[name="theme-color"]')
    const old = meta?.getAttribute('content') ?? null
    meta?.setAttribute('content', '#F4F5F2')
    return () => {
      document.documentElement.classList.remove('daily-face')
      if (old !== null) meta?.setAttribute('content', old)
    }
  }, [])
  return (
    <PhoneCtx.Provider value={phone}>
      <DailyNav start={start}>
        <div className={`dly${phone ? ' phone' : ''}`}>
          <ToastProvider>
            <Body />
          </ToastProvider>
        </div>
      </DailyNav>
    </PhoneCtx.Provider>
  )
}

export { NATIVE }

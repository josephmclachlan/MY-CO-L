import { useEffect, useState, type ReactNode } from 'react'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/700.css'
import './styles/daily.css'
import { takeGoto } from '../lib/face'
import { useFarm, type Farm } from './data'
import { pageByStation, type SectionId } from './nav/dailyMap'
import { DailyNav, useNav } from './nav/route'
import { PhoneCtx, usePhoneQuery } from './ui/kit'
import { ToastProvider } from './ui/toast'
import { Shell } from './shell/Shell'
import { Today } from './pages/Today'
import { Bridge } from './pages/Bridge'
import { Harvests, Lots } from './pages/Grow'
import { Cold, Owed, SalesLog, SalesTrends } from './pages/Sell'
import { Cash, Pnl, Tax } from './pages/Money'
import { Climate, History, Landing, Reminders, Tuning } from './pages/Other'
import { HarvestForm } from './forms/Harvest'
import { SaleForm } from './forms/Sale'
import { NewLotForm } from './forms/NewLot'
import { SpendingForm } from './forms/Spending'
import { MoveLotForm } from './forms/MoveLot'
import { PaymentForm } from './forms/Payment'

// MY/CO/L Daily: the plain, modern face of the app (plan: /mnt/project-files/app-plans/daily/daily-design-spec.md).
// It sits under the same providers as the Terminal (main.tsx > FaceGate), so both read and write the same
// records with the same lib actions. Pages Daily does not draw yet open the Terminal at that station.

/** Stations Daily draws itself. Every other station in dailyMap.ts shows its bridge card. */
export const NATIVE: Record<string, (f: Farm) => ReactNode> = {
  today: (f) => <Today f={f} />,
  reminders: (f) => <Reminders f={f} />,
  lots: (f) => <Lots f={f} />,
  harvest: (f) => <Harvests f={f} />,
  cold: (f) => <Cold f={f} />,
  saleslog: (f) => <SalesLog f={f} />,
  owed: (f) => <Owed f={f} />,
  trends: (f) => <SalesTrends f={f} />,
  pnl: (f) => <Pnl f={f} />,
  cash: (f) => <Cash f={f} />,
  tax: (f) => <Tax f={f} />,
  life: (f) => <Climate f={f} />,
  history: () => <History />,
  tuning: () => <Tuning />,
}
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
  let content: ReactNode
  if (page.startsWith('sec:')) content = <Landing id={page.slice(4) as SectionId} f={f} />
  else if (NATIVE[page]) content = NATIVE[page](f)
  else content = <Bridge station={page} />
  const form = nav.form
  return (
    <Shell farm={f} title={titleOf(page)}>
      {content}
      {form?.kind === 'harvest' && <HarvestForm f={f} lotId={form.lotId} onClose={nav.close} />}
      {form?.kind === 'sale' && <SaleForm f={f} onClose={nav.close} />}
      {form?.kind === 'newlot' && <NewLotForm f={f} onClose={nav.close} />}
      {form?.kind === 'spend' && <SpendingForm f={f} onClose={nav.close} />}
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

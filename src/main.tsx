import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/michroma/400.css'
import '@fontsource/share-tech-mono/400.css'
import '@fontsource/vt323/400.css'
import '@fontsource/barlow-condensed/500.css'
import '@fontsource/barlow-condensed/600.css'
import './styles/crt.css'
import './styles/layout.css'
import './styles/power.css'
import './styles/specimen.css'
import './styles/cargo.css'
import './styles/manual.css'
import './styles/xeno.css'
import './styles/hazard.css'
import './styles/cook.css'
import './styles/ledger.css'
import './styles/history.css'
import './styles/records.css'
import './styles/orders.css'
import './styles/money.css'
import './styles/facility.css'
import './styles/climate.css'
import './styles/ask.css'
import { AppProvider } from './settings/AppContext'
import { RoleProvider } from './settings/RoleContext'
import './styles/shell.css'
import './styles/decks.css'
import './styles/runs.css'
import { PowerProvider } from './power/PowerContext'
import { StoreProvider } from './store/StoreContext'
import { SheetAutoSync } from './store/useSheetSync'
import { ScheduleSync } from './store/useFarmSchedule'
import { FxSync } from './store/useFx'
import { FaceGate } from './FaceGate'
import { keepFresh } from './lib/swUpdate'

keepFresh()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <RoleProvider>
        <PowerProvider>
          <StoreProvider>
            <ScheduleSync />
            <FxSync />
            <FaceGate />
            <SheetAutoSync />
          </StoreProvider>
        </PowerProvider>
      </RoleProvider>
    </AppProvider>
  </StrictMode>,
)

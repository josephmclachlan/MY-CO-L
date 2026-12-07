import { lazy, Suspense } from 'react'
import { useApp } from './settings/AppContext'
import App from './App'

// Daily is its own bundle: the Terminal does not load it, and Daily does not load the CRT fonts' screens.
const DailyApp = lazy(() => import('./daily/DailyApp'))

/** Opens the face this device is set to. Both faces sit under the same providers, so they share every record. */
export function FaceGate() {
  const { settings } = useApp()
  if (settings.face === 'DAILY')
    return (
      <Suspense fallback={<div className="dly-loading" style={{ position: 'fixed', inset: 0, background: '#F4F5F2' }} />}>
        <DailyApp />
      </Suspense>
    )
  return <App />
}

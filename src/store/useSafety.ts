import { useMemo } from 'react'
import { useTable } from './StoreContext'
import type { SettingsRow } from './useRates'
import { EMERGENCY_ID, mergeEmergency, type EmergencySheet, type Incident } from '../lib/incidents'
import type { PestEntry } from '../lib/pests'

/** The emergency sheet (contacts and the farm's blanks), merged with the starter lines. */
export function useEmergency(): EmergencySheet {
  const rows = useTable<SettingsRow>('app_settings')
  return useMemo(() => mergeEmergency(rows.find((r) => r.id === EMERGENCY_ID)?.value), [rows])
}

/** Incident log, pest log and the emergency sheet. */
export function useSafety() {
  const incidents = useTable<Incident>('incidents')
  const pests = useTable<PestEntry>('pest_log')
  const sheet = useEmergency()
  return { incidents, pests, sheet }
}

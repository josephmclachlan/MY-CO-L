import { useMemo } from 'react'
import { RESERVE_ID, mergeReserve, type Reserve } from '../lib/reserve'
import type { SettingsRow } from './useRates'
import { useTable } from './StoreContext'

/** The replacement fund (one settings record). */
export function useReserve(): Reserve {
  const rows = useTable<SettingsRow>('app_settings')
  const row = rows.find((r) => r.id === RESERVE_ID)
  return useMemo(() => mergeReserve(row?.value), [row])
}

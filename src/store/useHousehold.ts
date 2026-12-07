import { HOUSEHOLD_ID, mergeHousehold, type Household } from '../lib/household'
import type { SettingsRow } from './useRates'
import { useTable } from './StoreContext'

/** The household budget (one settings record). Amounts are typed in the app and never kept in the code. */
export function useHousehold(): Household {
  const rows = useTable<SettingsRow>('app_settings')
  return mergeHousehold(rows.find((r) => r.id === HOUSEHOLD_ID)?.value)
}

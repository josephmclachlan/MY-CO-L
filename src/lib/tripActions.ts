// Writes for TRIPS and the REPLACEMENT FUND, shared by the Terminal and Daily. One user action each.

import { uuid, type Store } from './store'
import { checkTrip, type Trip, type TripPurpose } from './trips'
import { RESERVE_ID, mergeReserve, type Reserve } from './reserve'

const nowIso = () => new Date().toISOString()
const clean = (s: string | null | undefined, max = 140) => (s ?? '').trim().replace(/\s+/g, ' ').slice(0, max) || null

export interface TripIn {
  day: string
  km: number | null
  purpose: TripPurpose
  route?: string | null
  notes?: string | null
}

export async function addTrip(store: Store, i: TripIn, today: string): Promise<Trip> {
  const bad = checkTrip({ day: i.day, km: i.km, purpose: i.purpose }, today)
  if (bad) throw new Error(bad)
  const now = nowIso()
  const row: Trip = { id: uuid(), day: i.day, km: Math.round((i.km as number) * 10) / 10, purpose: i.purpose, route: clean(i.route, 80), notes: clean(i.notes), who: null, created_at: now, updated_at: now }
  await store.put('trips', row)
  return row
}

export async function deleteTrip(store: Store, id: string): Promise<void> {
  await store.del('trips', [id])
}

/** Save the replacement fund (one settings record). */
export async function saveReserve(store: Store, r: Reserve): Promise<Reserve> {
  const value = mergeReserve(r)
  await store.put('app_settings', { id: RESERVE_ID, value, updated_at: nowIso() })
  return value
}

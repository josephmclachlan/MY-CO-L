// TRIP LOG (review, 6 Dec 2026): kilometres driven for the farm, so delivery has a cost per kilo sold and there is
// a record behind the fuel and repair invoices. The books keep the real invoices (SPENDING, lines TRANSPORT and
// FUEL); the trip log is the evidence and the measure. A cost per km is a setting, typed by Joseph.
//
// Pure functions, covered by trips.test.ts.

import type { Row } from './store'

export type TripPurpose = 'delivery' | 'market' | 'supplies' | 'other'
export const PURPOSES: { id: TripPurpose; label: string }[] = [
  { id: 'delivery', label: 'DELIVERY TO BUYERS' },
  { id: 'market', label: 'MARKET (FERIA)' },
  { id: 'supplies', label: 'SUPPLY RUN' },
  { id: 'other', label: 'OTHER FARM TRIP' },
]
export const purposeLabel = (p: string) => PURPOSES.find((x) => x.id === p)?.label ?? p.toUpperCase()

export interface Trip extends Row {
  day: string
  km: number
  purpose: TripPurpose
  route: string | null
  notes: string | null
  who: string | null
  created_at?: string
  updated_at?: string
}

export function checkTrip(i: { day: string; km: number | null; purpose: string }, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.day)) return 'PICK THE DAY.'
  if (i.day > today) return 'THE DAY CANNOT BE IN THE FUTURE.'
  if (i.km === null || !(i.km > 0)) return 'TYPE THE KILOMETRES, MORE THAN 0.'
  if (i.km > 5000) return 'THAT IS MORE THAN 5,000 KM IN ONE TRIP. CHECK THE FIGURE.'
  if (!PURPOSES.some((p) => p.id === i.purpose)) return 'PICK WHAT THE TRIP WAS FOR.'
  return null
}

export interface TripStats {
  trips: number
  km: number
  byPurpose: { purpose: TripPurpose; trips: number; km: number }[]
  /** Colones at the cost per km; null when no cost per km is set. */
  cost: number | null
  /** Selling trips only (delivery + market). */
  sellKm: number
  sellCost: number | null
  /** Selling cost per kilo sold in the same days; null with no kilos or no cost per km. */
  perKgSold: number | null
}

/** Trips between two days (inclusive), against the kilos sold in the same days. */
export function tripStats(trips: Trip[], from: string, to: string, crcPerKm: number | null, kgSold: number): TripStats {
  const list = trips.filter((t) => t.day >= from && t.day <= to)
  const km = list.reduce((n, t) => n + Number(t.km), 0)
  const byPurpose = PURPOSES.map((p) => {
    const mine = list.filter((t) => t.purpose === p.id)
    return { purpose: p.id, trips: mine.length, km: mine.reduce((n, t) => n + Number(t.km), 0) }
  }).filter((x) => x.trips > 0)
  const sellKm = list.filter((t) => t.purpose === 'delivery' || t.purpose === 'market').reduce((n, t) => n + Number(t.km), 0)
  const rate = crcPerKm !== null && crcPerKm > 0 ? crcPerKm : null
  const sellCost = rate === null ? null : sellKm * rate
  return { trips: list.length, km, byPurpose, cost: rate === null ? null : km * rate, sellKm, sellCost, perKgSold: sellCost !== null && kgSold > 0 ? sellCost / kgSold : null }
}

/** The last `n` months of trips (this month first), each against the kilos sold that month. */
export function tripMonths(trips: Trip[], sales: { sold_on: string; kg: number | string }[], today: string, crcPerKm: number | null, n = 3): { month: string; kg: number; s: TripStats }[] {
  const out: { month: string; kg: number; s: TripStats }[] = []
  const [y0, m0] = today.slice(0, 7).split('-').map(Number)
  for (let k = 0; k < n; k++) {
    const d = new Date(Date.UTC(y0, m0 - 1 - k, 1))
    const month = d.toISOString().slice(0, 7)
    const from = `${month}-01`
    const to = `${month}-31`
    const kg = sales.filter((s) => s.sold_on >= from && s.sold_on <= to).reduce((t, s) => t + Number(s.kg), 0)
    out.push({ month, kg, s: tripStats(trips, from, to, crcPerKm, kg) })
  }
  return out
}

// REPLACEMENT FUND (Joseph, 6 Dec 2026): "save depreciation money from each run ... to redo the build as equipment
// breaks". A list of equipment, what each costs to replace today and how many years it should last, gives what to
// set aside each month and per block. That per-block figure is the WEAR part of the cost of goods (PRICE BOOK).
//
// This is a savings plan, not tax depreciation: it needs no invoices. Whether Hacienda accepts depreciation on
// equipment bought without electronic invoices is a question for the accountant (TAX CALENDAR lists it).
//
// Saved as one settings record (app_settings, id "reserve"). Pure functions, covered by reserve.test.ts.

export const RESERVE_ID = 'reserve'

export interface Asset {
  id: string
  label: string
  /** Colones to replace it today. 0 = not typed yet. */
  cost: number
  /** Years it should last. */
  years: number
}
export interface Reserve {
  assets: Asset[]
  /** Colones already set aside. */
  saved: number
}

const A = (id: string, label: string, years: number): Asset => ({ id, label, cost: 0, years })
/** Names from the farm's equipment list. Costs are typed by Joseph. Lives are GUESSES to start from. */
export const STARTER_ASSETS: Asset[] = [
  A('ac', 'MINI-SPLIT AIR CONDITIONERS (ALL)', 8),
  A('humidifier', 'ULTRASONIC HUMIDIFIER', 4),
  A('steam', 'STEAM BOX, CART AND BOILER', 10),
  A('autoclave', 'ALL AMERICAN 75X STERILIZER', 15),
  A('cookers', 'MEGACHEF COOKERS (ALL)', 4),
  A('hepa', 'HEPA UNIT AND FILTERS', 8),
  A('fans', 'FANS AND CO2 CONTROLLERS', 5),
  A('fridges', 'FRIDGES', 8),
  A('generator', 'GENERATOR', 10),
  A('water', 'WATER TREATMENT (FILTERS, UV, RO)', 8),
  A('racks', 'SHELVING AND CARTS', 12),
  A('sensors', 'SENSORS, TABLET AND COMPUTER', 4),
  A('tools', 'SCALES, SEALER, LAB TOOLS', 5),
  A('rooms', 'CONTAINERS: DOORS, SEALS, FLOORS, INSULATION', 15),
]
export const DEFAULT_RESERVE: Reserve = { assets: STARTER_ASSETS.map((a) => ({ ...a })), saved: 0 }

const clean = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 60) : '')
const pos = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0)

export function mergeReserve(saved: unknown): Reserve {
  const s = (saved && typeof saved === 'object' ? saved : {}) as { assets?: unknown; saved?: unknown }
  if (!Array.isArray(s.assets)) return { assets: STARTER_ASSETS.map((a) => ({ ...a })), saved: Math.round(pos(s.saved, 1e11)) }
  const seen = new Set<string>()
  const assets: Asset[] = []
  for (const x of s.assets) {
    if (!x || typeof x !== 'object') continue
    const o = x as Partial<Asset>
    const label = clean(o.label)
    if (typeof o.id !== 'string' || !o.id || seen.has(o.id) || !label) continue
    seen.add(o.id)
    assets.push({ id: o.id, label, cost: Math.round(pos(o.cost, 1e11)), years: Math.min(50, Math.max(0.5, pos(o.years, 50) || 5)) })
  }
  return { assets, saved: Math.round(pos(s.saved, 1e11)) }
}

/** Colones a month to set aside for one item: its replacement cost spread evenly over its life. */
export const assetPerMonth = (a: Asset) => (a.years > 0 ? a.cost / a.years / 12 : 0)

export interface ReserveTotals {
  /** Replacement cost of everything on the list. */
  replace: number
  perMonth: number
  perYear: number
  /** Colones per block at the given blocks a month; null when there are no blocks. */
  perBlock: number | null
  /** Items with no cost typed yet. */
  unpriced: number
}

export function reserveTotals(r: Reserve, blocksPerMonth: number): ReserveTotals {
  const perMonth = r.assets.reduce((n, a) => n + assetPerMonth(a), 0)
  return {
    replace: r.assets.reduce((n, a) => n + a.cost, 0),
    perMonth,
    perYear: perMonth * 12,
    perBlock: blocksPerMonth > 0 ? perMonth / blocksPerMonth : null,
    unpriced: r.assets.filter((a) => !(a.cost > 0)).length,
  }
}

let seq = 0
export const newAsset = (label: string): Asset => ({ id: `a${Date.now().toString(36)}${(seq++).toString(36)}`, label: clean(label) || 'NEW ITEM', cost: 0, years: 5 })

// REPLACEMENT FUND (Joseph, 6 Dec 2026): "save depreciation money from each run ... to redo the build as equipment
// breaks". A list of equipment, what each costs to replace today and how many years it should last, gives what to
// set aside each month and per block. That per-block figure is the WEAR part of the cost of goods (PRICE BOOK).
//
// This is a savings plan, not tax depreciation: it needs no invoices. Whether Hacienda accepts depreciation on
// equipment bought without electronic invoices is a question for the accountant (TAX CALENDAR lists it).
//
// Saved as one settings record (app_settings, id "reserve"). Pure functions, covered by reserve.test.ts.
//
// 8 Dec 2026: the starting costs come from Joseph's own build and lab-order sheets (src/data/costsheets.ts). A farm
// that saved its list before then gets the sheet figures once, only on lines still at 0, plus the lines it lacks.

import { OLD_SHEET_FX, SHEET_ASSETS, sheetCrc } from '../data/costsheets'

export const RESERVE_ID = 'reserve'
/** Bump when the sheet figures change, so saved lists take the new lines once. */
export const SHEET_VERSION = 2
// Version 2 (1 Jan 2027): the sheet figures moved from ₡510 to ₡446 per US$. A line still at its old ₡510 figure
// (never typed over) takes the new figure once; a line with a cost you typed keeps it.

export interface Asset {
  id: string
  label: string
  /** Colones to replace it today. 0 = not typed yet. */
  cost: number
  /** Years it should last. */
  years: number
  /** Where the cost came from (the sheet lines). */
  note?: string
}
export interface Reserve {
  assets: Asset[]
  /** Colones already set aside. */
  saved: number
  /** Which version of Joseph's cost sheets this list has taken in. */
  sheet?: number
}

/** Joseph's equipment, priced from his build and lab-order sheets. Lives are GUESSES to start from. */
export const STARTER_ASSETS: Asset[] = SHEET_ASSETS.map((a) => ({ id: a.id, label: a.label, cost: sheetCrc(a), years: a.years, note: a.note }))
export const DEFAULT_RESERVE: Reserve = { assets: STARTER_ASSETS.map((a) => ({ ...a })), saved: 0, sheet: SHEET_VERSION }

const clean = (s: unknown, max = 60) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().toUpperCase().slice(0, max) : '')
const pos = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0)

export function mergeReserve(saved: unknown): Reserve {
  const s = (saved && typeof saved === 'object' ? saved : {}) as { assets?: unknown; saved?: unknown; sheet?: unknown }
  if (!Array.isArray(s.assets)) return { assets: STARTER_ASSETS.map((a) => ({ ...a })), saved: Math.round(pos(s.saved, 1e11)), sheet: SHEET_VERSION }
  const seen = new Set<string>()
  const assets: Asset[] = []
  for (const x of s.assets) {
    if (!x || typeof x !== 'object') continue
    const o = x as Partial<Asset>
    const label = clean(o.label)
    if (typeof o.id !== 'string' || !o.id || seen.has(o.id) || !label) continue
    seen.add(o.id)
    const note = typeof o.note === 'string' ? clean(o.note, 160) : ''
    assets.push({ id: o.id, label, cost: Math.round(pos(o.cost, 1e11)), years: Math.min(50, Math.max(0.5, pos(o.years, 50) || 5)), ...(note ? { note } : {}) })
  }
  const sheet = typeof s.sheet === 'number' ? s.sheet : 0
  // A list started from the starter names, saved before the sheet figures existed: take them in once. A line with a
  // cost already typed is kept as it is; a line removed after this stays removed (the version is saved with it).
  if (sheet < 1 && assets.some((a) => STARTER_ASSETS.some((x) => x.id === a.id))) {
    for (let k = 0; k < assets.length; k++) {
      const x = STARTER_ASSETS.find((y) => y.id === assets[k].id)
      if (x && !(assets[k].cost > 0)) assets[k] = { ...assets[k], label: x.label, cost: x.cost, years: x.years, note: x.note }
    }
    for (const x of STARTER_ASSETS) if (!seen.has(x.id)) assets.push({ ...x })
  }
  if (sheet < 2)
    for (let k = 0; k < assets.length; k++) {
      const x = SHEET_ASSETS.find((y) => y.id === assets[k].id)
      if (x && x.usd > 0 && assets[k].cost === sheetCrc(x, OLD_SHEET_FX)) assets[k] = { ...assets[k], cost: sheetCrc(x) }
    }
  return { assets, saved: Math.round(pos(s.saved, 1e11)), sheet: Math.max(sheet, SHEET_VERSION) }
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

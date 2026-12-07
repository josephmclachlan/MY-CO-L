// IVA (Costa Rica's value added tax) on sales and purchases. Pure functions: no React, no store.
//
// Rules (Joseph, 6 Dec 2026):
//  - Mushrooms carry 13% IVA.
//  - Restaurants, hotels and shops are quoted the price PLUS IVA: at 13,000 a kilo the buyer pays 14,690, the farm
//    keeps 13,000 and holds 1,690 for Hacienda. A business that files IVA claims it back, so it costs them nothing.
//  - The feria and private buyers get one round FINAL price with the IVA inside: of 13,000 paid, 1,496 is IVA.
//
// How it is stored: a sale's amount_crc is always the TOTAL the buyer pays, and iva_crc is the IVA inside that total.
// Cash is the total. Profit and loss is the total less the IVA, because the IVA was never the farm's money.
// A purchase works the same way: amount_crc is what was paid, iva_crc the IVA on the supplier's e-invoice, which
// comes off what is owed to Hacienda. Records saved before this have no iva_crc and count as no IVA.
//
// The farm regime files every four months: IVA charged on sales less IVA paid on purchases with an e-invoice.

import type { Channel } from '../data/ledger'

/** Mushrooms: 13% (Joseph, 6 Dec 2026). A setting, so the accountant's word can change it. */
export const DEFAULT_IVA_PCT = 13

export type IvaMode = 'top' | 'inside' | 'none'
export const IVA_MODES: { id: IvaMode; label: string }[] = [
  { id: 'top', label: 'PRICE + IVA (BUSINESS)' },
  { id: 'inside', label: 'IVA INSIDE THE PRICE' },
  { id: 'none', label: 'NO IVA' },
]

/** Businesses are quoted plus IVA; the feria and private buyers pay a final price. */
export const ivaModeFor = (channel: Channel | string, pct = DEFAULT_IVA_PCT): IvaMode => (!(pct > 0) ? 'none' : channel === 'restaurant' || channel === 'shop' ? 'top' : 'inside')

export interface IvaSplit {
  /** What the buyer pays. */
  total: number
  /** The IVA inside the total. */
  iva: number
  /** What the farm keeps: total less IVA. */
  net: number
}

const pctOf = (pct: number) => (Number.isFinite(pct) && pct > 0 ? Math.min(100, pct) : 0)

/**
 * Split a price into total, IVA and net. `base` is kilos times the price per kilo (or a typed amount).
 * top: base is the price before IVA. inside: base is what the buyer pays. Colones are rounded to whole units.
 */
export function withIva(base: number, mode: IvaMode, pct: number = DEFAULT_IVA_PCT): IvaSplit {
  const b = Math.max(0, Number.isFinite(base) ? base : 0)
  const p = pctOf(pct)
  if (mode === 'none' || p === 0) return { total: b, iva: 0, net: b }
  if (mode === 'top') {
    const iva = Math.round((b * p) / 100)
    return { total: b + iva, iva, net: b }
  }
  const iva = Math.round((b * p) / (100 + p))
  return { total: b, iva, net: b - iva }
}

type HasIva = { amount_crc: number; iva_crc?: number | null }
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
/** The IVA inside a record, never more than the record itself. */
export const ivaOf = (r: HasIva) => Math.min(Math.max(0, num(r.iva_crc)), Math.max(0, num(r.amount_crc)))
/** What the farm keeps (sale) or what the purchase really cost (spending): the amount less its IVA. */
export const netOf = (r: HasIva) => num(r.amount_crc) - ivaOf(r)

export function checkIva(amount: number | null, iva: number | null): string | null {
  if (iva === null) return null
  if (!(iva >= 0)) return 'THE IVA CANNOT BE BELOW 0.'
  if (amount !== null && iva > amount) return 'THE IVA CANNOT BE MORE THAN THE AMOUNT PAID.'
  return null
}

export interface IvaPeriod {
  /** IVA charged on sales in the period (written-off sales left out). */
  charged: number
  /** IVA paid on purchases typed on SPENDING with their IVA. */
  paid: number
  /** What goes to Hacienda: charged less paid. Negative = a balance in the farm's favour. */
  due: number
  /** Sales in the period that carry no IVA at all: check them. */
  salesNoIva: number
}

/** IVA for the days from..to (inclusive). Sales by the day sold: IVA is owed when invoiced, paid or not. */
export function ivaPeriod(sales: (HasIva & { sold_on: string; pay_status?: string | null })[], moves: (HasIva & { day: string; line: string })[], from: string, to: string): IvaPeriod {
  let charged = 0
  let paid = 0
  let salesNoIva = 0
  for (const s of sales) {
    if (s.sold_on < from || s.sold_on > to || s.pay_status === 'written_off') continue
    const v = ivaOf(s)
    charged += v
    if (v === 0 && num(s.amount_crc) > 0) salesNoIva++
  }
  for (const m of moves) {
    if (m.day < from || m.day > to || m.line === 'taxes' || m.line === 'owner_draw' || m.line === 'loan_pay' || m.line === 'loan_in' || m.line === 'other_income') continue
    paid += ivaOf(m)
  }
  return { charged, paid, due: charged - paid, salesNoIva }
}

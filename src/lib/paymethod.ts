// How a buyer paid: cash, SINPE Móvil, card or bank transfer (Joseph, 8 Dec 2026).
// Logged on every sale (Terminal NEW SALE and Daily New sale). Money screens (P&L, cash flow, trends, receipts / sales log)
// can be filtered by it to see where the money comes from. Taxes (What-if, tax calendar, IVA) always use EVERY sale.
// Older sales have no method: one is read from their notes ("PAID BY SINPE" / "PAID IN CASH") where Daily wrote it,
// else they count as "Not set".

import type { Sale } from './trade'

export const PAY_METHODS = ['cash', 'sinpe', 'card', 'transfer'] as const
export type PayMethod = (typeof PAY_METHODS)[number]
/** What a sale counts as in the filter: a method, or not set yet. */
export type PaySource = PayMethod | 'unset'
export const PAY_SOURCES: PaySource[] = [...PAY_METHODS, 'unset']

export const PAY_LABEL: Record<PaySource, string> = { cash: 'Cash', sinpe: 'SINPE', card: 'Card', transfer: 'Transfer', unset: 'Not set' }

export const isPayMethod = (v: unknown): v is PayMethod => typeof v === 'string' && (PAY_METHODS as readonly string[]).includes(v)

/** The method a sale was paid by. */
export function sourceOf(s: Pick<Sale, 'notes'> & { pay_method?: string | null }): PaySource {
  if (isPayMethod(s.pay_method)) return s.pay_method
  const n = (s.notes ?? '').toUpperCase()
  if (n.includes('PAID BY SINPE')) return 'sinpe'
  if (n.includes('PAID IN CASH')) return 'cash'
  if (n.includes('PAID BY CARD')) return 'card'
  if (n.includes('PAID BY TRANSFER')) return 'transfer'
  return 'unset'
}

/** Clean a saved filter: known sources only, no repeats, in the standard order. Empty = every sale. */
export function cleanSources(v: unknown): PaySource[] {
  if (!Array.isArray(v)) return []
  const set = new Set(v.filter((x): x is PaySource => (PAY_SOURCES as string[]).includes(x as string)))
  const out = PAY_SOURCES.filter((p) => set.has(p))
  return out.length === PAY_SOURCES.length ? [] : out
}

/** The sales the filter keeps. An empty filter keeps them all (the same array). */
export function filterBySource<T extends Pick<Sale, 'notes'> & { pay_method?: string | null }>(sales: T[], sel: PaySource[]): T[] {
  if (!sel.length) return sales
  const keep = new Set(sel)
  return sales.filter((s) => keep.has(sourceOf(s)))
}

export interface SourceTotal {
  source: PaySource
  n: number
  /** What buyers paid, IVA included. */
  crc: number
  /** Share of the total, %. */
  pct: number
}

/** Sales totals by how they were paid, between two days (inclusive). Sources with no sales are left out. */
export function sourceTotals<T extends Pick<Sale, 'notes' | 'sold_on' | 'amount_crc'> & { pay_method?: string | null }>(sales: T[], from: string, to: string): SourceTotal[] {
  const m = new Map<PaySource, { n: number; crc: number }>()
  let all = 0
  for (const s of sales) {
    if (s.sold_on < from || s.sold_on > to) continue
    const k = sourceOf(s)
    const v = m.get(k) ?? { n: 0, crc: 0 }
    const a = Number(s.amount_crc) || 0
    v.n++
    v.crc += a
    all += a
    m.set(k, v)
  }
  return PAY_SOURCES.filter((p) => m.has(p)).map((p) => ({ source: p, n: m.get(p)!.n, crc: m.get(p)!.crc, pct: all > 0 ? (m.get(p)!.crc / all) * 100 : 0 }))
}

/** Drop the months before the first one with any sales (keeps at least the last month). */
export function fromFirstSale(rows: SourceMonth[]): SourceMonth[] {
  const i = rows.findIndex((r) => r.total > 0)
  return i < 0 ? rows.slice(-1) : rows.slice(i)
}

/** One line naming the filter, for screen headers. */
export function sourceText(sel: PaySource[]): string {
  return sel.length ? sel.map((p) => PAY_LABEL[p]).join(' + ') : 'All payment methods'
}

export interface SourceMonth {
  month: string
  /** ₡ buyers paid in that month, by source (every source present, 0 when none). */
  by: Record<PaySource, number>
  total: number
}

/**
 * Sales by payment method for each month (yyyy-mm), from the sale day. `uptoDay` counts only days 1..uptoDay of each
 * month, so a month still running is compared fairly with the same days of earlier months.
 */
export function sourceMonths<T extends Pick<Sale, 'notes' | 'sold_on' | 'amount_crc'> & { pay_method?: string | null }>(sales: T[], months: string[], uptoDay?: number): SourceMonth[] {
  const idx = new Map(months.map((m, i) => [m, i]))
  const out: SourceMonth[] = months.map((month) => ({ month, by: { cash: 0, sinpe: 0, card: 0, transfer: 0, unset: 0 }, total: 0 }))
  for (const s of sales) {
    const i = idx.get(String(s.sold_on).slice(0, 7))
    if (i === undefined) continue
    if (uptoDay !== undefined && Number(String(s.sold_on).slice(8, 10)) > uptoDay) continue
    const a = Number(s.amount_crc) || 0
    out[i].by[sourceOf(s)] += a
    out[i].total += a
  }
  return out
}

export interface SourceVariance {
  source: PaySource
  /** This month's ₡. */
  now: number
  /** The average of the months before it (those with any sales), ₡. null when there are none. */
  avg: number | null
  /** now - avg, ₡. */
  diff: number | null
  /** (now - avg) / avg, %. null when avg is 0 or missing. */
  diffPct: number | null
  /** Share of this month's sales, %. */
  sharePct: number
  /** Share over the months before, %. */
  shareBefore: number | null
  /** Change in share, percentage points. */
  shareMove: number | null
  /** Lowest and highest month over all the months, ₡ (how much it swings). */
  low: number
  high: number
}

/**
 * How each payment method moved: the last month of `rows` against the average of the months before it that had sales.
 * Sources with no money in any month are left out.
 */
export function sourceVariance(rows: SourceMonth[]): SourceVariance[] {
  if (!rows.length) return []
  const last = rows[rows.length - 1]
  const before = rows.slice(0, -1).filter((r) => r.total > 0)
  const beforeTotal = before.reduce((n, r) => n + r.total, 0)
  return PAY_SOURCES.filter((p) => rows.some((r) => r.by[p] > 0)).map((p) => {
    const now = last.by[p]
    const avg = before.length ? before.reduce((n, r) => n + r.by[p], 0) / before.length : null
    const sharePct = last.total > 0 ? (now / last.total) * 100 : 0
    const shareBefore = beforeTotal > 0 ? (before.reduce((n, r) => n + r.by[p], 0) / beforeTotal) * 100 : null
    const vals = rows.filter((r) => r.total > 0).map((r) => r.by[p])
    return {
      source: p,
      now,
      avg,
      diff: avg === null ? null : now - avg,
      diffPct: avg ? ((now - avg) / avg) * 100 : null,
      sharePct,
      shareBefore,
      shareMove: shareBefore === null || last.total <= 0 ? null : sharePct - shareBefore,
      low: vals.length ? Math.min(...vals) : 0,
      high: vals.length ? Math.max(...vals) : 0,
    }
  })
}

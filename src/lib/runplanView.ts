// The run planner's sums, shared by both faces (Terminal SEQUENCE and Daily Run planner):
// what a run takes out of stock against what is on hand, whether that run was booked already today,
// and the blocks standing orders pull for each species against the blocks in a split.
import { onHandMap, type Item, type Move } from './cargo'
import type { UseLine } from './stockplan'
import type { BlocksForOrders } from './orders'

export interface RunStockRow {
  code: string
  /** The CARGO item, or null when it was deleted. */
  item: Item | null
  unit: string
  book: number
  /** On hand now; null when the item is missing. */
  hand: number | null
  after: number | null
  /** This run takes the item below zero. */
  short: boolean
}

/** Each line a run books against the shelf: on hand now and after the run. */
export function runStock(use: UseLine[], items: Item[], moves: Move[]): RunStockRow[] {
  const hand = onHandMap(moves)
  return use.map((l) => {
    const item = items.find((i) => i.code === l.code) ?? null
    const h = item ? hand.get(item.id) ?? 0 : null
    const after = h === null ? null : Math.round((h - l.book) * 1000) / 1000
    return { code: l.code, item, unit: l.unit, book: l.book, hand: h, after, short: after !== null && after < 0 }
  })
}

/** The note a booked run carries: "130 BAGS: WHITE OYSTER 26, ...". It is also how a second booking the same day is spotted. */
export const runNote = (bags: number, parts: { label: string; blocks: number }[]) => `${bags} BAGS: ${parts.filter((p) => p.blocks > 0).map((p) => `${p.label} ${p.blocks}`).join(', ')}`.slice(0, 200)

/** True when a run of this many bags was already booked on that day (booking again takes the stock twice). */
export function bookedToday(moves: Move[], bags: number, day: string): boolean {
  const stamp = `RUN-${day.replace(/-/g, '')}`
  return moves.some((m) => !!m.run_ref?.startsWith(stamp) && !!m.notes?.startsWith(`${bags} BAGS`))
}

export interface PullRow {
  species: string
  /** Blocks a week the standing orders need, losses and the spare buffer included; null when the yield is not known. */
  need: number | null
  /** Blocks of the species in the split. */
  inSplit: number
  short: number
}

/** Standing orders pull: for each species they order, the blocks they need a week against the blocks in this split. */
export function orderPull(forOrders: BlocksForOrders[], split: { key: string; bags: number }[]): PullRow[] {
  const by = new Map(split.map((s) => [s.key, s.bags]))
  return forOrders.map((o) => {
    const inSplit = by.get(o.species) ?? 0
    const need = o.need ? o.need.total : null
    return { species: o.species, need, inSplit, short: need === null ? 0 : Math.max(0, need - inSplit) }
  })
}

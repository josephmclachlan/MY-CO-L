// Supplier batch numbers in TRACE AND RECALL.
// A supplier batch number is typed in four places: on a delivery in the SUPPLY MANIFEST, on a substrate mix
// (RUN TRENDS > SUBSTRATE MIX LOG), on a block lot (the box of grow bags) and on a grain run (the grain sack).
// This file joins them, so one bad sack of pellets or grain, or one bad box of bags, leads to every lot it went
// into and from there to every buyer. Kept apart from money.ts and runs.ts so neither has to import the other.
import type { Item, Move } from './cargo'
import { lotHydration, type SubstrateMix } from './runs'
import type { BlockLot, GrainRun } from './xeno'

export type BatchKind = 'SUBSTRATE' | 'GROW BAGS' | 'GRAIN'

export interface LotBatch {
  kind: BatchKind
  no: string
}

/** Batch numbers compare without case and with single spaces: " pel  88 " is the same batch as "PEL 88". */
export const batchKey = (s: string | null | undefined) => (s ?? '').trim().replace(/\s+/g, ' ').toUpperCase()

/** The grain runs behind a lot: its own bag, and the master that bag was made from. */
function lotGrains(lot: BlockLot, grains: GrainRun[]): GrainRun[] {
  const g = lot.grain_run_id ? grains.find((x) => x.id === lot.grain_run_id) : undefined
  if (!g) return []
  const master = g.parent_grain_run_id ? grains.find((x) => x.id === g.parent_grain_run_id) : undefined
  return master ? [g, master] : [g]
}

/** Every supplier batch number on record for one lot: substrate sacks, the box of grow bags, the grain sack. */
export function lotBatches(lot: BlockLot, grains: GrainRun[], mixes: SubstrateMix[]): LotBatch[] {
  const out: LotBatch[] = []
  const add = (kind: BatchKind, raw: string | null | undefined) => {
    const no = batchKey(raw)
    if (no && !out.some((b) => b.kind === kind && b.no === no)) out.push({ kind, no })
  }
  for (const m of lotHydration(lot, mixes).mixes) add('SUBSTRATE', m.batch_no)
  add('GROW BAGS', lot.bag_batch)
  for (const g of lotGrains(lot, grains)) add('GRAIN', g.grain_batch)
  return out
}

/** Every lot one supplier batch number went into, by any of the three routes. */
export function lotsOfBatch(no: string, lots: BlockLot[], grains: GrainRun[], mixes: SubstrateMix[]): BlockLot[] {
  const want = batchKey(no)
  if (!want) return []
  return lots.filter((l) => lotBatches(l, grains, mixes).some((b) => b.no === want))
}

export interface BatchDelivery {
  no: string
  day: string
  item: string
  unit: string
  qty: number
}

/** Deliveries booked with a batch number, newest first. */
export function batchDeliveries(moves: Move[], items: Pick<Item, 'id' | 'name' | 'unit'>[]): BatchDelivery[] {
  const byId = new Map(items.map((i) => [i.id, i]))
  return moves
    .filter((m) => batchKey(m.batch_no) && Number(m.qty) > 0)
    .map((m) => ({ no: batchKey(m.batch_no), day: (m.moved_at ?? '').slice(0, 10), item: byId.get(m.item_id)?.name ?? 'ITEM REMOVED', unit: byId.get(m.item_id)?.unit ?? '', qty: Number(m.qty) }))
    .sort((a, b) => b.day.localeCompare(a.day) || a.no.localeCompare(b.no))
}

export interface KnownBatch {
  no: string
  /** What the number was typed on, in plain words, e.g. "DELIVERY 2026-11-02 SOY HULLS" or "SUBSTRATE MIX". */
  seen: string[]
  lots: number
  /** Newest day the number shows up on (delivery day, mix day or knock day). */
  day: string
}

/** Every batch number on record anywhere, with how many lots each one reached. Newest first. */
export function knownBatches(lots: BlockLot[], grains: GrainRun[], mixes: SubstrateMix[], moves: Move[], items: Pick<Item, 'id' | 'name' | 'unit'>[]): KnownBatch[] {
  const m = new Map<string, KnownBatch>()
  const note = (no: string, seen: string, day: string) => {
    if (!no) return
    const k = m.get(no) ?? { no, seen: [], lots: 0, day: '' }
    if (!k.seen.includes(seen)) k.seen.push(seen)
    if (day > k.day) k.day = day
    m.set(no, k)
  }
  for (const d of batchDeliveries(moves, items)) note(d.no, `DELIVERY ${d.day} ${d.item.toUpperCase()}`, d.day)
  for (const x of mixes) note(batchKey(x.batch_no), 'SUBSTRATE MIX', x.mixed_on)
  for (const l of lots) note(batchKey(l.bag_batch), 'GROW BAGS', l.knock_date)
  for (const g of grains) note(batchKey(g.grain_batch), 'GRAIN', g.inoculated_on)
  for (const k of m.values()) k.lots = lotsOfBatch(k.no, lots, grains, mixes).length
  return [...m.values()].sort((a, b) => b.day.localeCompare(a.day) || a.no.localeCompare(b.no))
}

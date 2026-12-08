// Writes for CARGO. Every change to a count is a stock move; nothing edits a count in place.

import { SEED_ITEMS } from '../data/cargo'
import { SHEET_DAY, SHEET_PRICES, SHEET_SUPPLIER } from '../data/costsheets'
import { uuid, type Store } from './store'
import { today, type Item, type Move, type Price } from './cargo'
import type { UseLine } from './stockplan'

const SEEDED = 'mycol.cargo.seeded.v1'
// Items added to the starter list after a farm was already seeded. Each is offered once per device.
const TOPUP = 'mycol.cargo.topup.v1'
const TOPUP_CODES = ['SPAWN'] // bought spawn, review 6 Dec 2026
// Joseph's batch cost sheet prices (8 Dec 2026), written once per device to items that have no price yet.
const SHEET_PRICED = 'mycol.cargo.sheetprices.v1'

const fromSeed = (s: (typeof SEED_ITEMS)[number]): Item => ({
  id: uuid(),
  code: s.code,
  name: s.name,
  category: s.category,
  unit: s.unit,
  reorder_point: null,
  lead_time_days: null,
  supplier: s.supplier ?? null,
  room: s.room,
  use_per_week: null,
  notes: s.notes,
})

/** First run (or on request): add the starter items. Counts, reorder points and prices stay empty. */
export async function seedStarter(store: Store, force: boolean): Promise<number> {
  if (store.backend.kind === 'locked' || store.backend.stale) return 0
  let seeded = false
  let topped = false
  try {
    seeded = !!localStorage.getItem(SEEDED)
    topped = localStorage.getItem(TOPUP) === TOPUP_CODES.join(',')
  } catch {
    // storage blocked: seed only if the table is empty
  }
  if (!force && seeded && topped) return (await seedSheetPrices(store, false), 0)
  await store.ensure('items')
  const have = store.rows<Item>('items')
  const codes = new Set(have.map((i) => i.code))
  const names = new Set(have.map((i) => i.name.toLowerCase()))
  const fresh = (s: (typeof SEED_ITEMS)[number]) => !codes.has(s.code) && !names.has(s.name.toLowerCase())
  // A farm that already has its list gets only the items added since (once); an empty farm gets the whole list.
  const whole = force || !have.length
  const add: Item[] = SEED_ITEMS.filter((s) => fresh(s) && (whole || (!topped && TOPUP_CODES.includes(s.code)))).map(fromSeed)
  try {
    if (add.length) await store.put('items', add)
    try {
      localStorage.setItem(SEEDED, '1')
      localStorage.setItem(TOPUP, TOPUP_CODES.join(','))
    } catch { /* ignore */ }
  } catch {
    return 0
  }
  await seedSheetPrices(store, force)
  return add.length
}

/**
 * Joseph's batch cost sheet prices (src/data/costsheets.ts) as CARGO price records dated 6 Dec 2026, for each
 * starter item that has no price yet. A price typed later is newer, so it wins. Returns how many were written.
 */
export async function seedSheetPrices(store: Store, force: boolean): Promise<number> {
  if (store.backend.kind === 'locked' || store.backend.stale) return 0
  try {
    if (!force && localStorage.getItem(SHEET_PRICED)) return 0
  } catch { /* storage blocked: write only where no price exists */ }
  await store.ensure('items')
  await store.ensure('item_prices')
  const priced = new Set(store.rows<Price>('item_prices').map((p) => p.item_id))
  const add: Price[] = []
  for (const it of store.rows<Item>('items')) {
    const crc = it.code ? SHEET_PRICES[it.code] : undefined
    if (crc && !priced.has(it.id)) add.push({ id: uuid(), item_id: it.id, priced_on: SHEET_DAY, price_crc: crc, supplier: SHEET_SUPPLIER, created_at: new Date().toISOString() })
  }
  try {
    if (add.length) await store.put('item_prices', add)
    try { localStorage.setItem(SHEET_PRICED, '1') } catch { /* ignore */ }
  } catch {
    return 0
  }
  return add.length
}

export function newItem(partial: Partial<Item> & { name: string; unit: string }): Item {
  return {
    id: uuid(),
    code: null,
    category: null,
    reorder_point: null,
    lead_time_days: null,
    supplier: null,
    room: null,
    use_per_week: null,
    notes: null,
    ...partial,
  }
}

export function newMove(itemId: string, qty: number, reason: string, extra: Partial<Move> = {}): Move {
  return { id: uuid(), item_id: itemId, moved_at: new Date().toISOString(), qty, reason, run_ref: null, notes: null, ...extra }
}

/** A delivery adds stock. With a price it also adds a price-history row (price per item unit, in colones). */
export async function receive(store: Store, itemId: string, qty: number, priceCrc: number | null, supplier: string | null, notes: string | null = null, batchNo: string | null = null) {
  await store.put('stock_moves', newMove(itemId, qty, 'delivery', { notes, batch_no: batchNo ? batchNo.trim().toUpperCase().slice(0, 40) || null : null }))
  if (priceCrc !== null) await addPrice(store, itemId, priceCrc, supplier)
}

export async function addPrice(store: Store, itemId: string, priceCrc: number, supplier: string | null) {
  const p: Price = { id: uuid(), item_id: itemId, priced_on: today(), price_crc: priceCrc, supplier, created_at: new Date().toISOString() }
  await store.put('item_prices', p)
}

/** Set the count to a number. Records the difference as a count move, so history stays honest. */
export async function setCount(store: Store, itemId: string, current: number, target: number) {
  await store.put('stock_moves', newMove(itemId, Math.round((target - current) * 1000) / 1000, 'count', { notes: `COUNTED ${target}` }))
}

/** Removing an item removes its moves and prices first (the database keeps moves tied to items). */
export async function removeItem(store: Store, itemId: string) {
  await store.ensure('stock_moves')
  await store.ensure('item_prices')
  const moves = store.rows<Move>('stock_moves').filter((m) => m.item_id === itemId).map((m) => m.id)
  const prices = store.rows<Price>('item_prices').filter((p) => p.item_id === itemId).map((p) => p.id)
  if (moves.length) await store.del('stock_moves', moves)
  if (prices.length) await store.del('item_prices', prices)
  await store.del('items', itemId)
}

/** Book a whole bag run: one use move per item, all sharing a run reference. */
export async function bookRun(store: Store, runRef: string, lines: UseLine[], items: Item[], note: string): Promise<{ booked: number; missing: string[] }> {
  const moves: Move[] = []
  const missing: string[] = []
  for (const l of lines) {
    const item = items.find((i) => i.code === l.code)
    if (!item) {
      missing.push(l.code)
      continue
    }
    if (l.book > 0) moves.push(newMove(item.id, -l.book, 'run', { run_ref: runRef, notes: note }))
  }
  if (moves.length) await store.put('stock_moves', moves)
  return { booked: moves.length, missing }
}

export async function undoRun(store: Store, runRef: string) {
  await store.ensure('stock_moves')
  const ids = store.rows<Move>('stock_moves').filter((m) => m.run_ref === runRef).map((m) => m.id)
  if (ids.length) await store.del('stock_moves', ids)
}

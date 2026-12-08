// ROOM MOVES: carts, lots and stock moving between rooms (Terminal DECK PLAN and Daily Rooms plan).
// Joseph, 8 Dec 2026: "in the room plan, allow me to move carts, inventory, items, etc between rooms, and then
// dynamically move the inventory with them across the app".
//
// How a move works, so every other screen follows on its own:
//  - LOTS and CARTS: a lot's place is `block_lots.room` (0011). A cart is not a record of its own: it is the
//    live lots that carry its name (`block_lots.cart`). Moving a cart moves every live lot on it. A lot still
//    incubating that goes into FRUITING also changes stage (status fruiting, to_fruiting_on = the move day),
//    exactly like MISSION CONTROL's MOVE, so the board, TODAY, harvest forecasts and room space all follow.
//  - STOCK: a count is still the sum of its stock moves (cargo.ts). A move between rooms is a PAIR of stock
//    moves with reason 'transfer' and a room each (-qty in the room it left, +qty in the room it went to),
//    sharing one reference MOVE-YYYYMMDD-n. The pair adds to zero, so the total on hand, weekly use, costs and
//    reorder alarms never change; only where the stock sits does. A stock move with no room belongs to the
//    item's HOME room (`items.room`: deliveries, uses, counts and bag runs all land there, as before).
//    "Move all" also makes the new room the home, so later deliveries go there too.
//  - LOG: every move also writes one line per thing to `room_moves` (migration 0023): what, from, to, how much,
//    who, when. TRACE reads it for a lot's room trail; each room shows what came in and went out.
//  - One move = one store.action by the caller = one UNDO step and one HISTORY label.
// Pure helpers first (tested in roomMoves.test.ts), then the writes.

import { ROOMS } from '../data/rooms'
import type { RoomId } from '../data/power'
import { uuid, type Row, type Store } from './store'
import { todayIso, type BlockLot } from './xeno'
import { cleanCart } from './recordsActions'
import type { Item, Move } from './cargo'

export const ROOM_MOVES = 'room_moves'
export const TRANSFER = 'transfer'

export type MoveKind = 'cart' | 'lot' | 'stock'

export interface RoomMove extends Row {
  id: string
  moved_at: string // ISO time of the move
  day: string // YYYY-MM-DD the move counts on
  kind: MoveKind
  /** block_lots.id for a lot or a lot on a cart; items.id for stock. */
  ref_id: string | null
  /** What moved, in words: "C-07", "B1203", "Soy hulls". */
  label: string
  /** The cart the lot rode on, for a cart move. */
  cart: string | null
  from_room: string | null
  to_room: string
  /** Blocks for a lot, the item's unit for stock. */
  qty: number | null
  unit: string | null
  /** Shared by every line of one move (and by the stock pair). */
  batch: string
  who: string | null
  notes: string | null
  created_at?: string
  updated_at?: string
}

/** Rooms blocks can sit in (carts roll between them). The cook room and outside hold no live blocks. */
export const LOT_ROOMS: RoomId[] = ['lab', 'packing', 'incubation', 'fruiting']
/** Every room can hold stock. */
export const STOCK_ROOMS: RoomId[] = ROOMS.map((r) => r.id)
/** Stock with no home room and no room on its moves. */
export const NO_ROOM = 'none'

export const roomName = (id: string | null | undefined): string => (id ? ROOMS.find((r) => r.id === id)?.name ?? id.toUpperCase() : 'NO ROOM')
const round3 = (n: number) => Math.round(n * 1000) / 1000

// ---------- lots and carts ----------

/** Where a lot is now: its room, or the room its stage implies when no room was ever set. */
export function lotRoom(lot: Pick<BlockLot, 'room' | 'status'>): string {
  return lot.room || (lot.status === 'fruiting' ? 'fruiting' : 'incubation')
}

/** A live lot and its surviving blocks (a BoardRow fits). */
export interface LiveLot {
  lot: BlockLot
  blocks: number
}

export interface CartGroup {
  /** Cart name, or null for the lots that are on no cart ("loose"). */
  cart: string | null
  lots: LiveLot[]
  blocks: number
  /** Rooms its lots are in, most blocks first. A cart whose lots sit in two rooms is SPLIT. */
  rooms: string[]
  /** The room with most of its blocks. */
  room: string
}

/** Carts (and loose lots) per room. A cart split across rooms appears in each room with only the lots there. */
export function cartsInRoom(rows: LiveLot[], room: string): CartGroup[] {
  return groupCarts(rows.filter((r) => lotRoom(r.lot) === room)).map((g) => ({ ...g, rooms: cartRooms(rows, g.cart) }))
}

/** Every cart on the farm with all its live lots, wherever they are. Loose lots (no cart) come last as one group. */
export function groupCarts(rows: LiveLot[]): CartGroup[] {
  const by = new Map<string, LiveLot[]>()
  for (const r of rows) {
    const k = r.lot.cart || ''
    by.set(k, [...(by.get(k) ?? []), r])
  }
  const out: CartGroup[] = []
  for (const [k, lots] of by) {
    const per = new Map<string, number>()
    for (const l of lots) per.set(lotRoom(l.lot), (per.get(lotRoom(l.lot)) ?? 0) + l.blocks)
    const rooms = [...per.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([r]) => r)
    out.push({ cart: k || null, lots: [...lots].sort((a, b) => a.lot.lot_code.localeCompare(b.lot.lot_code)), blocks: lots.reduce((n, l) => n + l.blocks, 0), rooms, room: rooms[0] })
  }
  return out.sort((a, b) => (a.cart === null ? 1 : b.cart === null ? -1 : a.cart.localeCompare(b.cart, 'en', { numeric: true })))
}

function cartRooms(rows: LiveLot[], cart: string | null): string[] {
  if (cart === null) return []
  return groupCarts(rows.filter((r) => r.lot.cart === cart))[0]?.rooms ?? []
}

/** Live blocks per room now (by place, not by stage). */
export function blocksByRoom(rows: LiveLot[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const r of rows) m.set(lotRoom(r.lot), (m.get(lotRoom(r.lot)) ?? 0) + r.blocks)
  return m
}

/** Spaces per room (0 = not set). Only incubation and fruiting have a count (PRODUCTION SEQUENCE > ROOM SPACE). */
export interface RoomCaps {
  incubation: number
  fruiting: number
}

/** A plain sentence when these blocks would overfill the room; null when they fit or no count is set. */
export function spaceWarning(rows: LiveLot[], moving: LiveLot[], to: string, caps: RoomCaps): string | null {
  const cap = to === 'incubation' ? caps.incubation : to === 'fruiting' ? caps.fruiting : 0
  if (!(cap > 0)) return null
  const ids = new Set(moving.map((m) => m.lot.id))
  const already = rows.filter((r) => !ids.has(r.lot.id) && lotRoom(r.lot) === to).reduce((n, r) => n + r.blocks, 0)
  const add = moving.filter((m) => lotRoom(m.lot) !== to).reduce((n, m) => n + m.blocks, 0)
  const after = already + add
  if (after <= cap) return null
  return `${roomName(to)} HOLDS ${already} BLOCKS AND HAS ${cap} SPACES. THESE ${add} MAKE ${after}: ${after - cap} TOO MANY.`
}

/** What a lot looks like after it moves to `to` on `day`. Into fruiting, an incubating lot also changes stage. */
export function lotAfterMove(lot: BlockLot, to: string, day: string): BlockLot {
  const next: BlockLot = { ...lot, room: to }
  if (to === 'fruiting' && lot.status === 'incubating') {
    next.status = 'fruiting'
    next.to_fruiting_on = lot.to_fruiting_on ?? day
  }
  return next
}

/** A plain note about a move the stage does not follow (a fruiting lot taken out of the fruiting room). */
export function stageNote(lot: BlockLot, to: string): string | null {
  if (lot.status === 'fruiting' && to !== 'fruiting') return `${lot.lot_code} STAYS AT THE FRUITING STAGE IN ${roomName(to)}. ITS PICK DAYS DO NOT CHANGE.`
  return null
}

// ---------- stock per room ----------

/** Raw sums per room: a move with no room belongs to the item's home room. */
function rawByRoom(item: Pick<Item, 'id' | 'room'>, moves: Move[]): Map<string, number> {
  const home = item.room ?? NO_ROOM
  const m = new Map<string, number>()
  for (const x of moves) {
    if (x.item_id !== item.id) continue
    const r = (x.room as string | null | undefined) || home
    m.set(r, (m.get(r) ?? 0) + Number(x.qty))
  }
  return m
}

export interface RoomQty {
  room: string
  qty: number
}

/**
 * Where an item's stock sits. Uses and counts are booked on the home room, so a home that went below zero while
 * stock sat elsewhere borrows from the other rooms (largest first): the stock that was used must have come from
 * somewhere. The parts always add up to the item's on-hand. Rooms with nothing are left out; home first.
 */
export function itemRooms(item: Pick<Item, 'id' | 'room'>, moves: Move[]): RoomQty[] {
  const raw = rawByRoom(item, moves)
  const home = item.room ?? NO_ROOM
  for (const [r, q] of raw) {
    if (!(q < 0)) continue
    let need = -q
    const donors = [...raw.entries()].filter(([d, v]) => d !== r && v > 0).sort((a, b) => (a[0] === home ? -1 : b[0] === home ? 1 : b[1] - a[1]))
    for (const [d, v] of donors) {
      if (need <= 0) break
      const take = Math.min(v, need)
      raw.set(d, v - take)
      need -= take
    }
    raw.set(r, -need)
  }
  const out: RoomQty[] = []
  for (const [room, q] of raw) {
    const qty = round3(q)
    if (Math.abs(qty) >= 0.0005) out.push({ room, qty })
  }
  const order = (r: string) => (r === home ? -1 : STOCK_ROOMS.indexOf(r as RoomId) < 0 ? 99 : STOCK_ROOMS.indexOf(r as RoomId))
  return out.sort((a, b) => order(a.room) - order(b.room))
}

/** How much of an item sits in one room. */
export const qtyIn = (item: Pick<Item, 'id' | 'room'>, moves: Move[], room: string): number => itemRooms(item, moves).find((x) => x.room === room)?.qty ?? 0

/** Every item with stock in a room, plus items whose home is the room but have none (so they still show). */
export function stockInRoom(items: Item[], moves: Move[], room: string): { item: Item; qty: number; home: boolean; elsewhere: RoomQty[] }[] {
  const out: { item: Item; qty: number; home: boolean; elsewhere: RoomQty[] }[] = []
  for (const item of items) {
    const parts = itemRooms(item, moves)
    const here = parts.find((p) => p.room === room)
    const home = item.room === room
    if (!here && !home) continue
    out.push({ item, qty: here?.qty ?? 0, home, elsewhere: parts.filter((p) => p.room !== room) })
  }
  return out.sort((a, b) => a.item.name.localeCompare(b.item.name))
}

/** "PACK 50 · COOK 30": where an item's stock sits, short. Empty when it all sits in its home room (or nowhere). */
export function splitText(item: Pick<Item, 'id' | 'room'>, moves: Move[], short: (room: string) => string): string {
  const parts = itemRooms(item, moves)
  if (parts.length === 0 || (parts.length === 1 && parts[0].room === (item.room ?? NO_ROOM))) return ''
  return parts.map((p) => `${short(p.room)} ${Math.round(p.qty * 10) / 10}`).join(' · ')
}

export const isTransfer = (m: Pick<Move, 'reason'>) => m.reason === TRANSFER

// ---------- references ----------

/** Next move reference for a day, e.g. MOVE-20261208-1. Unique across the move log and stock moves. */
export function nextMoveRef(log: Pick<RoomMove, 'batch'>[], moves: Pick<Move, 'run_ref'>[], day: string): string {
  const stamp = `MOVE-${day.replace(/-/g, '')}`
  const used = new Set([...log.map((l) => l.batch), ...moves.map((m) => m.run_ref)].filter((r): r is string => !!r && r.startsWith(stamp)))
  let n = 1
  while (used.has(`${stamp}-${n}`)) n++
  return `${stamp}-${n}`
}

// ---------- reading the log ----------

/** Lines that came into or left a room, newest first. */
export function roomLog(log: RoomMove[], room: string, limit = 12): RoomMove[] {
  return log.filter((l) => l.to_room === room || l.from_room === room).sort((a, b) => b.day.localeCompare(a.day) || b.moved_at.localeCompare(a.moved_at)).slice(0, limit)
}

export interface TrailStep {
  room: string
  from: string // day it arrived
  to: string | null // day it left; null = still there
}

/** Where a lot has been, oldest first, from its moves. The first room is where its first move took it from. */
export function lotTrail(lot: Pick<BlockLot, 'id' | 'knock_date' | 'room' | 'status'>, log: RoomMove[]): TrailStep[] {
  const mine = log.filter((l) => l.ref_id === lot.id && (l.kind === 'lot' || l.kind === 'cart')).sort((a, b) => a.day.localeCompare(b.day) || a.moved_at.localeCompare(b.moved_at))
  if (!mine.length) return [{ room: lotRoom(lot), from: lot.knock_date, to: null }]
  const out: TrailStep[] = [{ room: mine[0].from_room || 'incubation', from: lot.knock_date, to: mine[0].day }]
  mine.forEach((m, i) => out.push({ room: m.to_room, from: m.day, to: mine[i + 1]?.day ?? null }))
  return out
}

// ---------- writes ----------

export interface MoveCtx {
  day?: string
  who?: string | null
  notes?: string | null
  /** The move log and stock moves already on file, for the reference number. */
  log: RoomMove[]
  moves: Move[]
}

type LineIn = Pick<RoomMove, 'day' | 'kind' | 'ref_id' | 'label' | 'cart' | 'from_room' | 'to_room' | 'qty' | 'unit' | 'batch' | 'who' | 'notes'>
const logLine = (o: LineIn): RoomMove => {
  const now = new Date().toISOString()
  return { id: uuid(), moved_at: now, created_at: now, updated_at: now, ...o }
}
const cleanWho = (s: string | null | undefined) => (s ?? '').trim().toUpperCase().slice(0, 4) || null
const cleanNotes = (s: string | null | undefined) => (s ?? '').trim().slice(0, 200) || null

function checkRoom(to: string, allowed: string[], what: string) {
  if (!allowed.includes(to)) throw new Error(`${what} CANNOT GO TO ${roomName(to)}.`)
}

/**
 * Move lots (one, several, or a whole cart) to a room. Lots already there are left alone. Returns the lots as
 * they are after the move. `cart` names the cart for the log; with `cartTo` the lots also get that cart name.
 */
export async function moveLots(store: Store, lots: LiveLot[], to: string, ctx: MoveCtx & { cart?: string | null; cartTo?: string | null }): Promise<BlockLot[]> {
  checkRoom(to, LOT_ROOMS, 'BLOCKS')
  const day = ctx.day ?? todayIso()
  const newCart = ctx.cartTo === undefined ? undefined : cleanCart(ctx.cartTo)
  const go = lots.filter((l) => lotRoom(l.lot) !== to || (newCart !== undefined && (l.lot.cart ?? null) !== newCart))
  if (!go.length) throw new Error(`NOTHING TO MOVE: ${lots.length === 1 ? 'THE LOT IS' : 'THEY ARE'} ALREADY IN ${roomName(to)}.`)
  for (const l of go) if (l.lot.status !== 'incubating' && l.lot.status !== 'fruiting') throw new Error(`${l.lot.lot_code} IS ${l.lot.status.toUpperCase()}. ONLY LIVE LOTS MOVE.`)
  const batch = nextMoveRef(ctx.log, ctx.moves, day)
  const next = go.map((l) => {
    const n = lotAfterMove(l.lot, to, day)
    if (newCart !== undefined) n.cart = newCart
    return n
  })
  const kind: MoveKind = ctx.cart !== undefined && ctx.cart !== null ? 'cart' : 'lot'
  const lines = go.map((l) =>
    logLine({ day, kind, ref_id: l.lot.id, label: l.lot.lot_code, cart: kind === 'cart' ? cleanCart(ctx.cart) : l.lot.cart ?? null, from_room: lotRoom(l.lot), to_room: to, qty: l.blocks, unit: 'blocks', batch, who: cleanWho(ctx.who), notes: cleanNotes(ctx.notes) }),
  )
  await store.put('block_lots', next)
  await store.put(ROOM_MOVES, lines)
  return next
}

/** Move a whole cart: every live lot that carries its name, wherever they are. */
export async function moveCart(store: Store, rows: LiveLot[], cart: string, to: string, ctx: MoveCtx): Promise<BlockLot[]> {
  const name = cleanCart(cart)
  const lots = rows.filter((r) => (r.lot.cart ?? null) === name)
  if (!name || !lots.length) throw new Error(`NO LIVE LOTS ARE ON CART ${cart}.`)
  return moveLots(store, lots, to, { ...ctx, cart: name })
}

/**
 * Move part of an item's stock from one room to another: a pair of transfer moves that adds to zero.
 * `qty` must be more than 0 and no more than what sits in `from`.
 */
export async function moveStock(store: Store, item: Item, from: string, to: string, qty: number, ctx: MoveCtx): Promise<string> {
  checkRoom(to, STOCK_ROOMS, item.name.toUpperCase())
  if (from === to) throw new Error(`${item.name.toUpperCase()} IS ALREADY IN ${roomName(to)}.`)
  if (!(qty > 0) || !Number.isFinite(qty)) throw new Error('TYPE HOW MUCH TO MOVE.')
  const have = qtyIn(item, ctx.moves, from)
  if (round3(qty) > round3(have)) throw new Error(`${roomName(from)} HAS ${round3(have)} ${item.unit.toUpperCase()} OF ${item.name.toUpperCase()}. YOU CANNOT MOVE ${round3(qty)}.`)
  const day = ctx.day ?? todayIso()
  const batch = nextMoveRef(ctx.log, ctx.moves, day)
  const q = round3(qty)
  const at = new Date().toISOString()
  const note = `${roomName(from)} TO ${roomName(to)}`
  const pair: Move[] = [
    { id: uuid(), item_id: item.id, moved_at: at, qty: -q, reason: TRANSFER, run_ref: batch, notes: note, room: from === NO_ROOM ? null : from },
    { id: uuid(), item_id: item.id, moved_at: at, qty: q, reason: TRANSFER, run_ref: batch, notes: note, room: to },
  ]
  // A move out of "no room" when the item has no home: the minus leg must land on the no-room pile.
  if (from === NO_ROOM && item.room) throw new Error('THIS ITEM HAS A HOME ROOM. MOVE FROM A ROOM.')
  await store.put('stock_moves', pair)
  await store.put(ROOM_MOVES, logLine({ day, kind: 'stock', ref_id: item.id, label: item.name, cart: null, from_room: from === NO_ROOM ? null : from, to_room: to, qty: q, unit: item.unit, batch, who: cleanWho(ctx.who), notes: cleanNotes(ctx.notes) }))
  return batch
}

/**
 * Move ALL of an item to a room and make that room its home (later deliveries and uses land there).
 * Moves with no room follow the home on their own; moves booked on other rooms are settled with transfer pairs.
 */
export async function moveAllStock(store: Store, item: Item, to: string, ctx: MoveCtx): Promise<string> {
  checkRoom(to, STOCK_ROOMS, item.name.toUpperCase())
  const before = itemRooms(item, ctx.moves)
  if (item.room === to && before.every((p) => p.room === to)) throw new Error(`ALL OF ${item.name.toUpperCase()} IS ALREADY IN ${roomName(to)}.`)
  const day = ctx.day ?? todayIso()
  const batch = nextMoveRef(ctx.log, ctx.moves, day)
  const at = new Date().toISOString()
  // Sum of the moves booked on each named room (not the home pile). After the home changes, these are all that
  // can sit outside the new home, so one pair per room brings each to zero.
  const named = new Map<string, number>()
  for (const m of ctx.moves) {
    const r = m.room as string | null | undefined
    if (m.item_id !== item.id || !r || r === to) continue
    named.set(r, (named.get(r) ?? 0) + Number(m.qty))
  }
  const pairs: Move[] = []
  for (const [r, sum] of named) {
    const q = round3(sum)
    if (Math.abs(q) < 0.0005) continue
    const note = `ALL TO ${roomName(to)}`
    pairs.push({ id: uuid(), item_id: item.id, moved_at: at, qty: -q, reason: TRANSFER, run_ref: batch, notes: note, room: r })
    pairs.push({ id: uuid(), item_id: item.id, moved_at: at, qty: q, reason: TRANSFER, run_ref: batch, notes: note, room: to })
  }
  if (pairs.length) await store.put('stock_moves', pairs)
  if (item.room !== to) await store.put('items', { ...item, room: to as Item['room'] })
  const total = round3(before.reduce((n, p) => n + p.qty, 0))
  const from = before.filter((p) => p.room !== to && p.qty > 0)
  await store.put(
    ROOM_MOVES,
    logLine({ day, kind: 'stock', ref_id: item.id, label: item.name, cart: null, from_room: from.length === 1 ? (from[0].room === NO_ROOM ? null : from[0].room) : item.room ?? null, to_room: to, qty: total, unit: item.unit, batch, who: cleanWho(ctx.who), notes: cleanNotes([`ALL, NOW ITS HOME ROOM`, ctx.notes].filter(Boolean).join('. ')) }),
  )
  return batch
}

/** Delete one stock move. A transfer goes with its other half, so a count can never change by deleting a move. */
export async function deleteStockMove(store: Store, m: Move, moves: Move[]): Promise<number> {
  const ids = isTransfer(m) && m.run_ref ? moves.filter((x) => x.item_id === m.item_id && x.reason === TRANSFER && x.run_ref === m.run_ref).map((x) => x.id) : [m.id]
  await store.del('stock_moves', ids)
  return ids.length
}

/**
 * Log a lot's room change made somewhere else (MOVE TO FRUITING, a pick or pins that move it, a room edit).
 * Call it BEFORE the lot is written: it reads the lot as the store holds it now, so a lot that is already in
 * that room (or an out-of-date copy of it) never gets a second line.
 */
export async function logLotRoom(store: Store, before: BlockLot[], to: string, day: string, notes: string): Promise<void> {
  const held = new Map(store.rows<BlockLot>('block_lots').map((l) => [l.id, l]))
  const seen = new Set<string>()
  const go = before.map((l) => held.get(l.id) ?? l).filter((l) => !seen.has(l.id) && (seen.add(l.id), lotRoom(l) !== to))
  if (!go.length) return
  const log = store.rows<RoomMove>(ROOM_MOVES)
  const batch = nextMoveRef(log, store.rows<Move>('stock_moves'), day)
  await store.put(
    ROOM_MOVES,
    go.map((l) => logLine({ day, kind: 'lot', ref_id: l.id, label: l.lot_code, cart: l.cart ?? null, from_room: lotRoom(l), to_room: to, qty: Number(l.bag_count), unit: 'blocks', batch, who: null, notes })),
  )
}

// ---------- marks on the plan ----------

export interface PlanToken {
  key: string
  /** A cart (cart name) or one loose lot (lot id). */
  kind: 'cart' | 'lot'
  ref: string
  room: string
  x: number
  y: number
  w: number
  h: number
  text: string
  blocks: number
  /** "+3": more carts than fit; tap the room to see them all. */
  more?: number
}

export const TOKEN_W = 48
export const TOKEN_H = 18
const GAP = 4
const MAX_ROWS = 3

/**
 * Where to draw each cart (and each lot on no cart) inside its room on the plan. The marks are symbols, not to
 * scale: the real cart size is not in any file. Rows fill from the bottom of the room up, left to right.
 * Rooms are the plan rects in src/data/rooms.ts.
 */
export function planTokens(rows: LiveLot[]): PlanToken[] {
  const out: PlanToken[] = []
  for (const room of ROOMS) {
    if (!LOT_ROOMS.includes(room.id)) continue
    const groups = groupCarts(rows.filter((r) => lotRoom(r.lot) === room.id))
    const marks: Omit<PlanToken, 'x' | 'y' | 'w' | 'h'>[] = []
    for (const g of groups) {
      if (g.cart) marks.push({ key: `c:${g.cart}:${room.id}`, kind: 'cart', ref: g.cart, room: room.id, text: g.cart, blocks: g.blocks })
      else for (const l of g.lots) marks.push({ key: `l:${l.lot.id}`, kind: 'lot', ref: l.lot.id, room: room.id, text: l.lot.lot_code, blocks: l.blocks })
    }
    if (!marks.length) continue
    const { x, y, w, h } = room.rect
    const per = Math.max(1, Math.floor((w - 12 + GAP) / (TOKEN_W + GAP)))
    // Fruiting has the "upper level" note along its bottom edge; keep the marks above it.
    const bottom = y + h - 6 - (room.id === 'fruiting' ? 14 : 0)
    const fit = per * MAX_ROWS
    const shown = marks.length > fit ? marks.slice(0, fit - 1) : marks
    const at = (i: number) => ({ x: x + 6 + (i % per) * (TOKEN_W + GAP), y: bottom - TOKEN_H - Math.floor(i / per) * (TOKEN_H + GAP), w: TOKEN_W, h: TOKEN_H })
    shown.forEach((m, i) => out.push({ ...m, ...at(i) }))
    if (shown.length < marks.length) {
      const rest = marks.slice(shown.length)
      out.push({ key: `more:${room.id}`, kind: 'cart', ref: '', room: room.id, text: `+${rest.length}`, blocks: rest.reduce((n, m) => n + m.blocks, 0), more: rest.length, ...at(shown.length) })
    }
  }
  return out
}

/** The room under a point on the plan (plan units), or null. Outside (the roofed strip) counts. */
export function roomAt(px: number, py: number): string | null {
  for (const r of ROOMS) {
    const { x, y, w, h } = r.rect
    if (px >= x && px <= x + w && py >= y && py <= y + h) return r.id
  }
  return null
}

// One mover for both faces (Terminal DECK PLAN and Daily Rooms plan): pick a cart, a lot or an item's stock in a
// room, pick where it goes (a button or a drop on the plan), check it, then save it as ONE action (one UNDO).
// The sums and writes live in src/lib/roomMoves.ts; this only holds the choice being made.

import { useMemo, useState } from 'react'
import { useStore, useTable } from './StoreContext'
import { useRecords } from './useRecords'
import { board } from '../lib/mission'
import { todayIso } from '../lib/xeno'
import type { Item, Move } from '../lib/cargo'
import {
  LOT_ROOMS,
  NO_ROOM,
  ROOM_MOVES,
  STOCK_ROOMS,
  groupCarts,
  itemRooms,
  lotRoom,
  moveAllStock,
  moveCart,
  moveLots,
  moveStock,
  roomName,
  spaceWarning,
  stageNote,
  type LiveLot,
  type RoomMove,
} from '../lib/roomMoves'

export type Subject = { kind: 'cart'; cart: string; from: string } | { kind: 'lot'; lotId: string } | { kind: 'stock'; itemId: string; from: string }

export const subjectKey = (s: Subject) => (s.kind === 'cart' ? `cart:${s.cart}:${s.from}` : s.kind === 'lot' ? `lot:${s.lotId}` : `stock:${s.itemId}:${s.from}`)

export interface MoverInfo {
  /** "CART C-07", "LOT B1203", "SOY HULLS" */
  title: string
  /** "2 LOTS, 60 BLOCKS", "50 KG HERE" */
  what: string
  from: string
  /** Rooms it may go to (the room it is in is listed but cannot be picked). */
  rooms: string[]
  stock: { item: Item; here: number; total: number; onlyHere: boolean } | null
  lots: LiveLot[]
}

export function useMoverData() {
  const store = useStore()
  const rec = useRecords()
  const items = useTable<Item>('items')
  const moves = useTable<Move>('stock_moves')
  const log = useTable<RoomMove>(ROOM_MOVES)
  const today = todayIso()
  const live = useMemo<LiveLot[]>(() => board(rec.lots, rec.losses, rec.harvests, today).map((r) => ({ lot: r.lot, blocks: r.blocks })), [rec.lots, rec.losses, rec.harvests, today])
  const caps = { incubation: rec.practice.roomIncBlocks, fruiting: rec.practice.roomFruitBlocks }
  return { store, live, items, moves, log, caps, today }
}
export type MoverData = ReturnType<typeof useMoverData>

/** What a subject is right now, or null when it no longer exists (a lot finished, stock moved away). */
export function describe(d: MoverData, s: Subject): MoverInfo | null {
  if (s.kind === 'cart') {
    const lots = d.live.filter((r) => r.lot.cart === s.cart && lotRoom(r.lot) === s.from)
    if (!lots.length) return null
    const all = groupCarts(d.live.filter((r) => r.lot.cart === s.cart))[0]
    const blocks = lots.reduce((n, l) => n + l.blocks, 0)
    const split = all && all.rooms.length > 1 ? `. THE REST OF THE CART IS IN ${all.rooms.filter((r) => r !== s.from).map(roomName).join(', ')}` : ''
    return { title: `CART ${s.cart}`, what: `${lots.length} ${lots.length === 1 ? 'LOT' : 'LOTS'}, ${blocks} BLOCKS${split}`, from: s.from, rooms: LOT_ROOMS, stock: null, lots }
  }
  if (s.kind === 'lot') {
    const r = d.live.find((x) => x.lot.id === s.lotId)
    if (!r) return null
    return { title: `LOT ${r.lot.lot_code}`, what: `${r.blocks} BLOCKS, ${r.lot.status.toUpperCase()}${r.lot.cart ? `, ON CART ${r.lot.cart}` : ''}`, from: lotRoom(r.lot), rooms: LOT_ROOMS, stock: null, lots: [r] }
  }
  const item = d.items.find((i) => i.id === s.itemId)
  if (!item) return null
  const parts = itemRooms(item, d.moves)
  const here = parts.find((p) => p.room === s.from)?.qty ?? 0
  const total = Math.round(parts.reduce((n, p) => n + p.qty, 0) * 1000) / 1000
  return {
    title: item.name.toUpperCase(),
    what: `${Math.round(here * 10) / 10} ${item.unit.toUpperCase()} HERE${total !== here ? `, ${Math.round(total * 10) / 10} IN ALL` : ''}`,
    from: s.from,
    rooms: STOCK_ROOMS,
    stock: { item, here, total, onlyHere: parts.every((p) => p.room === s.from) },
    lots: [],
  }
}

export function useMover(d: MoverData) {
  const [subject, setSubject] = useState<Subject | null>(null)
  const [to, setTo] = useState<string | null>(null)
  const [qty, setQty] = useState('')
  const [all, setAll] = useState(false)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const info = subject ? describe(d, subject) : null

  const arm = (s: Subject, target: string | null = null) => {
    setSubject(s)
    setError(null)
    setDone(null)
    setNotes('')
    const i = describe(d, s)
    setTo(target && i && target !== i.from && i.rooms.includes(target) ? target : null)
    setQty(i?.stock ? String(Math.round(i.stock.here * 1000) / 1000) : '')
    setAll(!!i?.stock?.onlyHere)
  }
  const cancel = () => {
    setSubject(null)
    setTo(null)
    setError(null)
  }
  /** Pick a room to go to. Returns false when the room cannot take it. */
  const target = (room: string): boolean => {
    if (!info || room === info.from || !info.rooms.includes(room)) return false
    setTo(room)
    setError(null)
    return true
  }

  const qtyNum = (() => {
    const n = Number(qty.replace(',', '.'))
    return qty.trim() && Number.isFinite(n) ? n : null
  })()

  const warnings: string[] = []
  if (info && to) {
    if (info.lots.length) {
      const w = spaceWarning(d.live, info.lots, to, d.caps)
      if (w) warnings.push(w)
      for (const l of info.lots) {
        const n = stageNote(l.lot, to)
        if (n) warnings.push(n)
      }
      if (to === 'fruiting' && info.lots.some((l) => l.lot.status === 'incubating')) warnings.push('INCUBATING LOTS START FRUITING TODAY, SO THEIR MOVE IS MARKED DONE.')
    }
    if (info.stock && !all && qtyNum !== null && qtyNum > info.stock.here) warnings.push(`ONLY ${Math.round(info.stock.here * 1000) / 1000} ${info.stock.item.unit.toUpperCase()} ARE IN ${roomName(info.from)}.`)
  }

  const label = info && to ? `MOVE ${info.title} TO ${roomName(to)}` : ''

  const run = async (who: string | null): Promise<string | null> => {
    if (!subject || !info || !to) return null
    setBusy(true)
    setError(null)
    try {
      const ctx = { day: d.today, who, notes, log: d.log, moves: d.moves }
      let msg = ''
      await d.store.action(label, async () => {
        if (subject.kind === 'cart') {
          const n = await moveCart(d.store, info.lots, subject.cart, to, ctx)
          msg = `CART ${subject.cart} MOVED TO ${roomName(to)} (${n.length} ${n.length === 1 ? 'LOT' : 'LOTS'}).`
        } else if (subject.kind === 'lot') {
          await moveLots(d.store, info.lots, to, ctx)
          msg = `${info.title} MOVED TO ${roomName(to)}.`
        } else if (info.stock) {
          const it = info.stock.item
          if (all) {
            await moveAllStock(d.store, it, to, ctx)
            msg = `ALL ${it.name.toUpperCase()} MOVED TO ${roomName(to)}. IT IS KEPT THERE NOW.`
          } else {
            if (qtyNum === null) throw new Error('TYPE HOW MUCH TO MOVE.')
            await moveStock(d.store, it, info.from === NO_ROOM ? NO_ROOM : info.from, to, qtyNum, ctx)
            msg = `${Math.round(qtyNum * 1000) / 1000} ${it.unit.toUpperCase()} ${it.name.toUpperCase()} MOVED TO ${roomName(to)}.`
          }
        }
      })
      setDone(msg)
      setSubject(null)
      setTo(null)
      return msg
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return null
    } finally {
      setBusy(false)
    }
  }

  return { subject, info, to, qty, setQty, all, setAll, notes, setNotes, busy, error, done, setDone, warnings, label, arm, cancel, target, run }
}
export type Mover = ReturnType<typeof useMover>

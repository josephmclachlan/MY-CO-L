// The LEAN flow board (Daily FLOW): how many blocks start each week against the plan and the orders, how
// long each step from knock to sale takes, where the picked kilos go, and where blocks and time are lost.
// Pure functions over plain rows; flow.test.ts checks each figure against a farm worked out by hand.
//
// Lead times are measured on what FINISHED a step inside the window (a lot that moved, a first pick, a
// sale), the usual LEAN way, so a slow lot still waiting does not hide: it shows on the board as WAITING.

import { addDays, daysBetween, type BlockLot } from './xeno'
import { weekOf, type Harvest } from './ledger'
import type { Sale } from './trade'
import type { WasteEntry, WasteRoute } from './money'
import type { LotLoss } from './hazard'
import type { BlocksForOrders } from './orders'
import { cohort, drawFifo, freshBook, lastWeeks } from './overview'
import { expectFor, type BoardRow } from './mission'

const n = (v: unknown) => (typeof v === 'number' ? v : Number(v)) || 0

/** The middle value (the mean of the two middle values for an even count). Null for an empty list. */
export function median(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// ---------- starts (throughput against plan and pull) ----------

export interface WeekStarts {
  /** Monday of the week. */
  week: string
  blocks: number
  /** Lots knocked that week. A lot split off another is not a new lot. */
  lots: number
}

/**
 * Blocks knocked each week, the last `count` weeks ending with the week `today` is in (that last week is so far).
 * A split moves blocks from the parent to the child, so counting every lot's blocks still gives the blocks knocked.
 * Lots later lost still count: they were started.
 */
export function startsByWeek(lots: BlockLot[], today: string, count = 12): WeekStarts[] {
  const weeks = lastWeeks(today, count)
  const at = new Map(weeks.map((w) => [w, { week: w, blocks: 0, lots: 0 }]))
  for (const l of lots) {
    if (l.knock_date > today) continue
    const w = at.get(weekOf(l.knock_date))
    if (!w) continue
    w.blocks += n(l.bag_count)
    if (!l.parent_lot_id) w.lots += 1
  }
  return weeks.map((w) => at.get(w)!)
}

/** Blocks knocked this week so far, and on the same days of last week (a fair comparison on any day). */
export function startsToDate(lots: BlockLot[], today: string): { now: number; before: number; days: number } {
  const mon = weekOf(today)
  const days = daysBetween(mon, today) + 1
  const lastMon = addDays(mon, -7)
  const lastEnd = addDays(lastMon, days - 1)
  let now = 0
  let before = 0
  for (const l of lots) {
    if (l.knock_date >= mon && l.knock_date <= today) now += n(l.bag_count)
    else if (l.knock_date >= lastMon && l.knock_date <= lastEnd) before += n(l.bag_count)
  }
  return { now, before, days }
}

/** Blocks a week the crop plan starts: the sum of a week's split. */
export const planBlocks = (split: { bags: number }[]): number => split.reduce((t, s) => t + Math.max(0, n(s.bags)), 0)

/**
 * Pull: blocks a week the fresh standing orders need (losses at the contamination target and the spare buffer
 * included, src/lib/orders.ts blocksNeeded). Species with no kilos-a-block figure cannot be counted and are named.
 */
export function ordersNeed(rows: BlocksForOrders[]): { blocks: number; kg: number; unknown: string[] } {
  let blocks = 0
  let kg = 0
  const unknown: string[] = []
  for (const r of rows) {
    kg += r.kg
    if (r.need) blocks += r.need.total
    else unknown.push(r.species)
  }
  return { blocks, kg, unknown }
}

// ---------- lead times ----------

export interface LeadTimes {
  /** Knock to the fruiting room: lots moved in the window. Catawba's move window, the median over the same lots. */
  incN: number
  incDays: number | null
  expMoveOpen: number | null
  expMoveLate: number | null
  /** Fruiting room to the first pick: lots first picked in the window that have a move day logged. */
  fruitN: number
  fruitDays: number | null
  /** Knock to the first pick: lots first picked in the window, and Catawba's days for the same lots. */
  firstN: number
  firstDays: number | null
  expFirst: number | null
}

/** Median days of each growing step, over steps finished in the last `days` days. `species` narrows it to one. */
export function leadTimes(lots: BlockLot[], harvests: Harvest[], today: string, days = 91, species: string | null = null): LeadTimes {
  const from = addDays(today, -(days - 1))
  const first = new Map<string, string>()
  for (const h of harvests) {
    if (h.harvested_on > today) continue
    const f = first.get(h.block_lot_id)
    if (!f || h.harvested_on < f) first.set(h.block_lot_id, h.harvested_on)
  }
  const inc: number[] = []
  const open: number[] = []
  const late: number[] = []
  const fruit: number[] = []
  const firstD: number[] = []
  const expF: number[] = []
  for (const l of lots) {
    if (species && l.species_key !== species) continue
    const ex = expectFor(l.species_key)
    const moved = l.to_fruiting_on ?? null
    if (moved && moved >= from && moved <= today && moved >= l.knock_date) {
      inc.push(daysBetween(l.knock_date, moved))
      if (!ex.moveGuess) {
        open.push(ex.moveOpen)
        late.push(ex.moveLate)
      }
    }
    const fp = first.get(l.id)
    if (!fp || fp < from || fp < l.knock_date) continue
    firstD.push(daysBetween(l.knock_date, fp))
    if (ex.firstDays !== null) expF.push(ex.firstDays)
    if (moved && moved <= fp) fruit.push(daysBetween(moved, fp))
  }
  return {
    incN: inc.length,
    incDays: median(inc),
    expMoveOpen: median(open),
    expMoveLate: median(late),
    fruitN: fruit.length,
    fruitDays: median(fruit),
    firstN: firstD.length,
    firstDays: median(firstD),
    expFirst: median(expF),
  }
}

// ---------- where the picked kilos go ----------

export interface Fate {
  /** Kilos picked in the window. The parts below add up to it. */
  picked: number
  sold: number
  byRoute: Record<WasteRoute, number>
  /** Past the shelf life with no sale or waste entry: went off without a record. */
  wentOff: number
  /** Still inside the shelf life today. */
  onHand: number
  /** Fresh kilos sold in the window that come from a logged pick, and the days they waited (kilo-weighted). */
  soldKg: number
  waitDays: number | null
}

/**
 * Where the kilos picked in the last `days` days went, first in first out exactly as the cold store counts them
 * (overview.ts drawFifo), and how long fresh kilos sold in the window waited after picking.
 */
export function freshFate(harvests: Harvest[], lots: BlockLot[], sales: Sale[], waste: WasteEntry[], today: string, shelfDays = 7, days = 30, species: string | null = null): Fate {
  const from = addDays(today, -(days - 1))
  const f: Fate = { picked: 0, sold: 0, byRoute: { unsold: 0, dried: 0, donated: 0, compost: 0, sample: 0 }, wentOff: 0, onHand: 0, soldKg: 0, waitDays: null }
  let kgDays = 0
  for (const [sp, b] of freshBook(harvests, lots, sales, waste, today)) {
    if (species && sp !== species) continue
    for (const p of b.picks) if (p.day >= from) f.picked += p.kg
    drawFifo(b.picks, b.outs, shelfDays, (_p, o, kg, pickDay) => {
      if (pickDay >= from) {
        if (o.fresh) f.sold += kg
        else f.byRoute[o.route && o.route in f.byRoute ? o.route : 'unsold'] += kg
      }
      if (o.fresh && o.day >= from) {
        f.soldKg += kg
        kgDays += kg * daysBetween(pickDay, o.day)
      }
    })
    for (const p of b.picks) {
      if (p.day < from || p.kg <= 1e-9) continue
      if (daysBetween(p.day, today) >= shelfDays) f.wentOff += p.kg
      else f.onHand += p.kg
    }
  }
  f.waitDays = f.soldKg > 1e-9 ? kgDays / f.soldKg : null
  return f
}

/** Fresh kilos sold from `from` to `to`, both days included (written-off sales count: the kilos left the store). */
export function freshSold(sales: Sale[], from: string, to: string): number {
  let kg = 0
  for (const x of sales) if (x.form === 'fresh' && x.sold_on >= from && x.sold_on <= to) kg += n(x.kg)
  return kg
}

// ---------- waste ----------

export interface BlockLosses {
  started: number
  lost: number
  pct: number | null
  /** The cause with the most blocks lost (hazard id; null = losses logged without naming the cause). */
  top: { key: string | null; bags: number } | null
}

/** Blocks knocked in the last `days` days and how many were lost (cohort rule: a LOST lot loses all its blocks). */
export function blockLosses(lots: BlockLot[], losses: LotLoss[], today: string, days = 91): BlockLosses {
  const lostByLot = new Map<string, number>()
  for (const l of losses) lostByLot.set(l.block_lot_id, (lostByLot.get(l.block_lot_id) ?? 0) + n(l.bag_count))
  const c = cohort(lots, lostByLot, today, days)
  const from = addDays(today, -(days - 1))
  const inWindow = new Set(lots.filter((l) => l.knock_date >= from && l.knock_date <= today).map((l) => l.id))
  const by = new Map<string | null, number>()
  for (const l of losses) if (inWindow.has(l.block_lot_id)) by.set(l.hazard_key ?? null, (by.get(l.hazard_key ?? null) ?? 0) + n(l.bag_count))
  let top: BlockLosses['top'] = null
  for (const [key, bags] of by) if (!top || bags > top.bags || (bags === top.bags && (key ?? '~') < (top.key ?? '~'))) top = { key, bags }
  return { started: c.started, lost: c.lost, pct: c.started ? (c.lost / c.started) * 100 : null, top }
}

export interface Waiting {
  /** Lots past the end of their move window, still in incubation: lots, blocks, days late added up, the worst. */
  move: { lots: number; blocks: number; lotDays: number; worst: number }
  /** Lots in fruiting past their expected first pick with nothing picked yet. */
  pick: { lots: number; blocks: number; lotDays: number; worst: number }
}

/** Work waiting on the board today, from the same rows as the Lots board (src/lib/mission.ts). */
export function waiting(rows: BoardRow[], today: string): Waiting {
  const w: Waiting = { move: { lots: 0, blocks: 0, lotDays: 0, worst: 0 }, pick: { lots: 0, blocks: 0, lotDays: 0, worst: 0 } }
  for (const r of rows) {
    if (r.move === 'LATE') {
      const late = Math.max(0, r.days - r.ex.moveLate)
      w.move.lots += 1
      w.move.blocks += r.blocks
      w.move.lotDays += late
      w.move.worst = Math.max(w.move.worst, late)
    }
    if (r.harvestFlag === 'LATE' && r.harvestOn) {
      const late = Math.max(0, daysBetween(r.harvestOn, today))
      w.pick.lots += 1
      w.pick.blocks += r.blocks
      w.pick.lotDays += late
      w.pick.worst = Math.max(w.pick.worst, late)
    }
  }
  return w
}

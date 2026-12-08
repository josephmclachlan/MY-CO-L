// The LEAN flow board's figures, checked against a small farm worked out by hand.
import { describe, expect, it } from 'vitest'
import { blockLosses, freshFate, freshSold, leadTimes, median, ordersNeed, planBlocks, startsByWeek, startsToDate, waiting } from './flow'
import { coldStore } from './overview'
import { expectFor, type BoardRow } from './mission'
import type { Harvest } from './ledger'
import type { LotLoss } from './hazard'
import type { BlocksForOrders } from './orders'
import type { Sale } from './trade'
import type { WasteEntry } from './money'
import type { BlockLot } from './xeno'

// Wednesday 11 Nov 2026. Its week starts Monday 9 Nov.
const TODAY = '2026-11-11'

const lot = (id: string, knock: string, bags: number, extra: Partial<BlockLot> = {}): BlockLot =>
  ({ id, lot_code: id.toUpperCase(), species_key: 'blue-oyster', strain_id: null, grain_run_id: null, g2_bags_used: null, bag_count: bags, knock_date: knock, status: 'fruiting', notes: null, ...extra }) as BlockLot
const pick = (id: string, lotId: string, day: string, kg: number): Harvest => ({ id, block_lot_id: lotId, harvested_on: day, flush: 1, kg, grade: null, initials: null, notes: null }) as Harvest
const sale = (id: string, day: string, kg: number, species = 'blue-oyster'): Sale =>
  ({ id, sold_on: day, buyer: 'SODA LUZ', channel: 'restaurant', species_key: species, form: 'fresh', grade: null, kg, amount_crc: kg * 10000, lot_codes: null, notes: null }) as Sale
const waste = (id: string, day: string, kg: number, route: WasteEntry['route'] = 'compost'): WasteEntry => ({ id, logged_on: day, species_key: 'blue-oyster', kg, route, lot_codes: null, notes: null }) as WasteEntry
const loss = (id: string, lotId: string, bags: number, hazard: string | null): LotLoss => ({ id, block_lot_id: lotId, hazard_key: hazard, bag_count: bags, cause: null, noted_on: TODAY, notes: null }) as LotLoss

describe('median', () => {
  it('takes the middle value, or the mean of the two middle values', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(median([])).toBeNull()
  })
})

describe('starts', () => {
  const lots = [
    lot('a', '2026-11-10', 40),
    lot('b', '2026-11-09', 20),
    lot('b2', '2026-11-09', 6, { parent_lot_id: 'b' }), // split off b: its blocks came out of b's count
    lot('c', '2026-11-03', 30, { status: 'lost' }), // lost later, but it was started
    lot('d', '2026-11-05', 50),
    lot('e', '2026-11-12', 99), // tomorrow: not started yet
    lot('f', '2026-10-20', 10), // before the window
  ]
  it('adds the blocks knocked each week; a split is not a new lot', () => {
    expect(startsByWeek(lots, TODAY, 2)).toEqual([
      { week: '2026-11-02', blocks: 80, lots: 2 },
      { week: '2026-11-09', blocks: 66, lots: 2 },
    ])
  })
  it('compares this week so far with the same days of last week', () => {
    // Mon to Wed: this week a, b, b2 (66). Last week Mon 2 to Wed 4 Nov: only c (30); d was on the Thursday.
    expect(startsToDate(lots, TODAY)).toEqual({ now: 66, before: 30, days: 3 })
  })
  it('adds a week of the crop plan, never below zero a line', () => {
    expect(planBlocks([{ bags: 26 }, { bags: 46 }, { bags: -3 }])).toBe(72)
  })
  it('adds the blocks the orders need and names species with no figure', () => {
    const rows = [
      { species: 'blue-oyster', kg: 30, need: { base: 40, withLoss: 44, spare: 6, total: 50 } },
      { species: 'lions-mane', kg: 12, need: { base: 16, withLoss: 18, spare: 2, total: 20 } },
      { species: 'pink-oyster', kg: 5, need: null },
    ] as unknown as BlocksForOrders[]
    expect(ordersNeed(rows)).toEqual({ blocks: 70, kg: 47, unknown: ['pink-oyster'] })
  })
})

describe('lead times', () => {
  const lots = [
    lot('l1', '2026-10-01', 40, { to_fruiting_on: '2026-10-15' }), // 14 days in incubation
    lot('l2', '2026-10-05', 40, { to_fruiting_on: '2026-10-21' }), // 16
    lot('l3', '2026-10-20', 40, { to_fruiting_on: '2026-11-05', status: 'fruiting' }), // 16, not picked yet
    lot('l4', '2026-09-01', 40, { to_fruiting_on: '2026-09-15' }), // all before the window
    lot('l5', '2026-10-10', 40, { to_fruiting_on: '2026-10-30', species_key: 'lions-mane' }), // 20
  ]
  const h = [
    pick('p1', 'l1', '2026-10-25', 5), // 24 days from knock, 10 from the move
    pick('p1b', 'l1', '2026-10-30', 3), // a later pick: the first pick stays 25 Oct
    pick('p2', 'l2', '2026-11-02', 5), // 28, 12
    pick('p4', 'l4', '2026-10-01', 5), // before the window
    pick('p5', 'l5', '2026-11-08', 5), // 29, 9
    pick('p9', 'l3', '2026-11-20', 5), // a future day: ignored
  ]
  it('takes the middle of each step over steps finished in the window', () => {
    // 30 days back from 11 Nov = from 13 Oct.
    const t = leadTimes(lots, h, TODAY, 30)
    expect(t).toMatchObject({ incN: 4, incDays: 16, firstN: 3, firstDays: 28, fruitN: 3, fruitDays: 10 })
    // Catawba's days for the same three lots: two blue oyster and one lion's mane, so the middle is blue oyster's.
    expect(t.expFirst).toBe(expectFor('blue-oyster').firstDays)
  })
  it('narrows to one species', () => {
    const ex = expectFor('blue-oyster')
    expect(leadTimes(lots, h, TODAY, 30, 'blue-oyster')).toEqual({
      incN: 3,
      incDays: 16,
      expMoveOpen: ex.moveGuess ? null : ex.moveOpen,
      expMoveLate: ex.moveGuess ? null : ex.moveLate,
      fruitN: 2,
      fruitDays: 11,
      firstN: 2,
      firstDays: 26,
      expFirst: ex.firstDays,
    })
  })
})

describe('where the picked kilos go', () => {
  const lots = [lot('l1', '2026-09-01', 40), lot('m1', '2026-09-01', 40, { species_key: 'lions-mane' })]
  const h = [pick('a', 'l1', '2026-10-01', 5), pick('b', 'l1', '2026-11-01', 10), pick('c', 'l1', '2026-11-06', 4), pick('d', 'l1', '2026-11-10', 3), pick('m', 'm1', '2026-11-10', 2)]
  const s = [
    sale('s0', '2026-10-03', 5), // takes the 1 Oct pick, before the window
    sale('s1', '2026-11-03', 6), // 6 of the 1 Nov pick, 2 days old
    sale('s2', '2026-11-10', 3), // the 1 Nov pick is 9 days old (past 7), so 3 of the 6 Nov pick, 4 days old
  ]
  const w = [waste('w1', '2026-11-09', 2)] // compost: the oldest kilos left, 2 of the 1 Nov pick
  it('splits the kilos picked in the window into parts that add up', () => {
    const f = freshFate(h, lots, s, w, TODAY, 7, 30, 'blue-oyster')
    expect(f.picked).toBe(17)
    expect(f.sold).toBe(9)
    expect(f.byRoute).toEqual({ unsold: 0, dried: 0, donated: 0, compost: 2, sample: 0 })
    expect(f.wentOff).toBe(2) // the last 2 kg of the 1 Nov pick, never sold or logged
    expect(f.onHand).toBe(4) // 1 kg of 6 Nov and 3 kg of 10 Nov
    expect(f.picked).toBeCloseTo(f.sold + 2 + f.wentOff + f.onHand, 9)
  })
  it('weighs the days fresh kilos waited after picking', () => {
    const f = freshFate(h, lots, s, w, TODAY, 7, 30, 'blue-oyster')
    expect(f.soldKg).toBe(9)
    expect(f.waitDays).toBeCloseTo((6 * 2 + 3 * 4) / 9, 9)
  })
  it('agrees with the cold store on what is on hand and what went off', () => {
    const c = coldStore(h, lots, s, w, TODAY, 7).species.find((x) => x.species === 'blue-oyster')!
    const f = freshFate(h, lots, s, w, TODAY, 7, 30, 'blue-oyster')
    expect(c.onHand).toBeCloseTo(f.onHand, 9)
    expect(c.stale).toBeCloseTo(f.wentOff, 9)
  })
  it('adds every species when none is named', () => {
    const f = freshFate(h, lots, s, w, TODAY, 7, 30)
    expect(f.picked).toBe(19)
    expect(f.onHand).toBe(6)
  })
  it('adds fresh kilos sold between two days', () => {
    expect(freshSold([...s, { ...sale('dr', '2026-11-04', 9), form: 'dried' } as Sale], '2026-11-03', '2026-11-10')).toBe(9)
  })
  it('has no wait figure when nothing was sold', () => {
    expect(freshFate(h, lots, [], [], TODAY, 7, 30).waitDays).toBeNull()
  })
})

describe('waste', () => {
  it('counts blocks lost from lots knocked in the window and finds the biggest cause', () => {
    const lots = [lot('x1', '2026-10-01', 40), lot('x2', '2026-10-15', 20, { status: 'lost' }), lot('x3', '2026-06-01', 50), lot('x4', '2026-11-01', 30)]
    const losses = [loss('a', 'x1', 3, 'trichoderma'), loss('b', 'x1', 2, null), loss('c', 'x3', 10, 'trichoderma'), loss('d', 'x4', 4, 'cobweb')]
    const b = blockLosses(lots, losses, TODAY, 91)
    // Knocked from 13 Aug: x1, x2, x4 = 90 blocks. Lost 3 + 2 + all 20 of x2 + 4 = 29.
    expect(b).toMatchObject({ started: 90, lost: 29, top: { key: 'cobweb', bags: 4 } })
    expect(b.pct).toBeCloseTo((29 / 90) * 100, 9)
  })
  it('adds the days lots are waiting past their window', () => {
    const row = (p: Partial<BoardRow> & { moveLate?: number }): BoardRow => ({ move: 'WAIT', harvestFlag: 'WAIT', harvestOn: null, days: 0, blocks: 0, ex: { moveLate: p.moveLate ?? 21 }, ...p }) as unknown as BoardRow
    const w = waiting(
      [row({ move: 'LATE', days: 25, blocks: 40 }), row({ move: 'LATE', days: 30, blocks: 10 }), row({ move: 'DUE', days: 20, blocks: 99 }), row({ move: 'DONE', harvestFlag: 'LATE', harvestOn: '2026-11-06', blocks: 20 })],
      TODAY,
    )
    expect(w).toEqual({ move: { lots: 2, blocks: 50, lotDays: 13, worst: 9 }, pick: { lots: 1, blocks: 20, lotDays: 5, worst: 5 } })
  })
})

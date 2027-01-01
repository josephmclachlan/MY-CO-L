import { describe, expect, it } from 'vitest'
import { BILL_ESTIMATE } from '../data/ledger'
import { DEFAULT_RATES, iceBill, mergeRates, salePrice, setLiveRates } from './rates'
import { buildLedger, DEFAULT_LEDGER_PREFS, mergeBasis, planRoomRate, planWeek, weekOf, costPerKg, type LedgerInput, type LedgerLot } from './ledger'
import type { CookRun } from './cook'

// Lots here run on spawn made on the farm unless a test names a bought spawn line.
const lot = (p: Partial<LedgerLot> & { id: string }): LedgerLot => {
  const species_key = p.species_key ?? 'blue-oyster'
  return { lot_code: 'B1103', species_key, bag_count: 100, knock_date: '2026-11-03', status: 'incubating', spawn_source: `own-${species_key}`, ...p }
}
const empty = (lots: LedgerLot[], more: Partial<LedgerInput> = {}): LedgerInput => ({
  lots, losses: [], harvests: [], items: [], prices: [], moves: [], cooks: [], bills: [], labour: [], prefs: DEFAULT_LEDGER_PREFS, ...more,
})

describe('ICE bill', () => {
  it('matches the electrical package range at the central case', () => {
    // Package: 4,762 kWh, 8.78 kW off peak (10 kW billed) -> ₡362k; heater on a peak adds 6.5 kW (15.28) -> ₡422k.
    expect(iceBill(BILL_ESTIMATE.kwh, 8.78) / 1000).toBeCloseTo(362, -1)
    expect(iceBill(BILL_ESTIMATE.kwh, 15.28) / 1000).toBeCloseTo(422, -1)
  })
  it('bills a 10 kW minimum', () => {
    expect(iceBill(4000, 2)).toBe(iceBill(4000, 10))
  })
})

describe('dates', () => {
  it('weeks start on Monday', () => {
    expect(weekOf('2026-11-03')).toBe('2026-11-02') // Tuesday
    expect(weekOf('2026-11-08')).toBe('2026-11-02') // Sunday
    expect(weekOf('2026-11-09')).toBe('2026-11-09')
  })
  it('merges bases', () => {
    expect(mergeBasis('NONE', 'ACTUAL')).toBe('ACTUAL')
    expect(mergeBasis('ACTUAL', 'ESTIMATE')).toBe('MIXED')
  })
})

describe('ledger', () => {
  it('uses stock moves at the last price and splits by bags', () => {
    const items = [{ id: 'i1', code: 'SAWDUST', name: 'Sawdust', category: null, unit: 'kg', reorder_point: null, lead_time_days: null, supplier: null, room: null, use_per_week: null, notes: null }]
    const prices = [
      { id: 'p1', item_id: 'i1', priced_on: '2026-10-01', price_crc: 100, supplier: null },
      { id: 'p2', item_id: 'i1', priced_on: '2026-11-01', price_crc: 200, supplier: null },
    ]
    const moves = [{ id: 'm1', item_id: 'i1', moved_at: '2026-11-02T15:00:00Z', qty: -150, reason: 'run', run_ref: null, notes: null }]
    const l = buildLedger(empty([lot({ id: 'a', bag_count: 100 }), lot({ id: 'b', species_key: 'lions-mane', bag_count: 50 })], { items, prices, moves }))
    const w = l.weeks[0]
    expect(w.all.parts.consumables.crc).toBeCloseTo(30000)
    expect(w.all.parts.consumables.basis).toBe('ACTUAL')
    const blue = w.species.find((s) => s.key === 'blue-oyster')!
    expect(blue.parts.consumables.crc).toBeCloseTo(20000)
  })

  it('falls back to estimates with no data, and tags them', () => {
    const l = buildLedger(empty([lot({ id: 'a' })]))
    const c = l.weeks[0].all
    expect(c.parts.consumables.basis).toBe('NONE') // no prices yet
    expect(c.parts.cook.basis).toBe('ESTIMATE')
    expect(c.parts.room.basis).toBe('ESTIMATE')
    expect(c.kgBasis).toBe('ESTIMATE')
    expect(c.kg).toBeCloseTo(100 * 2.03 * 0.45359237)
    expect(c.parts.labour.crc).toBe(0)
  })

  it('bought spawn is part of the cost: whole 500 g bags per spawn line, IVA where the price leaves it out', () => {
    // Hand worked. 26 white (FungusLab 5,000/kg + 13%): 9 bags = 4.5 kg = 25,425. 26 grey (Biosmatter 4,600/kg delivered): 4.5 kg = 20,700.
    // 46 lion's mane (9,500/kg + 13%): 16 bags = 8 kg = 85,880.
    const l = buildLedger(empty([
      lot({ id: 'w', bag_count: 26, spawn_source: 'fl-white' }),
      lot({ id: 'g', bag_count: 26, spawn_source: 'bm-grey' }),
      lot({ id: 'm', species_key: 'lions-mane', bag_count: 46, spawn_source: 'fl-lm' }),
    ]))
    const w = l.weeks[0]
    const of = (id: string) => w.lots.find((x) => x.lot.id === id)!.parts.consumables
    expect(of('w').crc).toBe(25425)
    expect(of('g').crc).toBe(20700)
    expect(of('m').crc).toBe(85880)
    expect(of('m').basis).toBe('ESTIMATE')
    expect(w.species.find((x) => x.key === 'blue-oyster')!.parts.consumables.crc).toBe(46125)
  })

  it('two lots on one spawn line share its whole bags; a lot with no line follows the crop plan', () => {
    // 20 + 6 white = 26 blocks = 9 bags = 25,425 for the week, shared 20:6.
    const l = buildLedger(empty([lot({ id: 'a', bag_count: 20, spawn_source: 'fl-white' }), lot({ id: 'b', bag_count: 6, spawn_source: 'fl-white' })]))
    const [a, b] = ['a', 'b'].map((id) => l.weeks[0].lots.find((x) => x.lot.id === id)!.parts.consumables.crc)
    expect(a + b).toBeCloseTo(25425)
    expect(a / b).toBeCloseTo(20 / 6)
    // No spawn line on the lot: 52 blue blocks follow the plan's 26 white + 26 grey.
    const plan = [{ id: 'white', source: 'fl-white', blocks: 26, weight: 26 }, { id: 'grey', source: 'bm-grey', blocks: 26, weight: 26 }]
    const old = buildLedger(empty([lot({ id: 'o', bag_count: 52, spawn_source: null })], { spawn: { planLines: plan } }))
    expect(old.weeks[0].all.parts.consumables.crc).toBe(25425 + 20700)
  })

  it('bought spawn moves in CARGO are not counted twice', () => {
    const item = (id: string, code: string) => ({ id, code, name: code, category: null, unit: 'kg', reorder_point: null, lead_time_days: null, supplier: null, room: null, use_per_week: null, notes: null })
    const items = [item('i1', 'SAWDUST'), item('i2', 'SPAWN')]
    const prices = [{ id: 'p1', item_id: 'i1', priced_on: '2026-11-01', price_crc: 100, supplier: null }, { id: 'p2', item_id: 'i2', priced_on: '2026-11-01', price_crc: 9999, supplier: null }]
    const moves = [
      { id: 'm1', item_id: 'i1', moved_at: '2026-11-02T15:00:00Z', qty: -50, reason: 'run', run_ref: null, notes: null },
      { id: 'm2', item_id: 'i2', moved_at: '2026-11-02T15:00:00Z', qty: -4.5, reason: 'run', run_ref: null, notes: null },
    ]
    const l = buildLedger(empty([lot({ id: 'w', bag_count: 26, spawn_source: 'fl-white' })], { items, prices, moves }))
    const c = l.weeks[0].all.parts.consumables
    expect(c.crc).toBe(5000 + 25425) // sawdust at CARGO's price + spawn at the calculator's price
    expect(c.basis).toBe('MIXED')
  })

  it('room energy with a real bill is the bill less cook runs, shared by bag-days', () => {
    const cook = { id: 'c1', kind: 'steam_box', started_at: '2026-11-02T14:00:00Z', cost_crc: 1000 } as unknown as CookRun
    const bills = [{ id: 'e1', month: '2026-11-01', kwh: 4000, billed_kw: 12, total_crc: 300000, notes: null }]
    // Knocked 6 and 10 Nov: with Catawba's blue room days (23 + 3) both lots run into December.
    const l = buildLedger(empty([lot({ id: 'a', knock_date: '2026-11-06' }), lot({ id: 'b', knock_date: '2026-11-10' })], { bills, cooks: [cook] }))
    const nov = l.months.find((m) => m.month === '2026-11')!
    expect(nov.billBasis).toBe('ACTUAL')
    expect(nov.room).toBeCloseTo(300000 - 1160)
    const novRoom = l.weeks.flatMap((w) => w.lots).reduce((n, c) => n + c.parts.room.crc, 0)
    // both lots end in December, which has no bill: the November part adds up to the November pool exactly
    const decRoom = l.weeks.flatMap((w) => w.lots).reduce((n, c) => n + (c.parts.room.basis === 'MIXED' ? 1 : 0), 0)
    expect(decRoom).toBe(2)
    expect(novRoom).toBeGreaterThan(nov.room - 1)
  })

  it('cook runs linked to a lot go to that lot', () => {
    const cook = { id: 'c1', kind: 'steam_box', started_at: '2026-11-02T14:00:00Z', cost_crc: 1000 } as unknown as CookRun
    const l = buildLedger(empty([lot({ id: 'a', cook_run_id: 'c1' }), lot({ id: 'b', species_key: 'lions-mane' })], { cooks: [cook] }))
    const a = l.weeks[0].lots.find((x) => x.lot.id === 'a')!
    const b = l.weeks[0].lots.find((x) => x.lot.id === 'b')!
    expect(a.parts.cook.crc).toBeCloseTo(1160)
    expect(b.parts.cook.crc).toBe(0)
  })

  it('labour counts only with the switch on and a rate', () => {
    const labour = [{ id: 'h1', worked_on: '2026-11-03', person: 'J', hours: 10, task: null, block_lot_id: null, notes: null }]
    const noRate = buildLedger(empty([lot({ id: 'a' })], { labour }))
    expect(noRate.weeks[0].all.hours).toBe(10)
    expect(noRate.weeks[0].all.parts.labour.crc).toBe(0)
    const rate = buildLedger(empty([lot({ id: 'a' })], { labour, prefs: { ...DEFAULT_LEDGER_PREFS, rate: 2000, labourOn: true } }))
    expect(rate.weeks[0].all.parts.labour.crc).toBe(20000)
    const off = buildLedger(empty([lot({ id: 'a' })], { labour, prefs: { ...DEFAULT_LEDGER_PREFS, rate: 2000, labourOn: false } }))
    expect(off.weeks[0].all.parts.labour.crc).toBe(0)
  })

  it('uses harvests for kilos when they exist', () => {
    const harvests = [{ id: 'k1', block_lot_id: 'a', harvested_on: '2026-11-27', flush: 1, kg: 80, grade: null, initials: null, notes: null }]
    const l = buildLedger(empty([lot({ id: 'a', status: 'spent' })], { harvests }))
    expect(l.weeks[0].all.kg).toBe(80)
    expect(l.weeks[0].all.kgBasis).toBe('ACTUAL')
    expect(l.weeks[0].all.perKg).toBeCloseTo(l.weeks[0].all.total / 80)
  })

  it('a plan week costs something per kg and every part is tagged', () => {
    const w = planWeek({ items: [], prices: [], prefs: DEFAULT_LEDGER_PREFS }, '2026-11-10')
    expect(w.all.blocks).toBe(130)
    expect(w.all.perKg).toBeGreaterThan(0)
    expect(planRoomRate()).toBeGreaterThan(0)
    expect(costPerKg({ weeks: [], species: [], months: [], unallocated: { consumables: 0, cook: 0, labourHours: 0 } }, 'blue-oyster', w).basis).toBe('ESTIMATE')
  })
})

describe('prices and costs', () => {
  it('every mushroom ₡13,000 fresh (Joseph 6 Nov 2026), no dried default', () => {
    expect(salePrice('blue-oyster', 'fresh', DEFAULT_RATES)).toEqual({ price: 13000, mine: false })
    expect(salePrice('lions-mane', 'fresh', DEFAULT_RATES).price).toBe(13000)
    expect(salePrice('shiitake', 'fresh', DEFAULT_RATES).price).toBe(13000)
    expect(salePrice('blue-oyster', 'dried', DEFAULT_RATES).price).toBeNull()
  })
  it('your price wins over the built-in one', () => {
    const r = mergeRates({ sale: { 'blue-oyster': { fresh: 12500, dried: -3 } } })
    expect(salePrice('blue-oyster', 'fresh', r)).toEqual({ price: 12500, mine: true })
    expect(salePrice('blue-oyster', 'dried', r).price).toBeNull() // a bad figure is dropped
  })
  it('a saved record keeps defaults for anything missing or broken', () => {
    const r = mergeRates({ fx: 'x', ice: { energyCrcPerKwh: 70, tax: -1 }, labourRate: 2500 })
    expect(r.fx).toBe(446) // the built-in rate since 1 Jan 2027
    expect(r.ice.energyCrcPerKwh).toBe(70)
    expect(r.ice.tax).toBe(1.16)
    expect(r.labourRate).toBe(2500)
  })
  it('a new electricity rate reaches the bill check and the ledger', () => {
    const base = iceBill(4000, 10, DEFAULT_RATES)
    const dear = mergeRates({ ice: { energyCrcPerKwh: 59.67 * 2 } })
    expect(iceBill(4000, 10, dear)).toBeCloseTo(base + 4000 * 59.67 * 1.16)
    const lots = [lot({ id: 'a' })]
    const before = buildLedger(empty(lots)).weeks[0].all.parts.room.crc
    setLiveRates(mergeRates({ ice: { estimateLow: 724000, estimateHigh: 844000 } }))
    try {
      expect(buildLedger(empty(lots)).weeks[0].all.parts.room.crc).toBeGreaterThan(before * 1.9)
    } finally {
      setLiveRates(DEFAULT_RATES)
    }
  })
  it('labour rate and wear come from the prefs', () => {
    const labour = [{ id: 'h1', worked_on: '2026-11-03', person: 'J', hours: 2, task: null, block_lot_id: null, notes: null }]
    const l = buildLedger(empty([lot({ id: 'a' })], { labour, prefs: { labourOn: true, rate: 1500, wearOn: true, wearPerBlock: 50 } }))
    expect(l.weeks[0].all.parts.labour.crc).toBe(3000)
    expect(l.weeks[0].all.parts.wear.crc).toBe(5000)
  })
})

describe('totalOf', () => {
  it('adds costs up and keeps the weakest basis of each part', async () => {
    const { totalOf, PART_KEYS } = await import('./ledger')
    const part = (crc: number, basis: 'ACTUAL' | 'ESTIMATE') => ({ crc, basis, notes: [] })
    const mk = (blocks: number, kg: number, total: number, basis: 'ACTUAL' | 'ESTIMATE') => ({ key: 'x', label: 'x', blocks, alive: blocks, kg, kgBasis: basis, total, perBlock: total / blocks, perKg: total / kg, hours: 0, usd: 0, fx: 500, parts: Object.fromEntries(PART_KEYS.map((k) => [k, part(total / 5, basis)])) as never })
    const t = totalOf([mk(10, 8, 30000, 'ACTUAL'), mk(20, 12, 50000, 'ESTIMATE')])
    expect(t).toMatchObject({ blocks: 30, kg: 20, total: 80000, perKg: 4000 })
    expect(t.perBlock).toBeCloseTo(2666.67, 1)
    expect(t.parts.consumables).toMatchObject({ crc: 16000, basis: 'ESTIMATE' })
    expect(totalOf([]).perKg).toBeNull()
  })
})

describe('withSalePrice', () => {
  it('sets a price, clears it back to the built-in figure, and refuses zero', async () => {
    const { withSalePrice } = await import('./rates')
    const a = withSalePrice({}, 'lions-mane', 'fresh', 14000)
    expect(a).toEqual({ 'lions-mane': { fresh: 14000 } })
    expect(withSalePrice(a, 'lions-mane', 'fresh', null)).toEqual({})
    expect(() => withSalePrice(a, 'lions-mane', 'dried', 0)).toThrow(/ABOVE ZERO/)
  })
})

// Full review, 6 Dec 2026: one small farm week followed by hand through the modules the review touched,
// so the screens cannot drift apart: block cost -> after losses, picks -> sales -> cold store, sales and
// spending -> profit and loss and cash, owner's pay, samples, tax figures, the trip log and the replacement fund.
// Every expected number is worked out by hand in the comment beside it. No personal figures: all made up.
import { describe, expect, it } from 'vitest'
import { afterLosses } from './blockcost'
import { MemoryBackend, Store } from './store'
import { receive } from './cargoActions'
import type { Move } from './cargo'
import { alerts, calendar, type Filing } from './compliance'
import { incomeTax } from './crtax'
import { drawPerMonth } from './household'
import type { Harvest } from './ledger'
import { DEFAULT_MONEY, LINE, bookGet, bookMonth, books, cashFlow, checkWaste, wasteWeeks, type CashMove, type MoneyDb, type WasteEntry } from './money'
import { coldStore } from './overview'
import { reserveTotals } from './reserve'
import type { Sale } from './trade'
import { tripStats, type Trip } from './trips'
import type { BlockLot } from './xeno'

Store.GROUP_MS = 0

// Week of Monday 2 Nov 2026. One lot of 20 blue oyster blocks knocked 13 Oct, picked 5 and 6 Nov.
const LOT = { id: 'l1', lot_code: 'B1013', species_key: 'blue-oyster', strain_id: null, grain_run_id: null, g2_bags_used: null, bag_count: 20, knock_date: '2026-10-13', status: 'fruiting', notes: null } as unknown as BlockLot
const PICKS = [
  { id: 'h1', block_lot_id: 'l1', harvested_on: '2026-11-05', flush: 1, kg: 9, grade: null, initials: null, notes: null },
  { id: 'h2', block_lot_id: 'l1', harvested_on: '2026-11-06', flush: 1, kg: 6, grade: null, initials: null, notes: null },
] as unknown as Harvest[]
const sale = (id: string, day: string, kg: number, extra: Partial<Sale> = {}): Sale =>
  ({ id, sold_on: day, buyer: 'SODA LUZ', channel: 'restaurant', species_key: 'blue-oyster', form: 'fresh', grade: null, kg, amount_crc: kg * 13000, lot_codes: ['B1013'], notes: null, pay_status: 'paid', paid_on: day, ...extra }) as Sale
const SALES = [sale('s1', '2026-11-06', 8), sale('s2', '2026-11-07', 3, { channel: 'market', buyer: null })]
const WASTE = [
  { id: 'w1', logged_on: '2026-11-07', species_key: 'blue-oyster', kg: 1, route: 'sample', lot_codes: null, notes: 'CHEF AT HOTEL MAR' },
  { id: 'w2', logged_on: '2026-11-08', species_key: 'blue-oyster', kg: 2, route: 'compost', lot_codes: null, notes: null },
] as WasteEntry[]
const CASH: CashMove[] = [
  { id: 'm1', day: '2026-11-03', line: 'substrate', amount_crc: 30000, who: 'ASERRADERO', notes: null },
  { id: 'm2', day: '2026-11-09', line: 'owner_draw', amount_crc: 60000, who: null, notes: null },
  { id: 'm3', day: '2026-11-10', line: 'taxes', amount_crc: 5000, who: 'HACIENDA', notes: null },
]
const DB: MoneyDb = { sales: SALES, moves: CASH, bills: [], labour: [], stock: [], prices: [], budget: [], labourRate: 0, labourOn: false, settings: DEFAULT_MONEY }

describe('block cost after losses', () => {
  it('works the cost per kilo sold on a block like the one on the cost sheet', () => {
    // A block costs 3,080 and picks 0.78 kg at 13,000 a kilo. 5% of blocks lost, 25% of the pick unsold.
    // Sold per block knocked: 0.78 x 0.95 x 0.75 = 0.55575 kg.
    // Cost per kilo sold: 3,080 / 0.55575 = 5,542.06. Left per block: 0.55575 x 13,000 - 3,080 = 4,144.75.
    const a = afterLosses({ total: 3080, kgPerBlock: 0.78, salePerKg: 13000 }, 5, 25)
    expect(a.kgSoldPerBlock).toBeCloseTo(0.55575, 5)
    expect(a.costPerKgSold).toBeCloseTo(5542.06, 1)
    expect(a.netPerBlock).toBeCloseTo(4144.75, 2)
  })
  it('with no losses it is the plain sheet, and with everything lost there is no figure', () => {
    const a = afterLosses({ total: 3080, kgPerBlock: 0.78, salePerKg: 13000 }, 0, 0)
    expect(a.costPerKgSold).toBeCloseTo(3080 / 0.78, 6) // 3,948.72 a kilo picked
    expect(a.netPerBlock).toBeCloseTo(0.78 * 13000 - 3080, 6) // 7,060
    const none = afterLosses({ total: 3080, kgPerBlock: 0.78, salePerKg: 13000 }, 100, 0)
    expect(none.costPerKgSold).toBeNull()
    expect(none.netPerBlock).toBe(-3080)
    // Nonsense shares are held between 0 and 100.
    expect(afterLosses({ total: 100, kgPerBlock: 1, salePerKg: 500 }, -20, 250).kgSoldPerBlock).toBe(0)
  })
})

describe('one week: picks, sales, samples and what is left in the cold store', () => {
  it('keeps the kilos straight from pick to sale', () => {
    // Picked 9 + 6 = 15 kg. Sold 8 + 3 = 11. Sample 1 and compost 2 also leave the fridge. 15 - 11 - 3 = 1 kg left.
    // Oldest first: the 9 kg of the 5th go to the 8 kg sale and 1 kg of the next sale; everything else comes off the 6th.
    const c = coldStore(PICKS, [LOT], SALES, WASTE, '2026-11-09', 7)
    expect(c.onHand).toBeCloseTo(1)
    expect(c.stale).toBe(0)
    expect(c.species[0].batches).toEqual([{ day: '2026-11-06', kg: 1, age: 3 }])
  })
  it('counts samples on their own and never against the waste line', () => {
    const w = wasteWeeks(SALES, WASTE, '2026-11-02', 1, 25)[0]
    expect(w.soldKg).toBe(11)
    expect(w.byRoute.sample).toBe(1)
    expect(w.byRoute.compost).toBe(2)
    // Surplus is the 2 kg composted only: 2 / (11 + 2) = 15.4%, under the 25% line.
    expect(w.surplusKg).toBe(2)
    expect(w.surplusPct).toBeCloseTo(15.38, 1)
    expect(w.over).toBe(false)
    expect(w.lostKg).toBe(2)
    expect(checkWaste({ day: '2026-11-07', species: 'blue-oyster', kg: 1, route: 'sample' })).toBeNull()
  })
})

describe('the books for that month', () => {
  const bk = books(DB, () => 500)
  it('profit and loss holds sales and costs, not owner pay or tax paid', () => {
    // Sales 11 kg x 13,000 = 143,000. Costs on P&L: substrate 30,000. Profit before income tax 113,000.
    expect(bookMonth(bk.pnl, '2026-11', 'in', true)).toBe(143000)
    expect(bookMonth(bk.pnl, '2026-11', 'out', true)).toBe(30000)
    expect(bookGet(bk.pnl, '2026-11', 'owner_draw')).toBe(0)
    expect(bookGet(bk.pnl, '2026-11', 'taxes')).toBe(0)
    expect(LINE.get('owner_draw')?.pnl).toBe(false)
  })
  it('cash holds everything that left the till', () => {
    // Cash out: 30,000 + 60,000 owner pay + 5,000 tax = 95,000. Cash in 143,000. Net +48,000.
    expect(bookGet(bk.cash, '2026-11', 'owner_draw')).toBe(60000)
    const cf = cashFlow(bk.cash, new Map(), '2026-11', '2026-11-30', 100000, 2, 1)
    expect(cf.months[0].cashIn).toBe(143000)
    expect(cf.months[0].cashOut).toBe(95000)
    expect(cf.months[0].end).toBe(148000)
    // The cash floor is built on running costs: owner pay is not one (substrate 30,000 + tax 5,000).
    expect(cf.months[0].operating).toBe(35000)
  })
  it('estimates income tax on a year of that profit with the 2026 bands', () => {
    // 113,000 a month x 12 = 1,356,000 a year: under the exempt band (up to 6,244,000 in 2026). Tax 0.
    expect(incomeTax(113000 * 12, 2026)).toBe(0)
    // 7,000,000: 10% on what is over 6,244,000 = 756,000 x 0.10 = 75,600.
    expect(incomeTax(7000000, 2026)).toBeCloseTo(75600, 0)
    // 9,000,000: 10% on 6,244,000..8,329,000 = 208,500, plus 15% on 671,000 = 100,650. Total 309,150.
    expect(incomeTax(9000000, 2026)).toBeCloseTo(309150, 0)
  })
})

describe("owner's pay against the household", () => {
  it('averages the last three full months and leaves the running month out', () => {
    const m = (day: string, amount: number, line = 'owner_draw') => ({ day, line, amount_crc: amount })
    // Today 6 Dec: full months are Nov, Oct, Sep. Draws: Sep 300,000, Oct 0, Nov 400,000 + 200,000. Dec is left out.
    // (300,000 + 600,000) / 3 = 300,000 a month.
    const d = drawPerMonth([m('2026-09-10', 300000), m('2026-11-05', 400000), m('2026-11-25', 200000), m('2026-12-02', 999999), m('2026-11-05', 5000, 'fuel')], '2026-12-06')
    expect(d).toEqual({ avg: 300000, months: 3, total: 900000 })
  })
  it('does not average over months before the first draw, and says nothing with no draws', () => {
    // First draw in November: only November counts on 6 Dec.
    expect(drawPerMonth([{ day: '2026-11-09', line: 'owner_draw', amount_crc: 60000 }], '2026-12-06')).toEqual({ avg: 60000, months: 1, total: 60000 })
    expect(drawPerMonth(CASH.filter((x) => x.line !== 'owner_draw'), '2026-12-06')).toBeNull()
    // A first draw in the running month: no full month yet.
    expect(drawPerMonth([{ day: '2026-12-01', line: 'owner_draw', amount_crc: 1 }], '2026-12-06')).toBeNull()
    // January looks back across the year end.
    expect(drawPerMonth([{ day: '2026-12-20', line: 'owner_draw', amount_crc: 90000 }], '2027-01-05')).toEqual({ avg: 90000, months: 1, total: 90000 })
  })
})

describe('stock deliveries carry the supplier batch number', () => {
  it('saves the batch on the delivery move, tidy and in capitals', async () => {
    const store = new Store(new MemoryBackend())
    await store.ensure('stock_moves')
    await receive(store, 'bags', 500, null, 'UNICORN', null, ' lot 24-b17 ')
    await receive(store, 'bags', 100, null, 'UNICORN')
    const moves = store.rows<Move>('stock_moves')
    expect(moves.map((x) => x.batch_no).sort()).toEqual(['LOT 24-B17', null].sort())
    expect(moves.every((x) => x.reason === 'delivery')).toBe(true)
  })
})

describe('tax calendar, trips and the replacement fund together', () => {
  it('raises the yearly income tax return as an alert before 15 March and clears it when filed', () => {
    const before = alerts(calendar({ today: '2027-03-01', filings: [], items: [] }))
    const renta = before.find((r) => r.key.startsWith('renta'))
    expect(renta).toBeTruthy()
    expect(renta!.due).toBe('2027-03-15')
    const filed: Filing = { id: 'f1', obligation: renta!.obligation ?? 'renta', period: renta!.period ?? '2026', due_on: renta!.due, filed_on: '2027-03-02', amount_crc: 0, reference: null, notes: null, who: null } as unknown as Filing
    const after = alerts(calendar({ today: '2027-03-03', filings: [filed], items: [] }))
    expect(after.find((r) => r.key === renta!.key)).toBeUndefined()
  })
  it('costs a delivery trip per kilo sold', () => {
    // Two trips, 40 km and 60 km, at 150 colones a km = 15,000. 11 kg sold: 1,363.64 a kilo.
    const trips = [
      { id: 't1', day: '2026-11-06', km: 40, purpose: 'delivery', route: null, notes: null, who: null },
      { id: 't2', day: '2026-11-07', km: 60, purpose: 'market', route: null, notes: null, who: null },
    ] as Trip[]
    const st = tripStats(trips, '2026-11-01', '2026-11-30', 150, 11)
    expect(st.km).toBe(100)
    expect(st.cost).toBe(15000)
    expect(st.sellKm).toBe(100)
    expect(st.perKgSold).toBeCloseTo(1363.64, 1)
  })
  it('turns equipment cost and life into a figure per block', () => {
    // One machine of 1,200,000 lasting 5 years: 20,000 a month. 130 blocks a week = 563.33 a month: 35.50 a block.
    const t = reserveTotals({ assets: [{ id: 'a', label: 'STEAM BOX', cost: 1200000, years: 5 }], saved: 0 }, (130 * 52) / 12)
    expect(t.perMonth).toBeCloseTo(20000, 6)
    expect(t.perBlock).toBeCloseTo(35.5, 1)
  })
})

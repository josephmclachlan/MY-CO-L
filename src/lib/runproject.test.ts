// RUN TRENDS > PROJECT against hand-worked numbers. Joseph's rule (6 Dec 2026): Catawba's figures until a
// species has 5 finished runs of its own, then the farm's own averages.
import { describe, expect, it } from 'vitest'
import type { BlockLot } from './xeno'
import type { Harvest, Ledger, LotCost } from './ledger'
import type { LotLoss } from './hazard'
import type { Sale } from './trade'
import { crToMs } from './cook'
import { allRecords } from './records'
import { DEFAULT_SENSOR_SETTINGS, indexReadings } from './sensors'
import { OWN_MIN_LOTS, forecastAll, forecastWeeks } from './orders'
import { MIN_RUNS } from './runstats'
import { buildRuns, type Run } from './runs'
import { PLAN_KNOCK_DOW, PROJECT_WEEKS, SAME_RULE, knockDayOf, project, speciesBasis, spreadBetween, type ProjectInput } from './runproject'

const TODAY = '2026-11-09' // a Monday
const BLUE = 2.03 * 0.45359237 // Catawba's blue oyster: 2.03 lb = 0.92079 kg a block, first pick day 23, picked over 3 days (its real window)

const lot = (id: string, code: string, o: Partial<BlockLot> = {}): BlockLot => ({
  id, lot_code: code, species_key: 'blue-oyster', strain_id: null, grain_run_id: null, g2_bags_used: null, bag_count: 40, knock_date: '2026-09-01', status: 'spent', notes: null, ...o,
})
const harv = (id: string, lotId: string, day: string, kg: number): Harvest => ({ id, block_lot_id: lotId, harvested_on: day, flush: 1, kg, grade: 'A', initials: 'JM', notes: null })
const loss = (id: string, lotId: string, n: number): LotLoss => ({ id, block_lot_id: lotId, hazard_key: null, bag_count: n, cause: null, noted_on: '2026-09-10', notes: null })
const sale = (id: string, day: string, kg: number, crc: number, o: Partial<Sale> = {}): Sale => ({
  id, sold_on: day, buyer: 'X', channel: 'market', species_key: 'blue-oyster', form: 'fresh', grade: 'A', kg, amount_crc: crc, lot_codes: null, notes: null, ...o,
})
const cost = (id: string, perBlock: number, blocks = 40): LotCost => ({
  key: id, label: id, blocks, alive: blocks, kg: 0, kgBasis: 'NONE', hours: 0, total: perBlock * blocks, perBlock, perKg: null, usd: (perBlock * blocks) / 500, fx: 500, partial: false,
  lot: { id, lot_code: id, species_key: 'blue-oyster', bag_count: blocks, knock_date: '2026-09-01', status: 'spent' },
  parts: { consumables: { crc: perBlock * blocks, basis: 'ACTUAL', notes: [] }, cook: { crc: 0, basis: 'NONE', notes: [] }, room: { crc: 0, basis: 'NONE', notes: [] }, labour: { crc: 0, basis: 'NONE', notes: [] }, wear: { crc: 0, basis: 'NONE', notes: [] } },
})
const ledgerOf = (costs: LotCost[]) => ({ weeks: [{ week: '2026-08-31', lots: costs, species: [], all: costs[0] }], species: [], months: [], unallocated: { consumables: 0, cook: 0, labourHours: 0 } }) as unknown as Ledger

function runsOf(lots: BlockLot[], harvests: Harvest[], losses: LotLoss[] = [], sales: Sale[] = [], costs: LotCost[] = [], today = TODAY): Run[] {
  return buildRuns({
    recs: allRecords(lots, losses, harvests, []), losses, harvests, strains: [], grainRuns: [], cooks: [], mixes: [], sales, waste: [],
    readings: indexReadings([]), sensorSettings: DEFAULT_SENSOR_SETTINGS, cuts: [], ledger: costs.length ? ledgerOf(costs) : null, fxRate: () => 500, today, now: crToMs(today, '12:00'),
  }).runs
}

const base = (o: Partial<ProjectInput> = {}): ProjectInput => ({
  runs: [], sales: [], harvests: [], planFor: () => [{ key: 'blue-oyster', bags: 100 }], planCostPerBlock: () => 3000, bookPrice: () => 13000, lostTargetPct: 5, today: TODAY, includePlanned: true, ...o,
})

describe('one rule for both screens', () => {
  it('the forecast on STANDING ORDERS and PROJECT switch to the farm\'s own figures at the same 5 runs', () => {
    expect(MIN_RUNS).toBe(5)
    expect(OWN_MIN_LOTS).toBe(5)
    expect(SAME_RULE).toBe(true)
    expect(PROJECT_WEEKS).toBe(12)
  })
  it('the plan is knocked on Tuesday', () => {
    expect(PLAN_KNOCK_DOW).toBe(2)
    expect(knockDayOf('2026-11-09')).toBe('2026-11-10')
  })
  it('an even spread, cut by days', () => {
    expect(spreadBetween(70, '2026-12-03', '2026-12-09', '2026-11-30', '2026-12-06')).toBeCloseTo(40, 10) // 4 of 7 days
    expect(spreadBetween(70, '2026-12-03', '2026-12-09', '2026-12-07', '2026-12-13')).toBeCloseTo(30, 10)
    expect(spreadBetween(70, '2026-12-03', '2026-12-09', '2026-12-10', '2026-12-16')).toBe(0)
    expect(spreadBetween(70, '2026-12-03', '2026-12-03', '2026-11-30', '2026-12-06')).toBe(70)
    expect(spreadBetween(0, '2026-12-03', '2026-12-09', '2026-11-30', '2026-12-06')).toBe(0)
  })
})

describe('no runs of our own yet: Catawba, the plan cost, the price book', () => {
  const p = project(base())
  const K = 100 * 0.95 * BLUE // 87.4753 kg from each week's 100 blocks, 5% lost
  it('the basis says where every figure came from', () => {
    expect(p.basis.length).toBe(1)
    const b = p.basis[0]
    expect(b).toMatchObject({ species: 'blue-oyster', ownRuns: 0, need: 5, own: false, lostPct: 5, lostSrc: 'TARGET', costPerBlock: 3000, costSrc: 'PLAN', pricePerKg: 13000, priceSrc: 'PRICE BOOK', sellPct: 100, sellSrc: 'ALL', ownKgPerBlock: null, ownFirstDays: null })
    expect(b.fig.src).toBe('CATAWBA')
    expect(b.fig.kgPerBlock).toBeCloseTo(BLUE, 8)
    expect(b.fig.firstDays).toBe(23)
    expect(b.fig.pickDays).toBe(3)
    expect(b.catKgPerBlock).toBeCloseTo(BLUE, 8)
    // 3,000 a block over 0.92079 x 0.95 kg a knocked block = 3,429.54 a kg
    expect(b.costPerKg).toBeCloseTo(3000 / (BLUE * 0.95), 6)
  })
  it('each Tuesday knock is picked Thursday to Saturday 23 days on, all inside the fourth week', () => {
    expect(p.weeks.map((w) => w.week)).toEqual(Array.from({ length: 12 }, (_, i) => ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'][i]))
    expect(p.weeks.slice(0, 3).every((w) => w.kg === 0)).toBe(true) // nothing is ready for three weeks
    for (let i = 3; i < 12; i++) expect(p.weeks[i].kg, `week ${i}`).toBeCloseTo(K, 8) // one knock's whole pick
    expect(p.total.kg).toBeCloseTo(9 * K, 8) // nine knocks ripen inside the 12 weeks = 787.28 kg
    expect(p.total.plannedKg).toBeCloseTo(p.total.kg, 10)
    expect(p.total.liveKg).toBe(0)
  })
  it('money: a full week sells 87.4753 kg at 13,000 and costs the 100 blocks x 3,000', () => {
    const w = p.weeks[5]
    expect(w.sales).toBeCloseTo(K * 13000, 4) // 1,137,178.75
    expect(w.cost).toBeCloseTo(300000, 4)
    expect(w.profit).toBeCloseTo(K * 13000 - 300000, 4)
    expect(p.total.sales).toBeCloseTo(9 * K * 13000, 3)
    expect(p.total.cost).toBeCloseTo(9 * 300000, 3)
    expect(p.total.profit).toBeCloseTo(p.total.sales - p.total.cost, 6)
    expect(p.noMoney).toEqual([])
    expect(p.noFigure).toEqual([])
  })
  it('planned knocks switched off: nothing is projected from an empty farm', () => {
    const off = project(base({ includePlanned: false }))
    expect(off.total).toEqual({ kg: 0, liveKg: 0, plannedKg: 0, sales: 0, cost: 0, profit: 0 })
    expect(off.basis).toEqual([])
  })
  it('a week that already has a lot on file is not planned twice; the live lot is projected on its surviving blocks', () => {
    const lots = [lot('L', 'B1110', { knock_date: '2026-11-10', bag_count: 100, status: 'incubating' })]
    const runs = runsOf(lots, [])
    const q = project(base({ runs }))
    const live = 100 * BLUE // no loss logged, so all 100 blocks count
    expect(q.total.liveKg).toBeCloseTo(live, 8)
    expect(q.weeks[3].liveKg).toBeCloseTo(live, 8) // picked 3 to 5 Dec
    expect(q.weeks[3].plannedKg).toBe(0) // week 0 was not planned again
    expect(q.weeks[4].liveKg).toBe(0)
    expect(q.weeks[4].plannedKg).toBeCloseTo(K, 8) // next Tuesday's planned knock
    // the live part is exactly the STANDING ORDERS forecast
    const fw = forecastWeeks(forecastAll(runs.map((r) => r.rec), TODAY), TODAY, 12)
    for (let i = 0; i < 12; i++) expect(q.weeks[i].liveKg).toBeCloseTo(fw[i].totalKg, 8)
    const off = project(base({ runs, includePlanned: false }))
    expect(off.total.kg).toBeCloseTo(live, 8)
    expect(off.total.sales).toBeCloseTo(live * 13000, 4)
  })
  it('a planned knock day already past this week is skipped', () => {
    const wed = project(base({ today: '2026-11-11' })) // Wednesday: this week's Tuesday has gone, with no lot logged
    expect(wed.weeks[3].kg).toBe(0)
    expect(wed.weeks[4].kg).toBeCloseTo(K, 8)
    expect(wed.total.kg).toBeCloseTo(8 * K, 8)
  })
  it('no price or no cost: the kilos are counted, the money is not, and the screen is told which species', () => {
    const q = project(base({ bookPrice: () => null }))
    expect(q.total.kg).toBeCloseTo(9 * K, 8)
    expect(q.total.sales).toBe(0)
    expect(q.total.cost).toBe(0)
    expect(q.noMoney).toEqual(['blue-oyster'])
    expect(project(base({ planCostPerBlock: () => null })).noMoney).toEqual(['blue-oyster'])
  })
  it('a species with no yield figure anywhere cannot be projected, and is named', () => {
    const q = project(base({ planFor: () => [{ key: 'blue-oyster', bags: 100 }, { key: 'mystery-cap', bags: 30 }] }))
    expect(q.noFigure).toEqual(['mystery-cap'])
    expect(q.total.kg).toBeCloseTo(9 * K, 8)
  })
})

describe('five finished runs of our own: the farm\'s averages take over', () => {
  // Five spent lots of 40, knocked 1 Sep: a lost 4 blocks. kg per surviving block 1.0, 1.2, 1.1, 1.1, 1.1 = 1.1.
  // First pick on day 20, 22, 24, 22, 22 = 22. A sixth lot was lost outright.
  const lots = [lot('a', 'B0901'), lot('b', 'B0901-2'), lot('c', 'B0901-3'), lot('d', 'B0901-4'), lot('e', 'B0901-5'), lot('f', 'B0901-6', { status: 'lost' })]
  const harvests = [harv('ha', 'a', '2026-09-21', 36), harv('hb', 'b', '2026-09-23', 48), harv('hc', 'c', '2026-09-25', 44), harv('hd', 'd', '2026-09-23', 44), harv('he', 'e', '2026-09-23', 44)]
  const losses = [loss('la', 'a', 4), loss('lf', 'f', 40)]
  // 162 kg sold fresh for 1,944,000 in the last 84 days = 12,000 a kg; 216 kg were picked = 75% sold.
  const sales = [sale('s1', '2026-09-24', 100, 1200000), sale('s2', '2026-09-26', 62, 744000), sale('old', '2026-08-01', 50, 100000), sale('dry', '2026-09-26', 5, 300000, { form: 'dried' }), sale('off', '2026-09-27', 9, 90000, { pay_status: 'written_off' }), sale('lm', '2026-09-27', 9, 90000, { species_key: 'lions-mane' })]
  const costs = [cost('a', 2500), cost('b', 2600), cost('c', 2700), cost('d', 2800), cost('e', 2900), cost('f', 3000)]
  const runs = runsOf(lots, harvests, losses, sales, costs)
  const inp = base({ runs, sales, harvests })
  const b = speciesBasis('blue-oyster', inp)

  it('every figure is now the farm\'s own, with Catawba still beside it', () => {
    expect(b).toMatchObject({ ownRuns: 5, own: true, lostSrc: 'OWN', costSrc: 'OWN', priceSrc: 'OWN SALES', sellSrc: 'OWN' })
    expect(b.fig.src).toBe('OWN')
    expect(b.fig.kgPerBlock).toBeCloseTo(1.1, 10)
    expect(b.fig.firstDays).toBe(22)
    expect(b.catKgPerBlock).toBeCloseTo(BLUE, 8)
    expect(b.catFirstDays).toBe(23)
    expect(b.lostPct).toBeCloseTo((44 / 240) * 100, 10) // 18.33%: by blocks, the lost lot included
    expect(b.costPerBlock).toBeCloseTo(2750, 10) // mean of the six runs
    expect(b.pricePerKg).toBeCloseTo(12000, 8) // old, dried, written-off and lion's mane sales are not in it
    expect(b.sellPct).toBeCloseTo(75, 8)
    // 2,750 a block over 1.1 x (1 - 0.18333) kg = 3,061.22 a kg
    expect(b.costPerKg).toBeCloseTo(2750 / (1.1 * (196 / 240)), 6)
  })
  it('the projection uses them: 100 blocks give 89.83 kg, picked Wednesday to Friday 22 days on, 75% sold at 12,000', () => {
    const p = project(inp)
    const K = 100 * (196 / 240) * 1.1 // 89.8333 kg
    expect(p.weeks[2].kg).toBe(0)
    expect(p.weeks[3].kg).toBeCloseTo(K, 8) // this week's Tuesday knock
    expect(p.weeks[4].kg).toBeCloseTo(K, 8)
    expect(p.weeks[4].sales).toBeCloseTo(K * 0.75 * 12000, 4) // 808,500
    expect(p.weeks[4].cost).toBeCloseTo(275000, 4)
    expect(p.weeks[4].profit).toBeCloseTo(533500, 4)
    expect(p.total.liveKg).toBe(0) // every lot is spent or lost
  })
  it('four finished runs are not enough: Catawba still drives it, and the farm\'s own average so far is shown', () => {
    const four = runsOf(lots.filter((l) => l.id !== 'e'), harvests.filter((h) => h.block_lot_id !== 'e'), losses, sales, costs)
    const b4 = speciesBasis('blue-oyster', base({ runs: four, sales, harvests }))
    expect(b4).toMatchObject({ ownRuns: 4, own: false, lostSrc: 'TARGET', lostPct: 5, costSrc: 'PLAN', costPerBlock: 3000, sellSrc: 'ALL', sellPct: 100 })
    expect(b4.fig.src).toBe('CATAWBA')
    expect(b4.fig.kgPerBlock).toBeCloseTo(BLUE, 8)
    expect(b4.ownKgPerBlock).toBeCloseTo(1.1, 10) // (1.0 + 1.2 + 1.1 + 1.1) / 4
    expect(b4.ownFirstDays).toBeCloseTo(22, 10)
    // the price is the farm's own from the first sale: it is Joseph's price either way
    expect(b4.priceSrc).toBe('OWN SALES')
  })
  it('one species having its own figures does not switch another', () => {
    const lm = speciesBasis('lions-mane', inp)
    expect(lm.own).toBe(false)
    expect(lm.fig.src).toBe('CATAWBA')
    expect(lm.pricePerKg).toBe(10000) // its own 9 kg sale
  })
  it('share sold never goes over 100%, even when more was sold than picked in the window', () => {
    const more = [...sales, sale('big', '2026-10-01', 500, 6000000)]
    expect(speciesBasis('blue-oyster', base({ runs, sales: more, harvests })).sellPct).toBe(100)
  })
})

// Mock trials and unit tests for RUN TRENDS (per-run trend tracking, 6 Dec 2026).
// Joseph's rule (6 Nov 2026): a mock trial of each function with realistic farm data, outputs checked against
// hand-worked numbers, every write in the edit history, old data surviving backup and undo, then stress
// (runs.stress.test.ts).
import { describe, expect, it } from 'vitest'
import { EDIT_LOG, MemoryBackend, Store, type Row } from './store'
import type { EditEntry } from './history'
import type { BlockLot, GrainRun, Strain } from './xeno'
import type { Harvest, Ledger, LotCost } from './ledger'
import type { LotLoss } from './hazard'
import { crToMs, type CookRun } from './cook'
import type { Sale } from './trade'
import type { WasteEntry } from './money'
import type { PowerCut } from './facility'
import { allRecords, type FlushLog } from './records'
import { DEFAULT_SENSOR_SETTINGS, indexReadings, type Reading } from './sensors'
import {
  HOLD_MIN, MIX_TABLE, RUN_DIM, RUN_GUESSES, RUN_VAR, RUN_VARS, SETTLE_DAYS, attributeSales, buildRuns, checkMix, fmtVar, gridDownHours, indexLotCodes, lotForCode,
  lotHydration, mixHydration, roomStat, runSheetRows, runValue, runValueSoFar, windowStat, type RunInput, type SubstrateMix,
} from './runs'
import { cleanBatch, deleteMix, grainRunInputs, saveMix } from './runsActions'
import { setLotPlace } from './recordsActions'

Store.GROUP_MS = 0

const mix = (id: string, o: Partial<SubstrateMix> = {}): SubstrateMix => ({
  id, mixed_on: '2026-10-19', cook_run_id: null, recipe: null, dry_kg: null, water_l: null, measured_pct: null, method: null, squeeze: null, who: null, notes: null, ...o,
})
const lot = (id: string, code: string, o: Partial<BlockLot> = {}): BlockLot => ({
  id, lot_code: code, species_key: 'blue-oyster', strain_id: null, grain_run_id: null, g2_bags_used: null, bag_count: 40, knock_date: '2026-10-20', status: 'fruiting', notes: null, ...o,
})
const harv = (id: string, lotId: string, day: string, kg: number, flush = 1): Harvest => ({ id, block_lot_id: lotId, harvested_on: day, flush, kg, grade: 'A', initials: 'JM', notes: null })
const sale = (id: string, day: string, kg: number, crc: number, codes: string[] | null, o: Partial<Sale> = {}): Sale => ({
  id, sold_on: day, buyer: 'CASA VERDE', channel: 'restaurant', species_key: 'blue-oyster', form: 'fresh', grade: 'A', kg, amount_crc: crc, lot_codes: codes, notes: null, ...o,
})
const wasteRow = (id: string, day: string, kg: number, codes: string[] | null, route: WasteEntry['route'] = 'compost'): WasteEntry => ({ id, logged_on: day, species_key: 'blue-oyster', kg, route, lot_codes: codes, notes: null })
const reading = (id: string, place: Reading['place'], day: string, time: string, temp: number | null, rh: number | null = null, co2: number | null = null): Reading => ({
  id, sensor_id: null, place, taken_at: new Date(crToMs(day, time)).toISOString(), temp_c: temp, rh, co2_ppm: co2, source: 'govee', batch: null, who: null, note: null, created_at: '2026-01-01T00:00:00Z',
})
const FX = () => 500

// ---------------------------------------------------------------------------------------------

describe('substrate mix log: hydration, hand-worked', () => {
  it('from the weights: 40 kg dry + 60 L water = 60%', () => {
    expect(mixHydration({ dry_kg: 40, water_l: 60, measured_pct: null })).toEqual({ pct: 60, basis: 'WEIGHTS', massKg: 100 })
    // Joseph's block: 4 lb dry + 6 lb water
    expect(mixHydration({ dry_kg: 4, water_l: 6, measured_pct: null }).pct).toBeCloseTo(60, 10)
    // 20 kg + 35 L = 35 / 55 = 63.636%
    expect(mixHydration({ dry_kg: 20, water_l: 35, measured_pct: null }).pct).toBeCloseTo(63.6363636, 6)
  })
  it('a measured figure beats the weights; nothing typed gives nothing', () => {
    expect(mixHydration({ dry_kg: 40, water_l: 60, measured_pct: 62.5 })).toEqual({ pct: 62.5, basis: 'MEASURED', massKg: 100 })
    expect(mixHydration({ dry_kg: null, water_l: null, measured_pct: 58 })).toEqual({ pct: 58, basis: 'MEASURED', massKg: null })
    expect(mixHydration({ dry_kg: null, water_l: null, measured_pct: null })).toEqual({ pct: null, basis: 'NONE', massKg: null })
    expect(mixHydration({ dry_kg: 0, water_l: 10, measured_pct: null }).pct).toBeNull()
  })
  it('the form check says what is wrong in plain words', () => {
    const ok = { mixed_on: '2026-10-19', dry_kg: 40, water_l: 60, measured_pct: null, method: null, squeeze: null }
    const T = '2026-10-20'
    expect(checkMix(ok, T)).toBeNull()
    expect(checkMix({ ...ok, dry_kg: null, water_l: null, squeeze: 'right' }, T)).toBeNull()
    expect(checkMix({ ...ok, measured_pct: 61, method: 'oven' }, T)).toBeNull()
    expect(checkMix({ ...ok, mixed_on: '19/10/2026' }, T)).toMatch(/YYYY-MM-DD/)
    expect(checkMix({ ...ok, mixed_on: '2026-02-30' }, T)).toMatch(/YYYY-MM-DD/)
    expect(checkMix({ ...ok, mixed_on: '2026-10-21' }, T)).toMatch(/FUTURE/)
    expect(checkMix({ ...ok, dry_kg: 0 }, T)).toMatch(/DRY WEIGHT/)
    expect(checkMix({ ...ok, water_l: -1 }, T)).toMatch(/WATER/)
    expect(checkMix({ ...ok, water_l: null }, T)).toMatch(/BOTH/)
    expect(checkMix({ ...ok, measured_pct: 95, method: 'oven' }, T)).toMatch(/20 TO 85/)
    expect(checkMix({ ...ok, measured_pct: 61 }, T)).toMatch(/HOW/)
    expect(checkMix({ ...ok, method: 'meter' }, T)).toMatch(/MEASURED MOISTURE/)
    expect(checkMix({ ...ok, dry_kg: NaN }, T)).toMatch(/NOT A NUMBER/)
    expect(checkMix({ ...ok, dry_kg: null, water_l: null }, T)).toMatch(/NOTHING TO SAVE/)
  })
  it('a lot gets the mixes of its cook run, averaged by weight', () => {
    const mixes = [
      mix('m1', { cook_run_id: 'c1', dry_kg: 40, water_l: 60, squeeze: 'right' }), // 60%, 100 kg
      mix('m2', { cook_run_id: 'c1', dry_kg: 20, water_l: 35, squeeze: 'right' }), // 63.636%, 55 kg
      mix('m3', { cook_run_id: 'c2', dry_kg: 40, water_l: 70 }),
    ]
    const h = lotHydration({ cook_run_id: 'c1', knock_date: '2026-10-20' }, mixes)
    // (60 x 100 + 63.636 x 55) / 155 = 9500 / 155 = 61.2903: the same as all the water over all the weight, 95 / 155
    expect(h.pct).toBeCloseTo(61.2903226, 6)
    expect(h.pct).toBeCloseTo((95 / 155) * 100, 10)
    expect(h).toMatchObject({ basis: 'WEIGHTS', link: 'COOK RUN', squeeze: 'right' })
    expect(h.mixes.map((m) => m.id)).toEqual(['m1', 'm2'])
  })
  it('measured and worked-out mixes together: a plain average when one has no weights, basis MIXED', () => {
    const mixes = [mix('m1', { cook_run_id: 'c1', dry_kg: 40, water_l: 60, squeeze: 'right' }), mix('m2', { cook_run_id: 'c1', measured_pct: 64, method: 'oven', squeeze: 'wet' })]
    const h = lotHydration({ cook_run_id: 'c1', knock_date: '2026-10-20' }, mixes)
    expect(h.pct).toBeCloseTo(62, 10)
    expect(h.basis).toBe('MIXED')
    expect(h.squeeze).toBeNull() // two different squeeze results: no single answer
  })
  it('no cook-run link: a mix with no cook run made on the knock day or up to 2 days before counts, tagged BY DAY', () => {
    const mixes = [mix('m1', { mixed_on: '2026-10-18', dry_kg: 30, water_l: 45 }), mix('m2', { mixed_on: '2026-10-17', dry_kg: 30, water_l: 60 }), mix('m3', { mixed_on: '2026-10-21', dry_kg: 30, water_l: 60 })]
    const h = lotHydration({ cook_run_id: null, knock_date: '2026-10-20' }, mixes)
    expect(h.pct).toBeCloseTo(60, 10)
    expect(h.link).toBe('BY DAY')
    expect(h.mixes.map((m) => m.id)).toEqual(['m1'])
    // a lot WITH a cook run whose cook has no mix falls back the same way
    expect(lotHydration({ cook_run_id: 'c9', knock_date: '2026-10-20' }, mixes).link).toBe('BY DAY')
    // a mix that names another cook run is never borrowed
    expect(lotHydration({ cook_run_id: null, knock_date: '2026-10-20' }, [mix('x', { cook_run_id: 'c1', mixed_on: '2026-10-19', dry_kg: 30, water_l: 45 })])).toMatchObject({ pct: null, link: 'NONE' })
    // squeeze test only: linked, but no figure
    expect(lotHydration({ cook_run_id: 'c1', knock_date: '2026-10-20' }, [mix('s', { cook_run_id: 'c1', squeeze: 'dry' })])).toMatchObject({ pct: null, basis: 'NONE', link: 'COOK RUN', squeeze: 'dry' })
  })
})

// ---------------------------------------------------------------------------------------------

describe('sales and waste shared out to the lots they name, hand-worked', () => {
  // A = B1020 knocked 20 Oct 2026, B = B1027 knocked 27 Oct 2026, OLD = last year's B1020.
  const lots = [lot('A', 'B1020'), lot('B', 'B1027', { knock_date: '2026-10-27' }), lot('OLD', 'B1020', { knock_date: '2025-10-20', status: 'spent' })]
  const harvests = [harv('h1', 'A', '2026-11-12', 10), harv('h2', 'A', '2026-11-14', 6), harv('h3', 'B', '2026-11-15', 8), harv('h0', 'OLD', '2025-11-12', 30)]
  const sales = [
    sale('s1', '2026-11-13', 4, 52000, ['B1020']), // all to A
    sale('s2', '2026-11-15', 9, 117000, ['B1020', 'B1027']), // on hand: A 16 - 4 = 12, B 8 -> 60 / 40
    sale('s3', '2026-11-16', 2, 26000, null), // names no lot: loose
    sale('s4', '2026-11-16', 0.5, 30000, ['b1027 '], { form: 'dried' }), // lower case, trailing space: still B
    sale('s5', '2026-11-17', 3, 39000, ['B1020'], { pay_status: 'written_off' }), // kg leave, money never came
    sale('s6', '2025-11-10', 5, 60000, ['B1020']), // last year's lot with the same code
    sale('s7', '2026-11-18', 1, 13000, ['Z9999']), // a code that is no lot: loose, and listed
    sale('s8', '2026-11-19', 2, 26000, ['B1027'], { pay_status: 'owed' }),
  ]
  const waste = [wasteRow('w1', '2026-11-18', 2, ['B1020', 'B1027'])] // on hand: A 16 - 12.4 = 3.6, B 8 - 3.6 = 4.4 -> 45 / 55
  const a = attributeSales(lots, harvests, sales, waste, FX)
  const A = a.byLot.get('A')!
  const B = a.byLot.get('B')!
  const OLD = a.byLot.get('OLD')!

  it('one lot named: the whole sale', () => {
    expect(OLD).toMatchObject({ soldKg: 5, freshCrc: 60000, salesCrc: 60000, sales: 1, firstSale: '2025-11-10', lastSale: '2025-11-10' })
    expect(OLD.salesUsd).toBeCloseTo(120, 10)
  })
  it('two lots named: split by the fresh kg each still had that day, money follows the kilos', () => {
    // A: 4 + 9 x 0.6 + 3 = 12.4 kg; 52,000 + 117,000 x 0.6 + 0 = 122,200
    expect(A.soldKg).toBeCloseTo(12.4, 10)
    expect(A.freshCrc).toBeCloseTo(122200, 6)
    expect(A.salesCrc).toBeCloseTo(122200, 6)
    expect(A.salesUsd).toBeCloseTo(244.4, 8)
    expect(A.sales).toBe(3)
    // B: 9 x 0.4 + 2 = 5.6 kg fresh; 117,000 x 0.4 + 26,000 = 72,800 fresh; 0.5 kg dried for 30,000
    expect(B.soldKg).toBeCloseTo(5.6, 10)
    expect(B.freshCrc).toBeCloseTo(72800, 6)
    expect(B.otherKg).toBeCloseTo(0.5, 10)
    expect(B.otherCrc).toBeCloseTo(30000, 6)
    expect(B.salesCrc).toBeCloseTo(102800, 6)
  })
  it('written off = 0 colones but the kilos are gone; owed still counts', () => {
    expect(A.writtenOffCrc).toBeCloseTo(39000, 6)
    expect(B.owedCrc).toBeCloseTo(26000, 6)
    expect(B.writtenOffCrc).toBe(0)
  })
  it('waste is shared the same way', () => {
    expect(A.wasteKg).toBeCloseTo(0.9, 10)
    expect(B.wasteKg).toBeCloseTo(1.1, 10)
    expect(A.wasteBy.compost).toBeCloseTo(0.9, 10)
    expect(A.wasteBy.dried).toBe(0)
  })
  it('nothing is lost or made up: lots + loose = every sale', () => {
    // 52,000 + 117,000 + 26,000 + 30,000 + 0 + 60,000 + 13,000 + 26,000 = 324,000
    expect(a.totalCrc).toBe(324000)
    expect(a.loose).toEqual({ sales: 2, crc: 39000, kg: 3 })
    const given = [...a.byLot.values()].reduce((n, m) => n + m.salesCrc, 0)
    expect(given + a.loose.crc).toBeCloseTo(a.totalCrc, 6)
    expect(a.coveragePct).toBeCloseTo((285000 / 324000) * 100, 8)
    expect(a.unknownCodes).toEqual(['Z9999'])
    const kg = [...a.byLot.values()].reduce((n, m) => n + m.soldKg + m.otherKg, 0)
    expect(kg + a.loose.kg).toBeCloseTo(sales.reduce((n, s) => n + s.kg, 0), 10)
  })
  it('the order the rows arrive in does not matter', () => {
    const b = attributeSales([...lots].reverse(), [...harvests].reverse(), [...sales].reverse(), waste, FX)
    for (const id of ['A', 'B', 'OLD']) {
      expect(b.byLot.get(id)!.soldKg).toBeCloseTo(a.byLot.get(id)!.soldKg, 10)
      expect(b.byLot.get(id)!.salesCrc).toBeCloseTo(a.byLot.get(id)!.salesCrc, 6)
    }
  })
  it('a repeated code means the lot knocked most recently before the sale', () => {
    const idx = indexLotCodes(lots)
    expect(lotForCode(idx, 'B1020', '2026-11-13')?.id).toBe('A')
    expect(lotForCode(idx, 'b1020', '2026-10-19')?.id).toBe('OLD') // the day before this year's knock
    expect(lotForCode(idx, 'B1020', '2025-10-19')).toBeNull() // before either was knocked
    expect(lotForCode(idx, 'NOPE', '2026-11-13')).toBeNull()
  })
  it('picks logged late: split by total picks; no picks at all: split equally; a code typed twice counts once', () => {
    const two = [lot('P', 'B1101', { knock_date: '2026-11-01' }), lot('Q', 'B1102', { knock_date: '2026-11-02' })]
    const late = attributeSales(two, [harv('x', 'P', '2026-11-25', 30), harv('y', 'Q', '2026-11-26', 10)], [sale('s', '2026-11-24', 8, 104000, ['B1101', 'B1102'])], [], FX)
    expect(late.byLot.get('P')!.soldKg).toBeCloseTo(6, 10)
    expect(late.byLot.get('Q')!.salesCrc).toBeCloseTo(26000, 6)
    const none = attributeSales(two, [], [sale('s', '2026-11-24', 8, 104000, ['B1101', 'B1102', 'B1101'])], [], FX)
    expect(none.byLot.get('P')!.soldKg).toBeCloseTo(4, 10)
    expect(none.byLot.get('Q')!.soldKg).toBeCloseTo(4, 10)
  })
  it('a run is credited with what the farm keeps: the IVA inside a sale is left out', () => {
    const one = [lot('P', 'B1101', { knock_date: '2026-11-01' })]
    // a restaurant: 8 kg x 13,000 = 104,000 + 13% IVA 13,520 = 117,520 paid; the run earns 104,000
    const top = attributeSales(one, [harv('x', 'P', '2026-11-20', 30)], [sale('s', '2026-11-24', 8, 117520, ['B1101'], { iva_crc: 13520 })], [], FX)
    expect(top.byLot.get('P')!.salesCrc).toBeCloseTo(104000, 6)
    expect(top.totalCrc).toBeCloseTo(104000, 6)
    // the market: 104,000 final with 11,965 of IVA inside; the run earns 92,035
    const inside = attributeSales(one, [harv('x', 'P', '2026-11-20', 30)], [sale('s', '2026-11-24', 8, 104000, ['B1101'], { channel: 'market', iva_crc: 11965 })], [], FX)
    expect(inside.byLot.get('P')!.salesCrc).toBeCloseTo(92035, 6)
  })
  it('no sales at all: no coverage figure, nothing loose', () => {
    const e = attributeSales(lots, harvests, [], [], FX)
    expect(e.coveragePct).toBeNull()
    expect(e.totalCrc).toBe(0)
    expect(e.byLot.size).toBe(0)
  })
})

// ---------------------------------------------------------------------------------------------

describe('room conditions over a window, hand-worked', () => {
  const day = '2026-10-21'
  const t = (time: string) => crToMs(day, time)
  it('each reading stands until the next, at most 60 minutes', () => {
    expect(HOLD_MIN).toBe(60)
    const idx = indexReadings([reading('r1', 'incubation', day, '08:00', 20), reading('r2', 'incubation', day, '08:30', 22), reading('r3', 'incubation', day, '11:00', 24)])
    const s = windowStat(idx.get('incubation'), 'temp', t('08:00'), t('12:00'))
    // 20 C for 30 min, 22 C for 60 min (then a gap), 24 C for 60 min: (600 + 1320 + 1440) / 150 = 22.4
    expect(s.mean).toBeCloseTo(22.4, 10)
    expect(s).toMatchObject({ min: 20, max: 24, n: 3, knownMin: 150 })
  })
  it('a reading from just before the window carries in; one after it is ignored', () => {
    const idx = indexReadings([reading('r0', 'incubation', day, '07:40', 18), reading('r1', 'incubation', day, '08:30', 22), reading('r9', 'incubation', day, '10:00', 40)])
    const s = windowStat(idx.get('incubation'), 'temp', t('08:00'), t('10:00'))
    // 18 C stands 08:00-08:30 (30 min, capped at 08:40 but the next reading comes first); 22 C stands 08:30-09:30 (60 min)
    expect(s.mean).toBeCloseTo((18 * 30 + 22 * 60) / 90, 10)
    expect(s).toMatchObject({ min: 18, max: 22, n: 2, knownMin: 90 })
  })
  it('a humidity-only line just before the window does not hide the temperature reading before it', () => {
    // found by the stress test: 18 C at 07:40, a humidity-only line at 07:55, 22 C at 08:30. Window 08:00-09:00.
    const idx = indexReadings([reading('r0', 'incubation', day, '07:40', 18), reading('rh', 'incubation', day, '07:55', null, 70), reading('r1', 'incubation', day, '08:30', 22)])
    const s = windowStat(idx.get('incubation'), 'temp', t('08:00'), t('09:00'))
    expect(s.mean).toBeCloseTo(20, 10) // 18 C for 30 min, 22 C for 30 min
    expect(s).toMatchObject({ min: 18, max: 22, n: 2, knownMin: 60 })
    // a reading more than 60 minutes before the window is too old to carry in
    const old = indexReadings([reading('r0', 'incubation', day, '06:50', 18), reading('r1', 'incubation', day, '08:30', 22)])
    expect(windowStat(old.get('incubation'), 'temp', t('08:00'), t('09:00'))).toMatchObject({ mean: 22, n: 1, knownMin: 30 })
  })
  it('no readings, an empty window or a place with no sensor: blanks, never zero', () => {
    const idx = indexReadings([reading('r1', 'incubation', day, '08:00', 20)])
    expect(windowStat(idx.get('fruiting'), 'temp', t('08:00'), t('12:00'))).toEqual({ mean: null, min: null, max: null, n: 0, knownMin: 0 })
    expect(windowStat(idx.get('incubation'), 'temp', t('12:00'), t('12:00')).mean).toBeNull()
    expect(windowStat(idx.get('incubation'), 'rh', t('08:00'), t('12:00')).mean).toBeNull() // temperature only
    expect(windowStat(idx.get('incubation'), 'temp', t('14:00'), t('15:00')).mean).toBeNull() // the last reading is too old
  })
  it('room summary: averages, hours outside the band, and how much of the window the readings cover', () => {
    const idx = indexReadings([reading('r1', 'incubation', day, '08:00', 20), reading('r2', 'incubation', day, '08:30', 22), reading('r3', 'incubation', day, '11:00', 24)])
    const r = roomStat(idx, 'incubation', t('08:00'), t('12:00'), DEFAULT_SENSOR_SETTINGS)!
    expect(r.temp.mean).toBeCloseTo(22.4, 10)
    // band 15-21 C: 22 C for 60 min and 24 C for 60 min are outside = 2 h
    expect(r.tempOutH).toBeCloseTo(2, 10)
    expect(r.coveragePct).toBeCloseTo(62.5, 10) // 150 of 240 minutes
    expect(r.days).toBeCloseTo(4 / 24, 10)
    expect(r.rh.mean).toBeNull()
    expect(roomStat(idx, 'incubation', t('12:00'), t('08:00'), DEFAULT_SENSOR_SETTINGS)).toBeNull()
    // no readings: no out-of-band figure either (unknown is not "0 hours out")
    expect(roomStat(idx, 'fruiting', t('08:00'), t('12:00'), DEFAULT_SENSOR_SETTINGS)!.tempOutH).toBeNull()
  })
  it('grid-down hours inside a run: clipped to the run, generator tests left out, an open cut runs to now', () => {
    const cut = (kind: 'cut' | 'test', down: string, up: string | null) => ({ kind, down_at: down, up_at: up })
    const from = Date.parse('2026-10-20T06:00:00Z')
    const to = Date.parse('2026-11-15T06:00:00Z')
    const now = Date.parse('2026-11-20T18:00:00Z')
    expect(gridDownHours([cut('cut', '2026-10-25T16:00:00Z', '2026-10-25T19:30:00Z')], from, to, now)).toEqual({ hours: 3.5, cuts: 1 })
    expect(gridDownHours([cut('test', '2026-10-25T16:00:00Z', '2026-10-25T19:30:00Z')], from, to, now)).toEqual({ hours: 0, cuts: 0 })
    expect(gridDownHours([cut('cut', '2026-10-20T04:00:00Z', '2026-10-20T07:00:00Z')], from, to, now)).toEqual({ hours: 1, cuts: 1 }) // 2 h of it were before the knock
    expect(gridDownHours([cut('cut', '2026-10-01T04:00:00Z', '2026-10-01T07:00:00Z')], from, to, now)).toEqual({ hours: 0, cuts: 0 })
    expect(gridDownHours([cut('cut', '2026-11-15T00:00:00Z', null)], from, to, now)).toEqual({ hours: 6, cuts: 1 }) // still out: counted to the end of the run
    expect(gridDownHours([cut('cut', 'junk', null)], from, to, now)).toEqual({ hours: 0, cuts: 0 })
  })
})

// ---------------------------------------------------------------------------------------------
// THE MOCK TRIAL: five runs from mix to money, every figure hand-worked.
// ---------------------------------------------------------------------------------------------

const TODAY = '2026-11-20'
const NOW = crToMs(TODAY, '12:00')
const S1: Strain = { id: 's1', species_key: 'blue-oyster', code: 'BO-01', name: null, source: null, active: true, notes: null }
const G1 = { id: 'g1', generation: 'G2', strain_id: 's1', grain_mix: 'MILLET' } as unknown as GrainRun
const C1 = { id: 'c1', kind: 'steam_box', unit_label: 'STEAM BOX', started_at: '2026-10-19T14:00:00Z', max_temp_f: 208, hold_min_190f: 600, hold_min_200f: 480, come_up_minutes: 180, f_value: 30, result: 'pass' } as unknown as CookRun
const LOTS: BlockLot[] = [
  // A: the full story. 50 knocked, 2 lost, moved 3 Nov, picked 12 and 14 Nov, spent.
  lot('A', 'B1020', { bag_count: 50, cook_run_id: 'c1', strain_id: 's1', grain_run_id: 'g1', to_fruiting_on: '2026-11-03', status: 'spent', knocked_by: 'jm', spawn_source: 'own-blue-oyster' }),
  // E: knocked 3 days ago, still incubating.
  lot('E', 'B1117', { knock_date: '2026-11-17', status: 'incubating', cook_run_id: 'c1' }),
  // L: every block lost on 2 Nov.
  lot('L', 'B1027', { knock_date: '2026-10-27', status: 'lost' }),
  // F: fruited and spent, but nobody logged the move day.
  lot('F', 'B1006', { knock_date: '2026-10-06', status: 'spent' }),
  // U: spent 5 days ago, most of it still in the cold store.
  lot('U', 'B1022', { knock_date: '2026-10-22', status: 'spent', to_fruiting_on: '2026-11-05' }),
]
const LOSSES: LotLoss[] = [
  { id: 'x1', block_lot_id: 'A', hazard_key: null, bag_count: 2, cause: null, noted_on: '2026-10-28', notes: null },
  { id: 'x2', block_lot_id: 'L', hazard_key: null, bag_count: 40, cause: null, noted_on: '2026-11-02', notes: null },
]
const HARV: Harvest[] = [harv('h1', 'A', '2026-11-12', 30), harv('h2', 'A', '2026-11-14', 14.4), harv('h3', 'F', '2026-10-30', 33), harv('h4', 'U', '2026-11-15', 20)]
const PINS: FlushLog[] = [{ id: 'p1', block_lot_id: 'A', flush: 1, pinned_on: '2026-11-08', notes: null }]
const SALES: Sale[] = [sale('s1', '2026-11-13', 28, 364000, ['B1020']), sale('s2', '2026-11-15', 12, 156000, ['B1020']), sale('s3', '2026-11-16', 5, 65000, ['B1022'])]
const WASTE: WasteEntry[] = [wasteRow('w1', '2026-11-16', 3, ['B1020'])]
const MIXES: SubstrateMix[] = [mix('m1', { cook_run_id: 'c1', dry_kg: 40, water_l: 60, squeeze: 'right' })]
const READINGS: Reading[] = [
  reading('r1', 'incubation', '2026-10-21', '08:00', 20), reading('r2', 'incubation', '2026-10-21', '08:30', 22), reading('r3', 'incubation', '2026-10-21', '11:00', 24),
  reading('r4', 'fruiting', '2026-11-05', '09:00', 17, 90, 800), reading('r5', 'fruiting', '2026-11-05', '09:30', 18, 86, 1000),
]
const CUTS = [
  { id: 'k1', kind: 'cut', down_at: '2026-10-25T16:00:00Z', up_at: '2026-10-25T19:30:00Z' },
  { id: 'k2', kind: 'test', down_at: '2026-10-26T16:00:00Z', up_at: '2026-10-26T17:00:00Z' },
  { id: 'k3', kind: 'cut', down_at: '2026-10-01T16:00:00Z', up_at: '2026-10-01T18:00:00Z' },
] as unknown as PowerCut[]
const cost = (id: string, total: number, blocks: number): LotCost => ({
  key: id, label: id, blocks, alive: blocks, kg: 0, kgBasis: 'NONE', hours: 0, total, perBlock: total / blocks, perKg: null, usd: total / 500, fx: 500, partial: false,
  lot: { id, lot_code: id, species_key: 'blue-oyster', bag_count: blocks, knock_date: '2026-10-20', status: 'spent' },
  parts: {
    consumables: { crc: total * 0.6, basis: 'ACTUAL', notes: [] }, cook: { crc: total * 0.1, basis: 'ACTUAL', notes: [] }, room: { crc: total * 0.3, basis: 'ESTIMATE', notes: [] },
    labour: { crc: 0, basis: 'NONE', notes: [] }, wear: { crc: 0, basis: 'NONE', notes: [] },
  },
})
const LEDGER = { weeks: [{ week: '2026-10-19', lots: [cost('A', 150000, 50), cost('L', 100000, 40), cost('U', 120000, 40), cost('E', 120000, 40)], species: [], all: cost('ALL', 0, 1) }], species: [], months: [], unallocated: { consumables: 0, cook: 0, labourHours: 0 } } as unknown as Ledger

const input = (o: Partial<RunInput> = {}): RunInput => ({
  recs: allRecords(LOTS, LOSSES, HARV, PINS), losses: LOSSES, harvests: HARV, strains: [S1], grainRuns: [G1], cooks: [C1], mixes: MIXES, sales: SALES, waste: WASTE,
  readings: indexReadings(READINGS), sensorSettings: DEFAULT_SENSOR_SETTINGS, cuts: CUTS, ledger: LEDGER, fxRate: FX, today: TODAY, now: NOW, ...o,
})
const val = (r: ReturnType<typeof buildRuns>['runs'][number], id: string) => runValue(r, RUN_VAR.get(id)!)

describe('mock trial: five runs from mix to money', () => {
  const book = buildRuns(input())
  const by = (id: string) => book.runs.find((r) => r.id === id)!
  const A = by('A')

  it('newest knock first', () => {
    expect(book.runs.map((r) => r.code)).toEqual(['B1117', 'B1027', 'B1022', 'B1020', 'B1006'])
  })
  it('run A inputs: cook, mix, strain, grain, spawn', () => {
    expect(val(A, 'blocks')).toBe(50)
    expect(val(A, 'hydration')).toBeCloseTo(60, 10)
    expect(A.hyd).toMatchObject({ basis: 'WEIGHTS', link: 'COOK RUN', squeeze: 'right' })
    expect(val(A, 'cookMax')).toBe(208)
    expect(val(A, 'hold190')).toBe(600)
    expect(val(A, 'hold200')).toBe(480)
    expect(val(A, 'comeUp')).toBe(180)
    expect(val(A, 'fValue')).toBe(30)
    expect(RUN_DIM.get('strain')!.get(A)).toBe('BO-01')
    expect(RUN_DIM.get('grain')!.get(A)).toBe('MILLET')
    expect(RUN_DIM.get('spawnKind')!.get(A)).toBe('OWN')
    expect(RUN_DIM.get('cook')!.get(A)).toBe('2026-10-19 STEAM BOX')
    expect(RUN_DIM.get('worker')!.get(A)).toBe('JM')
    expect(RUN_DIM.get('squeeze')!.get(A)).toBe('RIGHT')
    expect(A.week).toBe('2026-10-19') // Monday of the knock week
    expect(A.month).toBe('2026-10')
  })
  it('run A conditions: 14 days incubating, 11 fruiting, room averages over its own days', () => {
    expect(A).toMatchObject({ startDay: '2026-10-20', moveDay: '2026-11-03', endDay: '2026-11-14', incDays: 14, fruitDays: 11 })
    expect(val(A, 'incDays')).toBe(14)
    expect(val(A, 'fruitDays')).toBe(11)
    expect(val(A, 'incTemp')).toBeCloseTo(22.4, 10) // hand-worked above
    expect(val(A, 'incTempMax')).toBe(24)
    expect(val(A, 'incOutH')).toBeCloseTo(2, 10)
    expect(val(A, 'incCo2')).toBeNull() // no CO2 sensor in incubation: blank
    // fruiting: 17 C / 90% / 800 ppm for 30 min, then 18 C / 86% / 1000 ppm for 60 min
    expect(val(A, 'fruitTemp')).toBeCloseTo((17 * 30 + 18 * 60) / 90, 10)
    expect(val(A, 'fruitTempMax')).toBe(18)
    expect(val(A, 'fruitRh')).toBeCloseTo((90 * 30 + 86 * 60) / 90, 10)
    expect(val(A, 'fruitRhMin')).toBe(86)
    expect(val(A, 'fruitCo2')).toBeCloseTo((800 * 30 + 1000 * 60) / 90, 10)
    expect(val(A, 'fruitOutH')).toBe(0)
    // one 3.5 h cut inside the run; the generator test and the cut before the knock do not count
    expect(val(A, 'gridDownH')).toBeCloseTo(3.5, 10)
    expect(A.cuts).toBe(1)
  })
  it('run A results: 48 blocks alive, 44.4 kg, BE 50.98%', () => {
    const dry = 48 * 4 * 0.45359237 // 87.0898 kg
    expect(val(A, 'contam')).toBeCloseTo(4, 10) // 2 of 50
    expect(val(A, 'daysToPin')).toBe(19)
    expect(val(A, 'daysToPick')).toBe(23)
    expect(val(A, 'kg')).toBeCloseTo(44.4, 10)
    expect(val(A, 'kgPerBlock')).toBeCloseTo(0.925, 10)
    expect(val(A, 'be')).toBeCloseTo((44.4 / dry) * 100, 8)
    expect(val(A, 'be')).toBeCloseTo(50.98, 2)
  })
  it('run A money: cost 150,000, sales 520,000, profit 370,000', () => {
    expect(val(A, 'cost')).toBe(150000)
    expect(val(A, 'costPerBlock')).toBe(3000)
    expect(val(A, 'costPerKg')).toBeCloseTo(150000 / 44.4, 8) // 3,378.38
    expect(val(A, 'sales')).toBe(520000)
    expect(val(A, 'pricePerKg')).toBe(13000)
    expect(val(A, 'soldPct')).toBeCloseTo((40 / 44.4) * 100, 8) // 90.09%
    expect(val(A, 'wasteKg')).toBe(3)
    expect(A.unsoldKg).toBeCloseTo(1.4, 10) // 44.4 - 40 - 3
    expect(val(A, 'profit')).toBe(370000)
    expect(A.profitUsd).toBeCloseTo(520000 / 500 - 300, 8) // US$ 740 at each record's own day
    expect(val(A, 'profitPerBlock')).toBe(7400)
    expect(val(A, 'margin')).toBeCloseTo((370000 / 520000) * 100, 8) // 71.15%
    expect(A.costBasis).toBe('MIXED') // supplies and cook logged, room energy estimated
    expect(A.final).toBe(true)
    expect(A.settled).toBe(true) // 1.4 kg of 44.4 unaccounted = 3.2%, under 5%
  })
  it('a run still growing: what is known shows, results and money stay blank', () => {
    const E = by('E')
    expect(E).toMatchObject({ final: false, settled: false, endDay: TODAY, moveDay: null, incDays: 3, fruitDays: null })
    expect(val(E, 'hydration')).toBeCloseTo(60, 10)
    expect(val(E, 'incDays')).toBeNull() // not known until it moves
    expect(val(E, 'be')).toBeNull()
    expect(val(E, 'kg')).toBeNull()
    expect(val(E, 'cost')).toBeNull()
    expect(val(E, 'profit')).toBeNull()
    expect(runValueSoFar(E, RUN_VAR.get('profit')!)).toBe(-120000) // the RUN SHEET shows it dim, marked SO FAR
    expect(E.fruit).toBeNull()
  })
  it('a lost run: 100% lost, 0 kg, no BE, the whole cost is the loss', () => {
    const L = by('L')
    expect(L).toMatchObject({ final: true, settled: true, endDay: '2026-11-02', incDays: 6 })
    expect(val(L, 'contam')).toBe(100)
    expect(val(L, 'kg')).toBe(0)
    expect(val(L, 'be')).toBeNull()
    expect(val(L, 'sales')).toBe(0)
    expect(val(L, 'profit')).toBe(-100000)
    expect(val(L, 'margin')).toBeNull()
    expect(val(L, 'pricePerKg')).toBeNull()
  })
  it('a run with no move day logged: yield shows, the room columns stay blank; no cost on file: money blank', () => {
    const F = by('F')
    expect(F).toMatchObject({ final: true, moveDay: null, incDays: null, fruitDays: null, inc: null, fruit: null, cost: null, profit: null })
    expect(val(F, 'kgPerBlock')).toBeCloseTo(33 / 40, 10)
    expect(val(F, 'incTemp')).toBeNull()
    expect(val(F, 'cost')).toBeNull()
    expect(val(F, 'profit')).toBeNull()
    expect(F.costBasis).toBe('NONE')
  })
  it('a finished run with kilos still unsold: its money waits 14 days', () => {
    const U = by('U')
    expect(U.final).toBe(true)
    expect(U.unsoldKg).toBeCloseTo(15, 10)
    expect(U.settled).toBe(false) // 5 days since the last pick, 75% unaccounted for
    expect(val(U, 'be')).not.toBeNull() // growing figures count
    expect(val(U, 'profit')).toBeNull() // money does not, yet
    expect(SETTLE_DAYS).toBe(14)
    const later = buildRuns(input({ today: '2026-11-29', now: crToMs('2026-11-29', '12:00') })).runs.find((r) => r.id === 'U')!
    expect(later.settled).toBe(true)
    expect(val(later, 'profit')).toBe(65000 - 120000)
    const dayBefore = buildRuns(input({ today: '2026-11-28', now: crToMs('2026-11-28', '12:00') })).runs.find((r) => r.id === 'U')!
    expect(dayBefore.settled).toBe(false)
  })
  it('sales coverage: every colón reached a run', () => {
    expect(book.attribution.totalCrc).toBe(585000)
    expect(book.attribution.coveragePct).toBe(100)
    expect(book.attribution.loose.sales).toBe(0)
  })
  it('no ledger, no readings, no mixes: the same runs, with blanks', () => {
    const bare = buildRuns(input({ ledger: null, readings: indexReadings([]), mixes: [], cuts: [] })).runs.find((r) => r.id === 'A')!
    expect(val(bare, 'be')).toBeCloseTo(50.98, 2)
    expect(val(bare, 'hydration')).toBeNull()
    expect(val(bare, 'incTemp')).toBeNull()
    expect(val(bare, 'incOutH')).toBeNull()
    expect(val(bare, 'gridDownH')).toBe(0)
    expect(val(bare, 'cost')).toBeNull()
    expect(val(bare, 'profit')).toBeNull()
    expect(val(bare, 'sales')).toBe(520000)
  })
  it('the export has one line per run and every column, blanks left blank', () => {
    const rows = runSheetRows(book.runs, () => 'BLUE OYSTER')
    expect(rows.length).toBe(5)
    const a = rows.find((r) => r.lot_code === 'B1020')!
    for (const v of RUN_VARS) expect(v.id in a, v.id).toBe(true)
    expect(a).toMatchObject({ species: 'BLUE OYSTER', knock_date: '2026-10-20', end_date: '2026-11-14', growing_over: true, money_settled: true, hydration: 60, be: 50.982, profit: 370000, sales_usd: 1040, cost_usd: 300, strain: 'BO-01', hydration_basis: 'WEIGHTS / COOK RUN', cost_basis: 'MIXED' })
    const f = rows.find((r) => r.lot_code === 'B1006')!
    expect(f.incTemp).toBe('')
    expect(f.cost).toBe('')
    expect(f.cost_usd).toBe('')
  })
  it('column definitions are sane: unique ids, short heads fit a phone column, money is formatted in colones', () => {
    expect(new Set(RUN_VARS.map((v) => v.id)).size).toBe(RUN_VARS.length)
    expect(new Set(RUN_VARS.map((v) => v.label)).size).toBe(RUN_VARS.length)
    expect(new Set(RUN_VARS.map((v) => v.short)).size).toBe(RUN_VARS.length)
    for (const v of RUN_VARS) {
      expect(v.short.length, v.id).toBeLessThanOrEqual(8)
      expect(v.step, v.id).toBeGreaterThan(0)
    }
    expect(fmtVar(RUN_VAR.get('profit')!, -1234567.4)).toBe('-₡1,234,567')
    expect(fmtVar(RUN_VAR.get('be')!, 50.9823)).toBe('51.0')
    expect(fmtVar(RUN_VAR.get('be')!, null)).toBe('-')
    expect(RUN_GUESSES.length).toBeGreaterThan(8)
  })
})

// ---------------------------------------------------------------------------------------------

describe('the mix log through the store: history, undo, backup', () => {
  const log = (st: Store) => st.rows<EditEntry & Row>(EDIT_LOG)
  it('save, change, refuse, delete, undo, and a backup that brings every figure back', async () => {
    const st = new Store(new MemoryBackend())
    await st.ensure(EDIT_LOG)
    const m1 = await st.action('MIX SAVED', () => saveMix(st, { mixed_on: '2026-10-19', cook_run_id: 'c1', recipe: ' 60:40 sawdust:soy hull ', dry_kg: 40.004, water_l: 60, measured_pct: null, method: null, squeeze: 'right', who: 'jm ', notes: '  first   batch ' }, TODAY))
    expect(m1).toMatchObject({ recipe: '60:40 SAWDUST:SOY HULL', dry_kg: 40, water_l: 60, measured_pct: null, method: null, who: 'JM', notes: 'first batch' })
    expect(st.rows(MIX_TABLE).length).toBe(1)
    // change it: a measured figure comes in
    const m2 = await st.action('MIX CHANGED', () => saveMix(st, { ...m1, measured_pct: 61.26, method: 'oven' }, TODAY))
    expect(m2.id).toBe(m1.id)
    expect(m2.created_at).toBe(m1.created_at)
    expect(m2.measured_pct).toBe(61.3)
    expect(mixHydration(st.rows<SubstrateMix>(MIX_TABLE)[0])).toMatchObject({ pct: 61.3, basis: 'MEASURED' })
    // refused in plain words, nothing written
    await expect(st.action('BAD', () => saveMix(st, { ...m1, id: null, mixed_on: '2026-12-25' }, TODAY))).rejects.toThrow(/FUTURE/)
    await expect(st.action('BAD', () => saveMix(st, { ...m1, id: 'gone' }, TODAY))).rejects.toThrow(/NO LONGER ON FILE/)
    await expect(deleteMix(st, 'gone')).rejects.toThrow(/NO LONGER ON FILE/)
    expect(st.rows(MIX_TABLE).length).toBe(1)
    // every write is in the edit history, under its label
    const labels = log(st).map((e) => e.label)
    expect(labels).toContain('MIX SAVED')
    expect(labels).toContain('MIX CHANGED')
    expect(log(st).filter((e) => e.table_name === MIX_TABLE).length).toBe(2)
    // delete, then undo brings it back exactly
    // (the store re-stamps updated_at on an undo, as it does for every table)
    const snap = () => JSON.stringify(st.rows(MIX_TABLE).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'updated_at'))))
    const before = snap()
    await st.action('MIX DELETED', () => deleteMix(st, m1.id))
    expect(st.rows(MIX_TABLE).length).toBe(0)
    expect(await st.undo()).toBe('MIX DELETED')
    expect(snap()).toBe(before)
    // undo the change too: back to the weights-only mix
    expect(await st.undo()).toBe('MIX CHANGED')
    expect(mixHydration(st.rows<SubstrateMix>(MIX_TABLE)[0])).toMatchObject({ pct: 60, basis: 'WEIGHTS' })
    // backup on this device, restore on a new one: the run sheet reads the same
    await st.put('block_lots', LOTS as unknown as Row[])
    const json = await st.exportJson()
    const st2 = new Store(new MemoryBackend())
    await st2.importJson(json)
    const bare = (x: Store) => x.rows(MIX_TABLE).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'updated_at')))
    expect(bare(st2)).toEqual(bare(st))
    expect(bare(st2).length).toBe(1)
    const hyd = (s: Store) => {
      const h = lotHydration(LOTS[0], s.rows<SubstrateMix>(MIX_TABLE))
      return { pct: h.pct, basis: h.basis, link: h.link, squeeze: h.squeeze, n: h.mixes.length }
    }
    expect(hyd(st2)).toEqual(hyd(st))
    expect(hyd(st2)).toEqual({ pct: 60, basis: 'WEIGHTS', link: 'COOK RUN', squeeze: 'right', n: 1 })
  })
})

describe('inputs added from the gap check: core temperature at the knock, grain soak and simmer, batch numbers', () => {
  const run = (o: Partial<RunInput>) => buildRuns(input(o)).runs.find((r) => r.id === 'A')!
  it('they reach the run sheet as columns and groups, blank when not typed', () => {
    const lots = LOTS.map((l) => (l.id === 'A' ? { ...l, knock_core_c: 29.5, bag_batch: 'UB-2211' } : l))
    const g = { ...G1, soak_hours: 12, simmer_min: 15, grain_batch: 'MIJO 0425' } as GrainRun
    const mixes = [mix('m1', { cook_run_id: 'c1', dry_kg: 40, water_l: 60, batch_no: 'PEL-88' }), mix('m2', { cook_run_id: 'c1', dry_kg: 20, water_l: 30, batch_no: 'PEL-88' })]
    const A = run({ recs: allRecords(lots, LOSSES, HARV, PINS), grainRuns: [g], mixes })
    expect(val(A, 'knockCore')).toBe(29.5)
    expect(val(A, 'soakH')).toBe(12)
    expect(val(A, 'simmerMin')).toBe(15)
    expect(RUN_DIM.get('bagBatch')!.get(A)).toBe('UB-2211')
    expect(RUN_DIM.get('grainBatch')!.get(A)).toBe('MIJO 0425')
    expect(RUN_DIM.get('subBatch')!.get(A)).toBe('PEL-88') // two mixes, same batch: named once
    const bare = run({})
    for (const id of ['knockCore', 'soakH', 'simmerMin']) expect(val(bare, id)).toBeNull()
    for (const id of ['bagBatch', 'grainBatch', 'subBatch']) expect(RUN_DIM.get(id)!.get(bare)).toBeNull()
  })
  it('samples are their own column, not waste, and still count as accounted for', () => {
    const A = run({ waste: [{ ...WASTE[0], route: 'sample' } as WasteEntry] })
    expect(val(A, 'sampleKg')).toBeCloseTo(3, 10)
    expect(val(A, 'wasteKg')).toBeCloseTo(0, 10)
    const B = run({})
    expect(val(B, 'wasteKg')).toBeCloseTo(3, 10)
    expect(val(B, 'sampleKg')).toBeCloseTo(0, 10)
    expect(A.unsoldKg).toBeCloseTo(B.unsoldKg, 10)
  })
  it('batch numbers are cleaned: upper case, single spaces, 40 characters, blank = none', () => {
    expect(cleanBatch('  ub   2211 ')).toBe('UB 2211')
    expect(cleanBatch('')).toBeNull()
    expect(cleanBatch(null)).toBeNull()
    expect(cleanBatch('x'.repeat(60))!.length).toBe(40)
  })
  it('grain soak and simmer: refused out of range or not a number, rounded, blank clears', () => {
    const g = G1
    expect(grainRunInputs(g, { soak_hours: 11.96, simmer_min: 14.6, grain_batch: ' a1 ' })).toMatchObject({ soak_hours: 12, simmer_min: 15, grain_batch: 'A1', grain_mix: 'MILLET' })
    expect(() => grainRunInputs(g, { soak_hours: 80 })).toThrow(/0 TO 72/)
    expect(() => grainRunInputs(g, { soak_hours: Number('abc') })).toThrow(/0 TO 72/)
    expect(() => grainRunInputs(g, { simmer_min: -1 })).toThrow(/0 TO 180/)
    expect(grainRunInputs({ ...g, soak_hours: 8 } as GrainRun, { soak_hours: null }).soak_hours).toBeNull()
    expect(grainRunInputs({ ...g, soak_hours: 8 } as GrainRun, {}).soak_hours).toBe(8) // untouched when not given
  })
  it('core temperature and bag batch on a lot: saved in one undo step, refused out of range, undo restores', async () => {
    const st = new Store(new MemoryBackend())
    await st.ensure(EDIT_LOG)
    await st.put('block_lots', LOTS[0] as unknown as Row)
    await st.action('LOT SAVED', () => setLotPlace(st, LOTS[0], { knock_core_c: 33.26, bag_batch: 'ub-1' }))
    const after = st.rows<BlockLot>('block_lots')[0]
    expect(after).toMatchObject({ knock_core_c: 33.3, bag_batch: 'UB-1', lot_code: 'B1020', bag_count: LOTS[0].bag_count })
    await expect(st.action('BAD', () => setLotPlace(st, after, { knock_core_c: 70 }))).rejects.toThrow(/5 TO 60/)
    expect(st.rows<BlockLot>('block_lots')[0].knock_core_c).toBe(33.3)
    expect(await st.undo()).toBe('LOT SAVED')
    expect(st.rows<BlockLot>('block_lots')[0].knock_core_c ?? null).toBeNull()
    // and through a backup
    await st.action('LOT SAVED', () => setLotPlace(st, st.rows<BlockLot>('block_lots')[0], { knock_core_c: 30 }))
    const st2 = new Store(new MemoryBackend())
    await st2.importJson(await st.exportJson())
    expect(st2.rows<BlockLot>('block_lots')[0].knock_core_c).toBe(30)
  })
  it('the mix log keeps the substrate batch number', async () => {
    const st = new Store(new MemoryBackend())
    const m = await st.action('MIX SAVED', () => saveMix(st, { mixed_on: '2026-10-19', cook_run_id: null, recipe: null, dry_kg: null, water_l: null, measured_pct: null, method: null, squeeze: 'right', batch_no: ' pel 88 ', who: null, notes: null }, TODAY))
    expect(m.batch_no).toBe('PEL 88')
  })
})

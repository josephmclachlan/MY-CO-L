// Supplier batch numbers in TRACE AND RECALL: one bad sack or box leads to every lot it went into and every buyer.
import { describe, expect, it } from 'vitest'
import type { Item, Move } from './cargo'
import type { SubstrateMix } from './runs'
import type { BlockLot, GrainRun } from './xeno'
import type { Sale } from './trade'
import { recallList } from './money'
import { batchDeliveries, batchKey, knownBatches, lotBatches, lotsOfBatch } from './batchtrace'

const mix = (id: string, o: Partial<SubstrateMix> = {}): SubstrateMix => ({
  id, mixed_on: '2026-10-19', cook_run_id: null, recipe: null, dry_kg: null, water_l: null, measured_pct: null, method: null, squeeze: null, who: null, notes: null, ...o,
})
const lot = (id: string, code: string, o: Partial<BlockLot> = {}): BlockLot => ({
  id, lot_code: code, species_key: 'blue-oyster', strain_id: null, grain_run_id: null, g2_bags_used: null, bag_count: 40, knock_date: '2026-10-20', status: 'fruiting', notes: null, ...o,
})
const grain = (id: string, o: Partial<GrainRun> = {}) => ({ id, generation: 'G2', strain_id: 's1', inoculated_on: '2026-10-01', parent_grain_run_id: null, ...o }) as unknown as GrainRun
const sale = (id: string, day: string, buyer: string, kg: number, codes: string[]): Sale => ({
  id, sold_on: day, buyer, channel: 'restaurant', species_key: 'blue-oyster', form: 'fresh', grade: 'A', kg, amount_crc: kg * 13000, lot_codes: codes, notes: null,
})
const move = (id: string, item: string, day: string, qty: number, batch: string | null, reason = 'delivery'): Move => ({ id, item_id: item, moved_at: `${day}T15:00:00.000Z`, qty, reason, run_ref: null, batch_no: batch, notes: null })
const ITEMS = [{ id: 'i1', name: 'Soy hulls', unit: 'kg' }, { id: 'i2', name: 'Grow bags', unit: 'bag' }] as Item[]

// Farm: cook c1 took two mixes (one sack batch each); lot A and lot B were steamed in c1; lot C has no cook link
// and was knocked the day after an unlinked mix; lot D is three weeks later with nothing typed.
const MIXES = [
  mix('m1', { cook_run_id: 'c1', batch_no: 'PEL-88' }),
  mix('m2', { cook_run_id: 'c1', batch_no: 'soy  0425 ' }),
  mix('m3', { mixed_on: '2026-10-26', batch_no: 'PEL-90' }),
]
const G1 = grain('g1', { generation: 'G1', grain_batch: 'MIJO 0425' })
const G2 = grain('g2', { parent_grain_run_id: 'g1', grain_batch: 'AVENA 7' })
const LOTS = [
  lot('A', 'B1020', { cook_run_id: 'c1', bag_batch: 'UB-2211', grain_run_id: 'g2' }),
  lot('B', 'L1020', { cook_run_id: 'c1', bag_batch: 'UB-2212' }),
  lot('C', 'B1027', { knock_date: '2026-10-27', bag_batch: 'ub-2211' }),
  lot('D', 'B1117', { knock_date: '2026-11-17' }),
]

describe('supplier batches on a lot', () => {
  it('lists substrate, grow bag and grain batches, each once, cleaned the same way', () => {
    expect(lotBatches(LOTS[0], [G1, G2], MIXES)).toEqual([
      { kind: 'SUBSTRATE', no: 'PEL-88' },
      { kind: 'SUBSTRATE', no: 'SOY 0425' },
      { kind: 'GROW BAGS', no: 'UB-2211' },
      { kind: 'GRAIN', no: 'AVENA 7' },
      { kind: 'GRAIN', no: 'MIJO 0425' }, // the master's grain sack counts too
    ])
    expect(lotBatches(LOTS[2], [G1, G2], MIXES)).toEqual([{ kind: 'SUBSTRATE', no: 'PEL-90' }, { kind: 'GROW BAGS', no: 'UB-2211' }]) // mix found by day
    expect(lotBatches(LOTS[3], [G1, G2], MIXES)).toEqual([])
  })
  it('batchKey ignores case and extra spaces', () => {
    expect(batchKey(' pel  88 ')).toBe('PEL 88')
    expect(batchKey(null)).toBe('')
  })
})

describe('recall by supplier batch', () => {
  const codes = (no: string) => lotsOfBatch(no, LOTS, [G1, G2], MIXES).map((l) => l.lot_code)
  it('a substrate sack reaches every lot steamed with that mix', () => {
    expect(codes('pel-88')).toEqual(['B1020', 'L1020'])
    expect(codes('PEL-90')).toEqual(['B1027'])
  })
  it('a box of grow bags reaches every lot bagged from it, whatever the case typed', () => {
    expect(codes('UB-2211')).toEqual(['B1020', 'B1027'])
  })
  it('a grain sack reaches the lots knocked from its bags and from the bags made off its master', () => {
    expect(codes('MIJO 0425')).toEqual(['B1020'])
    expect(codes('AVENA 7')).toEqual(['B1020'])
  })
  it('an unknown or empty number reaches nothing', () => {
    expect(codes('NOPE')).toEqual([])
    expect(codes('  ')).toEqual([])
  })
  it('feeds the buyer list: who got product from the bad sack', () => {
    const sales = [sale('s1', '2026-11-10', 'CASA VERDE', 4, ['B1020']), sale('s2', '2026-11-12', 'HOTEL AZUL', 2, ['L1020']), sale('s3', '2026-11-20', 'SODA LIDIA', 3, ['B1027'])]
    const r = recallList(sales, lotsOfBatch('PEL-88', LOTS, [G1, G2], MIXES))
    expect(r.codes).toEqual(['B1020', 'L1020'])
    expect(r.rows.map((x) => x.buyer)).toEqual(['CASA VERDE', 'HOTEL AZUL'])
    expect(r.rows.reduce((t, x) => t + x.kg, 0)).toBe(6)
  })
})

describe('batches on record', () => {
  const MOVES = [move('d1', 'i1', '2026-10-15', 100, 'soy 0425'), move('d2', 'i2', '2026-10-10', 500, 'UB-2211'), move('u1', 'i1', '2026-10-19', -40, 'SOY 0425', 'use'), move('d3', 'i1', '2026-11-25', 100, 'SOY 0611'), move('d4', 'i1', '2026-11-01', 50, null)]
  it('deliveries with a batch number, newest first; uses and blank batches left out', () => {
    expect(batchDeliveries(MOVES, ITEMS).map((d) => `${d.day} ${d.no} ${d.item} ${d.qty}`)).toEqual(['2026-11-25 SOY 0611 Soy hulls 100', '2026-10-15 SOY 0425 Soy hulls 100', '2026-10-10 UB-2211 Grow bags 500'])
  })
  it('joins deliveries, mixes, lots and grain into one list with the lots each reached', () => {
    const k = knownBatches(LOTS, [G1, G2], MIXES, MOVES, ITEMS)
    const by = new Map(k.map((x) => [x.no, x]))
    expect(k[0].no).toBe('SOY 0611') // newest
    expect(by.get('SOY 0611')!.lots).toBe(0) // delivered, still on the shelf
    expect(by.get('SOY 0425')).toMatchObject({ lots: 2, seen: ['DELIVERY 2026-10-15 SOY HULLS', 'SUBSTRATE MIX'] })
    expect(by.get('UB-2211')).toMatchObject({ lots: 2, day: '2026-10-27' })
    expect(by.get('MIJO 0425')!.lots).toBe(1)
    expect(k.length).toBe(8) // SOY 0611, SOY 0425, UB-2211, UB-2212, PEL-88, PEL-90, MIJO 0425, AVENA 7
  })
  it('an empty farm has none', () => {
    expect(knownBatches([], [], [], [], [])).toEqual([])
  })
})

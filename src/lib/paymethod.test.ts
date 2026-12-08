import { describe, expect, it } from 'vitest'
import { cleanSources, filterBySource, fromFirstSale, sourceMonths, sourceOf, sourceTotals, sourceVariance } from './paymethod'
import { saleRow } from './saleRow'
import { books, mergeMoney } from './money'
import { markPaid, setPayMethod } from './moneyActions'

const S = (id: string, sold_on: string, amount_crc: number, pay_method: string | null, notes: string | null = null) => ({ id, sold_on, amount_crc, pay_method, notes })

describe('payment method of a sale', () => {
  it('reads the field, else the old Daily notes, else not set', () => {
    expect(sourceOf(S('a', '2026-12-01', 1, 'card'))).toBe('card')
    expect(sourceOf(S('a', '2026-12-01', 1, null, 'PAID BY SINPE'))).toBe('sinpe')
    expect(sourceOf(S('a', '2026-12-01', 1, null, 'paid in cash, thanks'))).toBe('cash')
    expect(sourceOf(S('a', '2026-12-01', 1, 'bitcoin'))).toBe('unset')
    expect(sourceOf(S('a', '2026-12-01', 1, null))).toBe('unset')
  })
  it('cleans a saved filter: unknowns out, order fixed, everything picked = all', () => {
    expect(cleanSources(['card', 'cash', 'card', 'nope'])).toEqual(['cash', 'card'])
    expect(cleanSources('x')).toEqual([])
    expect(cleanSources(['cash', 'sinpe', 'card', 'transfer', 'unset'])).toEqual([])
  })
  it('filters, and an empty filter keeps the same array', () => {
    const all = [S('1', '2026-12-01', 100, 'cash'), S('2', '2026-12-02', 200, 'sinpe'), S('3', '2026-12-03', 300, null)]
    expect(filterBySource(all, [])).toBe(all)
    expect(filterBySource(all, ['cash']).map((s) => s.id)).toEqual(['1'])
    expect(filterBySource(all, ['sinpe', 'unset']).map((s) => s.id)).toEqual(['2', '3'])
  })
  it('totals by source in a window, with shares', () => {
    const all = [S('1', '2026-12-01', 100, 'cash'), S('2', '2026-12-02', 300, 'sinpe'), S('3', '2026-11-30', 999, 'card')]
    const t = sourceTotals(all, '2026-12-01', '2026-12-31')
    expect(t).toEqual([
      { source: 'cash', n: 1, crc: 100, pct: 25 },
      { source: 'sinpe', n: 1, crc: 300, pct: 75 },
    ])
  })
})

describe('months and variance', () => {
  const sales = [
    S('a', '2026-10-05', 100_000, 'cash'),
    S('b', '2026-10-06', 100_000, 'sinpe'),
    S('c', '2026-11-05', 300_000, 'cash'),
    S('d', '2026-11-09', 100_000, 'sinpe'),
    S('e', '2026-12-02', 50_000, 'cash'),
    S('f', '2026-12-03', 150_000, 'card'),
    S('g', '2027-01-01', 999, 'cash'),
  ]
  const rows = sourceMonths(sales, ['2026-09', '2026-10', '2026-11', '2026-12'])
  it('adds each month by source, outside months left out', () => {
    expect(rows.map((r) => r.total)).toEqual([0, 200_000, 400_000, 200_000])
    expect(rows[2].by).toEqual({ cash: 300_000, sinpe: 100_000, card: 0, transfer: 0, unset: 0 })
  })
  it('compares the last month with the average of earlier months that had sales', () => {
    const v = sourceVariance(rows)
    const cash = v.find((x) => x.source === 'cash')!
    // Before: Oct 100k, Nov 300k -> avg 200k (Sep had no sales, so it is not averaged in). Now 50k.
    expect(cash).toMatchObject({ now: 50_000, avg: 200_000, diff: -150_000, diffPct: -75, sharePct: 25, low: 50_000, high: 300_000 })
    // Share before: 400k of 600k = 66.7%. Now 25% -> -41.7 pts.
    expect(cash.shareBefore).toBeCloseTo(66.667, 2)
    expect(cash.shareMove).toBeCloseTo(-41.667, 2)
    const card = v.find((x) => x.source === 'card')!
    expect(card).toMatchObject({ now: 150_000, avg: 0, diffPct: null, sharePct: 75 })
    expect(v.map((x) => x.source)).toEqual(['cash', 'sinpe', 'card'])
  })
  it('no rows, no months with money', () => {
    expect(sourceVariance([])).toEqual([])
    expect(sourceVariance(sourceMonths([], ['2026-12']))).toEqual([])
  })
})

describe('saving the method', () => {
  it('saleRow stores it, but not on an owed sale', () => {
    const base = { day: '2026-12-08', channel: 'market' as const, species: 'blue-oyster', form: 'fresh' as const, kg: 1, pricePerKg: 13000, ivaMode: 'none' as const, ivaPct: 13, existing: [] }
    expect(saleRow({ ...base, payMethod: 'card' }).pay_method).toBe('card')
    expect(saleRow({ ...base, buyer: 'X', owed: true, payMethod: 'card' }).pay_method).toBeNull()
    expect(saleRow(base).pay_method).toBeNull()
  })
  it('markPaid can set it, setPayMethod changes it and writes only what changes', async () => {
    const rows: Record<string, unknown>[] = [
      { id: 's1', sold_on: '2026-12-01', pay_status: 'owed', amount_crc: 1, pay_method: null },
      { id: 's2', sold_on: '2026-12-01', pay_status: 'paid', amount_crc: 1, pay_method: 'cash' },
    ]
    let puts = 0
    const store = {
      ensure: async () => undefined,
      rows: () => rows,
      put: async (_t: string, r: Record<string, unknown> | Record<string, unknown>[]) => {
        puts++
        for (const x of Array.isArray(r) ? r : [r]) rows[rows.findIndex((y) => y.id === x.id)] = x
      },
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await markPaid(store as any, ['s1'], '2026-12-05', 'transfer')
    expect(rows[0]).toMatchObject({ pay_status: 'paid', paid_on: '2026-12-05', pay_method: 'transfer' })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(await setPayMethod(store as any, ['s1', 's2'], 'cash')).toBe(1)
    expect(rows[0].pay_method).toBe('cash')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(await setPayMethod(store as any, ['s1', 's2'], 'cash')).toBe(0)
    expect(puts).toBe(2)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await expect(setPayMethod(store as any, ['s1'], 'gold' as any)).rejects.toThrow()
  })
})

describe('mock trial: the filtered books', () => {
  it('filtered sales + all costs; the parts add back to the whole', () => {
    const mk = (id: string, day: string, amt: number, m: string | null) => ({ id, sold_on: day, buyer: null, channel: 'market' as const, species_key: 'blue-oyster', form: 'fresh' as const, grade: 'A', kg: 1, amount_crc: amt, iva_crc: Math.round(amt - amt / 1.13), lot_codes: null, notes: null, pay_method: m as never })
    const sales = [mk('1', '2026-11-03', 113_000, 'cash'), mk('2', '2026-11-04', 226_000, 'sinpe'), mk('3', '2026-11-05', 56_500, 'card'), mk('4', '2026-11-06', 11_300, null)]
    const inp = (s: typeof sales) => ({ sales: s, moves: [], bills: [], labour: [], stock: [], prices: [], items: [], budget: [], labourRate: 0, labourOn: false, settings: mergeMoney(null) })
    const rev = (s: typeof sales) => books(inp(s), () => 500).pnl.get('2026-11')
    const whole = books(inp(sales), () => 500)
    const parts = ['cash', 'sinpe', 'card', 'unset'].map((p) => books(inp(filterBySource(sales, [p as never])), () => 500))
    const sumOf = (b: typeof whole) => [...b.pnl.values()].flatMap((m) => [...m.entries()]).filter(([k]) => k.startsWith('sales')).reduce((n, [, v]) => n + v, 0)
    expect(sumOf(whole)).toBeGreaterThan(300_000)
    expect(parts.reduce((n, b) => n + sumOf(b), 0)).toBeCloseTo(sumOf(whole), 6)
    expect(sumOf(parts[0])).toBeCloseTo(100_000, 0)
    expect(rev(sales)).toBeTruthy()
  })
})

describe('fair comparison inside a running month', () => {
  it('uptoDay keeps only the same first days of each month', () => {
    const sales = [S('a', '2026-11-03', 100, 'cash'), S('b', '2026-11-20', 900, 'cash'), S('c', '2026-12-02', 80, 'cash')]
    const rows = sourceMonths(sales, ['2026-11', '2026-12'], 8)
    expect(rows.map((r) => r.total)).toEqual([100, 80])
    expect(sourceVariance(rows)[0]).toMatchObject({ now: 80, avg: 100, diffPct: -20 })
  })
})

describe('fromFirstSale', () => {
  it('drops the empty months before the first sale', () => {
    const rows = sourceMonths([S('a', '2026-11-03', 100, 'cash')], ['2026-09', '2026-10', '2026-11', '2026-12'])
    expect(fromFirstSale(rows).map((r) => r.month)).toEqual(['2026-11', '2026-12'])
    expect(fromFirstSale(sourceMonths([], ['2026-11', '2026-12'])).map((r) => r.month)).toEqual(['2026-12'])
  })
})

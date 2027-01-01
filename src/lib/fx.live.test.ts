// 1 Jan 2027: Joseph found the app's dollars used ₡510 per US$ when the real rate is about ₡445. These tests check
// the daily fetch against the feed's REAL replies (saved in __fixtures__ from the feed's own npm package, the same
// files the jsDelivr mirror serves), the built-in fallback, the OLD / BUILT-IN warnings and the clean-up of the old
// ₡510 that earlier saves carried along. History keeps its own day's rate throughout.
import { describe, expect, it } from 'vitest'
import feed from './__fixtures__/fx-feed-2027-01-01.json'
import { BUILT_IN_FX, FX_OLD_DAYS, OLD_DEFAULT_FX, fetchRate, forgetFailures, fxAgeDays, fxOn, fxState, sortRates, syncRates, type FxRate } from './fx'
import { MemoryBackend, Store } from './store'
import { DEFAULT_RATES, mergeRates } from './rates'
import { DEFAULT_FX, loadPrefs } from './cargo'
import { SHEET_FX } from '../data/costsheets'
import { DEFAULT_MONEY, books } from './money'
import { newSale } from './trade'

const real = feed as Record<string, { date: string; usd: { crc: number } }>
/** Answers like the real feed: jsDelivr @latest / @yyyy-mm-dd and the pages.dev mirror. */
const feedGet = (latest = '2027-01-01', log: string[] = []) => async (u: string) => {
  log.push(u)
  const m = u.match(/@(latest|\d{4}-\d{2}-\d{2})\//) ?? u.match(/\/\/(latest|\d{4}-\d{2}-\d{2})\.currency-api/)
  if (!m) throw new Error('HTTP 404')
  const day = m[1] === 'latest' ? latest : m[1]
  if (!real[day]) throw new Error('HTTP 404')
  return real[day]
}
const newStore = () => new Store(new MemoryBackend())
const rows = (st: Store) => sortRates(st.rows<FxRate>('fx_rates'))

describe('built-in rate (1 Jan 2027)', () => {
  it('is ₡446, matching the feed and Joseph\'s own bank figure', () => {
    expect(BUILT_IN_FX).toBe(446)
    expect(Math.abs(real['2027-01-01'].usd.crc - BUILT_IN_FX)).toBeLessThan(1)
    // ₡5,000,000 = US$11,229 (Joseph, 1 Jan 2027) -> ₡445.28 per US$.
    expect(Math.abs(5_000_000 / 11_229 - BUILT_IN_FX)).toBeLessThan(1)
  })
  it('no fixed ₡510 is left as a default anywhere', () => {
    expect(DEFAULT_RATES.fx).toBe(446)
    expect(DEFAULT_FX).toBe(446)
    expect(SHEET_FX).toBe(446)
    // books() with no rate given converts at the built-in rate: ₡446,000 = US$1,000.
    const sale = newSale({ sold_on: '2027-01-02', channel: 'market', kg: 1, amount_crc: 446000, species_key: 'blue-oyster' })
    const b = books({ sales: [sale], moves: [], bills: [], labour: [], stock: [], prices: [], budget: [], labourRate: null, labourOn: false, settings: { ...DEFAULT_MONEY, cargoAsSpend: false, hoursAsSpend: false } })
    const usd = [...b.pnlUsd.values()].flatMap((m) => [...m.values()]).reduce((n, v) => n + v, 0)
    expect(usd).toBeCloseTo(1000, 6)
  })
  it('a saved ₡510 fallback (the old built-in, carried by a save) is dropped; a typed one is kept', () => {
    expect(mergeRates({ fx: OLD_DEFAULT_FX }).fx).toBe(446)
    expect(mergeRates({ fx: 450 }).fx).toBe(450)
    expect(mergeRates({}).fx).toBe(446)
    expect(mergeRates({ fx: -3 }).fx).toBe(446)
    const mem = new Map<string, string>()
    const g = globalThis as { localStorage?: unknown }
    const had = g.localStorage
    g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) }
    localStorage.setItem('mycol.cargo.v1', JSON.stringify({ fx: 510, form: 'combo' }))
    expect(loadPrefs()).toMatchObject({ fx: 446, form: 'combo' })
    localStorage.setItem('mycol.cargo.v1', JSON.stringify({ fx: 449 }))
    expect(loadPrefs().fx).toBe(449)
    localStorage.removeItem('mycol.cargo.v1')
    g.localStorage = had
  })
})

describe('live fetch against the real feed replies', () => {
  it('reads today\'s rate from the real reply (₡445.76 on 1 Jan 2027)', async () => {
    const got = await fetchRate('latest', feedGet())
    expect(got).toEqual({ day: '2027-01-01', rate: real['2027-01-01'].usd.crc })
  })
  it('a past day asks for that day, not latest', async () => {
    const log: string[] = []
    expect((await fetchRate('2026-12-24', feedGet('2027-01-01', log)))?.rate).toBeCloseTo(443.03, 2)
    expect(log[0]).toContain('@2026-12-24/')
  })
  it('sync saves today and the days records need, each under its own day, in the edit history', async () => {
    forgetFailures()
    const st = newStore()
    const n = await syncRates(st, ['2026-12-24', '2026-12-31'], '2027-01-01', { get: feedGet() })
    expect(n).toBe(3)
    const r = rows(st)
    expect(r.map((x) => [x.day, x.crc_per_usd, x.source])).toEqual([
      ['2026-12-24', 443.03, 'AUTO'],
      ['2026-12-31', 445.51, 'AUTO'],
      ['2027-01-01', 445.76, 'AUTO'],
    ])
    // A sale on 24 Dec keeps 24 Dec's rate; today's is different.
    expect(fxOn('2026-12-24', r, 446).rate).toBe(443.03)
    expect(fxOn('2027-01-01', r, 446)).toMatchObject({ rate: 445.76, exact: true })
    // A second sync asks for nothing.
    const log: string[] = []
    expect(await syncRates(st, ['2026-12-24'], '2027-01-01', { get: feedGet('2027-01-01', log) })).toBe(0)
    expect(log).toHaveLength(0)
  })
  it('the feed answering latest with yesterday stores it under yesterday, and today shows it as yesterday\'s', async () => {
    forgetFailures()
    const st = newStore()
    await syncRates(st, [], '2027-01-01', { get: feedGet('2026-12-31') })
    const r = rows(st)
    expect(r.map((x) => x.day)).toEqual(['2026-12-31'])
    const today = fxOn('2027-01-01', r, 446)
    expect(fxState(today, '2027-01-01')).toMatchObject({ warn: false, tag: 'LIVE' })
    expect(fxState(today, '2027-01-01').sentence).toMatch(/31 Dec 2026 \(yesterday\)/)
  })
  it('offline / every mirror down: nothing saved, the built-in rate shows with a warning, a later try works', async () => {
    forgetFailures()
    const st = newStore()
    const down = async () => {
      throw new Error('offline')
    }
    expect(await syncRates(st, [], '2027-01-02', { get: down })).toBe(0)
    const l = fxOn('2027-01-02', rows(st), BUILT_IN_FX)
    expect(l).toMatchObject({ rate: 446, source: 'FALLBACK', day: null })
    const s = fxState(l, '2027-01-02')
    expect(s).toMatchObject({ warn: true, tag: 'BUILT-IN' })
    expect(s.sentence).toMatch(/built-in ₡446, the rate on 1 Jan 2027/)
    // The failed day is not asked again until the app is back online (or an hour passes): then it fills.
    expect(await syncRates(st, [], '2027-01-02', { get: feedGet('2027-01-01') })).toBe(0)
    forgetFailures()
    expect(await syncRates(st, [], '2027-01-02', { get: feedGet('2027-01-01') })).toBe(1)
    expect(rows(st)[0]).toMatchObject({ day: '2027-01-01', crc_per_usd: 445.76 })
  })
})

describe('the fetch runs on the real store only', () => {
  it('the empty stand-in store screens get before the real one opens asks for nothing, so the real store is not skipped', async () => {
    forgetFailures()
    const idle = newStore()
    idle.placeholder = true
    const log: string[] = []
    expect(await syncRates(idle, [], '2027-01-01', { get: feedGet('2027-01-01', log) })).toBe(0)
    expect(log).toHaveLength(0)
    const st = newStore()
    expect(await syncRates(st, [], '2027-01-01', { get: feedGet('2027-01-01', log) })).toBe(1)
    expect(rows(st)[0].crc_per_usd).toBe(445.76)
  })
})

describe('how old the rate is', () => {
  const r = (day: string, rate: number, source: 'AUTO' | 'MANUAL' = 'AUTO'): FxRate => ({ id: day, day, crc_per_usd: rate, source })
  const sorted = sortRates([r('2026-11-05', 503), r('2026-12-20', 444, 'MANUAL')])
  it('counts days and flags OLD after three', () => {
    expect(FX_OLD_DAYS).toBe(3)
    const a = fxOn('2026-12-23', sorted, 446)
    expect(fxAgeDays(a, '2026-12-23')).toBe(3)
    expect(fxState(a, '2026-12-23')).toMatchObject({ warn: false, tag: 'TYPED' })
    const b = fxOn('2026-12-24', sorted, 446)
    expect(fxState(b, '2026-12-24')).toMatchObject({ warn: true, tag: 'OLD' })
    expect(fxState(b, '2026-12-24').sentence).toMatch(/20 Dec 2026 \(4 days ago\) that you typed/)
    const c = fxOn('2026-11-30', sorted, 446)
    expect(fxState(c, '2026-11-30').sentence).toMatch(/5 Nov 2026 \(25 days ago\) fetched/)
  })
  it('a fallback the farm typed says so, not "built-in"', () => {
    expect(fxState(fxOn('2027-01-01', [], 450), '2027-01-01', false).sentence).toMatch(/your fallback ₡450/)
  })
  it('crosses month and year ends', () => {
    expect(fxAgeDays({ rate: 1, day: '2026-12-31', source: 'AUTO', exact: false }, '2027-01-01')).toBe(1)
    expect(fxAgeDays({ rate: 1, day: '2026-02-28', source: 'AUTO', exact: false }, '2026-03-01')).toBe(1)
  })
})

describe('stress: thousands of syncs and lookups', () => {
  const r = (day: string, rate: number, source: 'AUTO' | 'MANUAL' = 'AUTO'): FxRate => ({ id: day, day, crc_per_usd: rate, source })
  it('fetched rates never replace typed ones, and every lookup returns its own day or the last before it', async () => {
    forgetFailures()
    const st = newStore()
    let seed = 7
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
    const day = (i: number) => new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString().slice(0, 10)
    const typed = new Map<string, number>()
    const get = async (u: string) => {
      if (rnd() < 0.2) throw new Error('flaky')
      const d = u.match(/@(\d{4}-\d{2}-\d{2})\//)?.[1] ?? u.match(/\/\/(\d{4}-\d{2}-\d{2})\./)?.[1]
      return { date: d ?? day(365), usd: { crc: 440 + rnd() * 70 } }
    }
    for (let k = 0; k < 300; k++) {
      const d = day(Math.floor(rnd() * 366))
      if (rnd() < 0.3) {
        const v = Math.round(440 + rnd() * 70)
        typed.set(d, v)
        await st.put('fx_rates', r(d, v, 'MANUAL'))
      } else {
        forgetFailures()
        await syncRates(st, [d, day(Math.floor(rnd() * 366))], day(365), { get, max: 3 })
      }
    }
    const all = rows(st)
    for (const [d, v] of typed) expect(all.find((x) => x.day === d)).toMatchObject({ crc_per_usd: v, source: 'MANUAL' })
    for (const x of all) expect(x.crc_per_usd > 100 && x.crc_per_usd < 5000).toBe(true)
    for (let i = 0; i < 3000; i++) {
      const d = day(Math.floor(rnd() * 400) - 20)
      const l = fxOn(d, all, 446)
      const before = all.filter((x) => x.day <= d)
      const want = before.length ? before[before.length - 1] : all[0]
      expect(l.rate).toBe(Number(want.crc_per_usd))
    }
  })
})

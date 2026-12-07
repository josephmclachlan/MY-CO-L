// Stress tests for RUN TRENDS: thousands of random runs, sales, readings and mix edits, each checked against
// an independent model or a fixed invariant. Joseph's rule (6 Nov 2026): all systems stress tested.
import { describe, expect, it } from 'vitest'
import { EDIT_LOG, MemoryBackend, Store, type Row } from './store'
import type { EditEntry } from './history'
import type { BlockLot } from './xeno'
import type { Harvest } from './ledger'
import type { LotLoss } from './hazard'
import type { Sale } from './trade'
import type { WasteEntry } from './money'
import { crToMs } from './cook'
import { allRecords } from './records'
import { DEFAULT_SENSOR_SETTINGS, indexReadings, type Reading } from './sensors'
import { forecastAll, forecastWeeks } from './orders'
import { linFit, linkOf, pOfR } from './runstats'
import { HOLD_MIN, MIX_TABLE, RUN_VARS, attributeSales, buildRuns, lotHydration, mixHydration, runValue, runValueSoFar, windowStat, type SubstrateMix } from './runs'
import { deleteMix, saveMix } from './runsActions'
import { project } from './runproject'
import { rng } from './testkit'

Store.GROUP_MS = 0
const SEEDS = Number(process.env.STRESS_SEEDS ?? 3)
const STEPS = Number(process.env.STRESS_STEPS ?? 800)
const SP = ['blue-oyster', 'lions-mane', 'golden-oyster', 'pink-oyster']
const LETTER: Record<string, string> = { 'blue-oyster': 'B', 'lions-mane': 'L', 'golden-oyster': 'G', 'pink-oyster': 'P' }
const day = (n: number) => {
  const d = new Date(Date.UTC(2025, 0, 1) + n * 86400000)
  return d.toISOString().slice(0, 10)
}
const close = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b), `${a} vs ${b}`).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(a), Math.abs(b)))

interface Farm {
  lots: BlockLot[]
  harvests: Harvest[]
  losses: LotLoss[]
  sales: Sale[]
  waste: WasteEntry[]
}

/** Two years of a random farm. Lot codes repeat across the years on purpose (letter + MMDD). */
function farm(seed: number, nLots: number): Farm {
  const r = rng(seed)
  const lots: BlockLot[] = []
  const harvests: Harvest[] = []
  const losses: LotLoss[] = []
  const sales: Sale[] = []
  const waste: WasteEntry[] = []
  for (let i = 0; i < nLots; i++) {
    const sp = r.pick(SP)
    const knock = day(r.int(700))
    const status = r.pick(['incubating', 'fruiting', 'spent', 'spent', 'spent', 'lost'] as const)
    const bags = 10 + r.int(60)
    const code = `${LETTER[sp]}${knock.slice(5, 7)}${knock.slice(8, 10)}${r.int(4) === 0 ? '-2' : ''}`
    const l: BlockLot = {
      id: `lot${String(i).padStart(4, '0')}`, lot_code: code, species_key: sp, strain_id: null, grain_run_id: null, g2_bags_used: null, bag_count: bags, knock_date: knock, status, notes: null,
      to_fruiting_on: status === 'incubating' || r.int(5) === 0 ? null : day(Math.round((Date.parse(knock) - Date.UTC(2025, 0, 1)) / 86400000) + 10 + r.int(8)),
    }
    lots.push(l)
    const k = Math.round((Date.parse(knock) - Date.UTC(2025, 0, 1)) / 86400000)
    if (status === 'lost') losses.push({ id: `x${i}`, block_lot_id: l.id, hazard_key: null, bag_count: bags, cause: null, noted_on: day(k + 3 + r.int(10)), notes: null })
    else if (r.int(3) === 0) losses.push({ id: `x${i}`, block_lot_id: l.id, hazard_key: null, bag_count: r.int(Math.max(1, bags >> 2)), cause: null, noted_on: day(k + 3 + r.int(10)), notes: null })
    if (status === 'fruiting' || status === 'spent') {
      const picks = 1 + r.int(3)
      for (let p = 0; p < picks; p++) harvests.push({ id: `h${i}-${p}`, block_lot_id: l.id, harvested_on: day(k + 20 + r.int(12)), flush: 1 + (p > 1 ? 1 : 0), kg: Math.round((1 + r.next() * 30) * 100) / 100, grade: 'A', initials: 'JM', notes: null })
    }
  }
  const codes = lots.map((l) => l.lot_code)
  const nSales = nLots * 2
  for (let i = 0; i < nSales; i++) {
    const n = r.pick([0, 1, 1, 1, 2, 2, 3])
    const named = Array.from({ length: n }, () => (r.int(12) === 0 ? 'ZZ9999' : r.pick(codes)))
    const kg = Math.round((0.5 + r.next() * 20) * 100) / 100
    sales.push({
      id: `s${String(i).padStart(5, '0')}`, sold_on: day(r.int(760)), buyer: 'X', channel: 'market', species_key: r.pick(SP), form: r.pick(['fresh', 'fresh', 'fresh', 'dried'] as const), grade: 'A', kg,
      amount_crc: Math.round(kg * (9000 + r.int(8000))), lot_codes: n ? named : r.pick([null, []]), notes: null, pay_status: r.pick([null, 'paid', 'paid', 'owed', 'written_off'] as const),
    })
  }
  for (let i = 0; i < nLots >> 1; i++) {
    const n = r.pick([0, 1, 1, 2])
    waste.push({ id: `w${String(i).padStart(5, '0')}`, logged_on: day(r.int(760)), species_key: r.pick(SP), kg: Math.round(r.next() * 500) / 100, route: r.pick(['unsold', 'dried', 'donated', 'compost'] as const), lot_codes: n ? Array.from({ length: n }, () => r.pick(codes)) : null, notes: null })
  }
  return { lots, harvests, losses, sales, waste }
}

/** The slow, obvious way to share sales and waste out: no indexes, no running totals. */
function naive(f: Farm) {
  const out = new Map<string, { soldKg: number; otherKg: number; crc: number; wasteKg: number }>()
  const taken = new Map<string, number>()
  const get = (id: string) => out.get(id) ?? out.set(id, { soldKg: 0, otherKg: 0, crc: 0, wasteKg: 0 }).get(id)!
  const evs = [
    ...f.sales.map((s) => ({ day: s.sold_on, kind: 0, id: s.id, codes: s.lot_codes, s, w: null as WasteEntry | null })),
    ...f.waste.map((w) => ({ day: w.logged_on, kind: 1, id: w.id, codes: w.lot_codes, s: null as Sale | null, w })),
  ].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.kind - b.kind || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)))
  let loose = 0
  let total = 0
  for (const e of evs) {
    const lots: BlockLot[] = []
    for (const c of e.codes ?? []) {
      const cands = f.lots.filter((l) => l.lot_code.toUpperCase() === c.trim().toUpperCase() && l.knock_date <= e.day).sort((a, b) => (a.knock_date < b.knock_date ? 1 : a.knock_date > b.knock_date ? -1 : a.id < b.id ? -1 : 1))
      if (cands[0] && !lots.includes(cands[0])) lots.push(cands[0])
    }
    const crc = e.s ? (e.s.pay_status === 'written_off' ? 0 : e.s.amount_crc) : 0
    total += crc
    if (!lots.length) {
      loose += crc
      continue
    }
    let ws = lots.map((l) => Math.max(0, f.harvests.filter((h) => h.block_lot_id === l.id && h.harvested_on <= e.day).reduce((n, h) => n + h.kg, 0) - (taken.get(l.id) ?? 0)))
    if (lots.length === 1) ws = [1]
    else if (!(ws.reduce((a, b) => a + b, 0) > 1e-9)) {
      ws = lots.map((l) => f.harvests.filter((h) => h.block_lot_id === l.id).reduce((n, h) => n + h.kg, 0))
      if (!(ws.reduce((a, b) => a + b, 0) > 1e-9)) ws = lots.map(() => 1)
    }
    const sum = ws.reduce((a, b) => a + b, 0)
    lots.forEach((l, i) => {
      const w = ws[i] / sum
      const m = get(l.id)
      if (e.s) {
        if (e.s.form === 'fresh') {
          m.soldKg += e.s.kg * w
          taken.set(l.id, (taken.get(l.id) ?? 0) + e.s.kg * w)
        } else m.otherKg += e.s.kg * w
        m.crc += crc * w
      } else if (e.w) {
        m.wasteKg += e.w.kg * w
        taken.set(l.id, (taken.get(l.id) ?? 0) + e.w.kg * w)
      }
    })
  }
  return { out, loose, total }
}

describe('stress: sales and waste shared out to runs', () => {
  for (let s = 0; s < SEEDS; s++) {
    it(`${STEPS} lots, ${STEPS * 2} sales (seed ${700 + s}): matches the slow model, nothing lost, order does not matter`, () => {
      const f = farm(700 + s, STEPS)
      const a = attributeSales(f.lots, f.harvests, f.sales, f.waste, () => 510)
      const m = naive(f)
      // 1. the same answer as the obvious method, lot by lot
      expect(a.byLot.size).toBe(m.out.size)
      for (const [id, x] of m.out) {
        const y = a.byLot.get(id)!
        close(y.soldKg, x.soldKg)
        close(y.otherKg, x.otherKg)
        close(y.salesCrc, x.crc)
        close(y.wasteKg, x.wasteKg)
      }
      // 2. conservation: every colón is in a lot or loose; every kilo sold is in a lot or loose
      const all = [...a.byLot.values()]
      close(all.reduce((n, x) => n + x.salesCrc, 0) + a.loose.crc, a.totalCrc)
      close(a.totalCrc, f.sales.filter((x) => x.pay_status !== 'written_off').reduce((n, x) => n + x.amount_crc, 0))
      close(a.loose.crc, m.loose)
      close(all.reduce((n, x) => n + x.soldKg + x.otherKg, 0) + a.loose.kg, f.sales.reduce((n, x) => n + x.kg, 0))
      close(all.reduce((n, x) => n + x.salesUsd, 0) * 510, all.reduce((n, x) => n + x.salesCrc, 0))
      // 3. nothing negative, parts add up
      for (const x of all) {
        for (const v of [x.soldKg, x.freshCrc, x.otherKg, x.otherCrc, x.salesCrc, x.writtenOffCrc, x.owedCrc, x.wasteKg]) expect(v).toBeGreaterThanOrEqual(0)
        close(x.freshCrc + x.otherCrc, x.salesCrc)
        close(Object.values(x.wasteBy).reduce((p, q) => p + q, 0), x.wasteKg)
      }
      if (a.coveragePct !== null) {
        expect(a.coveragePct).toBeGreaterThanOrEqual(0)
        expect(a.coveragePct).toBeLessThanOrEqual(100 + 1e-9)
      }
      // codes that reached no lot: the made-up one, and real codes on a line dated before that lot was knocked
      expect(a.unknownCodes).toContain('ZZ9999')
      expect(a.unknownCodes.length).toBeLessThanOrEqual(20)
      const real = new Set(f.lots.map((l) => l.lot_code))
      for (const c of a.unknownCodes) expect(c === 'ZZ9999' || real.has(c), c).toBe(true)
      // 4. shuffled input gives the same output
      const r = rng(31 + s)
      const sh = <T,>(xs: T[]) => [...xs].map((x) => [r.next(), x] as const).sort((p, q) => p[0] - q[0]).map((p) => p[1])
      const b = attributeSales(sh(f.lots), sh(f.harvests), sh(f.sales), sh(f.waste), () => 510)
      for (const [id, x] of a.byLot) {
        close(b.byLot.get(id)!.salesCrc, x.salesCrc)
        close(b.byLot.get(id)!.soldKg, x.soldKg)
        close(b.byLot.get(id)!.wasteKg, x.wasteKg)
      }
    })
  }
})

describe('stress: room averages against a minute-by-minute walk', () => {
  for (let s = 0; s < SEEDS; s++) {
    it(`random readings and windows (seed ${800 + s})`, () => {
      const r = rng(800 + s)
      const t0 = crToMs('2026-10-01', '00:00')
      // Irregular readings over 10 days: feeds every 10 minutes with holes, plus odd hand checks. Whole minutes.
      const rows: Reading[] = []
      let t = t0
      for (let i = 0; i < 1500; i++) {
        t += (r.int(8) === 0 ? 60 + r.int(600) : 5 + r.int(15)) * 60000
        rows.push({ id: `r${i}`, sensor_id: null, place: 'fruiting', taken_at: new Date(t).toISOString(), temp_c: r.int(10) === 0 ? null : Math.round((12 + r.next() * 12) * 10) / 10, rh: null, co2_ppm: null, source: 'govee', batch: null, who: null, note: null, created_at: '' })
      }
      const idx = indexReadings(rows)
      const series = idx.get('fruiting')!
      const pts = rows.filter((x) => x.temp_c !== null).map((x) => ({ t: Date.parse(x.taken_at), v: x.temp_c as number }))
      for (let w = 0; w < 60; w++) {
        const from = t0 + r.int(9 * 1440) * 60000
        const to = from + (1 + r.int(3 * 1440)) * 60000
        const got = windowStat(series, 'temp', from, to)
        // walk every minute: the value in force is the newest reading at or before it, if it is under HOLD_MIN old
        let sum = 0
        let known = 0
        let lo = Infinity
        let hi = -Infinity
        let j = -1
        for (let m = from; m < to; m += 60000) {
          while (j + 1 < pts.length && pts[j + 1].t <= m) j++
          if (j < 0 || m - pts[j].t >= HOLD_MIN * 60000) continue
          sum += pts[j].v
          known++
          lo = Math.min(lo, pts[j].v)
          hi = Math.max(hi, pts[j].v)
        }
        if (!known) {
          expect(got.mean).toBeNull()
          expect(got.knownMin).toBe(0)
          continue
        }
        close(got.mean as number, sum / known, 1e-9)
        expect(got.knownMin).toBe(known)
        expect(got.min).toBe(lo)
        expect(got.max).toBe(hi)
        expect(got.mean as number).toBeGreaterThanOrEqual(lo - 1e-9)
        expect(got.mean as number).toBeLessThanOrEqual(hi + 1e-9)
      }
    })
  }
})

describe('stress: the whole run book', () => {
  it(`${STEPS * 2} random lots: invariants hold and it stays quick`, () => {
    const f = farm(900, STEPS * 2)
    const today = day(730)
    const t = Date.now()
    const recs = allRecords(f.lots, f.losses, f.harvests, [])
    const book = buildRuns({
      recs, losses: f.losses, harvests: f.harvests, strains: [], grainRuns: [], cooks: [], mixes: [], sales: f.sales, waste: f.waste,
      readings: indexReadings([]), sensorSettings: DEFAULT_SENSOR_SETTINGS, cuts: [], ledger: null, fxRate: () => 510, today, now: crToMs(today, '12:00'),
    })
    expect(Date.now() - t).toBeLessThan(4000)
    expect(book.runs.length).toBe(f.lots.length)
    expect(new Set(book.runs.map((r) => r.id)).size).toBe(f.lots.length)
    for (let i = 1; i < book.runs.length; i++) expect(book.runs[i - 1].startDay >= book.runs[i].startDay).toBe(true)
    for (const r of book.runs) {
      expect(r.endDay >= r.startDay).toBe(true)
      if (r.settled) expect(r.final).toBe(true)
      if (r.lot.status === 'lost' || r.lot.status === 'spent') expect(r.final).toBe(true)
      if (r.lot.status === 'incubating') expect(r.final).toBe(false)
      expect(r.unsoldKg).toBeGreaterThanOrEqual(0)
      expect(r.unsoldKg).toBeLessThanOrEqual(r.rec.kg + 1e-9)
      if (r.incDays !== null) expect(r.incDays).toBeGreaterThanOrEqual(0)
      if (r.fruitDays !== null) expect(r.fruitDays).toBeGreaterThanOrEqual(0)
      expect(r.profit).toBeNull() // no ledger: no cost, so no profit is made up
      for (const v of RUN_VARS) {
        const x = runValue(r, v)
        const raw = runValueSoFar(r, v)
        if (x !== null) {
          expect(Number.isFinite(x), v.id).toBe(true)
          expect(x).toBe(raw)
        }
        if (v.when === 'final' && !r.final) expect(x, v.id).toBeNull()
        if (v.when === 'settled' && !r.settled) expect(x, v.id).toBeNull()
      }
    }
    // the projection over the same book: weeks add up, nothing negative, live part = the STANDING ORDERS forecast
    const p = project({ runs: book.runs, sales: f.sales, harvests: f.harvests, planFor: () => SP.map((key) => ({ key, bags: 30 })), planCostPerBlock: () => 3000, bookPrice: () => 12000, lostTargetPct: 5, today, includePlanned: true })
    close(p.weeks.reduce((n, w) => n + w.kg, 0), p.total.kg)
    close(p.total.liveKg + p.total.plannedKg, p.total.kg)
    close(p.total.sales - p.total.cost, p.total.profit)
    const fw = forecastWeeks(forecastAll(recs, today), today, 12)
    p.weeks.forEach((w, i) => {
      close(w.liveKg, fw[i].totalKg)
      for (const v of [w.kg, w.liveKg, w.plannedKg, w.sales, w.cost]) expect(v).toBeGreaterThanOrEqual(0)
      close([...w.bySpecies.values()].reduce((n, c) => n + c.kg, 0), w.kg)
    })
    for (const b of p.basis) {
      expect(b.own).toBe(b.ownRuns >= 5)
      expect(b.fig.src === 'OWN').toBe(b.own)
      expect(b.lostPct).toBeGreaterThanOrEqual(0)
      expect(b.lostPct).toBeLessThanOrEqual(100)
      expect(b.sellPct).toBeLessThanOrEqual(100)
    }
  })
})

describe('stress: fits', () => {
  it('3000 random clouds: r stays in range, the chance value is a probability, and both ignore units and order', () => {
    const r = rng(1234)
    for (let i = 0; i < 3000; i++) {
      const n = 2 + r.int(40)
      const slope = (r.next() - 0.5) * 4
      const noise = r.next() * 20
      const pts = Array.from({ length: n }, () => {
        const x = 50 + r.next() * 20
        return { x, y: 80 + slope * x + (r.next() - 0.5) * noise }
      })
      const f = linFit(pts)!
      expect(f.n).toBe(n)
      if (f.r !== null) {
        expect(f.r).toBeGreaterThanOrEqual(-1)
        expect(f.r).toBeLessThanOrEqual(1)
        // r by the textbook sum formula
        const sx = pts.reduce((a, p) => a + p.x, 0)
        const sy = pts.reduce((a, p) => a + p.y, 0)
        const sxy = pts.reduce((a, p) => a + p.x * p.y, 0)
        const sxx = pts.reduce((a, p) => a + p.x * p.x, 0)
        const syy = pts.reduce((a, p) => a + p.y * p.y, 0)
        const rr = (n * sxy - sx * sy) / Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy))
        expect(Math.abs(f.r - rr)).toBeLessThan(1e-6)
        if (n >= 3) {
          expect(f.p as number).toBeGreaterThanOrEqual(0)
          expect(f.p as number).toBeLessThanOrEqual(1)
          expect(f.p).toBeCloseTo(pOfR(f.r, n) as number, 12)
        } else expect(f.p).toBeNull()
        const g = linFit([...pts].reverse().map((p) => ({ x: p.x * 3 - 11, y: p.y * 0.5 + 400 })))!
        expect(Math.abs((g.r as number) - f.r)).toBeLessThan(1e-9)
      }
      const l = linkOf(f)
      if (n < 5) expect(l.level).toBe('TOO FEW')
      if (l.level === 'LIKELY') expect(l.p as number).toBeLessThan(0.05)
      if (l.level === 'NONE') expect(l.p as number).toBeGreaterThanOrEqual(0.1)
    }
  })
  it('the chance test is honest: columns with no link at all come out LIKELY about 1 time in 20', () => {
    const r = rng(77)
    let likely = 0
    const N = 4000
    for (let i = 0; i < N; i++) {
      // two columns of pure noise, 8 runs each (sum of uniforms is close enough to a bell curve)
      const noise = () => r.next() + r.next() + r.next() + r.next()
      if (linkOf(linFit(Array.from({ length: 8 }, () => ({ x: noise(), y: noise() })))).level === 'LIKELY') likely++
    }
    // expected 5%: 200 of 4000. Allow 3.5% to 6.5%.
    expect(likely / N).toBeGreaterThan(0.035)
    expect(likely / N).toBeLessThan(0.065)
  })
})

describe('stress: the mix log through the store', () => {
  for (let s = 0; s < SEEDS; s++) {
    it(`${STEPS} random saves, changes, deletes and undos (seed ${600 + s}) match a simple model; history and backup hold`, async () => {
      const r = rng(600 + s)
      const st = new Store(new MemoryBackend())
      await st.ensure(EDIT_LOG)
      const model = new Map<string, { dry: number | null; water: number | null; measured: number | null; cook: string | null }>()
      const undo: Map<string, { dry: number | null; water: number | null; measured: number | null; cook: string | null }>[] = []
      const today = '2026-12-06'
      let writes = 0
      for (let i = 0; i < STEPS; i++) {
        const op = r.int(10)
        const ids = [...model.keys()]
        if (op < 5 || !ids.length) {
          const dry = r.int(4) === 0 ? null : Math.round((10 + r.next() * 80) * 100) / 100
          const water = dry === null ? null : Math.round(dry * (1.2 + r.next() * 0.6) * 100) / 100
          const measured = dry === null || r.int(3) === 0 ? Math.round((50 + r.next() * 20) * 10) / 10 : null
          const cook = r.int(3) === 0 ? null : `c${r.int(6)}`
          const id = op < 3 || !ids.length ? null : r.pick(ids)
          const snap = new Map(model)
          const m = await st.action('MIX', () => saveMix(st, { id, mixed_on: day(600 + r.int(100)), cook_run_id: cook, recipe: null, dry_kg: dry, water_l: water, measured_pct: measured, method: measured === null ? null : 'oven', squeeze: null, who: null, notes: null }, today))
          model.set(m.id, { dry, water, measured, cook })
          undo.push(snap)
          writes++
        } else if (op < 7) {
          const id = r.pick(ids)
          const snap = new Map(model)
          await st.action('DEL', () => deleteMix(st, id))
          model.delete(id)
          undo.push(snap)
          writes++
        } else if (op < 9 && undo.length) {
          await st.undo()
          const back = undo.pop()!
          model.clear()
          for (const [k, v] of back) model.set(k, v)
          writes++
        } else {
          // a save the check refuses must change nothing
          await expect(st.action('BAD', () => saveMix(st, { id: null, mixed_on: '2031-01-01', cook_run_id: null, recipe: null, dry_kg: 10, water_l: 15, measured_pct: null, method: null, squeeze: null, who: null, notes: null }, today))).rejects.toThrow()
        }
        if (i % 97 === 0 || i === STEPS - 1) {
          const rows = st.rows<SubstrateMix>(MIX_TABLE)
          expect(rows.length).toBe(model.size)
          for (const row of rows) {
            const m = model.get(row.id)!
            expect([row.dry_kg, row.water_l, row.measured_pct, row.cook_run_id]).toEqual([m.dry, m.water, m.measured, m.cook])
            const h = mixHydration(row)
            if (m.measured !== null) expect(h).toMatchObject({ pct: m.measured, basis: 'MEASURED' })
            else close(h.pct as number, ((m.water as number) / ((m.dry as number) + (m.water as number))) * 100)
            expect(h.pct as number).toBeGreaterThan(0)
            expect(h.pct as number).toBeLessThan(100)
          }
          // a lot of each cook run gets a figure between its mixes' lowest and highest
          for (let c = 0; c < 6; c++) {
            const mine = rows.filter((x) => x.cook_run_id === `c${c}`).map((x) => mixHydration(x).pct as number)
            const h = lotHydration({ cook_run_id: `c${c}`, knock_date: '2030-01-01' }, rows)
            if (!mine.length) expect(h.pct).toBeNull()
            else {
              expect(h.pct as number).toBeGreaterThanOrEqual(Math.min(...mine) - 1e-9)
              expect(h.pct as number).toBeLessThanOrEqual(Math.max(...mine) + 1e-9)
            }
          }
        }
      }
      // every write (and every undo) is in the edit history; refused saves left no trace
      const log = st.rows<EditEntry & Row>(EDIT_LOG)
      expect(log.filter((e) => e.table_name === MIX_TABLE).length).toBeGreaterThanOrEqual(writes)
      expect(log.some((e) => e.label === 'BAD')).toBe(false)
      // backup and restore on a new device: the same mixes
      const st2 = new Store(new MemoryBackend())
      await st2.importJson(await st.exportJson())
      const key = (x: Store) => JSON.stringify(x.rows<SubstrateMix>(MIX_TABLE).map((m) => [m.id, m.mixed_on, m.cook_run_id, m.dry_kg, m.water_l, m.measured_pct, m.method]).sort())
      expect(key(st2)).toBe(key(st))
    })
  }
})

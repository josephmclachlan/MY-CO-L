// Spawn split calculator: hand-worked numbers from the spawn order file
// (/mnt/project-files/spawn-orders/spawn-order-130-bag-batch-2026-12-03.md), a mock week of use,
// saved-state resilience, and a random stress run with fixed invariants.
import { describe, expect, it } from 'vitest'
import { DEFAULT_LINES } from '../data/cropplan'
import { SOURCES, type PlanLine } from '../data/spawnsources'
import {
  DEFAULT_SETTINGS,
  addLine,
  calculate,
  cartOf,
  changeSource,
  parseCalc,
  removeLine,
  rescale,
  sameSplit,
  setBlocks,
  snapLines,
  snapLoad,
  total,
  type CalcSettings,
} from './spawncalc'

// Catawba lb per block as in the species files.
const LB: Record<string, number> = { 'blue-oyster': 2.03, 'lions-mane': 1.63, 'golden-oyster': 1.28, 'pink-oyster': 1.44 }
const lb = (s: string) => LB[s] ?? null
const S: CalcSettings = { ...DEFAULT_SETTINGS, prices: {} }
const D = () => DEFAULT_LINES.map((x) => ({ ...x }))
const blocks = (ls: PlanLine[]) => ls.map((l) => l.blocks)

describe('rescale to the preset loads (whole bags of 3)', () => {
  it('matches the run table in the spawn order file', () => {
    expect(blocks(rescale(D(), 30, 3, true))).toEqual([6, 6, 12, 3, 3])
    expect(blocks(rescale(D(), 60, 3, true))).toEqual([12, 12, 24, 6, 6])
    expect(blocks(rescale(D(), 132, 3, true))).toEqual([27, 27, 48, 15, 15])
    expect(blocks(rescale(D(), 150, 3, true))).toEqual([30, 30, 54, 18, 18])
  })
  it('130 is not whole bags: the load snaps to 129, and back to the exact decided split without snapping', () => {
    expect(snapLoad(130, 3)).toBe(129)
    expect(total(rescale(D(), 129, 3, true))).toBe(129)
    expect(blocks(rescale(D(), 130, 3, false))).toEqual([26, 26, 46, 16, 16])
  })
  it('going down and back up does not drift (shares are kept apart from counts)', () => {
    let ls = D()
    for (const n of [30, 150, 60, 132, 30]) ls = rescale(ls, n, 3, true)
    expect(blocks(rescale(ls, 150, 3, true))).toEqual([30, 30, 54, 18, 18])
  })
  it('4 blocks a bag works the same way', () => {
    const r = rescale(D(), 132, 4, true)
    expect(total(r)).toBe(132)
    r.forEach((l) => expect(l.blocks % 4).toBe(0))
  })
})

describe('the numbers for the decided 130 split', () => {
  const c = calculate(D(), S, lb)
  it('orders per line: 9 white bags, 4.5 kg grey, 16 LM bags, 6 golden, 6 pink', () => {
    expect(c.lines.map((x) => x.bags)).toEqual([9, 9, 16, 6, 6])
    expect(c.lines[1].orderKg).toBe(4.5)
  })
  it('costs match the file (FungusLab incl. 13% IVA, Biosmatter delivered)', () => {
    expect(c.lines.map((x) => x.cost)).toEqual([25425, 20700, 85880, 23730, 20340])
    expect(c.cost).toBe(176075)
  })
  it('flags every line that is not whole bags', () => {
    expect(c.offBag.map((x) => [x.label, x.spareBlocks])).toEqual([
      ['WHITE OYSTER', 1],
      ['GREY OYSTER', 1],
      ["LION'S MANE", 2],
      ['GOLDEN OYSTER', 2],
      ['PINK OYSTER', 2],
    ])
  })
  it('spawn 167 g a block, 3.7% of the 10 lb block, about 21.7 kg needed', () => {
    expect(Math.round(c.gPerBlock)).toBe(167)
    expect(c.pctOfBlock.toFixed(1)).toBe('3.7')
    expect(c.spawnKg).toBeCloseTo(21.67, 2)
    expect(c.orderKg).toBe(23)
  })
  it('harvest about 102 kg at Catawba yields, 13,000 a kg', () => {
    const lbs = 52 * 2.03 + 46 * 1.63 + 16 * 1.28 + 16 * 1.44
    expect(c.harvestKg).toBeCloseTo(lbs * 0.45359237, 6)
    expect(Math.round(c.harvestKg)).toBe(102) // 224.1 lb
    expect(Math.abs(c.sales - c.harvestKg * 13000)).toBeLessThan(5)
  })
  it('cart: 5 levels + 5 of 6 x 25', () => {
    expect(c.cart.text).toBe('5 LEVELS + 5')
    expect(c.cart.over).toBe(false)
  })
  it('suppliers: FungusLab 37 bags, Biosmatter 4.5 kg, and 9 kg covers two knocks', () => {
    const fl = c.suppliers.find((s) => s.supplier === 'funguslab')!
    const bm = c.suppliers.find((s) => s.supplier === 'biosmatter')!
    expect(fl.bags).toBe(37)
    expect(fl.cost).toBe(155375)
    expect(bm.orderKg).toBe(4.5)
    expect(bm.perOrderKg).toBe(9)
  })
})

describe('full-cart run (150), from the file', () => {
  it('40 FungusLab bags + 5 kg Biosmatter = 191,935', () => {
    const c = calculate(rescale(D(), 150, 3, true), S, lb)
    expect(c.suppliers.find((s) => s.supplier === 'funguslab')!.bags).toBe(40)
    expect(c.cost).toBe(191935)
    expect(c.offBag).toEqual([])
    expect(c.cart.text).toBe('6 FULL LEVELS')
  })
})

describe('mock trial: a week of planning', () => {
  it('add coral tooth, price it, change grey to white Biosmatter, remove pink, go to a full cart', () => {
    let ls = D()
    ls = addLine(ls, 'other-comb-tooth', 12)
    expect(total(ls)).toBe(142)
    let s: CalcSettings = { ...S, prices: { 'other-comb-tooth': 8000 } }
    let c = calculate(ls, s, lb)
    const ct = c.lines.find((x) => x.label === 'COMB TOOTH')!
    expect(ct.cost).toBe(16000) // 4 bags = 2 kg x 8,000, no IVA for another supplier's delivered price
    expect(c.missingYield).toEqual(['COMB TOOTH']) // no Catawba yield in this test table
    ls = changeSource(ls, ls[1].id, 'bm-white')
    ls = removeLine(ls, ls.find((l) => l.source === 'fl-pink')!.id)
    ls = snapLines(ls, 3)
    ls = rescale(ls, 150, 3, true)
    expect(total(ls)).toBe(150)
    ls.forEach((l) => expect(l.blocks % 3).toBe(0))
    s = { ...s, blocksPerBag: 4 }
    c = calculate(ls, s, lb)
    expect(c.gPerBlock).toBe(125)
  })
  it('typing a count makes the new counts the shares', () => {
    let ls = setBlocks(D(), 'lm', 60)
    expect(total(ls)).toBe(144)
    ls = rescale(ls, 72, 3, false)
    expect(ls.find((l) => l.id === 'lm')!.blocks).toBe(30)
  })
  it('unknown price shows as missing, not as zero', () => {
    const c = calculate([{ id: 'x', source: 'other-reishi', blocks: 6, weight: 6 }], S, lb)
    expect(c.missingPrice).toBe(true)
    expect(c.costPerBlock).toBeNull()
  })
  it('own spawn: nothing to order, no price missing, 0.3 lb of G2 a block (F05-0014)', () => {
    const c = calculate([{ id: 'x', source: 'own-lions-mane', blocks: 46, weight: 46 }, { id: 'y', source: 'fl-white', blocks: 26, weight: 26 }], S, lb)
    const own = c.lines[0]
    expect([own.own, own.bags, own.orderKg, own.cost, own.spareBlocks]).toEqual([true, 0, 0, 0, 0])
    expect(own.spawnG).toBeCloseTo(46 * 0.3 * 453.59237)
    expect(c.missingPrice).toBe(false)
    expect(c.orderKg).toBe(4.5)
    expect(c.cost).toBe(25425)
    expect(c.ownBlocks).toBe(46)
    expect(c.suppliers.map((x) => x.supplier)).toEqual(['funguslab', 'own'])
  })
})

describe('cart levels', () => {
  it('reads levels and second runs', () => {
    expect(cartOf(0).text).toBe('0 LEVELS')
    expect(cartOf(25).text).toBe('1 LEVEL')
    expect(cartOf(132).text).toBe('5 LEVELS + 7')
    expect(cartOf(151)).toMatchObject({ carts: 2, over: true, text: '2 STEAM RUNS: 1 FULL CART + 0 LEVELS + 1' })
  })
})

describe('saved calculator state', () => {
  it('round-trips and repairs bad values', () => {
    const st = { settings: { ...S, blocksPerBag: 4, snap: false, salePerKg: 12000, prices: { 'fl-lm': 9000 } }, draft: D() }
    expect(parseCalc(JSON.stringify(st))).toEqual(st)
    const bad = parseCalc('{"settings":{"blocksPerBag":99,"snap":"x","salePerKg":-1,"prices":{"nope":5,"fl-lm":-2}},"draft":[{"id":"a","source":"zzz"},{"id":"b","source":"fl-pink","blocks":"7"}]}')
    expect(bad.settings).toEqual({ blocksPerBag: 12, snap: true, salePerKg: 13000, prices: {} })
    expect(bad.draft).toEqual([{ id: 'b', source: 'fl-pink', blocks: 7, weight: 7 }])
    expect(parseCalc('not json')).toEqual({ settings: S, draft: null })
  })
  it('sameSplit ignores ids, weights and empty lines', () => {
    const a = D()
    const b = D().map((l) => ({ ...l, id: l.id + 'x', weight: 1 }))
    expect(sameSplit(a, [...b, { id: 'z', source: 'fl-king', blocks: 0, weight: 0 }])).toBe(true)
    expect(sameSplit(a, setBlocks(b, 'whitex', 27))).toBe(false)
  })
})

describe('stress: random edits keep the invariants', () => {
  const seeds = Number(process.env.STRESS_SEEDS ?? 20)
  const steps = Number(process.env.STRESS_STEPS ?? 400)
  it(`${seeds} seeds x ${steps} steps`, () => {
    for (let seed = 1; seed <= seeds; seed++) {
      let r = seed * 9301 + 49297
      const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280)
      let ls = D()
      let s: CalcSettings = { ...S, prices: {} }
      for (let i = 0; i < steps; i++) {
        const op = Math.floor(rnd() * 7)
        if (op === 0) {
          const load = Math.floor(rnd() * 400)
          const next = rescale(ls, load, s.blocksPerBag, s.snap)
          const want = s.snap ? snapLoad(load, s.blocksPerBag) : load
          if (ls.length) expect(total(next)).toBe(want)
          if (s.snap) next.forEach((l) => expect(l.blocks % s.blocksPerBag).toBe(0))
          ls = next
        } else if (op === 1 && ls.length) ls = setBlocks(ls, ls[Math.floor(rnd() * ls.length)].id, Math.floor(rnd() * 80))
        else if (op === 2) ls = addLine(ls, SOURCES[Math.floor(rnd() * SOURCES.length)].id, Math.floor(rnd() * 30))
        else if (op === 3 && ls.length > 1) ls = removeLine(ls, ls[Math.floor(rnd() * ls.length)].id)
        else if (op === 4) s = { ...s, blocksPerBag: 1 + Math.floor(rnd() * 6), snap: rnd() > 0.3 }
        else if (op === 5) ls = snapLines(ls, s.blocksPerBag)
        else if (op === 6) s = { ...s, prices: { ...s.prices, [SOURCES[Math.floor(rnd() * SOURCES.length)].id]: Math.floor(rnd() * 12000) } }
        // invariants
        const ids = new Set(ls.map((l) => l.id))
        expect(ids.size).toBe(ls.length)
        ls.forEach((l) => {
          expect(Number.isInteger(l.blocks) && l.blocks >= 0).toBe(true)
          expect(l.weight >= 0).toBe(true)
        })
        const c = calculate(ls, s, lb)
        expect(c.blocks).toBe(total(ls))
        c.lines.forEach((x) => {
          // Bought lines order enough whole bags; own-spawn lines order nothing.
          if (x.own) expect([x.bags, x.orderKg, x.cost]).toEqual([0, 0, 0])
          else expect(x.bags * s.blocksPerBag).toBeGreaterThanOrEqual(x.line.blocks)
          expect(x.spareBlocks).toBeLessThan(s.blocksPerBag)
          if (x.cost != null) expect(x.cost).toBeGreaterThanOrEqual(0)
        })
        expect(c.suppliers.reduce((n, x) => n + x.blocks, 0)).toBe(c.blocks)
        expect(Number.isFinite(c.cost) && Number.isFinite(c.harvestKg) && Number.isFinite(c.sales)).toBe(true)
        expect(parseCalc(JSON.stringify({ settings: s, draft: ls })).draft).toEqual(ls)
      }
    }
  }, 600_000)
})

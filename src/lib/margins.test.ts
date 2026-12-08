import { describe, expect, it } from 'vitest'
import { applyTry, channelPrices, levers, margins, type MarginIn } from './margins'
import { whatIf, WEEKS_PER_MONTH } from './money'

const m: MarginIn = {
  base: {
    bagsPerWeek: 130,
    species: [
      { key: 'blue-oyster', sharePct: 50, kgPerBlock: 0.9, pricePerKg: 13000 },
      { key: 'golden-oyster', sharePct: 50, kgPerBlock: 0.6, pricePerKg: 13000 },
    ],
    sellPct: 75,
    lostPct: 5,
    costPerBlock: 0,
    powerAtPlan: 392000,
    planBags: 130,
    powerVariablePct: 60,
    fixedPerMonth: 60000,
    fundPerMonth: 370000,
  },
  supplies: [
    { key: 'SAWDUST', label: 'WOOD PELLETS', crc: 336 },
    { key: 'SOY-HULL', label: 'SOY HULLS', crc: 298 },
    { key: 'BAG-10', label: 'GROW BAG', crc: 394 },
    { key: 'SPAWN', label: 'BOUGHT SPAWN', crc: 1354 },
    { key: 'X', label: 'NO PRICE', crc: null },
  ],
  labourPerBlock: 0,
  channels: [],
}

describe('margins', () => {
  it('every cost of a bag adds up to what-if, line by line', () => {
    const r = margins(m)
    const w = whatIf({ ...m.base, costPerBlock: 336 + 298 + 394 + 1354 })
    expect(r.out.profitMonth).toBeCloseTo(w.profitMonth, 6)
    // All the lines together = the whole week's cost shared over the bags.
    expect(r.costPerBag).toBeCloseTo(w.costWeek / w.bags, 6)
    expect(r.rows.reduce((n, x) => n + x.pct, 0)).toBeCloseTo(100, 6)
    expect(r.rows.find((x) => x.key === 'fund')!.perBag).toBeCloseTo(370000 / WEEKS_PER_MONTH / 130, 6)
    expect(r.rows.find((x) => x.key === 'power_fixed')!.kind).toBe('fixed')
    expect(r.unpriced).toEqual(['NO PRICE'])
    // Per kilo sold: 0.75 kg a block on average x 95% alive x 75% sold.
    expect(r.soldKgPerBag).toBeCloseTo(0.75 * 0.95 * 0.75, 6)
    expect(r.costPerKg!).toBeCloseTo(r.costPerBag / r.soldKgPerBag, 6)
    expect(r.marginPerBag).toBeCloseTo(r.salePerBag - r.costPerBag, 6)
  })
  it('species share one bag cost; fewer kilos means less margin', () => {
    const r = margins(m)
    const blue = r.species.find((s) => s.key === 'blue-oyster')!
    const gold = r.species.find((s) => s.key === 'golden-oyster')!
    expect(blue.costPerBag).toBe(gold.costPerBag)
    expect(blue.marginPerBag).toBeGreaterThan(gold.marginPerBag)
    expect(gold.costPerKg!).toBeGreaterThan(blue.costPerKg!)
  })
  it('a bag costs less as bags go up (fixed costs shared)', () => {
    const a = margins(m)
    const b = margins(applyTry(m, { bags: 150, priceAdd: null, sold: null, lost: null, yieldPct: null, suppliesPct: null }))
    expect(b.costPerBag).toBeLessThan(a.costPerBag)
  })
  it('tries change only what is typed', () => {
    const t = applyTry(m, { bags: null, priceAdd: 1000, sold: 90, lost: null, yieldPct: 10, suppliesPct: -10 })
    expect(t.base.species[0].pricePerKg).toBe(14000)
    expect(t.base.species[0].kgPerBlock).toBeCloseTo(0.99, 6)
    expect(t.base.sellPct).toBe(90)
    expect(t.base.lostPct).toBe(5)
    expect(t.supplies[0].crc).toBeCloseTo(302.4, 6)
    expect(t.supplies[4].crc).toBeNull()
  })
  it('levers come largest first, and each is one change from now', () => {
    const l = levers(m)
    for (let k = 1; k < l.length; k++) expect(Math.abs(l[k - 1].profitChange)).toBeGreaterThanOrEqual(Math.abs(l[k].profitChange))
    const price = l.find((x) => x.key === 'price')!
    // +₡1,000 a kilo on every kilo sold a month.
    expect(price.profitChange).toBeCloseTo(margins(m).out.soldKgWeek * 1000 * WEEKS_PER_MONTH, 4)
    expect(l.find((x) => x.key === 'top')!.label).toMatch(/BOUGHT SPAWN/)
  })
  it('channel prices are net of IVA, fresh only', () => {
    const c = channelPrices(
      [
        { channel: 'restaurant', form: 'fresh', kg: 2, amount_crc: 29380, iva_crc: 3380 },
        { channel: 'market', form: 'fresh', kg: 1, amount_crc: 13000, iva_crc: 1496 },
        { channel: 'market', form: 'dried', kg: 1, amount_crc: 50000, iva_crc: 0 },
      ],
      (id) => id.toUpperCase(),
    )
    expect(c.map((x) => x.id)).toEqual(['restaurant', 'market'])
    expect(c[0].netPerKg).toBe(13000)
    expect(c[1].netPerKg).toBe(11504)
    const r = margins({ ...m, channels: c })
    expect(r.channels[0].marginPerKg).toBeCloseTo(13000 - r.costPerKg!, 6)
  })
})

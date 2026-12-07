// Bought spawn in the stock plan (review, 6 Dec 2026). Expected numbers are worked by hand in the comments.
import { describe, expect, it } from 'vitest'
import { DEFAULT_LINES } from '../data/cropplan'
import { DEFAULT_SETTINGS } from './spawncalc'
import { isBoughtSource, lineRows, lotRows, sourceLabel, spawnNeed } from './spawnbuy'
import { runLines } from './stockplan'

const S = { ...DEFAULT_SETTINGS, prices: {} }

describe('spawn need', () => {
  it('the decided 130-block week is all bought: 23 kg, 176,075 colones', () => {
    // 3 blocks per 500 g bag. white 26 -> 9 bags 4.5 kg x 5,000 x 1.13 = 25,425. grey 26 -> 4.5 kg x 4,600 = 20,700.
    // lion's mane 46 -> 16 bags 8 kg x 9,500 x 1.13 = 85,880. golden 16 -> 6 bags 3 kg x 7,000 x 1.13 = 23,730.
    // pink 16 -> 6 bags 3 kg x 6,000 x 1.13 = 20,340. Total 46 bags = 23 kg, 176,075.
    const n = spawnNeed(lineRows(DEFAULT_LINES), S)
    expect(n.own).toEqual([])
    expect(n.boughtBlocks).toBe(130)
    expect(n.boughtKg).toBe(23)
    expect(n.boughtCrc).toBe(176075)
    expect(n.bought.map((b) => [b.source, b.bags, b.crc])).toEqual([['fl-white', 9, 25425], ['bm-grey', 9, 20700], ['fl-lm', 16, 85880], ['fl-golden', 6, 23730], ['fl-pink', 6, 20340]])
    expect(n.crcPerKg).toBeCloseTo(176075 / 23)
  })
  it('own spawn lines need grain; another supplier is bought and wants a typed price', () => {
    const rows = [{ source: 'own-comb-tooth', blocks: 16 }, { source: 'fl-lm', blocks: 46 }]
    const n = spawnNeed(rows, S)
    expect(n.own).toEqual([{ key: 'comb-tooth', bags: 16 }])
    expect(n.ownBlocks).toBe(16)
    expect(n.boughtBlocks).toBe(46)
    expect(isBoughtSource('own-comb-tooth')).toBe(false)
    expect(isBoughtSource('other-comb-tooth')).toBe(true)
    // Another supplier, no price yet: bought, cost unknown.
    const o = spawnNeed([{ source: 'other-comb-tooth', blocks: 16 }], S)
    expect(o.own).toEqual([])
    expect(o.boughtCrc).toBeNull()
    // Typed 8,000 per kg delivered: 16 blocks -> 6 bags = 3 kg = 24,000.
    const t = spawnNeed([{ source: 'other-comb-tooth', blocks: 16 }], { ...S, prices: { 'other-comb-tooth': 8000 } })
    expect(t.bought[0].crc).toBe(24000)
  })
  it('Joseph, 6 Dec 2026: a week can be all own spawn, all bought, or a mix, even within one species', () => {
    const allOwn = spawnNeed([{ source: 'own-blue-oyster', blocks: 52 }, { source: 'own-lions-mane', blocks: 46 }], S)
    expect([allOwn.ownBlocks, allOwn.boughtBlocks, allOwn.boughtKg, allOwn.boughtCrc]).toEqual([98, 0, 0, 0])
    // 26 white bought + 26 blue on own spawn + 46 lion's mane bought.
    const mix = spawnNeed([{ source: 'fl-white', blocks: 26 }, { source: 'own-blue-oyster', blocks: 26 }, { source: 'fl-lm', blocks: 46 }], S)
    expect(mix.own).toEqual([{ key: 'blue-oyster', bags: 26 }])
    expect(mix.boughtBlocks).toBe(72)
    expect(mix.boughtCrc).toBe(25425 + 85880)
  })
  it('an unknown source keeps its blocks, as spawn made here', () => {
    const n = spawnNeed([{ source: 'own-new-species', blocks: 10 }], S)
    expect(n.own).toEqual([{ key: 'new-species', bags: 10 }])
  })
  it('more blocks per bag means fewer kilos', () => {
    // 4 blocks per bag: 26 -> 7 bags, 46 -> 12, 16 -> 4: 7 + 7 + 12 + 4 + 4 = 34 bags = 17 kg.
    expect(spawnNeed(lineRows(DEFAULT_LINES), { ...S, blocksPerBag: 4 }).boughtKg).toBe(17)
  })
  it('a lot with no spawn line follows the plan lines of its species', () => {
    const rows = lotRows([{ species_key: 'blue-oyster', bag_count: 40 }, { species_key: 'reishi', bag_count: 5 }, { species_key: 'lions-mane', bag_count: 10, spawn_source: 'own-lions-mane' }], DEFAULT_LINES)
    expect(rows).toEqual([{ source: 'fl-white', blocks: 20 }, { source: 'bm-grey', blocks: 20 }, { source: 'own-reishi', blocks: 5 }, { source: 'own-lions-mane', blocks: 10 }])
  })
  it('labels a source for people', () => {
    expect(sourceLabel('bm-grey')).toBe('GREY OYSTER // BIOSMATTER')
    expect(sourceLabel(null)).toBeNull()
  })
})

describe('run plan with bought spawn', () => {
  it('a week on bought spawn books kilos of spawn and no grain or spawn bags', () => {
    const n = spawnNeed(lineRows(DEFAULT_LINES), S)
    const lines = runLines(130, { split: n.own, bought: { blocks: n.boughtBlocks, kg: n.boughtKg } })
    const codes = lines.map((l) => l.code)
    expect(codes).toContain('SPAWN')
    expect(codes).not.toContain('GRAIN')
    expect(codes).not.toContain('SPAWN-BAG')
    expect(lines.find((l) => l.code === 'SPAWN')!.book).toBe(23)
    // Substrate and grow bags are the same as any 130-bag run.
    const plain = runLines(130)
    for (const code of ['SAWDUST', 'SOY-HULL', 'BAG-10']) expect(lines.find((l) => l.code === code)?.book).toBe(plain.find((l) => l.code === code)?.book)
  })
  it('a mixed week books grain only for the blocks on spawn made here', () => {
    // 16 comb tooth on own spawn: 16 x 0.3 lb = 4.8 lb -> 1 G2 bag (6 lb) and 1 master.
    const n = spawnNeed([{ source: 'fl-lm', blocks: 46 }, { source: 'own-comb-tooth', blocks: 16 }], S)
    const lines = runLines(62, { split: n.own, bought: { blocks: n.boughtBlocks, kg: n.boughtKg } })
    expect(lines.find((l) => l.code === 'SPAWN')!.book).toBe(8)
    expect(lines.find((l) => l.code === 'SPAWN-BAG')!.book).toBe(2)
    const all = runLines(62, { split: [{ key: 'lions-mane', bags: 46 }, { key: 'comb-tooth', bags: 16 }] })
    expect(lines.find((l) => l.code === 'GRAIN')!.qty).toBeLessThan(all.find((l) => l.code === 'GRAIN')!.qty)
  })
  it('no bought option: unchanged', () => {
    expect(runLines(130).map((l) => l.code)).toEqual(expect.arrayContaining(['GRAIN', 'SPAWN-BAG']))
    expect(runLines(130).map((l) => l.code)).not.toContain('SPAWN')
  })
})

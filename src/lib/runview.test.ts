import { describe, expect, it } from 'vitest'
import type { Run } from './runs'
import { compareRuns, dayNum, numDay, trendDots } from './runview'

// Just the fields the BE%, lost% and species columns read.
const run = (id: string, day: string, be: number | null, final = true, species = 'blue-oyster', contam = 0): Run =>
  ({ id, startDay: day, final, settled: final, species, lot: { bag_count: 10, status: 'fruiting' }, rec: { be, contamPct: contam }, hyd: { pct: null, mixes: [] } }) as unknown as Run

describe('trendDots', () => {
  it('keeps runs still growing out of the line', () => {
    const runs = [run('a', '2026-10-01', 40), run('b', '2026-10-08', 44), run('c', '2026-10-15', 48), run('d', '2026-10-22', 52), run('e', '2026-10-29', 56), run('f', '2026-11-05', 10, false)]
    const t = trendDots(runs, 'date', 'be')
    expect(t.dots.filter((d) => !d.open)).toHaveLength(5)
    expect(t.dots.find((d) => d.key === 'f')).toMatchObject({ open: true })
    expect(t.fit?.n).toBe(5)
    expect(t.fit?.slope).toBeCloseTo(4 / 7)
    expect(t.link.level).toBe('LIKELY')
    expect(numDay(dayNum('2026-10-01'))).toBe('2026-10-01')
  })
  it('says too few under five finished runs', () => {
    const t = trendDots([run('a', '2026-10-01', 40), run('b', '2026-10-08', 44)], 'date', 'be')
    expect(t.link.level).toBe('TOO FEW')
    expect(t.link.need).toBe(3)
  })
})

describe('compareRuns', () => {
  const runs = [
    run('a', '2026-10-01', 40, true, 'blue-oyster', 2),
    run('b', '2026-10-08', 42, true, 'blue-oyster', 4),
    run('c', '2026-10-15', 44, true, 'blue-oyster', 0),
    run('d', '2026-10-01', 30, true, 'lions-mane', 10),
    run('e', '2026-10-08', 32, true, 'lions-mane', 12),
    run('f', '2026-10-15', 34, true, 'lions-mane', 8),
    run('g', '2026-10-15', 99, false, 'lions-mane', 50),
  ]
  it('averages finished runs per group, best first', () => {
    const c = compareRuns(runs, 'species', 'be', (k) => k.toUpperCase())
    expect(c.groups.map((g) => [g.key, g.n, g.mean])).toEqual([['BLUE-OYSTER', 3, 42], ['LIONS-MANE', 3, 32]])
    expect(c.top?.key).toBe('BLUE-OYSTER')
  })
  it('puts the lowest first where low is good', () => {
    const c = compareRuns(runs, 'species', 'contam')
    expect(c.groups[0].key).toBe('blue-oyster')
    expect(c.top?.key).toBe('blue-oyster')
  })
})

import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LINES,
  averageSplit,
  frequencyText,
  getPlan,
  parsePlan,
  planBagsFor,
  planTotal,
  resetPlan,
  setLines,
  setWeekLines,
  weekIsCustom,
  weekLines,
  weekSplit,
  type CropPlan,
} from '../data/cropplan'

const std: CropPlan = { lines: DEFAULT_LINES, weeks: {} }

describe('crop plan (decided split, 3 Dec 2026)', () => {
  it('the default week is 26 white + 26 grey oyster, 46 lion\'s mane, 16 golden, 16 pink = 130', () => {
    expect(DEFAULT_LINES.map((l) => [l.source, l.blocks])).toEqual([
      ['fl-white', 26],
      ['bm-grey', 26],
      ['fl-lm', 46],
      ['fl-golden', 16],
      ['fl-pink', 16],
    ])
    expect(planTotal(std)).toBe(130)
  })
  it('screens that work by species see white + grey merged as one P. ostreatus line', () => {
    expect(averageSplit(std)).toEqual([
      { key: 'blue-oyster', bags: 52 },
      { key: 'lions-mane', bags: 46 },
      { key: 'golden-oyster', bags: 16 },
      { key: 'pink-oyster', bags: 16 },
    ])
    expect(weekSplit('2026-12-08', std).reduce((n, x) => n + x.bags, 0)).toBe(130)
  })
  it('coral tooth and phoenix are out of the default but can be added', () => {
    expect(planBagsFor('comb-tooth', std)).toBeNull()
    expect(planBagsFor('phoenix-oyster', std)).toBeNull()
    const p: CropPlan = { lines: [...DEFAULT_LINES, { id: 'ct', source: 'own-comb-tooth', blocks: 15, weight: 15 }], weeks: {} }
    expect(planBagsFor('comb-tooth', p)).toBe(15)
    expect(frequencyText('comb-tooth', p)).toBe('EVERY WEEK')
  })
  it('one knock can have its own split; others keep the weekly plan', () => {
    resetPlan()
    const own = [{ id: 'a', source: 'fl-lm', blocks: 60, weight: 60 }]
    setWeekLines('2027-01-12', own)
    expect(weekIsCustom('2027-01-14')).toBe(true) // same week
    expect(weekSplit('2027-01-12')).toEqual([{ key: 'lions-mane', bags: 60 }])
    // Other weeks: the usual split before the ramp starts (5 Jan 2027), the ramp step once it runs (Joseph 8 Dec 2026).
    expect(weekLines('2026-12-15')).toEqual(getPlan().lines)
    expect(weekLines('2027-01-19').reduce((t, l) => t + l.blocks, 0)).toBe(30)
    setWeekLines('2027-01-12', null)
    expect(weekIsCustom('2027-01-12')).toBe(false)
  })
  it('saving a new weekly split reaches every reader and survives a reload of the saved text', () => {
    resetPlan()
    const ls = [
      { id: 'w', source: 'fl-white', blocks: 30, weight: 30 },
      { id: 'g', source: 'bm-grey', blocks: 30, weight: 30 },
    ]
    setLines(ls)
    expect(planTotal()).toBe(60)
    const back = parsePlan(JSON.stringify(getPlan()))
    expect(back).toEqual(getPlan())
    resetPlan()
    expect(planTotal()).toBe(130)
  })
  it('a broken or old saved plan falls back to the decided split', () => {
    for (const raw of [null, '', '{', '{"slot":"golden-oyster","weeks":{}}', '{"lines":[{"id":1}]}', '{"lines":[{"id":"x","source":"nope","blocks":5}]}']) {
      expect(parsePlan(raw).lines.map((l) => l.blocks)).toEqual([26, 26, 46, 16, 16])
    }
    const p = parsePlan('{"lines":[{"id":"x","source":"fl-lm","blocks":"12.7"}],"weeks":{"abc":[],"150":[{"id":"y","source":"fl-pink","blocks":-3}]}}')
    expect(p.lines).toEqual([{ id: 'x', source: 'fl-lm', blocks: 12, weight: 12 }])
    expect(Object.keys(p.weeks)).toEqual(['150'])
    expect(p.weeks['150'][0].blocks).toBe(0)
  })
})

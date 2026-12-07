import { describe, expect, it } from 'vitest'
import { allot } from './runplan'
import { SPECIES } from '../data/species'

const pick = (...ids: string[]) => ids.map((id) => SPECIES.find((s) => s.id === id)!)

describe('run planner', () => {
  it('splits 130 bags by the crop plan and uses every bag', () => {
    const a = allot(130, pick('blue-oyster', 'lions-mane', 'golden-oyster', 'pink-oyster'))
    expect(a.reduce((n, x) => n + x.bags, 0)).toBe(130)
    expect(a.map((x) => x.bags)).toEqual([52, 46, 16, 16]) // white 26 + grey 26 merge as P. ostreatus
  })
  it('gives a single species the whole run', () => {
    expect(allot(77, pick('blue-oyster'))[0].bags).toBe(77)
  })
  it('handles any bag count', () => {
    for (const n of [1, 7, 50, 100, 333]) expect(allot(n, pick('blue-oyster', 'lions-mane', 'pink-oyster')).reduce((s, x) => s + x.bags, 0)).toBe(n)
  })
  it('a species not in the plan gets the average share of the others', () => {
    const a = allot(32, pick('golden-oyster', 'phoenix-oyster'))
    expect(a[0].bags).toBe(16)
    expect(a[1].assumed).toBe(true)
  })
})

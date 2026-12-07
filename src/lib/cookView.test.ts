import { describe, expect, it } from 'vitest'
import { crToMs, fToC, type CookReading } from './cook'
import { newRun } from './cookActions'
import { closeAt, curveGrid, readingRows, zonesFor } from './cookView'

const at = (time: string) => crToMs('2026-12-07', time)
const rd = (zone: string, time: string, f: number | null, psi: number | null = null): CookReading => ({ id: `${zone}${time}`, cook_run_id: 'r', taken_at: new Date(at(time)).toISOString(), zone, temp_f: f, psi })

describe('readingRows', () => {
  it('turns typed degrees C into stored F and keeps psi apart', () => {
    const r = readingRows('r', { CORE: '93', AIR: '', GAUGE: '15' }, 'C', '10:00', at('12:00'))
    if ('err' in r) throw new Error(r.err)
    expect(r.rows).toHaveLength(2)
    const core = r.rows.find((x) => x.zone === 'CORE')!
    expect(core.temp_f).toBeCloseTo(199.4, 1)
    expect(fToC(core.temp_f!)).toBeCloseTo(93, 0)
    expect(r.rows.find((x) => x.zone === 'GAUGE')!.psi).toBe(15)
    expect(r.at).toBe(at('10:00'))
  })
  it('reads a time later than now as yesterday', () => {
    const r = readingRows('r', { CORE: '200' }, 'F', '23:30', at('01:00'))
    if ('err' in r) throw new Error(r.err)
    expect(r.at).toBe(at('23:30') - 24 * 3600000)
  })
  it('says what is wrong', () => {
    expect(readingRows('r', { CORE: 'abc' }, 'F', '')).toEqual({ err: 'CORE: that is not a number.' })
    expect(readingRows('r', { CORE: '' }, 'F', '')).toEqual({ err: 'Type at least one reading.' })
    expect(readingRows('r', { CORE: '900' }, 'F', '')).toHaveProperty('err')
    expect(readingRows('r', { CORE: '200' }, 'F', '25:00')).toHaveProperty('err')
  })
})

describe('zonesFor', () => {
  it('starts from the defaults for the kind and adds logged probes', () => {
    expect(zonesFor('steam_box', [rd('TOP', '10:00', 150)])).toEqual(['AIR', 'CORE', 'TOP'])
    expect(zonesFor('pressure_75x', [])).toEqual(['GAUGE'])
  })
})

describe('curveGrid', () => {
  it('puts each probe on an even grid, straight between its readings and empty outside them', () => {
    const g = curveGrid([rd('CORE', '10:00', 100), rd('CORE', '11:00', 160), rd('AIR', '10:30', 200), rd('AIR', '11:00', 210), rd('GAUGE', '10:00', null, 15)], 13)
    expect(g.zones.map((z) => z.zone)).toEqual(['CORE', 'AIR'])
    expect(g.at[0]).toBe(at('10:00'))
    expect(g.at[g.at.length - 1]).toBe(at('11:00'))
    expect(g.at).toHaveLength(13) // 5-minute steps
    const core = g.zones[0].values
    expect(core[0]).toBe(100)
    expect(core[6]).toBe(130) // 10:30, half way
    expect(core[12]).toBe(160)
    const air = g.zones[1].values
    expect(air[5]).toBeNull()
    expect(air[6]).toBe(200)
  })
  it('is empty without temperatures', () => {
    expect(curveGrid([rd('GAUGE', '10:00', null, 15)])).toEqual({ at: [], zones: [] })
  })
})

describe('closeAt', () => {
  it('closes at the last reading when there is one', () => {
    const run = newRun('steam_box', { heater: '2x4500' })
    expect(closeAt({ origin: 1000, end: 5000 } as never, 9000)).toBe(5000)
    expect(closeAt({ origin: 1000, end: null } as never, 9000)).toBe(9000)
    expect(run.ended_at).toBeNull()
  })
})

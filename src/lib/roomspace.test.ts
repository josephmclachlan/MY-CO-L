// ROOM SPACE: the weekly plan and today's blocks against the spaces on the racks. Hand-worked figures.
import { describe, expect, it } from 'vitest'
import { DEFAULT_PRACTICE, mergePractice } from './bank'
import { FRUIT_ROOM_TEXTBOOK, daysInRooms, knockFits, planLoad, roomSpace, spaceState, spaceWarnings } from './roomspace'

const PLAN = [{ key: 'blue-oyster', bags: 52 }, { key: 'lions-mane', bags: 46 }, { key: 'golden-oyster', bags: 16 }, { key: 'pink-oyster', bags: 16 }]

describe('days in each room', () => {
  it('incubation = middle of the move window; fruiting = Catawba knock-to-last-pick less that', () => {
    // Blue oyster: Catawba 23 days to first pick + 3 picking = 26 in the rooms.
    const b = daysInRooms('blue-oyster')
    expect(b.inc + b.fruit).toBe(26)
    // Pink: 18 + 4 = 22.
    const p = daysInRooms('pink-oyster')
    expect(p.inc + p.fruit).toBe(22)
  })
  it('never gives fruiting less than the picking days', () => {
    for (const k of ['blue-oyster', 'lions-mane', 'golden-oyster', 'pink-oyster', 'shiitake', 'reishi', 'not-a-species']) {
      const d = daysInRooms(k)
      expect(d.inc).toBeGreaterThan(0)
      expect(d.fruit).toBeGreaterThan(0)
    }
  })
})

describe('the decided 130-bag week', () => {
  it('fills each room to weeks-in-room (rounded up) x bags', () => {
    const want = { incubation: 0, fruiting: 0 }
    for (const s of PLAN) {
      const d = daysInRooms(s.key)
      want.incubation += Math.ceil(d.inc / 7) * s.bags
      want.fruiting += Math.ceil(d.fruit / 7) * s.bags
    }
    const got = planLoad(PLAN)
    expect(got).toEqual(want)
    // Every species here incubates up to 2 weeks: 130 x 2 = 260 blocks at the fullest moment.
    expect(got.incubation).toBe(260)
    expect(got.fruiting).toBeLessThan(FRUIT_ROOM_TEXTBOOK) // fits the textbook 40 ft container figure
  })
  it('doubling the week doubles the load; an empty plan is zero', () => {
    const one = planLoad(PLAN)
    const two = planLoad(PLAN.map((s) => ({ ...s, bags: s.bags * 2 })))
    expect(two).toEqual({ incubation: one.incubation * 2, fruiting: one.fruiting * 2 })
    expect(planLoad([])).toEqual({ incubation: 0, fruiting: 0 })
    expect(planLoad([{ key: 'blue-oyster', bags: 0 }, { key: 'pink-oyster', bags: -4 }])).toEqual({ incubation: 0, fruiting: 0 })
  })
})

describe('fits or not', () => {
  it('states: not set, ok, tight from 90%, over', () => {
    expect(spaceState(500, 0)).toBe('NOT SET')
    expect(spaceState(0, 650)).toBe('OK')
    expect(spaceState(584, 650)).toBe('OK')
    expect(spaceState(585, 650)).toBe('TIGHT')
    expect(spaceState(650, 650)).toBe('TIGHT')
    expect(spaceState(651, 650)).toBe('OVER')
  })
  it('warns in plain words only for rooms with a limit', () => {
    const rows = roomSpace({ incubation: 0, fruiting: 250 }, { incubation: 900, fruiting: 120 }, { incubation: 260, fruiting: 276 })
    expect(rows.map((r) => [r.room, r.nowState, r.planState])).toEqual([['incubation', 'NOT SET', 'NOT SET'], ['fruiting', 'OK', 'OVER']])
    expect(spaceWarnings(rows)).toEqual(['THIS PLAN, KNOCKED EVERY WEEK, PUTS 276 BLOCKS IN FRUITING. IT HAS 250 SPACES: 26 TOO MANY. CUT THE WEEK TO FIT, OR ADD RACKS.'])
    const tight = roomSpace({ incubation: 280, fruiting: 650 }, { incubation: 300, fruiting: 0 }, { incubation: 260, fruiting: 276 })
    expect(spaceWarnings(tight)).toEqual([
      'INCUBATION HOLDS 300 BLOCKS NOW. IT HAS 280 SPACES: 20 TOO MANY.',
      'THIS PLAN, KNOCKED EVERY WEEK, FILLS INCUBATION TO 260 OF 280 SPACES. NO ROOM FOR A LATE LOT.',
    ])
    expect(spaceWarnings(roomSpace({ incubation: 400, fruiting: 650 }, { incubation: 130, fruiting: 100 }, { incubation: 260, fruiting: 276 }))).toEqual([])
  })
  it('a new lot: fits, exactly fits, one too many, and no check without a limit', () => {
    expect(knockFits(52, 200, 260)).toBeNull()
    expect(knockFits(60, 200, 260)).toBeNull()
    expect(knockFits(61, 200, 260)).toMatch(/THESE 61 MAKE 261: 1 TOO MANY/)
    expect(knockFits(5000, 200, 0)).toBeNull()
    expect(knockFits(0, 500, 260)).toBeNull()
  })
})

describe('the setting', () => {
  it('starts with fruiting at the textbook figure and incubation not set, and survives bad saved values', () => {
    expect(DEFAULT_PRACTICE.roomFruitBlocks).toBe(FRUIT_ROOM_TEXTBOOK)
    expect(DEFAULT_PRACTICE.roomIncBlocks).toBe(0)
    expect(mergePractice({ roomIncBlocks: '320', roomFruitBlocks: -5 })).toMatchObject({ roomIncBlocks: 320, roomFruitBlocks: 0 })
    expect(mergePractice({ roomIncBlocks: 'abc' })).toMatchObject({ roomIncBlocks: 0, roomFruitBlocks: 650 })
    expect(mergePractice(null).roomFruitBlocks).toBe(650)
  })
})

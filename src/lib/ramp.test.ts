import { describe, expect, it } from 'vitest'
import { CHECK_LINES, RAMP_CHECKS, RAMP_START, RAMP_STEPS, RAMP_WEEKS, checkDay, cleanStart, fullCartLines, knockOf, rampLines, rampNow, rampWeeks, stepOfWeek, weeksLate } from './ramp'
import { DEFAULT_PRACTICE, mergePractice } from './bank'
import { addDays, type BlockLot } from './xeno'
import type { Harvest } from './ledger'

const lot = (id: string, knock: string, bags: number, parent: string | null = null) => ({ id, knock_date: knock, bag_count: bags, parent_lot_id: parent }) as unknown as BlockLot
const pick = (day: string, kg: number) => ({ id: day + kg, block_lot_id: 'x', harvested_on: day, kg, flush: 1 }) as unknown as Harvest

describe('ramp plan (guide of 7 Dec 2026)', () => {
  it('lays out the guide dates: first knock 5 Jan, checks on the Fridays, full cart 20 Apr', () => {
    expect(RAMP_START).toBe('2027-01-05')
    const w = rampWeeks(RAMP_START, [], [], '2026-12-08')
    expect(w).toHaveLength(RAMP_WEEKS)
    expect(w.map((x) => x.knock).slice(0, 4)).toEqual(['2027-01-05', '2027-01-12', '2027-01-19', '2027-01-26'])
    expect(w[19].knock).toBe('2027-05-18')
    expect(RAMP_CHECKS.map((c) => checkDay(RAMP_START, c))).toEqual(['2027-01-22', '2027-02-19', '2027-03-19', '2027-04-16'])
    expect(knockOf(RAMP_START, stepOfWeek(16).from)).toBe('2027-04-20')
    // First picks for week 1: pink 23 Jan, oyster 28 Jan, golden 1 Feb (guide table).
    expect(w[0].firstPick).toEqual({ pink: '2027-01-23', oyster: '2027-01-28', golden: '2027-02-01' })
    expect(w[15].firstPick).toEqual({ pink: '2027-05-08', oyster: '2027-05-13', golden: '2027-05-17' })
  })

  it('steps 30, 60, 90, 120, 150 with at least 4 knocks after the 3-knock test', () => {
    const w = rampWeeks(RAMP_START, [], [], '2026-12-08')
    expect(w.map((x) => x.bags)).toEqual([30, 30, 30, 60, 60, 60, 60, 90, 90, 90, 90, 120, 120, 120, 120, 150, 150, 150, 150, 150])
    for (const s of RAMP_STEPS) expect(s.split.reduce((a, b) => a + b, 0)).toBe(s.bags)
    for (const s of RAMP_STEPS.slice(1, -1)) expect(s.to! - s.from + 1).toBe(4)
    expect(w.filter((x) => x.check).map((x) => [x.week, x.check!.id])).toEqual([[4, 'A'], [8, 'B'], [12, 'C'], [16, 'D']])
  })

  it('keeps the sales column in step with the 75% line at ₡13,000/kg', () => {
    for (const s of RAMP_STEPS) {
      expect(Math.abs(s.soldKg - s.harvestKg * 0.75)).toBeLessThan(0.11)
      expect(Math.abs(s.salesCrc - s.soldKg * 13000)).toBeLessThan(2000)
    }
    for (const l of CHECK_LINES) expect(l.at).toHaveLength(4)
  })

  it('gives the run planner lines that add up to each week, grey from week 2, the own-spawn test lot in weeks 5 to 7', () => {
    for (let w = 1; w <= RAMP_WEEKS; w++) expect(rampLines(w).reduce((t, l) => t + l.blocks, 0)).toBe(stepOfWeek(w).bags)
    expect(rampLines(1).find((l) => l.source === 'bm-grey')).toBeUndefined()
    expect(rampLines(1).find((l) => l.source === 'fl-white')!.blocks).toBe(12)
    expect(rampLines(2).find((l) => l.source === 'bm-grey')!.blocks).toBe(6)
    for (const w of [5, 6, 7]) expect(rampLines(w).find((l) => l.source === 'own-blue-oyster')!.blocks).toBe(6)
    for (const w of [4, 8, 16]) expect(rampLines(w).some((l) => l.source.startsWith('own-'))).toBe(false)
    const full = fullCartLines()
    expect(full.map((l) => l.blocks)).toEqual([30, 30, 54, 18, 18])
  })

  it('moves every date by the same weeks when the start moves', () => {
    const late = addDays(RAMP_START, 14)
    expect(weeksLate(late)).toBe(2)
    expect(weeksLate(RAMP_START)).toBe(0)
    const a = rampWeeks(RAMP_START, [], [], '2026-12-08')
    const b = rampWeeks(late, [], [], '2026-12-08')
    a.forEach((w, i) => {
      expect(b[i].knock).toBe(addDays(w.knock, 14))
      expect(b[i].firstPick.golden).toBe(addDays(w.firstPick.golden, 14))
    })
    expect(checkDay(late, RAMP_CHECKS[0])).toBe('2027-02-05')
  })

  it('sets knocked blocks and picked kilos from the records beside the plan, week by week', () => {
    const lots = [lot('a', '2027-01-05', 28), lot('b', '2027-01-05', 2, 'a'), lot('c', '2027-01-12', 30), lot('d', '2027-01-04', 1), lot('e', '2027-01-19', 30)]
    const picks = [pick('2027-01-23', 1.5), pick('2027-01-24', 0.5), pick('2027-01-25', 3)]
    const w = rampWeeks(RAMP_START, lots, picks, '2027-01-25')
    // Week 1 runs Mon 4 to Sun 10 Jan: a (28) and d (Monday, 1). The split-off child lot is not a new knock.
    expect(w[0].knocked).toBe(29)
    expect(w[1].knocked).toBe(30)
    expect(w[2].knocked).toBe(30)
    expect(w[2].picked).toBe(2)
    expect(w[3].when).toBe('now')
    expect(w[3].picked).toBe(3)
    expect(w[3].knocked).toBe(0)
    expect(w[4].knocked).toBeNull()
    const n = rampNow(RAMP_START, w, '2027-01-25')
    expect(n.phase).toBe('running')
    expect(n.week!.week).toBe(4)
    expect(n.step.bags).toBe(60)
    expect(n.next!.check.id).toBe('B')
    expect(n.next!.days).toBe(25)
    expect(n.behind).toEqual({ weeks: 3, plan: 90, knocked: 89 })
  })

  it('knows before, on a check day and after the ramp', () => {
    const before = rampNow(RAMP_START, rampWeeks(RAMP_START, [], [], '2026-12-08'), '2026-12-08')
    expect(before.phase).toBe('before')
    expect(before.daysToStart).toBe(28)
    expect(before.step.bags).toBe(30)
    expect(before.next!.check.id).toBe('A')
    expect(before.fullCart).toBe('2027-04-20')
    const onCheck = rampNow(RAMP_START, rampWeeks(RAMP_START, [], [], '2027-01-22'), '2027-01-22')
    expect(onCheck.next!.check.id).toBe('A')
    expect(onCheck.next!.days).toBe(0)
    const after = rampNow(RAMP_START, rampWeeks(RAMP_START, [], [], '2027-06-01'), '2027-06-01')
    expect(after.phase).toBe('after')
    expect(after.next).toBeNull()
    expect(after.step.bags).toBe(150)
  })

  it('saves the start with the farm settings and falls back to the guide on bad data', () => {
    expect(DEFAULT_PRACTICE.rampStart).toBe(RAMP_START)
    expect(mergePractice({ rampStart: '2027-01-19' }).rampStart).toBe('2027-01-19')
    expect(mergePractice({ rampStart: 'soon' }).rampStart).toBe(RAMP_START)
    expect(mergePractice({}).rampStart).toBe(RAMP_START)
    expect(cleanStart(42)).toBe(RAMP_START)
  })
})

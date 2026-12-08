import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_SCHEDULE, DEFAULT_STEPS, checkExtra, knocksBetween, mergeSchedule, nextPlannedKnock, rampWeekOfDay, scaleLines, setLiveSchedule, spread, withExtra, withSkip, withWeekBags, type FarmSchedule } from './schedule'
import { weekLines, weekSource } from '../data/cropplan'
import { checkDay, rampChecks, rampSteps, rampWeeks, stepOfWeek, RAMP_START, RAMP_STEPS } from './ramp'
import { calendarEvents, routineFor, type CalInput } from './calendar'
import { lineSpecies } from '../data/cropplan'
import { isOwnSource } from '../data/spawnsources'

// Joseph 8 Dec 2026: the ramp drives every planner; one number per week (60, 0, 150) sweeps everywhere; any
// number of knocks a week on any day; one-off runs; the long-term rules changed in the app.

const START = RAMP_START // Tuesday 5 Jan 2027
const total = (ls: { blocks: number }[]) => ls.reduce((t, l) => t + l.blocks, 0)
const wl = (s: FarmSchedule) => (d: string) => weekLines(d, undefined, s, START)

afterEach(() => setLiveSchedule(DEFAULT_SCHEDULE, START))

describe('farm schedule', () => {
  it('shares whole numbers exactly', () => {
    expect(spread(60, [6, 6, 12, 3, 3])).toEqual([12, 12, 24, 6, 6])
    expect(spread(7, [1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(7)
    expect(spread(0, [1, 2])).toEqual([0, 0])
  })

  it('the ramp drives the weekly plan: 30, then 60 from week 4, 150 from week 16, nothing changed before the ramp', () => {
    const s = DEFAULT_SCHEDULE
    expect(total(weekLines('2027-01-05', undefined, s, START))).toBe(30)
    expect(total(weekLines('2027-01-26', undefined, s, START))).toBe(60)
    expect(total(weekLines('2027-04-20', undefined, s, START))).toBe(150)
    expect(total(weekLines('2027-09-07', undefined, s, START))).toBe(150) // the full cart carries on
    expect(rampWeekOfDay(START, '2027-01-04')).toBe(1) // the Monday steam belongs to week 1
    expect(rampWeekOfDay(START, '2027-01-03')).toBe(0)
  })

  it('one number for one week sweeps the plan: 60, 0 or 150, keeping the split', () => {
    let s = withWeekBags(DEFAULT_SCHEDULE, '2027-01-14', 60) // any day of the week
    expect(total(weekLines('2027-01-12', undefined, s, START))).toBe(60)
    expect(weekSource('2027-01-12', undefined, s, START)).toContain('60 bags set')
    s = withWeekBags(s, '2027-01-19', 0)
    expect(total(weekLines('2027-01-19', undefined, s, START))).toBe(0)
    const k = knocksBetween('2027-01-01', '2027-01-31', wl(s), s, START)
    expect(k.map((x) => [x.day, total(x.lines)])).toEqual([['2027-01-05', 30], ['2027-01-12', 60], ['2027-01-26', 60]])
    s = withWeekBags(s, '2027-01-12', null)
    expect(total(weekLines('2027-01-12', undefined, s, START))).toBe(30)
  })

  it('more than one knock a week: two knock days share the week, each with its own steam day', () => {
    const s: FarmSchedule = { ...DEFAULT_SCHEDULE, knockDays: [2, 5], steamLead: 1 }
    const k = knocksBetween('2027-01-25', '2027-01-31', wl(s), s, START)
    expect(k.map((x) => [x.day, x.steam, total(x.lines)])).toEqual([['2027-01-26', '2027-01-25', 30], ['2027-01-29', '2027-01-28', 30]])
    // Skip one of them and the other takes the whole week.
    const s2 = withSkip(s, '2027-01-29', true)
    expect(knocksBetween('2027-01-25', '2027-01-31', wl(s2), s2, START).map((x) => [x.day, total(x.lines)])).toEqual([['2027-01-26', 60]])
  })

  it('one-off runs on any day, as many as wanted, on top of the pattern', () => {
    let s = withExtra(DEFAULT_SCHEDULE, { id: 'a', knock: '2027-01-07', steam: '2027-01-06', lines: [{ id: 'w', source: 'fl-white', blocks: 10, weight: 10 }], note: 'Extra white for a hotel' })
    s = withExtra(s, { id: 'b', knock: '2027-01-08', steam: null, lines: [{ id: 'p', source: 'fl-pink', blocks: 4, weight: 4 }], note: '' })
    const k = knocksBetween('2027-01-04', '2027-01-10', wl(s), s, START)
    expect(k.map((x) => [x.day, x.extra, total(x.lines)])).toEqual([['2027-01-05', false, 30], ['2027-01-07', true, 10], ['2027-01-08', true, 4]])
    expect(checkExtra({ knock: '2027-01-08', steam: '2027-01-09', lines: k[1].lines })).toMatch(/before the knock/)
    expect(checkExtra({ knock: '2027-01-08', steam: null, lines: [] })).toMatch(/blocks/)
  })

  it('a knock on another weekday and a longer steam lead move every date', () => {
    const s: FarmSchedule = { ...DEFAULT_SCHEDULE, knockDays: [3], steamLead: 2 }
    const k = knocksBetween('2027-01-04', '2027-01-10', wl(s), s, START)
    expect(k.map((x) => [x.day, x.steam])).toEqual([['2027-01-06', '2027-01-04']])
    expect(nextPlannedKnock('2026-12-08', wl(s), s, START)?.day).toBe('2027-01-06') // the next real knock, not "next Tuesday"
  })

  it('the ramp steps are changed in the app: bags, knocks and split; checks follow', () => {
    const steps = [...DEFAULT_STEPS.slice(0, 2), { bags: 100, knocks: 2, split: [20, 20, 36, 12, 12] as [number, number, number, number, number] }, DEFAULT_STEPS[4]]
    const s: FarmSchedule = { ...DEFAULT_SCHEDULE, steps, checkLead: 3 }
    setLiveSchedule(s, START)
    const rs = rampSteps()
    expect(rs.map((x) => [x.bags, x.from, x.to])).toEqual([[30, 1, 3], [60, 4, 7], [100, 8, 9], [150, 10, null]])
    expect(rs[2].salesCrc).toBe(Math.round((rs[2].soldKg * 13000) / 1000) * 1000)
    expect(rampChecks().map((c) => [c.id, c.to, c.week])).toEqual([['A', 60, 4], ['B', 100, 8], ['C', 150, 10]])
    expect(checkDay(START, rampChecks()[0])).toBe('2027-01-23') // 3 days before the 26 Jan knock
    expect(total(weekLines('2027-02-23', undefined, s, START))).toBe(100)
    expect(rampWeeks(START, [], [], '2026-12-08').map((w) => w.bags).slice(0, 11)).toEqual([30, 30, 30, 60, 60, 60, 60, 100, 100, 150, 150])
    expect(stepOfWeek(9).bags).toBe(100)
  })

  it('the guide\'s steps give the guide\'s numbers unchanged', () => {
    expect(rampSteps()).toEqual(RAMP_STEPS)
  })

  it('reads a saved schedule; bad values fall back', () => {
    const m = mergeSchedule({ knockDays: [9, 'x', 2, 2, 5], steamLead: -3, steps: [{ split: [1, 1, 1, 1, 1], knocks: 0 }], weekBags: { '2027-01-04': '45', nope: 3 }, extra: [{ id: 'z', knock: 'soon', lines: [] }] })
    expect(m.knockDays).toEqual([2, 5])
    expect(m.steamLead).toBe(0)
    expect(m.steps).toEqual([{ bags: 5, knocks: 1, split: [1, 1, 1, 1, 1] }])
    expect(m.weekBags).toEqual({ '2027-01-04': 45 })
    expect(m.extra).toEqual([])
    expect(mergeSchedule(null)).toEqual(DEFAULT_SCHEDULE)
    expect(scaleLines([{ id: 'a', source: 'fl-white', blocks: 0, weight: 2 }, { id: 'b', source: 'fl-pink', blocks: 0, weight: 1 }], 9).map((l) => l.blocks)).toEqual([6, 3])
  })
})

describe('calendar from the farm schedule', () => {
  const base = (s: FarmSchedule, over: Partial<CalInput> = {}): CalInput => ({
    today: '2026-12-08', from: '2027-01-01', to: '2027-02-07', speciesName: (k) => k, strains: [], cultures: [], grain: [], cooks: [], lots: [], rows: [], harvests: [], sales: [],
    cleanLog: [], cleanDue: [], maintLog: [], maintNames: new Map(), maintDue: [], water: [], waterDue: [], waterEvery: {}, tax: [], bank: [], weekPlan: () => [], firstKnock: START,
    route: 'weekly', rampStart: START, improve: [],
    knocks: knocksBetween('2026-12-08', '2027-04-30', wl(s), s, START).map((k) => ({ ...k, lines: k.lines.map((l) => ({ species: lineSpecies(l), blocks: l.blocks, own: isOwnSource(l.source) })) })),
    ...over,
  })

  it('shows every knock and steam cook the schedule plans, a week set to 0 shows none, extras show too', () => {
    let s = withWeekBags(DEFAULT_SCHEDULE, '2027-01-18', 0)
    s = withExtra(s, { id: 'x', knock: '2027-01-21', steam: '2027-01-20', lines: [{ id: 'w', source: 'fl-white', blocks: 8, weight: 8 }], note: '' })
    s = { ...s, knockDays: [2, 5] }
    const ev = calendarEvents(base(s))
    const knocks = ev.filter((e) => e.kind === 'knock').map((e) => [e.day, e.title])
    expect(knocks).toContainEqual(['2027-01-05', 'Knock 15 blocks'])
    expect(knocks).toContainEqual(['2027-01-08', 'Knock 15 blocks'])
    expect(knocks).toContainEqual(['2027-01-21', 'Extra knock 8 blocks'])
    expect(knocks.filter(([d]) => d! >= '2027-01-18' && d! <= '2027-01-24')).toEqual([['2027-01-21', 'Extra knock 8 blocks']])
    expect(ev.filter((e) => e.kind === 'steam').map((e) => e.day)).toContain('2027-01-20')
    // Two knocks fed by steam on two days, one line a day.
    expect(ev.filter((e) => e.kind === 'steam' && e.day <= '2027-01-10').map((e) => [e.day, e.title])).toEqual([['2027-01-04', 'Steam cook, 15 bags'], ['2027-01-07', 'Steam cook, 15 bags']])
  })

  it('reminders come from the planned day: knock day only when a knock is planned', () => {
    const s = DEFAULT_SCHEDULE
    const onKnock = routineFor(calendarEvents(base(s, { today: '2027-01-05', from: '2027-01-05', to: '2027-01-05' })), '2027-01-05')
    const knock = onKnock.find((r) => r.check === 'knock')!
    expect(knock.text).toMatch(/^TODAY: KNOCK 30 BLOCKS \(.*\)\. OPEN THE KNOCK DAY CHECKLIST\.$/)
    expect(onKnock.map((r) => r.text)).toContainEqual('TODAY: RAMP STEP 1: 30 BAGS A WEEK')
    expect(routineFor(calendarEvents(base(s, { today: '2027-01-04', from: '2027-01-04', to: '2027-01-04' })), '2027-01-04').find((r) => r.check === 'cook')!.text).toMatch(/^TODAY: STEAM COOK, 30 BAGS\./)
    const s0 = withWeekBags(s, '2027-01-12', 0)
    expect(routineFor(calendarEvents(base(s0, { today: '2027-01-12', from: '2027-01-12', to: '2027-01-12' })), '2027-01-12').filter((r) => r.check)).toEqual([])
    // Today (8 Dec 2026), before the first knock: no "Tuesday is knock day".
    expect(routineFor(calendarEvents(base(s, { from: '2026-12-08', to: '2026-12-08' })), '2026-12-08')).toEqual([])
  })
})

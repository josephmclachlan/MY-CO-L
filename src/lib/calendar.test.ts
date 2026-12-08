import { describe, expect, it } from 'vitest'
import { rampPlan, rampWeekOf, RAMP_STEPS, stepOfWeek } from './ramp'
import { calendarEvents, lotSpans, mondayOf, monthGrid, rackLoad, daysIn, type CalInput } from './calendar'
import { board } from './mission'
import { planChain, type BlockLot, type Culture, type GrainRun, type Strain } from './xeno'
import type { Harvest } from './ledger'
import type { CleanDue, MaintStatus } from './facility'

const strain = { id: 's1', code: 'BO-01', species_key: 'blue-oyster', active: true } as unknown as Strain
const cult = (id: string, kind: Culture['kind'], made: string, parent: string | null, p: number | null, batch: string | null = null) =>
  ({ id, strain_id: 's1', parent_culture_id: parent, kind, p_level: p, made_on: made, status: 'clean', cold_since: null, location: null, label: null, notes: null, bank_batch: batch }) as Culture
const lot = (id: string, code: string, knock: string, status: BlockLot['status'], moved: string | null = null) =>
  ({ id, lot_code: code, species_key: 'blue-oyster', knock_date: knock, bag_count: 30, status, to_fruiting_on: moved, parent_lot_id: null }) as unknown as BlockLot

function base(over: Partial<CalInput> = {}): CalInput {
  return {
    today: '2026-12-08',
    from: '2026-11-30',
    to: '2027-01-31',
    speciesName: (k) => (k === 'blue-oyster' ? 'Blue oyster' : k),
    strains: [strain],
    cultures: [],
    grain: [],
    cooks: [],
    lots: [],
    rows: [],
    harvests: [],
    sales: [],
    cleanLog: [],
    cleanDue: [],
    maintLog: [],
    maintNames: new Map(),
    maintDue: [],
    water: [],
    waterDue: [],
    waterEvery: {},
    tax: [],
    bank: [],
    weekPlan: () => [],
    firstKnock: '2027-01-05',
    route: 'weekly',
    rampStart: '2027-01-05',
    improve: [],
    ...over,
  }
}

describe('farm calendar', () => {
  it('names each lab transfer from the records: storage slants, slant to plate, plate to plate, G1, G2', () => {
    const cultures = [
      cult('m', 'plate', '2026-11-01', null, 0),
      cult('a', 'slant', '2026-12-01', 'm', 1, 'B1'),
      cult('b', 'slant', '2026-12-01', 'm', 1, 'B1'),
      cult('p1', 'plate', '2026-12-02', 'a', 1),
      cult('p2', 'plate', '2026-12-03', 'p1', 2),
      cult('p3', 'plate', '2026-12-03', 'p1', 2),
    ]
    const grain = [
      { id: 'g1', generation: 'G1', strain_id: 's1', bag_count: 2, inoculated_on: '2026-12-04' },
      { id: 'g2', generation: 'G2', strain_id: 's1', bag_count: 6, inoculated_on: '2026-12-07' },
    ] as unknown as GrainRun[]
    const ev = calendarEvents(base({ cultures, grain }))
    const t = ev.filter((e) => e.state === 'done').map((e) => `${e.day} ${e.kind} ${e.title}`)
    expect(t).toEqual([
      '2026-12-01 bank New storage slants: BO-01 × 2',
      '2026-12-02 plate Slant to plate (P1): BO-01 × 1',
      '2026-12-03 plate Plate to plate (P2): BO-01 × 2',
      '2026-12-04 g1 Plate to master (G1): BO-01, 2 bags',
      '2026-12-07 g2 Master to G2: BO-01, 6 bags',
    ])
    expect(ev.filter((e) => e.state === 'done').every((e) => e.topic === 'lab')).toBe(true)
  })

  it('plans Monday steam and cooling and the Tuesday knock from the run planner, never before the first knock', () => {
    const ev = calendarEvents(base({ weekPlan: () => [{ species: 'blue-oyster', blocks: 30, own: false }] }))
    const steam = ev.filter((e) => e.kind === 'steam').map((e) => e.day)
    const knock = ev.filter((e) => e.kind === 'knock').map((e) => e.day)
    expect(steam[0]).toBe('2027-01-04')
    expect(knock[0]).toBe('2027-01-05')
    expect(knock).toEqual(['2027-01-05', '2027-01-12', '2027-01-19', '2027-01-26'])
    expect(ev.filter((e) => e.kind === 'cool').map((e) => e.day)).toEqual(steam)
    expect(ev.find((e) => e.kind === 'knock')!.detail).toBe('Blue oyster 30')
  })

  it('works the own-spawn chain back from each knock with the spawn planner sums', () => {
    const own = (d: string) => (d >= '2027-02-02' ? [{ species: 'blue-oyster', blocks: 6, own: true }] : [{ species: 'blue-oyster', blocks: 30, own: false }])
    const ev = calendarEvents(base({ to: '2027-02-28', weekPlan: own }))
    const p = planChain('blue-oyster', 6, '2027-02-02', 'weekly')
    const plate = ev.find((e) => e.kind === 'plate' && e.state === 'planned')!
    const g2 = ev.find((e) => e.kind === 'g2' && e.state === 'planned')!
    expect(plate.day).toBe(p.plateBy)
    expect(g2.day).toBe(p.g2By)
    expect(g2.title).toContain('Master to G2: Blue oyster')
    if (p.g1By) expect(ev.find((e) => e.kind === 'g1' && e.state === 'planned')!.day).toBe(p.g1By)
    expect(plate.go.page).toBe('spawnplan')
  })

  it('puts a live lot on its expected move and first pick, and a late move on today', () => {
    const lots = [lot('l1', 'B1201', '2026-12-01', 'incubating'), lot('l2', 'B1101', '2026-11-01', 'incubating')]
    const rows = board(lots, [], [], '2026-12-08')
    const ev = calendarEvents(base({ lots, rows }))
    const moves = ev.filter((e) => e.kind === 'move')
    const late = moves.find((e) => e.title.includes('B1101'))!
    expect(late.state).toBe('late')
    expect(late.day).toBe('2026-12-08')
    const next = moves.find((e) => e.title.includes('B1201'))!
    expect(next.state).toBe('planned')
    expect(next.day).toBe(rows.find((r) => r.lot.id === 'l1')!.moveOn)
    expect(ev.some((e) => e.kind === 'knock' && e.state === 'done' && e.title.startsWith('Knock: B1201'))).toBe(true)
  })

  it('repeats cleaning and upkeep on their schedules, one cleaning line a day naming every room', () => {
    const cleanDue = [
      { room: 'fruiting', last: null, every: 1, dueOn: '2026-12-09', left: 1, state: 'soon' },
      { room: 'lab', last: null, every: 2, dueOn: '2026-12-09', left: 1, state: 'soon' },
    ] as CleanDue[]
    const maintDue = [{ item: { id: 'm1', name: 'Humidifier clean', every_days: 7 }, state: 'ok', dueOn: '2026-12-10', daysLeft: 2, hoursSince: null, hoursLeft: null, text: '' }] as unknown as MaintStatus[]
    const ev = calendarEvents(base({ to: '2026-12-20', cleanDue, maintDue }))
    const clean = ev.filter((e) => e.kind === 'clean')
    expect(clean.find((e) => e.day === '2026-12-09')!.title).toBe('Clean: Fruiting, Lab')
    expect(clean.find((e) => e.day === '2026-12-10')!.title).toBe('Clean: Fruiting')
    expect(new Set(clean.map((e) => e.day)).size).toBe(clean.length)
    expect(ev.filter((e) => e.kind === 'upkeep').map((e) => e.day)).toEqual(['2026-12-10', '2026-12-17'])
  })

  it('shows the ramp checks and step-ups on their days', () => {
    const ev = calendarEvents(base({ to: '2027-04-30' }))
    expect(ev.filter((e) => e.kind === 'ramp' && e.title.startsWith('Ramp check')).map((e) => e.day)).toEqual(['2027-01-22', '2027-02-19', '2027-03-19', '2027-04-16'])
    expect(ev.find((e) => e.title === 'Ramp step 5: 150 bags a week')!.day).toBe('2027-04-20')
  })

  it('draws lots on the racks and counts blocks per day by stage', () => {
    const lots = [lot('a', 'B1101', '2026-11-01', 'fruiting', '2026-11-20'), lot('b', 'B1201', '2026-12-01', 'incubating')]
    const harvests = [{ id: 'h', block_lot_id: 'a', harvested_on: '2026-12-05', kg: 5, flush: 1 }] as unknown as Harvest[]
    const rows = board(lots, [], harvests, '2026-12-08')
    const spans = lotSpans({ from: '2026-11-01', to: '2026-12-31', today: '2026-12-08', lots, harvests, rows })
    expect(spans.map((s) => `${s.code} ${s.stage} ${s.from}`)).toEqual(['B1101 incubation 2026-11-01', 'B1101 fruiting 2026-11-20', 'B1201 incubation 2026-12-01'])
    // A stage that ended before the range is left out.
    expect(lotSpans({ from: '2026-11-30', to: '2026-12-31', today: '2026-12-08', lots, harvests, rows }).map((s) => `${s.code} ${s.stage}`)).toEqual(['B1101 fruiting', 'B1201 incubation'])
    const load = rackLoad(spans, daysIn('2026-12-01', '2026-12-02'))
    expect(load[0]).toEqual({ day: '2026-12-01', incubation: 30, fruiting: 30 })
  })

  it('builds whole weeks for the month grid', () => {
    const g = monthGrid('2027-02')
    expect(g[0]).toBe('2027-02-01')
    expect(g[g.length - 1]).toBe('2027-02-28')
    expect(g.length % 7).toBe(0)
    const d = monthGrid('2026-12')
    expect(d[0]).toBe('2026-11-30')
    expect(d[d.length - 1]).toBe('2027-01-03')
    expect(mondayOf('2026-12-13')).toBe('2026-12-07')
  })

  it('follows the ramp guide: 30 bags from 5 Jan, the own white oyster chain for 2 Feb, lion\'s mane waiting on check B', () => {
    const rampIn = (day: string) => {
      const w = rampWeekOf('2027-01-05', day)
      return w > 0 ? rampPlan(w) : []
    }
    const ev = calendarEvents(base({ from: '2026-12-21', to: '2027-03-21', weekPlan: rampIn }))
    const knock = (d: string) => ev.find((e) => e.kind === 'knock' && e.day === d)
    expect(knock('2026-12-29')).toBeUndefined()
    expect(knock('2027-01-05')?.title).toBe('Knock 30 blocks')
    expect(knock('2027-01-05')?.detail).not.toMatch(/Grey/)
    expect(knock('2027-01-26')?.title).toBe('Knock 60 blocks')
    expect(knock('2027-02-02')?.detail).toMatch(/Blue oyster 6 \(own spawn\)/)
    // The guide: agar late Dec, grain run Wed 6 Jan, first master Thu 7 Jan, G2 Thu 21 Jan, first own knock Tue 2 Feb.
    const lab = ev.filter((e) => e.state === 'planned' && e.topic === 'lab')
    const on = (d: string, kind: string) => lab.filter((e) => e.day === d && e.kind === kind)
    expect(on('2026-12-30', 'plate')).toHaveLength(1)
    expect(on('2026-12-29', 'labcook')[0]?.title).toMatch(/Agar cook/)
    expect(on('2027-01-06', 'labcook')[0]?.title).toMatch(/Grain cook \(75X\) for masters/)
    expect(on('2027-01-07', 'g1')).toHaveLength(1)
    expect(on('2027-01-20', 'labcook')[0]?.title).toMatch(/for G2/)
    expect(on('2027-01-21', 'g2')).toHaveLength(1)
    // White oyster from week 8 (23 Feb) waits on check B; lion's mane masters start after check B (19 Feb) for
    // the week 12 knock (23 Mar), which waits on check C. Grain runs stay on Wednesdays, away from Monday steam.
    expect(lab.some((e) => e.kind === 'g2' && /23 Feb/.test(e.detail ?? '') && /check B passes/.test(e.detail ?? ''))).toBe(true)
    const lmMaster = lab.find((e) => e.kind === 'g1' && /lions-mane/.test(e.title) && /23 Mar/.test(e.detail ?? ''))
    expect(lmMaster?.day).toBe('2027-02-23')
    expect(lmMaster?.detail).toMatch(/check C passes/)
    expect(lab.filter((e) => e.kind === 'labcook').every((e) => /Agar/.test(e.title) || new Date(`${e.day}T12:00:00Z`).getUTCDay() === 3)).toBe(true)
    expect(knock('2027-02-23')?.detail).not.toMatch(/lions-mane \d+ \(own/)
  })

  it('rampPlan keeps each step\'s bag count while own spawn phases in', () => {
    for (const w of [1, 4, 5, 8, 12, 16, 20, 30]) {
      const s = stepOfWeek(Math.min(w, 20))
      expect(rampPlan(w).reduce((t, l) => t + l.blocks, 0)).toBe(s.bags)
    }
    expect(rampPlan(5).filter((l) => l.own)).toEqual([{ species: 'blue-oyster', blocks: 6, own: true, ifCheck: null }])
    expect(rampPlan(8).filter((l) => l.own).map((l) => [l.species, l.ifCheck])).toEqual([['blue-oyster', 'B']])
    expect(rampPlan(12).find((l) => l.species === 'lions-mane')).toMatchObject({ own: true, ifCheck: 'C', blocks: RAMP_STEPS[3].split[2] })
    expect(rampWeekOf('2027-01-05', '2027-01-04')).toBe(0)
    expect(rampWeekOf('2027-01-05', '2027-02-02')).toBe(5)
  })
})

import { describe, expect, it } from 'vitest'
import { MemoryBackend, Store } from './store'
import { IMPROVE_TABLE, checkImprovement, defaultCheck, improveReminders, improveSummary, type Improvement } from './improve'
import { decideImprovement, deleteImprovement, reopenImprovement, saveImprovement, startTrying, type ImproveInput } from './improveActions'
import { dueGroups } from './overview'

const TODAY = '2026-12-08'
const idea: ImproveInput = { title: 'Lion’s mane blocks wait in incubation past day 21', area: 'incubation', waste: 'waiting', measure: 'Lots late to move: 3 now', cause: 'Fruiting racks full on Tuesdays', change: null, opened_on: '2026-12-01', who: 'jm' }
const rec = (p: Partial<Improvement>): Improvement => ({ id: 'x', opened_on: '2026-11-01', title: 'T', area: 'other', waste: 'other', measure: null, cause: null, change: null, status: 'idea', started_on: null, check_on: null, closed_on: null, result: null, who: null, ...p })

describe('improvement rules', () => {
  it('needs a title and sensible days for each status', () => {
    const base = { title: 'Fewer stale kilos', opened_on: '2026-12-01', status: 'idea' as const, started_on: null, check_on: null, closed_on: null }
    expect(checkImprovement(base, TODAY)).toBeNull()
    expect(checkImprovement({ ...base, title: '  ' }, TODAY)).toMatch(/WRONG/)
    expect(checkImprovement({ ...base, title: 'x'.repeat(141) }, TODAY)).toMatch(/140/)
    expect(checkImprovement({ ...base, opened_on: '2026-12-09' }, TODAY)).toMatch(/FUTURE/)
    expect(checkImprovement({ ...base, status: 'trying' }, TODAY)).toMatch(/STARTED/)
    expect(checkImprovement({ ...base, status: 'trying', started_on: '2026-11-30', check_on: '2026-12-20' }, TODAY)).toMatch(/BEFORE THE DAY IT WAS WRITTEN/)
    expect(checkImprovement({ ...base, status: 'trying', started_on: '2026-12-02', check_on: null }, TODAY)).toMatch(/CHECK/)
    expect(checkImprovement({ ...base, status: 'trying', started_on: '2026-12-02', check_on: '2026-12-01' }, TODAY)).toMatch(/BEFORE THE START/)
    expect(checkImprovement({ ...base, status: 'trying', started_on: '2026-12-02', check_on: '2026-12-16' }, TODAY)).toBeNull()
    expect(checkImprovement({ ...base, status: 'kept', started_on: '2026-12-02', check_on: '2026-12-16', closed_on: null }, TODAY)).toMatch(/DECIDED/)
    expect(checkImprovement({ ...base, status: 'kept', started_on: '2026-12-02', check_on: '2026-12-16', closed_on: '2026-12-01' }, TODAY)).toMatch(/BEFORE IT STARTED/)
    expect(checkImprovement({ ...base, status: 'dropped', started_on: '2026-12-02', check_on: '2026-12-16', closed_on: '2026-12-08' }, TODAY)).toBeNull()
  })
  it('offers a check two weeks after the start', () => {
    expect(defaultCheck('2026-12-08')).toBe('2026-12-22')
  })
})

describe('the board and its reminders', () => {
  const list = [
    rec({ id: 'i1', status: 'idea', opened_on: '2026-11-20', title: 'B' }),
    rec({ id: 'i2', status: 'idea', opened_on: '2026-12-02', title: 'A' }),
    rec({ id: 't1', status: 'trying', started_on: '2026-11-20', check_on: '2026-12-10', title: 'Shorter soak' }),
    rec({ id: 't2', status: 'trying', started_on: '2026-11-10', check_on: '2026-12-01', title: 'Crates by the door' }),
    rec({ id: 't3', status: 'trying', started_on: '2026-11-10', check_on: '2026-12-08', title: 'Label carts' }),
    rec({ id: 'k1', status: 'kept', started_on: '2026-10-01', closed_on: '2026-11-15' }),
    rec({ id: 'k0', status: 'kept', started_on: '2025-10-01', closed_on: '2025-12-15' }),
    rec({ id: 'd1', status: 'dropped', started_on: '2026-10-01', closed_on: '2026-12-01' }),
  ]
  it('sorts ideas newest first, changes by check day, decisions newest first', () => {
    const s = improveSummary(list, TODAY)
    expect(s.ideas.map((x) => x.id)).toEqual(['i2', 'i1'])
    expect(s.trying.map((x) => x.id)).toEqual(['t2', 't3', 't1'])
    expect(s.due.map((x) => x.id)).toEqual(['t2', 't3'])
    expect(s.done.map((x) => x.id)).toEqual(['d1', 'k1', 'k0'])
    expect([s.keptThisYear, s.droppedThisYear]).toEqual([1, 1])
  })
  it('makes one reminder per change being tried, late once the check day has passed', () => {
    const r = improveReminders(list, TODAY)
    expect(r.map((x) => [x.key, x.due, x.warn])).toEqual([
      ['imp:t1', '2026-12-10', false],
      ['imp:t2', '2026-12-01', true],
      ['imp:t3', '2026-12-08', false],
    ])
    expect(r[1].text).toBe('CHECK THE CHANGE: Crates by the door // TRYING SINCE 2026-11-10. KEEP IT OR DROP IT?')
    const g = dueGroups(r, TODAY)
    expect([g.overdue.length, g.today.length, g.week.length]).toEqual([1, 1, 1])
  })
})

describe('improvement writes', () => {
  it('writes an idea, tries it, keeps trying, decides, reopens and deletes it', async () => {
    const st = new Store(new MemoryBackend())
    const a = await saveImprovement(st, null, { ...idea, cause: '  Fruiting  racks full ' }, TODAY)
    expect(a).toMatchObject({ status: 'idea', cause: 'Fruiting racks full', who: 'jm', started_on: null })
    await expect(saveImprovement(st, null, { ...idea, title: '' }, TODAY)).rejects.toThrow(/WRONG/)
    await expect(decideImprovement(st, a.id, true, null, TODAY, TODAY)).rejects.toThrow(/START TRYING/)

    const t = await startTrying(st, a.id, 'Move LM on Mondays', '2026-12-03', '2026-12-17', TODAY)
    expect(t).toMatchObject({ status: 'trying', change: 'Move LM on Mondays', started_on: '2026-12-03', check_on: '2026-12-17' })
    // Keep trying: a new check day, same start, same change when none is typed.
    const again = await startTrying(st, a.id, null, TODAY, '2026-12-31', TODAY)
    expect(again).toMatchObject({ started_on: '2026-12-03', check_on: '2026-12-31', change: 'Move LM on Mondays' })
    // Editing the words keeps the status and the days.
    const edited = await saveImprovement(st, a.id, { ...idea, measure: 'Lots late to move: 0 for 2 weeks' }, TODAY)
    expect(edited).toMatchObject({ status: 'trying', started_on: '2026-12-03', measure: 'Lots late to move: 0 for 2 weeks', created_at: a.created_at })

    await expect(decideImprovement(st, a.id, true, null, '2026-12-02', TODAY)).rejects.toThrow(/BEFORE IT STARTED/)
    const kept = await decideImprovement(st, a.id, true, 'No lot late since', TODAY, TODAY)
    expect(kept).toMatchObject({ status: 'kept', closed_on: TODAY, result: 'No lot late since' })
    const back = await reopenImprovement(st, a.id, TODAY)
    expect(back).toMatchObject({ status: 'idea', started_on: null, check_on: null, closed_on: null, result: 'No lot late since' })
    await deleteImprovement(st, a.id)
    expect(st.rows(IMPROVE_TABLE)).toHaveLength(0)
    await expect(startTrying(st, a.id, null, TODAY, TODAY, TODAY)).rejects.toThrow(/GONE/)
  })
  it('is one undo step per action', async () => {
    const st = new Store(new MemoryBackend())
    const a = await st.action('NEW', () => saveImprovement(st, null, idea, TODAY))
    await st.action('TRY', () => startTrying(st, a.id, 'x', TODAY, '2026-12-22', TODAY))
    await st.undo()
    expect(st.rows<Improvement>(IMPROVE_TABLE)[0].status).toBe('idea')
    await st.undo()
    expect(st.rows(IMPROVE_TABLE)).toHaveLength(0)
  })
})

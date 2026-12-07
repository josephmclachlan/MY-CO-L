// PEST LOG: trap counts compared week to week, checks on what is typed, reminders, and the round trip through
// history, undo and a backup.
import { describe, expect, it } from 'vitest'
import { MemoryBackend, Store } from './store'
import { buildReminders, DEFAULT_FACILITY } from './facility'
import { STAFF_DENIED_TABLES, staffHideRow } from './roles'
import { PEST_ADVICE, PEST_KINDS, TRAP_CHECK_DAYS, checkPest, perTrap, pestReminders, pestStats, trapLines, trendOf, type PestEntry } from './pests'

Store.GROUP_MS = 0
const TODAY = '2026-12-06'
let n = 0
const e = (day: string, o: Partial<PestEntry> = {}): PestEntry => ({ id: `p${++n}`, day, room: 'fruiting', pest: 'gnat', how: 'trap', count: 0, traps: null, action: null, who: null, notes: null, created_at: `${day}T12:00:00.000Z`, ...o })

describe('what may be typed', () => {
  const ok = { day: TODAY, pest: 'gnat', how: 'trap', count: 12, traps: 8 }
  it('accepts a trap count, a sighting with no number, and a zero count', () => {
    expect(checkPest(ok, TODAY)).toBeNull()
    expect(checkPest({ ...ok, how: 'seen', count: null, traps: null }, TODAY)).toBeNull()
    expect(checkPest({ ...ok, count: 0 }, TODAY)).toBeNull()
  })
  it('refuses in plain words', () => {
    expect(checkPest({ ...ok, day: '2026-12-07' }, TODAY)).toBe('THAT DAY IS IN THE FUTURE.')
    expect(checkPest({ ...ok, day: 'x' }, TODAY)).toBe('PICK THE DAY.')
    expect(checkPest({ ...ok, pest: 'dragon' }, TODAY)).toBe('PICK WHAT IT WAS.')
    expect(checkPest({ ...ok, how: 'smelled' }, TODAY)).toBe('PICK HOW IT WAS NOTICED.')
    expect(checkPest({ ...ok, count: null }, TODAY)).toMatch(/HOW MANY WERE ON THE TRAPS/)
    expect(checkPest({ ...ok, count: -1 }, TODAY)).toMatch(/WHOLE NUMBER/)
    expect(checkPest({ ...ok, count: 2.5 }, TODAY)).toMatch(/WHOLE NUMBER/)
    expect(checkPest({ ...ok, count: NaN }, TODAY)).toMatch(/WHOLE NUMBER/)
    expect(checkPest({ ...ok, traps: 0 }, TODAY)).toMatch(/TRAPS COUNTED/)
  })
})

describe('trap counts, newest against the one before', () => {
  it('per trap: 24 on 8 traps = 3 each; one trap assumed when not typed', () => {
    expect(perTrap({ count: 24, traps: 8 })).toBe(3)
    expect(perTrap({ count: 5, traps: null })).toBe(5)
    expect(perTrap({ count: null, traps: 8 })).toBeNull()
  })
  it('trend needs more than a quarter of a move; any rise from zero is UP', () => {
    expect(trendOf(5, null)).toBe('FIRST COUNT')
    expect(trendOf(1, 0)).toBe('UP')
    expect(trendOf(0, 0)).toBe('SAME')
    expect(trendOf(5, 4)).toBe('SAME') // +25% exactly: not more than a quarter
    expect(trendOf(6, 4)).toBe('UP')
    expect(trendOf(3, 4)).toBe('SAME')
    expect(trendOf(2, 4)).toBe('DOWN')
  })
  it('one line per room and pest; a room with more traps is not read as worse; rising first', () => {
    const list = [
      e('2026-11-22', { count: 16, traps: 8 }), // fruiting gnats 2 a trap
      e('2026-11-29', { count: 40, traps: 8 }), // 5 a trap: UP
      e('2026-11-29', { room: 'incubation', count: 6, traps: 2 }), // 3 a trap, first
      e('2026-11-22', { room: 'packing', pest: 'fly', count: 9, traps: 3 }), // 3
      e('2026-11-29', { room: 'packing', pest: 'fly', count: 12, traps: 6 }), // 2: DOWN
      e('2026-11-30', { how: 'seen', count: 3 }), // a sighting is not a trap count
      e('2026-12-20', { count: 999 }), // in the future: ignored
    ]
    const lines = trapLines(list, TODAY)
    expect(lines.map((l) => [l.room, l.pest, l.lastPerTrap, l.prevPerTrap, l.trend, l.age])).toEqual([
      ['fruiting', 'gnat', 5, 2, 'UP', 7],
      ['incubation', 'gnat', 3, null, 'FIRST COUNT', 7],
      ['packing', 'fly', 2, 3, 'DOWN', 7],
    ])
  })
  it('stats: rising lines, rooms with traps not counted for over a week, and the 30-day tally', () => {
    const list = [
      e('2026-11-10', { count: 4 }),
      e('2026-11-20', { count: 9 }), // fruiting: UP, 16 days old: stale
      e('2026-12-04', { room: 'incubation', count: 1 }), // counted 2 days ago
      e('2026-12-01', { room: 'packing', pest: 'rodent', how: 'damage', count: null }),
      e('2026-10-01', { room: 'packing', pest: 'rodent', how: 'seen', count: 1 }), // older than 30 days
    ]
    const st = pestStats(list, TODAY)
    expect(st.rising.map((l) => l.room)).toEqual(['fruiting'])
    expect(st.stale).toEqual([{ room: 'fruiting', age: 16 }])
    expect(st.sightings30).toBe(1)
    expect(st.last30).toEqual([{ pest: 'gnat', n: 3 }, { pest: 'rodent', n: 1 }])
    expect(TRAP_CHECK_DAYS).toBe(7)
  })
  it('nothing logged: nothing to say', () => {
    const st = pestStats([], TODAY)
    expect(st).toEqual({ lines: [], rising: [], stale: [], last30: [], sightings30: 0 })
    expect(pestReminders([], TODAY)).toEqual([])
  })
})

describe('reminders', () => {
  it('a rising count warns; stale traps nudge; both open the PESTS tab', () => {
    const list = [e('2026-11-22', { count: 16, traps: 8 }), e('2026-11-27', { count: 40, traps: 8 })]
    const r = pestReminders(list, TODAY)
    expect(r.map((x) => [x.warn, x.text])).toEqual([
      [true, 'FUNGUS GNATS RISING IN FRUITING: 5 A TRAP, WAS 2. SEAL GAPS, CHECK SCREENS, ADD TRAPS'],
      [false, 'STICKY TRAPS IN FRUITING NOT COUNTED FOR 9 DAYS'],
    ])
    const all = buildReminders({ today: TODAY, settings: DEFAULT_FACILITY, todayItems: [], bankWarnings: [], maint: [], water: [], clean: [], checks: [], owed: [], pests: r, custom: [], openCut: null, now: Date.parse(`${TODAY}T18:00:00Z`) })
    const mine = all.filter((x) => x.key.startsWith('pest:'))
    expect(mine.length).toBe(2)
    expect(mine.every((x) => x.go?.screen === 'FACILITY' && x.go?.tab === 'PESTS')).toBe(true)
  })
})

describe('advice stays inside the sources', () => {
  it('every pest has lines, and the gnat lines carry the Catawba steps', () => {
    for (const k of PEST_KINDS) expect(PEST_ADVICE[k.id].length).toBeGreaterThan(0)
    const g = PEST_ADVICE.gnat.join(' ')
    expect(g).toMatch(/TAPE EVERY GAP/)
    expect(g).toMatch(/ABOUT 8 A ROOM, OR ONE ON EVERY SHELF/)
    expect(g).toMatch(/COMPOST AWAY FROM THE ENTRANCES/)
  })
})

describe('mock trial: a month of trap counts through the store', () => {
  it('saves, edits, deletes, undoes, and comes back from a backup the same', async () => {
    const st = new Store(new MemoryBackend())
    const rows: PestEntry[] = []
    for (const [i, c] of [3, 4, 9, 15].entries()) rows.push(e(`2026-11-${String(8 + i * 7).padStart(2, '0')}`, { id: `w${i}`, count: c, traps: 8 }))
    for (const r of rows) await st.action('PEST', () => st.put('pest_log', r))
    await st.action('PEST', () => st.put('pest_log', e('2026-11-30', { id: 'rat', room: 'packing', pest: 'rodent', how: 'damage', count: 2, action: 'SACK OUT' })))
    expect(pestStats(st.rows<PestEntry>('pest_log'), TODAY).rising.map((l) => [l.lastPerTrap, l.prevPerTrap])).toEqual([[15 / 8, 9 / 8]])
    // The last count was typed wrong (15 should be 5): fixing it turns the line from UP to DOWN.
    await st.action('FIX', () => st.put('pest_log', { ...rows[3], count: 5 }))
    expect(pestStats(st.rows<PestEntry>('pest_log'), TODAY).lines[0].trend).toBe('DOWN')
    await st.undo()
    expect(pestStats(st.rows<PestEntry>('pest_log'), TODAY).lines[0].trend).toBe('UP')
    await st.action('DEL', () => st.del('pest_log', 'rat'))
    expect(st.rows('pest_log').length).toBe(4)
    await st.undo()
    expect(st.rows('pest_log').length).toBe(5)
    const st2 = new Store(new MemoryBackend())
    await st2.importJson(await st.exportJson())
    const key = (s: Store) => JSON.stringify([...s.rows<PestEntry>('pest_log')].sort((a, b) => a.id.localeCompare(b.id)))
    expect(key(st2)).toBe(key(st))
  })
  it('the pest log is a work log staff may use; receipt photos are hidden from staff', () => {
    expect(STAFF_DENIED_TABLES).not.toContain('pest_log')
    expect(staffHideRow('photos', { id: 'x', table_name: 'cash_moves' })).toBe(true)
    expect(staffHideRow('photos', { id: 'x', table_name: 'block_lots' })).toBe(false)
    expect(staffHideRow('app_settings', { id: 'money' })).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'
import { MemoryBackend, Store } from './store'
import { deleteIncident, deletePest, saveEmergency, saveIncident, savePest, setIncidentFixed } from './safetyActions'
import { DEFAULT_EMERGENCY, EMERGENCY_ID, type Incident } from './incidents'
import { pestStats, type PestEntry } from './pests'

const TODAY = '2026-12-07'

describe('safety writes', () => {
  it('logs an incident, changes it, marks it fixed, reopens it and deletes it', async () => {
    const st = new Store(new MemoryBackend())
    const i = await saveIncident(st, null, { day: '2026-12-01', kind: 'near_miss', room: 'boiling', what: '  Cart  wheel caught the sill ', action: null, fixed: null, who: 'jm' }, TODAY)
    expect(i).toMatchObject({ what: 'Cart wheel caught the sill', fixed_on: null, room: 'boiling' })
    await expect(saveIncident(st, null, { day: '2026-12-09', kind: 'injury', room: null, what: 'Burn', action: null, fixed: null, who: null }, TODAY)).rejects.toThrow(/FUTURE/)
    const changed = await saveIncident(st, i.id, { day: '2026-12-01', kind: 'near_miss', room: 'boiling', what: 'Cart wheel caught the sill', action: 'Ramp fitted', fixed: null, who: 'JM' }, TODAY)
    expect(changed).toMatchObject({ id: i.id, action: 'Ramp fitted', created_at: i.created_at })
    await expect(setIncidentFixed(st, i.id, '2026-11-30', TODAY)).rejects.toThrow(/BEFORE/)
    await setIncidentFixed(st, i.id, '2026-12-03', TODAY)
    expect(st.rows<Incident>('incidents')[0].fixed_on).toBe('2026-12-03')
    await setIncidentFixed(st, i.id, null, TODAY)
    expect(st.rows<Incident>('incidents')[0].fixed_on).toBeNull()
    await deleteIncident(st, i.id)
    expect(st.rows('incidents')).toHaveLength(0)
  })
  it('logs trap counts (traps kept only for trap counts) and reads the trend', async () => {
    const st = new Store(new MemoryBackend())
    await savePest(st, null, { day: '2026-11-30', pest: 'gnat', how: 'trap', room: 'fruiting', count: 16, traps: 8, action: null, who: null, notes: null }, TODAY)
    const b = await savePest(st, null, { day: '2026-12-07', pest: 'gnat', how: 'trap', room: 'fruiting', count: 40, traps: 8, action: 'Taped the door gap', who: 'AM', notes: null }, TODAY)
    const seen = await savePest(st, null, { day: '2026-12-06', pest: 'rodent', how: 'seen', room: null, count: 1, traps: 3, action: null, who: null, notes: null }, TODAY)
    expect(seen.traps).toBeNull()
    await expect(savePest(st, null, { day: TODAY, pest: 'gnat', how: 'trap', room: 'lab', count: null, traps: 2, action: null, who: null, notes: null }, TODAY)).rejects.toThrow(/HOW MANY/)
    const s = pestStats(st.rows<PestEntry>('pest_log'), TODAY)
    expect(s.rising.map((l) => [l.room, l.lastPerTrap, l.prevPerTrap])).toEqual([['fruiting', 5, 2]])
    await deletePest(st, b.id)
    expect(pestStats(st.rows<PestEntry>('pest_log'), TODAY).rising).toHaveLength(0)
  })
  it('saves the emergency sheet as one cleaned settings record', async () => {
    const st = new Store(new MemoryBackend())
    const v = await saveEmergency(st, { ...DEFAULT_EMERGENCY, blanks: { meet: '  The school on the hill ' } })
    expect(v.blanks.meet).toBe('The school on the hill')
    expect(st.rows<{ id: string }>('app_settings')[0].id).toBe(EMERGENCY_ID)
  })
})

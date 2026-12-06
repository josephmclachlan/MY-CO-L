import { useMemo, useState } from 'react'
import { useStore, useTable } from '../store/StoreContext'
import { Select } from '../components/Select'
import { PickInput } from '../components/PickInput'
import { HistoryButton } from './History'
import { Confirm, Field, Guess } from './CookParts'
import { Buttons, useRun, type Say } from './FacilityParts'
import { ROOMS } from '../data/rooms'
import { uuid } from '../lib/store'
import { todayIso } from '../lib/xeno'
import {
  PEST_ADVICE,
  PEST_ADVICE_SRC,
  PEST_HOWS,
  PEST_KINDS,
  TRAP_CHECK_DAYS,
  TREND_SHARE,
  checkPest,
  howLabel,
  perTrap,
  pestLabel,
  pestStats,
  type PestEntry,
  type PestHow,
  type PestKind,
} from '../lib/pests'

// PEST LOG (ENGINEERING 7.9 SAFETY > PESTS). Logic in src/lib/pests.ts.

const clean = (s: string, max = 300) => s.trim().replace(/\s+/g, ' ').slice(0, max) || null
const nowIso = () => new Date().toISOString()
const roomName = (id: string | null) => ROOMS.find((r) => r.id === id)?.name ?? (id ? id.toUpperCase() : 'OUTSIDE / NOT A ROOM')
const whole = (s: string): number | null => {
  const t = s.trim()
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : NaN
}
const rate = (n: number | null) => (n === null ? '--' : Number.isInteger(n) ? String(n) : n.toFixed(1))

export function PestsTab({ say }: { say: Say }) {
  const run = useRun(say)
  const store = useStore()
  const rows = useTable<PestEntry>('pest_log')
  const today = todayIso()
  const [day, setDay] = useState(today)
  const [pest, setPest] = useState<PestKind>('gnat')
  const [how, setHow] = useState<PestHow>('trap')
  const [room, setRoom] = useState('fruiting')
  const [count, setCount] = useState('')
  const [traps, setTraps] = useState('')
  const [action, setAction] = useState('')
  const [who, setWho] = useState('')
  const [notes, setNotes] = useState('')
  const list = useMemo(() => [...rows].sort((a, b) => b.day.localeCompare(a.day) || (b.created_at ?? '').localeCompare(a.created_at ?? '')), [rows])
  const st = useMemo(() => pestStats(rows, today), [rows, today])
  const save = () =>
    void run(`${pestLabel(pest)} LOGGED`, async () => {
      const c = whole(count)
      const t = how === 'trap' ? whole(traps) : null
      const bad = checkPest({ day, pest, how, count: c, traps: t }, today)
      if (bad) throw new Error(bad)
      const now = nowIso()
      const row: PestEntry = { id: uuid(), day, room: room || null, pest, how, count: c, traps: t, action: clean(action), who: clean(who, 40), notes: clean(notes), created_at: now, updated_at: now }
      await store.put('pest_log', row)
    }).then((ok) => {
      if (ok) {
        setCount('')
        setAction('')
        setNotes('')
      }
    })
  const patch = (e: PestEntry, p: Partial<PestEntry>, label: string) => void run(label, () => store.put('pest_log', { ...e, ...p, updated_at: nowIso() }))
  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">LOG A TRAP COUNT, A SIGHTING OR DAMAGE</div>
        <div className="dim tiny">COUNT THE STICKY TRAPS OF A ROOM ON THE SAME DAY EVERY WEEK, THEN CHANGE THEM. ONE COUNT MEANS LITTLE: THE COUNT AGAINST LAST WEEK&apos;S IS WHAT TELLS YOU.</div>
        <div className="ck-field"><span>WHAT</span><Buttons label="What pest" value={pest} options={PEST_KINDS} onPick={setPest} /></div>
        <div className="ck-field"><span>HOW IT WAS NOTICED</span><Buttons label="How it was noticed" value={how} options={PEST_HOWS} onPick={setHow} /></div>
        <div className="ck-fields">
          <label className="ck-field"><span>DAY</span><PickInput type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
          <label className="ck-field">
            <span>WHERE</span>
            <Select aria-label="Room" value={room} onChange={(e) => setRoom(e.target.value)}>
              <option value="">NOT A ROOM / OUTSIDE</option>
              {ROOMS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </label>
          <label className="ck-field"><span>{how === 'trap' ? 'HOW MANY ON THE TRAPS (ALL ADDED UP)' : 'HOW MANY (IF IT CAN BE COUNTED)'}</span><input inputMode="numeric" value={count} placeholder={how === 'trap' ? '0 IF NONE' : 'OPTIONAL'} onChange={(e) => setCount(e.target.value)} /></label>
          {how === 'trap' && <label className="ck-field"><span>TRAPS COUNTED</span><input inputMode="numeric" value={traps} placeholder="1" onChange={(e) => setTraps(e.target.value)} /></label>}
          <label className="ck-field"><span>WHO</span><input value={who} maxLength={40} placeholder="INITIALS" onChange={(e) => setWho(e.target.value)} /></label>
        </div>
        <label className="ck-field"><span>WHAT YOU DID ABOUT IT</span><input value={action} maxLength={300} placeholder="E.G. TAPED THE GAP UNDER THE DOOR, NEW TRAPS ON EVERY SHELF" onChange={(e) => setAction(e.target.value)} /></label>
        <label className="ck-field"><span>NOTES</span><input value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} /></label>
        <button type="button" className="btn on lg-save" onClick={save}>SAVE</button>
        <div className="dim tiny" data-testid="pest-advice">
          WHAT THE SOURCES SAY ABOUT {pestLabel(pest)}:
          <ul className="ck-guesses">{PEST_ADVICE[pest].map((a) => <li key={a}>{a}</li>)}</ul>
          {PEST_ADVICE_SRC}
        </div>
      </div>

      <div className="ck-box">
        <div className="section-title">TRAP COUNTS // NEWEST AGAINST THE ONE BEFORE</div>
        <div className="lg-big">
          <div><span>RISING</span><b className={st.rising.length ? 'lg-warn-text' : ''}>{st.rising.length}</b></div>
          <div><span>TRAPS NOT COUNTED IN {TRAP_CHECK_DAYS} DAYS</span><b className={st.stale.length ? 'lg-warn-text' : ''}>{st.stale.length ? st.stale.map((s) => roomName(s.room)).join(', ') : 'NONE'}</b></div>
          <div><span>SIGHTINGS AND DAMAGE, 30 DAYS</span><b>{st.sightings30}</b></div>
          <div><span>LAST 30 DAYS</span><b>{st.last30.length ? st.last30.map((x) => `${x.n} ${pestLabel(x.pest)}`).join(', ') : 'NOTHING'}</b></div>
        </div>
        {st.lines.length === 0 ? <div className="dim">NO TRAP COUNT YET. HANG STICKY TRAPS (ABOUT 8 A ROOM, OR ONE ON EVERY SHELF) AND LOG THE FIRST COUNT.</div> : (
          <div className="ck-scroll">
            <table className="lg-table" data-testid="pest-traps">
              <thead><tr><th>ROOM</th><th>WHAT</th><th>NOW, PER TRAP</th><th>BEFORE</th><th>TREND</th><th className="hide-sm">COUNTED</th></tr></thead>
              <tbody>
                {st.lines.map((l) => (
                  <tr key={`${l.room}|${l.pest}`} className={l.trend === 'UP' ? 'od-row over' : ''}>
                    <td>{roomName(l.room)}</td>
                    <td>{pestLabel(l.pest)}</td>
                    <td>{rate(l.lastPerTrap)}</td>
                    <td>{l.prev ? `${rate(l.prevPerTrap)} (${l.prev.day})` : '--'}</td>
                    <td>{l.trend}</td>
                    <td className="hide-sm">{l.last.day}{l.age > TRAP_CHECK_DAYS ? ` // ${l.age} D AGO` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="dim tiny">PER TRAP = THE COUNT DIVIDED BY THE TRAPS COUNTED (1 WHEN NOT TYPED), SO ROOMS COMPARE. UP OR DOWN = MOVED MORE THAN {Math.round(TREND_SHARE * 100)}% AGAINST THE COUNT BEFORE. A RISING COUNT, AND TRAPS NOT COUNTED IN {TRAP_CHECK_DAYS} DAYS, SHOW IN REMINDERS. <Guess /></div>
      </div>

      <div className="ck-box">
        <div className="section-title">PEST LOG // {list.length}</div>
        {list.length === 0 ? <div className="dim">NOTHING LOGGED YET.</div> : (
          <div className="ck-scroll">
            <table className="lg-table">
              <thead><tr><th>DAY</th><th>WHAT</th><th className="hide-sm">WHERE</th><th>HOW</th><th>COUNT</th><th>WHAT WAS DONE</th><th /></tr></thead>
              <tbody>
                {list.slice(0, 120).map((e) => (
                  <tr key={e.id}>
                    <td>{e.day}</td>
                    <td>{pestLabel(e.pest)}</td>
                    <td className="hide-sm">{roomName(e.room)}</td>
                    <td>{howLabel(e.how)}</td>
                    <td>{e.count === null ? '--' : e.count}{e.how === 'trap' && e.traps ? ` ON ${e.traps} TRAP${e.traps > 1 ? 'S' : ''} (${rate(perTrap(e))} EACH)` : ''}</td>
                    <td>
                      <Field label="WHAT WAS DONE" value={e.action ?? ''} wide placeholder="NOT WRITTEN YET" onSave={(v) => patch(e, { action: clean(v) }, 'SAVED')} />
                      {e.notes ? <div className="dim tiny">{e.notes}</div> : null}
                    </td>
                    <td className="mn-act">
                      <HistoryButton table="pest_log" id={e.id} />
                      <Confirm label="DELETE" onYes={() => void run('PEST ENTRY DELETED', () => store.del('pest_log', e.id))} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

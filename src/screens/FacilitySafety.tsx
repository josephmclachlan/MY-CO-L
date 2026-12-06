import { useMemo, useState } from 'react'
import { useApp } from '../settings/AppContext'
import { useStore, useTable } from '../store/StoreContext'
import type { SettingsRow } from '../store/useRates'
import { Select } from '../components/Select'
import { PickInput } from '../components/PickInput'
import { HistoryButton } from './History'
import { Confirm, Field, Guess } from './CookParts'
import { Buttons, copyText, useRun, type Say } from './FacilityParts'
import { ROOMS } from '../data/rooms'
import { uuid } from '../lib/store'
import { todayIso } from '../lib/xeno'
import {
  BLANKS,
  EMERGENCY_ID,
  EMERGENCY_STEPS,
  INCIDENT_KINDS,
  OPEN_NAG_DAYS,
  checkIncident,
  emergencyGaps,
  emergencyText,
  incidentLabel,
  incidentStats,
  mergeEmergency,
  type EmergencySheet,
  type Incident,
  type IncidentKind,
} from '../lib/incidents'

// INCIDENT LOG and EMERGENCY SHEET (ENGINEERING 7.9). Logic in src/lib/incidents.ts.

const clean = (s: string, max = 300) => s.trim().replace(/\s+/g, ' ').slice(0, max) || null
const nowIso = () => new Date().toISOString()
const roomName = (id: string | null) => ROOMS.find((r) => r.id === id)?.name ?? (id ? id.toUpperCase() : '--')

export function IncidentsTab({ say }: { say: Say }) {
  const run = useRun(say)
  const store = useStore()
  const rows = useTable<Incident>('incidents')
  const today = todayIso()
  const [day, setDay] = useState(today)
  const [kind, setKind] = useState<IncidentKind>('near_miss')
  const [room, setRoom] = useState('')
  const [what, setWhat] = useState('')
  const [action, setAction] = useState('')
  const [who, setWho] = useState('')
  const list = useMemo(() => [...rows].sort((a, b) => b.day.localeCompare(a.day) || (b.created_at ?? '').localeCompare(a.created_at ?? '')), [rows])
  const st = useMemo(() => incidentStats(rows, today), [rows, today])
  const save = () =>
    void run(`${incidentLabel(kind)} LOGGED`, async () => {
      const bad = checkIncident({ day, kind, what, fixed: null }, today)
      if (bad) throw new Error(bad)
      const now = nowIso()
      const row: Incident = { id: uuid(), day, kind, room: room || null, what: clean(what) as string, action: clean(action), fixed_on: null, who: clean(who, 40), created_at: now, updated_at: now }
      await store.put('incidents', row)
    }).then((ok) => {
      if (ok) {
        setWhat('')
        setAction('')
      }
    })
  const patch = (i: Incident, p: Partial<Incident>, label: string) => void run(label, () => store.put('incidents', { ...i, ...p, updated_at: nowIso() }))
  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">LOG AN INCIDENT OR A NEAR MISS</div>
        <div className="dim tiny">WRITE IT DOWN THE SAME DAY, EVEN IF NOBODY WAS HURT. A NEAR MISS IS A FREE WARNING: MOST OF THE SAFETY CHAPTER IN THE TEXTBOOK COMES FROM OTHER FARMS' NEAR MISSES. IT STAYS OPEN UNTIL THE CAUSE IS FIXED.</div>
        <div className="ck-field"><span>WHAT KIND</span><Buttons label="What kind of incident" value={kind} options={INCIDENT_KINDS} onPick={setKind} /></div>
        <div className="ck-fields">
          <label className="ck-field"><span>DAY</span><PickInput type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
          <label className="ck-field">
            <span>WHERE</span>
            <Select aria-label="Room" value={room} onChange={(e) => setRoom(e.target.value)}>
              <option value="">NOT A ROOM / OUTSIDE</option>
              {ROOMS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </label>
          <label className="ck-field"><span>WHO WAS THERE</span><input value={who} maxLength={40} placeholder="INITIALS" onChange={(e) => setWho(e.target.value)} /></label>
        </div>
        <label className="ck-field"><span>WHAT HAPPENED</span><input value={what} maxLength={300} placeholder="E.G. HOT CART WHEEL CAUGHT THE DOOR SILL AND THE TOP ROW SLID" onChange={(e) => setWhat(e.target.value)} /></label>
        <label className="ck-field"><span>WHAT YOU DID, AND WHAT CHANGES SO IT DOES NOT HAPPEN AGAIN</span><input value={action} maxLength={300} onChange={(e) => setAction(e.target.value)} /></label>
        <button type="button" className="btn on lg-save" onClick={save}>SAVE</button>
      </div>

      <div className="ck-box">
        <div className="section-title">WHERE THINGS STAND</div>
        <div className="lg-big">
          <div><span>OPEN, CAUSE NOT FIXED</span><b className={st.open.length ? 'lg-warn-text' : ''}>{st.open.length}</b></div>
          <div><span>OLDEST OPEN</span><b>{st.oldestOpen === null ? '--' : `${st.oldestOpen} D`}</b></div>
          <div><span>DAYS SINCE AN INJURY</span><b>{st.sinceInjury === null ? 'NONE LOGGED' : st.sinceInjury}</b></div>
          <div><span>LAST 90 DAYS</span><b>{st.last90.length ? st.last90.map((x) => `${x.n} ${incidentLabel(x.kind)}`).join(', ') : 'NOTHING'}</b></div>
        </div>
        <div className="dim tiny">AN OPEN INCIDENT SHOWS IN REMINDERS AFTER {OPEN_NAG_DAYS} DAYS. <Guess /></div>
      </div>

      <div className="ck-box">
        <div className="section-title">INCIDENTS // {list.length}</div>
        {list.length === 0 ? <div className="dim">NOTHING LOGGED YET.</div> : (
          <div className="ck-scroll">
            <table className="lg-table">
              <thead><tr><th>DAY</th><th>KIND</th><th className="hide-sm">WHERE</th><th>WHAT HAPPENED</th><th>FIXED</th><th /></tr></thead>
              <tbody>
                {list.slice(0, 80).map((i) => (
                  <tr key={i.id} className={i.fixed_on ? '' : 'od-row over'}>
                    <td>{i.day}</td>
                    <td>{incidentLabel(i.kind)}</td>
                    <td className="hide-sm">{roomName(i.room)}</td>
                    <td>
                      {i.what}
                      <Field label="WHAT WAS DONE" value={i.action ?? ''} wide placeholder="NOT WRITTEN YET" onSave={(v) => patch(i, { action: clean(v) }, 'SAVED')} />
                    </td>
                    <td>{i.fixed_on ?? <button type="button" className="btn" onClick={() => patch(i, { fixed_on: today }, 'MARKED FIXED')}>MARK FIXED TODAY</button>}</td>
                    <td className="mn-act">
                      {i.fixed_on && <button type="button" className="btn" onClick={() => patch(i, { fixed_on: null }, 'REOPENED')}>REOPEN</button>}
                      <HistoryButton table="incidents" id={i.id} />
                      <Confirm label="DELETE" onYes={() => void run('INCIDENT DELETED', () => store.del('incidents', i.id))} />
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

export function useEmergency(): EmergencySheet {
  const rows = useTable<SettingsRow>('app_settings')
  return useMemo(() => mergeEmergency(rows.find((r) => r.id === EMERGENCY_ID)?.value), [rows])
}

export function EmergencyTab({ say, onOpenChecklist }: { say: Say; onOpenChecklist: () => void }) {
  const { sound } = useApp()
  const store = useStore()
  const sheet = useEmergency()
  const [label, setLabel] = useState('')
  const gaps = emergencyGaps(sheet)
  const save = (next: EmergencySheet, text: string) =>
    void store
      .action(text, () => store.put('app_settings', { id: EMERGENCY_ID, value: mergeEmergency(next), updated_at: nowIso() }))
      .then(() => (sound.confirm(), say(text)))
      .catch((e: unknown) => say(e instanceof Error ? e.message : String(e), true))
  const setContact = (id: string, p: { name?: string; phone?: string }) => save({ ...sheet, contacts: sheet.contacts.map((c) => (c.id === id ? { ...c, ...p } : c)) }, 'CONTACT SAVED')
  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">EMERGENCY SHEET</div>
        <div className="dim tiny">FILL IN THE BLANKS BEFORE THE RAINY SEASON, THEN COPY THE SHEET, PRINT IT AND POST IT IN THE LAB AND BY THE GENERATOR. A PHONE WITH NO SIGNAL OR NO POWER CANNOT SHOW YOU THIS SCREEN.</div>
        {gaps.total > 0 && <div className="lg-warn">{gaps.total} BLANK{gaps.total > 1 ? 'S' : ''} LEFT: {gaps.contacts} CONTACT{gaps.contacts === 1 ? '' : 'S'} WITH NO NUMBER, {gaps.blanks} ANSWER{gaps.blanks === 1 ? '' : 'S'} MISSING.</div>}
        <div className="lg-btns">
          <button type="button" className="btn" onClick={() => void copyText(emergencyText(sheet)).then((ok) => say(ok ? 'SHEET COPIED. PASTE IT INTO A NOTE OR A DOCUMENT AND PRINT.' : 'COULD NOT COPY ON THIS DEVICE.', !ok))}>COPY THE SHEET TO PRINT</button>
          <button type="button" className="btn" onClick={onOpenChecklist}>OPEN THE POWER CUT CHECKLIST</button>
        </div>
      </div>

      <div className="ck-box">
        <div className="section-title">WHO TO CALL</div>
        <div className="ck-scroll">
          <table className="lg-table">
            <thead><tr><th>FOR</th><th>NAME</th><th>PHONE</th><th /></tr></thead>
            <tbody>
              {sheet.contacts.map((c) => (
                <tr key={c.id}>
                  <td>{c.label}</td>
                  <td><Field label={`Name for ${c.label}`} value={c.name} placeholder="NAME" onSave={(v) => setContact(c.id, { name: v })} /></td>
                  <td><Field label={`Phone for ${c.label}`} value={c.phone} placeholder="NUMBER" inputMode="text" onSave={(v) => setContact(c.id, { phone: v })} /></td>
                  <td>{c.id !== '911' && <Confirm label="REMOVE" onYes={() => save({ ...sheet, contacts: sheet.contacts.filter((x) => x.id !== c.id) }, 'CONTACT REMOVED')} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ck-fields">
          <label className="ck-field"><span>ADD ANOTHER CONTACT</span><input value={label} maxLength={60} placeholder="E.G. GENERATOR MECHANIC" onChange={(e) => setLabel(e.target.value)} /></label>
        </div>
        <button type="button" className="btn" onClick={() => label.trim() && (save({ ...sheet, contacts: [...sheet.contacts, { id: `c${Date.now().toString(36)}`, label: label.trim().toUpperCase(), name: '', phone: '' }] }, 'CONTACT LINE ADDED'), setLabel(''))}>ADD LINE</button>
      </div>

      <div className="ck-box">
        <div className="section-title">THE FARM</div>
        {BLANKS.map((b) => (
          <Field key={b.id} label={b.label} value={sheet.blanks[b.id] ?? ''} wide placeholder={b.hint} onSave={(v) => save({ ...sheet, blanks: { ...sheet.blanks, [b.id]: v } }, 'SAVED')} />
        ))}
      </div>

      <div className="ck-box">
        <div className="section-title">WHAT TO DO</div>
        {EMERGENCY_STEPS.map((e) => (
          <div key={e.event} style={{ marginBottom: 8 }}>
            <div className="cg-act-t">{e.event}</div>
            <ul className="ck-guesses">{e.steps.map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
        ))}
        <div className="dim tiny">FROM THE TEXTBOOK'S EMERGENCY PLAN FOR THIS FARM. THE BREAKER NUMBERS ARE ON THE POWER CUT CHECKLIST, SO THEY ARE KEPT IN ONE PLACE ONLY.</div>
      </div>
    </div>
  )
}

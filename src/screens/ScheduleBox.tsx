// KNOCK SCHEDULE in the Terminal (Joseph 8 Dec 2026): the run planner is the one place knocks and cooks are added,
// on both faces. The same farm schedule as Daily's Run planner > Schedule (src/lib/schedule.ts, one app_settings row
// shared by every device): one number of bags per week that sweeps every planner (60, 0, 150), extra knocks on any
// day, the knock weekdays, the steam and check leads, and the ramp steps.

import { useMemo, useState } from 'react'
import { PickInput } from '../components/PickInput'
import { lineSpecies, usePlan, weekBagsSet, weekIsCustom, weekLines } from '../data/cropplan'
import { SOURCES, sourceById, type PlanLine } from '../data/spawnsources'
import { rampSteps } from '../lib/ramp'
import { DEFAULT_STEPS, DOW_LONG, checkExtra, cleanSteps, knocksBetween, mondayOfDay, rampWeekOfDay, scaleLines, weekPlanned, withExtra, withSkip, withWeekBags, withoutExtra, type ExtraRun, type FarmSchedule, type StepDef } from '../lib/schedule'
import { addDays } from '../lib/xeno'
import { useFarmScheduleEditor } from '../store/useFarmSchedule'
import { usePractice } from '../store/usePractice'
import { useApp } from '../settings/AppContext'

const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
/** "TUE 12 JAN" */
export const tday = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`)
  return `${DOW_LONG[(d.getUTCDay() + 6) % 7].slice(0, 3).toUpperCase()} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`
}
const total = (ls: { blocks: number }[]) => ls.reduce((t, l) => t + l.blocks, 0)
const mix = (ls: PlanLine[]) =>
  ls
    .filter((l) => l.blocks > 0)
    .map((l) => `${l.blocks} ${(sourceById(l.source)?.label ?? lineSpecies(l)).toUpperCase()}${sourceById(l.source)?.supplier === 'own' ? ' (OWN)' : ''}`)
    .join(', ')
const SPLIT_LABEL = ['WHITE', 'GREY', 'LM', 'GOLDEN', 'PINK']
type Save = (c: (s: FarmSchedule) => FarmSchedule, label: string) => Promise<void>

export function ScheduleBox({ today, onCalendar, onRamp }: { today: string; onCalendar: () => void; onRamp: () => void }) {
  const { sound } = useApp()
  const plan = usePlan()
  const practice = usePractice()
  const [s, saveRaw] = useFarmScheduleEditor()
  const save: Save = (c, label) => saveRaw(c, label).then(() => sound.chirp())
  const [count, setCount] = useState(8)
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [adding, setAdding] = useState<{ run: ExtraRun | null; day: string } | null>(null)
  const from = mondayOfDay(today)
  const lines = (d: string) => weekLines(d, plan, s, practice.rampStart)
  const knocks = useMemo(() => knocksBetween(from, addDays(from, count * 7 - 1), (d) => weekLines(d, plan, s, practice.rampStart), s, practice.rampStart), [from, count, plan, s, practice.rampStart])
  const weeks = Array.from({ length: count }, (_, k) => addDays(from, k * 7))
  const steps = [...new Set(rampSteps(s.steps).map((x) => x.bags))]
  const setBags = (mon: string, v: number | null) => void save((x) => withWeekBags(x, mon, v), v === null ? 'WEEK BAGS CLEARED' : `WEEK BAGS ${v}`).then(() => setTyped((t) => ({ ...t, [mon]: '' })))
  return (
    <div className="ck-box cook">
      <div className="section-title">KNOCK SCHEDULE // WEEK BY WEEK, SHARED WITH EVERY DEVICE</div>
      <div className="tiny dim">
        THE RAMP SETS EACH WEEK. TYPE A NUMBER FOR A WEEK TO CHANGE IT (0 = NO KNOCK, NO STEAM, NO SPAWN WORK THAT WEEK). ADD A KNOCK ON ANY DAY, AS MANY AS YOU WANT. THE CALENDAR, TODAY, REMINDERS, SPAWN PLANNER, SUPPLIES AND COSTS ALL FOLLOW.
      </div>
      <div className="rc-wrap">
        <table className="lg-table rc-table">
          <thead>
            <tr><th>WEEK OF</th><th>RAMP</th><th>KNOCKS (STEAM)</th><th>BAGS</th><th>SET THIS WEEK</th><th /></tr>
          </thead>
          <tbody>
            {weeks.map((mon) => {
              const mine = knocks.filter((k) => mondayOfDay(k.day) === mon)
              const set = weekBagsSet(mon, s)
              const n = mine.reduce((t, k) => t + total(k.lines), 0)
              const rw = rampWeekOfDay(practice.rampStart, mon)
              const pattern = s.knockDays.map((k) => addDays(mon, k - 1)).filter((d) => d >= practice.rampStart || set !== null)
              const v = typed[mon] ?? ''
              return (
                <tr key={mon}>
                  <td>{tday(mon)}</td>
                  <td>{rw > 0 ? `WK ${rw}` : '--'}</td>
                  <td style={{ whiteSpace: 'normal', minWidth: '18em' }}>
                    {mine.length
                      ? mine.map((k) => (
                          <div key={k.id}>
                            {k.extra ? 'EXTRA ' : ''}
                            {tday(k.day)}: {total(k.lines)} BLOCKS{k.steam ? ` (STEAM ${tday(k.steam)})` : ''}
                            <div className="dim tiny" style={{ whiteSpace: 'normal' }}>{mix(k.lines)}</div>
                            {k.extra && (
                              <>
                                {' '}
                                <button type="button" className="ck-link" onClick={() => setAdding({ run: s.extra.find((r) => `x:${r.id}` === k.id) ?? null, day: k.day })}>CHANGE</button>
                              </>
                            )}
                          </div>
                        ))
                      : <span className="dim">{pattern.length ? 'NO KNOCK THIS WEEK' : rw === 0 ? 'BEFORE THE RAMP' : 'NO KNOCK DAY SET'}</span>}
                    {pattern.length > 1 &&
                      pattern.map((d) => (
                        <button key={d} type="button" className="ck-link" onClick={() => void save((x) => withSkip(x, d, !x.skip.includes(d)), s.skip.includes(d) ? 'KNOCK DAY BACK' : 'KNOCK DAY SKIPPED')}>
                          {s.skip.includes(d) ? `PUT ${tday(d)} BACK` : `SKIP ${tday(d)}`}
                        </button>
                      ))}
                  </td>
                  <td>
                    <b>{n}</b>
                    {set !== null ? ' (SET)' : weekIsCustom(mon, plan, s) ? ' (OWN SPLIT)' : ''}
                  </td>
                  <td>
                    <span className="sc-weekset">
                      <input inputMode="numeric" aria-label={`Bags the week of ${tday(mon)}`} value={v} placeholder={String(set ?? weekPlanned(mon, lines, s, practice.rampStart))} onChange={(e) => setTyped((t) => ({ ...t, [mon]: e.target.value.replace(/[^0-9]/g, '').slice(0, 4) }))} style={{ width: '4.5em' }} />
                      <button type="button" className="btn" disabled={v === ''} onClick={() => setBags(mon, Number(v))}>SET</button>
                      {set !== null && <button type="button" className="btn" onClick={() => setBags(mon, null)}>BACK TO PLAN</button>}
                    </span>
                  </td>
                  <td>
                    <button type="button" className="btn" onClick={() => setAdding({ run: null, day: pattern[0] ?? addDays(mon, 1) })}>ADD KNOCK</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="seq-go">
        <button type="button" className="btn" onClick={() => setCount(count + 8)}>SHOW 8 MORE WEEKS</button>
        <button type="button" className="btn" onClick={onCalendar}>FARM CALENDAR</button>
        <button type="button" className="btn" onClick={onRamp}>RAMP PLAN</button>
      </div>
      <div className="tiny dim">QUICK NUMBERS: {[0, ...steps].join(', ')} BAGS. A SET WEEK KEEPS ITS SPLIT'S SHAPE.</div>
      {adding && (
        <ExtraForm
          key={adding.run?.id ?? adding.day}
          today={today}
          run={adding.run}
          day={adding.day}
          lead={s.steamLead}
          onClose={() => setAdding(null)}
          onSave={(r) => void save((x) => withExtra(x, r), adding.run ? 'EXTRA KNOCK CHANGED' : 'EXTRA KNOCK ADDED').then(() => setAdding(null))}
          onDelete={adding.run ? () => void save((x) => withoutExtra(x, adding.run!.id), 'EXTRA KNOCK REMOVED').then(() => setAdding(null)) : undefined}
        />
      )}
      <RulesBox s={s} save={save} rampStart={practice.rampStart} />
      <StepsBox s={s} save={save} />
    </div>
  )
}

function ExtraForm({ today, run, day, lead, onClose, onSave, onDelete }: { today: string; run: ExtraRun | null; day: string; lead: number; onClose: () => void; onSave: (r: ExtraRun) => void; onDelete?: () => void }) {
  const plan = usePlan()
  const [knock, setKnock] = useState(run?.knock ?? (day < today ? today : day))
  const [own, setOwn] = useState(!(run && run.steam === null))
  const [steam, setSteam] = useState(run?.steam ?? addDays(day, -lead))
  const [blocks, setBlocks] = useState(String(run ? total(run.lines) : 30))
  const [one, setOne] = useState(!!run && run.lines.length === 1)
  const [source, setSource] = useState<string>(run?.lines[0]?.source ?? 'fl-white')
  const [note, setNote] = useState(run?.note ?? '')
  const n = Math.max(0, Math.round(Number(blocks) || 0))
  const weekMix = weekLines(knock, plan)
  const lines: PlanLine[] = one ? [{ id: `x-${source}`, source, blocks: n, weight: n }] : scaleLines(weekMix.length && total(weekMix) ? weekMix : plan.lines, n)
  const r: ExtraRun = { id: run?.id ?? `${knock}-${Math.random().toString(36).slice(2, 7)}`, knock, steam: own ? steam : null, lines, note: note.trim() }
  const err = checkExtra(r)
  return (
    <div className="ck-box">
      <div className="section-title">{run ? 'CHANGE THE EXTRA KNOCK' : 'ADD A KNOCK'} // ON TOP OF THE WEEK'S PLAN</div>
      <div className="ck-fields">
        <label className="ck-field"><span>KNOCK DAY</span><PickInput type="date" value={knock} onChange={(e) => { const d = e.target.value || knock; setKnock(d); if (!run) setSteam(addDays(d, -lead)) }} /></label>
        <label className="ck-field"><span>BLOCKS</span><input inputMode="numeric" value={blocks} onChange={(e) => setBlocks(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))} /></label>
        {own && <label className="ck-field"><span>STEAM COOK DAY</span><PickInput type="date" value={steam} onChange={(e) => setSteam(e.target.value || steam)} /></label>}
        <label className="ck-field"><span>NOTE</span><input value={note} maxLength={200} placeholder="E.G. HOTEL ORDER" onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      <div className="seg" role="group" aria-label="Steam cook">
        <span className="seg-lbl">STEAM</span>
        <button type="button" className={`btn ${own ? 'on' : ''}`} aria-pressed={own} onClick={() => setOwn(true)}>ITS OWN COOK</button>
        <button type="button" className={`btn ${!own ? 'on' : ''}`} aria-pressed={!own} onClick={() => setOwn(false)}>COOKED WITH ANOTHER RUN</button>
      </div>
      <div className="seg" role="group" aria-label="Species">
        <span className="seg-lbl">SPECIES</span>
        <button type="button" className={`btn ${!one ? 'on' : ''}`} aria-pressed={!one} onClick={() => setOne(false)}>THAT WEEK'S MIX</button>
        <button type="button" className={`btn ${one ? 'on' : ''}`} aria-pressed={one} onClick={() => setOne(true)}>ONE SPAWN</button>
      </div>
      {one && (
        <div className="seg" role="group" aria-label="Spawn">
          {SOURCES.filter((x) => x.supplier !== 'other').map((x) => (
            <button key={x.id} type="button" className={`btn ${source === x.id ? 'on' : ''}`} aria-pressed={source === x.id} onClick={() => setSource(x.id)}>
              {x.label.toUpperCase()}
            </button>
          ))}
        </div>
      )}
      {n > 0 && <div className="tiny">{mix(lines)}</div>}
      {err && <div className="tiny lg-warn-text">{err.toUpperCase()}</div>}
      <div className="seq-go">
        <button type="button" className="btn hz" disabled={!!err} onClick={() => onSave(r)}>{run ? 'SAVE THE CHANGE' : `KNOCK ${n} BLOCKS ${tday(knock)}`}</button>
        {onDelete && <button type="button" className="btn" onClick={onDelete}>REMOVE THIS KNOCK</button>}
        <button type="button" className="btn" onClick={onClose}>CANCEL</button>
      </div>
    </div>
  )
}

function RulesBox({ s, save, rampStart }: { s: FarmSchedule; save: Save; rampStart: string }) {
  const toggleDay = (k: number) => {
    const has = s.knockDays.includes(k)
    if (has && s.knockDays.length === 1) return
    void save((x) => ({ ...x, knockDays: has ? x.knockDays.filter((d) => d !== k) : [...x.knockDays, k].sort() }), has ? `NO KNOCK ON ${DOW_LONG[k - 1].toUpperCase()}` : `KNOCK ON ${DOW_LONG[k - 1].toUpperCase()}`)
  }
  return (
    <div className="ck-box">
      <div className="section-title">SCHEDULE RULES // THE LONG-TERM PATTERN</div>
      <div className="seg" role="group" aria-label="Knock days">
        <span className="seg-lbl">KNOCK DAYS</span>
        {DOW_LONG.map((d, i) => (
          <button key={d} type="button" className={`btn ${s.knockDays.includes(i + 1) ? 'on' : ''}`} aria-pressed={s.knockDays.includes(i + 1)} onClick={() => toggleDay(i + 1)}>
            {d.slice(0, 3).toUpperCase()}
          </button>
        ))}
      </div>
      <div className="seg" role="group" aria-label="Steam lead">
        <span className="seg-lbl">STEAM COOK</span>
        {[0, 1, 2, 3].map((n) => (
          <button key={n} type="button" className={`btn ${s.steamLead === n ? 'on' : ''}`} aria-pressed={s.steamLead === n} onClick={() => void save((x) => ({ ...x, steamLead: n }), `STEAM ${n} D BEFORE THE KNOCK`)}>
            {n === 0 ? 'SAME DAY' : n === 1 ? 'DAY BEFORE' : `${n} DAYS BEFORE`}
          </button>
        ))}
      </div>
      <div className="seg" role="group" aria-label="Ramp check lead">
        <span className="seg-lbl">RAMP CHECK</span>
        {[1, 2, 3, 4, 5, 7].map((n) => (
          <button key={n} type="button" className={`btn ${s.checkLead === n ? 'on' : ''}`} aria-pressed={s.checkLead === n} onClick={() => void save((x) => ({ ...x, checkLead: n }), `RAMP CHECK ${n} D BEFORE A STEP`)}>
            {n} D BEFORE
          </button>
        ))}
      </div>
      <div className="tiny dim">THE WEEK'S BAGS ARE SHARED BETWEEN THE KNOCK DAYS (PICK TWO TO KNOCK TWICE A WEEK). THE RAMP'S FIRST KNOCK IS {tday(rampStart)}: MOVE IT ON RAMP PLAN.</div>
    </div>
  )
}

function StepsBox({ s, save }: { s: FarmSchedule; save: Save }) {
  const [edit, setEdit] = useState<number | null>(null)
  const [draft, setDraft] = useState<StepDef | null>(null)
  const guide = JSON.stringify(s.steps) === JSON.stringify(DEFAULT_STEPS)
  const steps = rampSteps(s.steps)
  const open = (i: number) => {
    setEdit(i)
    setDraft(s.steps[i] ? { ...s.steps[i], split: [...s.steps[i].split] as StepDef['split'] } : { bags: 150, knocks: 4, split: [30, 30, 54, 18, 18] })
  }
  const sum = draft ? draft.split.reduce((t, v) => t + v, 0) : 0
  const put = () => {
    if (edit === null || !draft) return
    const next = [...s.steps]
    next[edit] = { ...draft, bags: sum }
    void save((x) => ({ ...x, steps: cleanSteps(next) }), `RAMP STEP ${edit + 1} SET`).then(() => setEdit(null))
  }
  const drop = () => {
    if (edit === null || s.steps.length <= 1) return
    void save((x) => ({ ...x, steps: x.steps.filter((_, k) => k !== edit) }), `RAMP STEP ${edit + 1} REMOVED`).then(() => setEdit(null))
  }
  return (
    <div className="ck-box">
      <div className="section-title">RAMP STEPS // BAGS A WEEK, KNOCKS AT EACH STEP, AND THE SPLIT</div>
      <div className="rc-wrap">
        <table className="lg-table rc-table">
          <thead><tr><th>STEP</th><th>WEEKS</th><th>BAGS</th><th>KNOCKS</th><th>SPLIT ({SPLIT_LABEL.join(' / ')})</th><th /></tr></thead>
          <tbody>
            {steps.map((st, i) => (
              <tr key={i}>
                <td>{st.n}. {st.name.toUpperCase()}</td>
                <td>{st.to === null ? `${st.from} ON` : `${st.from} TO ${st.to}`}</td>
                <td>{st.bags}</td>
                <td>{st.to === null ? 'CARRIES ON' : s.steps[i].knocks}</td>
                <td>{st.split.join(' / ')}</td>
                <td><button type="button" className="btn" onClick={() => open(i)}>CHANGE</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="seq-go">
        <button type="button" className="btn" onClick={() => open(s.steps.length)}>ADD A STEP</button>
        {!guide && <button type="button" className="btn" onClick={() => void save((x) => ({ ...x, steps: DEFAULT_STEPS }), 'RAMP STEPS BACK TO THE GUIDE')}>BACK TO THE GUIDE</button>}
      </div>
      {edit !== null && draft && (
        <div className="ck-box">
          <div className="section-title">STEP {edit + 1} // {sum} BAGS A WEEK</div>
          <div className="ck-fields">
            <label className="ck-field"><span>KNOCKS BEFORE THE NEXT STEP</span><input inputMode="numeric" value={String(draft.knocks)} onChange={(e) => setDraft({ ...draft, knocks: Math.max(1, Math.min(52, Number(e.target.value.replace(/[^0-9]/g, '')) || 1)) })} /></label>
            {SPLIT_LABEL.map((l, k) => (
              <label key={l} className="ck-field">
                <span>{l}</span>
                <input inputMode="numeric" value={String(draft.split[k])} onChange={(e) => { const split = [...draft.split] as StepDef['split']; split[k] = Math.min(999, Number(e.target.value.replace(/[^0-9]/g, '')) || 0); setDraft({ ...draft, split }) }} />
              </label>
            ))}
          </div>
          <div className="seq-go">
            <button type="button" className="btn hz" disabled={sum < 1} onClick={put}>SAVE STEP ({sum} BAGS)</button>
            {edit < s.steps.length && s.steps.length > 1 && <button type="button" className="btn" onClick={drop}>REMOVE THIS STEP</button>}
            <button type="button" className="btn" onClick={() => setEdit(null)}>CANCEL</button>
          </div>
        </div>
      )}
      <div className="tiny dim">THE LAST STEP CARRIES ON. CHECKS, DATES, SPAWN AND SALES ON RAMP PLAN AND THE CALENDAR FOLLOW THE STEPS.</div>
    </div>
  )
}

/** One week's bags in the Terminal: the same number as Today's week card, Daily's calendar and the run planner. */
export function WeekBagsInput({ mon }: { mon: string }) {
  const { sound } = useApp()
  const plan = usePlan()
  const practice = usePractice()
  const [s, save] = useFarmScheduleEditor()
  const [v, setV] = useState('')
  const set = weekBagsSet(mon, s)
  const n = weekPlanned(mon, (d) => weekLines(d, plan, s, practice.rampStart), s, practice.rampStart)
  const put = (bags: number | null) => void save((x) => withWeekBags(x, mon, bags), bags === null ? 'WEEK BAGS CLEARED' : `WEEK BAGS ${bags}`).then(() => (setV(''), sound.chirp()))
  return (
    <span className="sc-weekset cook">
      <b>{n} BAGS</b>
      {set !== null ? ' (SET)' : ''}{' '}
      <input inputMode="numeric" aria-label={`Bags the week of ${tday(mon)}`} value={v} placeholder={String(n)} onChange={(e) => setV(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))} style={{ width: '4.5em' }} />
      <button type="button" className="btn" disabled={v === ''} onClick={() => put(Number(v))}>SET</button>
      {set !== null && <button type="button" className="btn" onClick={() => put(null)}>BACK TO PLAN</button>}
    </span>
  )
}

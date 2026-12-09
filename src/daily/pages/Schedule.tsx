import { useMemo, useState } from 'react'
import { useFarmScheduleEditor } from '../../store/useFarmSchedule'
import { usePracticeEditor } from '../../store/usePractice'
import { lineSpecies, usePlan, weekBagsSet, weekIsCustom, weekLines, weekSource } from '../../data/cropplan'
import { SOURCES, sourceById, type PlanLine } from '../../data/spawnsources'
import { DEFAULT_STEPS, DOW_LONG, checkExtra, knocksBetween, mondayOfDay, weekPlanned, rampWeekOfDay, scaleLines, withExtra, withSkip, withWeekBags, withoutExtra, type ExtraRun, type FarmSchedule, type StepDef } from '../../lib/schedule'
import { rampSteps } from '../../lib/ramp'
import { addDays } from '../../lib/xeno'
import { NumField } from '../ui/form'
import { Btn, Card, DayField, FilterChips, Overlay, PickField, Segmented, TextField, dayLong, dayShort } from '../ui/kit'
import { useToast } from '../ui/toast'
import { useNav } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { speciesLook } from '../species'
import { plain } from '../plain'

// THE FARM SCHEDULE in Daily (Joseph 8 Dec 2026): the run planner is where knocks and cooks are added. One number
// per week (60, 0, 150) sweeps every planner; one-off knocks on any day, as many as wanted; and the long-term
// rules (knock days, steam lead, check lead, ramp steps). Every device shares it (src/lib/schedule.ts).

const PLAN = sectionById('plan')
const total = (ls: { blocks: number }[]) => ls.reduce((t, l) => t + l.blocks, 0)
const mix = (ls: PlanLine[]) =>
  ls
    .filter((l) => l.blocks > 0)
    .map((l) => {
      const src = sourceById(l.source)
      const name = src && src.species === 'blue-oyster' ? plain(src.label) : speciesLook(lineSpecies(l)).name
      return `${name}${src?.supplier === 'own' ? ' (own spawn)' : ''} ${l.blocks}`
    })
    .join(', ')

// ---------- one number for one week ----------

/** Set the bags for one week: sweeps the calendar, run planner, spawn planner, supplies and Today at once. */
export function WeekBagsSheet({ week, onClose }: { week: string; onClose: () => void }) {
  const mon = mondayOfDay(week)
  const [s, save] = useFarmScheduleEditor()
  const toast = useToast()
  const plan = usePlan()
  const [practice] = usePracticeEditor()
  const now = weekBagsSet(mon, s)
  const unset = { ...s, weekBags: Object.fromEntries(Object.entries(s.weekBags).filter(([k]) => k !== mon)) }
  const base = weekPlanned(mon, (d) => weekLines(d, plan, unset, practice.rampStart), unset, practice.rampStart)
  const [v, setV] = useState(String(now ?? weekPlanned(mon, (d) => weekLines(d, plan, s, practice.rampStart), s, practice.rampStart)))
  const n = Math.max(0, Math.round(Number(v) || 0))
  const steps = [...new Set(rampSteps().map((x) => x.bags))]
  const set = (bags: number | null) =>
    void save((x) => withWeekBags(x, mon, bags), bags === null ? 'WEEK BAGS CLEARED' : `WEEK BAGS ${bags}`).then(() => {
      toast.saved(bags === null ? `Week of ${dayShort(mon)} is back to the plan (${base} bags).` : bags === 0 ? `No knock the week of ${dayShort(mon)}. The calendar, planners and reminders all changed.` : `${bags} bags the week of ${dayShort(mon)}. The calendar, planners and supplies all follow.`)
      onClose()
    })
  return (
    <Overlay
      title={`Bags the week of ${dayShort(mon)}`}
      onClose={onClose}
      narrow
      foot={
        <div className="d-stack" style={{ width: '100%' }}>
          <Btn kind="primary" big block onClick={() => set(n)}>
            {n === 0 ? 'No knock this week' : `Knock ${n} bags this week`}
          </Btn>
          {now !== null && (
            <Btn block onClick={() => set(null)}>
              Back to the plan ({base} bags)
            </Btn>
          )}
        </div>
      }
    >
      <div className="d-stack">
        <p className="small muted">{weekSource(mon, plan, s)} The split keeps its shape. 0 means no steam cook, knock or spawn work for this week.</p>
        <NumField label="Bags this week" value={v} onChange={setV} decimal={false} unit="bags" quick={[0, ...steps]} />
      </div>
    </Overlay>
  )
}

/** A small "60 bags · change" button for any page that shows a week. */
export function WeekBagsButton({ week, label = 'Bags this week' }: { week: string; label?: string }) {
  const [open, setOpen] = useState(false)
  const plan = usePlan()
  const [s] = useFarmScheduleEditor()
  const [practice] = usePracticeEditor()
  const n = weekPlanned(week, (d) => weekLines(d, plan, s, practice.rampStart), s, practice.rampStart)
  const set = weekBagsSet(week, s) !== null
  return (
    <>
      <Btn sm kind={set ? 'primary' : 'outline'} onClick={() => setOpen(true)}>
        {label}: {n}
        {set ? ' (set)' : ''}
      </Btn>
      {open && <WeekBagsSheet week={week} onClose={() => setOpen(false)} />}
    </>
  )
}

// ---------- the run planner's Schedule tab ----------

export function ScheduleTab({ today, focus }: { today: string; focus?: string | null }) {
  const nav = useNav()
  const plan = usePlan()
  const [s, save] = useFarmScheduleEditor()
  const [practice] = usePracticeEditor()
  const toast = useToast()
  const [weekOpen, setWeekOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState<{ day: string } | null>(null)
  const [editRun, setEditRun] = useState<ExtraRun | null>(null)
  const [count, setCount] = useState(12)
  // From this week, or the ramp's first week if that is later and nothing is planned before it.
  const from = mondayOfDay(focus ?? today)
  const weeks = useMemo(() => Array.from({ length: count }, (_, k) => addDays(from, k * 7)), [from, count])
  const knocks = useMemo(() => knocksBetween(from, addDays(from, count * 7 - 1), (d) => weekLines(d, plan, s, practice.rampStart), s, practice.rampStart), [from, count, plan, s, practice.rampStart])
  return (
    <div className="d-stack">
      <Card
        title="Knocks and steam cooks, week by week"
        right={
          <Btn kind="primary" sm onClick={() => setAdding({ day: addDays(today, 1) })}>
            Add a knock
          </Btn>
        }
      >
        <p className="small muted" style={{ marginBottom: 10 }}>
          The ramp sets each week. Type a number for a week to change it (0 = no knock), or add a knock on any day. Every page follows: calendar, Today, reminders, spawn planner, supplies.
        </p>
        <div className="d-list">
          {weeks.map((mon) => {
            const mine = knocks.filter((k) => mondayOfDay(k.day) === mon)
            const set = weekBagsSet(mon, s)
            const n = mine.reduce((t, k) => t + total(k.lines), 0)
            const rw = rampWeekOfDay(practice.rampStart, mon)
            const pattern = s.knockDays.map((k) => addDays(mon, k - 1)).filter((d) => d >= practice.rampStart || set !== null)
            return (
              <div key={mon} className={`d-row${focus && mondayOfDay(focus) === mon ? ' on' : ''}`} style={{ alignItems: 'flex-start', flexWrap: 'wrap', ['--d-sec' as string]: PLAN.color, ['--d-sec-tint' as string]: PLAN.tint }}>
                <span className="main" style={{ minWidth: 200 }}>
                  <b>
                    Week of {dayShort(mon)}
                    {rw > 0 ? <span className="small muted"> · ramp week {rw}</span> : null}
                  </b>
                  {mine.length ? (
                    mine.map((k) => (
                      <small key={k.id}>
                        {k.extra ? 'Extra knock' : 'Knock'} {dayLong(k.day)}: {total(k.lines)} blocks{k.steam ? `, steam ${dayShort(k.steam)}` : ''}. {mix(k.lines)}
                        {k.note ? `. ${k.note}` : ''}
                        {k.extra && (
                          <>
                            {' '}
                            <button type="button" className="d-link" onClick={() => setEditRun(s.extra.find((r) => `x:${r.id}` === k.id) ?? null)}>
                              Change
                            </button>
                          </>
                        )}
                      </small>
                    ))
                  ) : (
                    <small>{pattern.length ? 'No knock this week.' : rw === 0 ? 'Before the ramp starts.' : 'No knock day set.'}</small>
                  )}
                  {pattern.length > 1 &&
                    pattern.map((d) => (
                      <small key={d}>
                        <button type="button" className="d-link" onClick={() => void save((x) => withSkip(x, d, !x.skip.includes(d)), s.skip.includes(d) ? 'KNOCK DAY BACK' : 'KNOCK DAY SKIPPED')}>
                          {s.skip.includes(d) ? `Put ${dayShort(d)} back` : `Skip ${dayShort(d)}`}
                        </button>
                      </small>
                    ))}
                </span>
                <span className="end" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <Btn sm kind={set !== null ? 'primary' : 'outline'} onClick={() => setWeekOpen(mon)}>
                    {n} bags{set !== null ? ' (set)' : weekIsCustom(mon, plan, s) ? ' (own split)' : ''}
                  </Btn>
                  <Btn sm kind="quiet" onClick={() => setAdding({ day: pattern[0] ?? addDays(mon, 1) })}>
                    Add knock
                  </Btn>
                  <Btn sm kind="quiet" onClick={() => nav.go('calendar', `day:${pattern[0] ?? mon}`)}>
                    Calendar
                  </Btn>
                </span>
              </div>
            )
          })}
        </div>
        <div className="d-actions" style={{ marginTop: 10 }}>
          <Btn sm kind="quiet" onClick={() => setCount(count + 12)}>
            Show 12 more weeks
          </Btn>
        </div>
      </Card>
      <RulesCard s={s} save={save} onRamp={() => nav.go('ramp')} rampStart={practice.rampStart} />
      <StepsCard s={s} save={save} />
      {weekOpen && <WeekBagsSheet week={weekOpen} onClose={() => setWeekOpen(null)} />}
      {(adding || editRun) && (
        <ExtraSheet
          today={today}
          run={editRun}
          day={adding?.day ?? editRun!.knock}
          lead={s.steamLead}
          onClose={() => (setAdding(null), setEditRun(null))}
          onSave={(r) =>
            void save((x) => withExtra(x, r), editRun ? 'EXTRA KNOCK CHANGED' : 'EXTRA KNOCK ADDED').then(() => {
              toast.saved(`${editRun ? 'Changed' : 'Added'}: knock ${total(r.lines)} blocks ${dayLong(r.knock)}${r.steam ? `, steam ${dayShort(r.steam)}` : ''}. It is on the calendar.`)
              setAdding(null)
              setEditRun(null)
            })
          }
          onDelete={
            editRun
              ? () =>
                  void save((x) => withoutExtra(x, editRun.id), 'EXTRA KNOCK REMOVED').then(() => {
                    toast.saved('The extra knock is off the calendar.')
                    setEditRun(null)
                  })
              : undefined
          }
        />
      )}
    </div>
  )
}

// ---------- a one-off knock ----------

function ExtraSheet({ today, run, day, lead, onClose, onSave, onDelete }: { today: string; run: ExtraRun | null; day: string; lead: number; onClose: () => void; onSave: (r: ExtraRun) => void; onDelete?: () => void }) {
  const plan = usePlan()
  const [knock, setKnock] = useState(run?.knock ?? day)
  const [steamMode, setSteamMode] = useState<'own' | 'shared'>(run && run.steam === null ? 'shared' : 'own')
  const [steam, setSteam] = useState(run?.steam ?? addDays(day, -lead))
  const [blocks, setBlocks] = useState(String(run ? total(run.lines) : 30))
  const [kind, setKind] = useState<'mix' | 'one'>(run && run.lines.length === 1 ? 'one' : 'mix')
  const [source, setSource] = useState<string>(run?.lines[0]?.source ?? 'fl-white')
  const [note, setNote] = useState(run?.note ?? '')
  const n = Math.max(0, Math.round(Number(blocks) || 0))
  const weekMix = weekLines(knock, plan)
  const lines: PlanLine[] = kind === 'one' ? [{ id: `x-${source}`, source, blocks: n, weight: n }] : scaleLines(weekMix.length && total(weekMix) ? weekMix : plan.lines, n)
  const r: ExtraRun = { id: run?.id ?? `${knock}-${Math.random().toString(36).slice(2, 7)}`, knock, steam: steamMode === 'own' ? steam : null, lines, note: note.trim() }
  const err = checkExtra(r)
  return (
    <Overlay
      title={run ? 'Change the extra knock' : 'Add a knock'}
      onClose={onClose}
      foot={
        <div className="d-stack" style={{ width: '100%' }}>
          <Btn kind="primary" big block disabled={!!err} onClick={() => onSave(r)}>
            {err ? plain(err) : `Knock ${n} blocks ${dayShort(knock)}`}
          </Btn>
          {onDelete && (
            <Btn block onClick={onDelete}>
              Remove this knock
            </Btn>
          )}
        </div>
      }
    >
      <div className="d-stack">
        <p className="small muted">An extra knock on top of the week's plan: any day, as many as you want. Its steam cook, spawn work and reminders show on the calendar.</p>
        <DayField label="Knock day" value={knock} onChange={(d) => (setKnock(d), !run && setSteam(addDays(d, -lead)))} today={today} min={today} quick={[{ label: 'Tomorrow', day: addDays(today, 1) }, { label: 'In a week', day: addDays(today, 7) }]} />
        <Segmented label="Steam cook" value={steamMode} options={[{ id: 'own', label: 'Its own steam cook' }, { id: 'shared', label: 'Cooked with another run' }]} onPick={setSteamMode} />
        {steamMode === 'own' && <DayField label="Steam cook day" value={steam} onChange={setSteam} today={today} max={knock} quick={[{ label: 'Day before', day: addDays(knock, -1) }, { label: 'Same day', day: knock }]} />}
        <NumField label="Blocks" value={blocks} onChange={setBlocks} decimal={false} unit="blocks" quick={[10, 20, 30, 60]} />
        <Segmented label="Species" value={kind} options={[{ id: 'mix', label: "That week's mix" }, { id: 'one', label: 'One species' }]} onPick={setKind} />
        {kind === 'one' && <PickField label="Spawn" value={source} onPick={setSource} options={SOURCES.filter((x) => x.supplier !== 'other').map((x) => ({ id: x.id, label: plain(x.label), sub: x.supplier === 'own' ? 'Own spawn' : plain(x.supplier) }))} />}
        {n > 0 && <p className="small">{mix(lines)}</p>}
        <TextField label="Note (optional)" value={note} onChange={(v) => setNote(v.slice(0, 200))} placeholder="e.g. Extra white oyster for the hotel order" />
      </div>
    </Overlay>
  )
}

// ---------- the long-term rules ----------

function RulesCard({ s, save, onRamp, rampStart }: { s: FarmSchedule; save: (c: (s: FarmSchedule) => FarmSchedule, label: string) => Promise<void>; onRamp: () => void; rampStart: string }) {
  const toggleDay = (k: number) => {
    const has = s.knockDays.includes(k)
    if (has && s.knockDays.length === 1) return
    void save((x) => ({ ...x, knockDays: has ? x.knockDays.filter((d) => d !== k) : [...x.knockDays, k].sort() }), has ? `NO KNOCK ON ${DOW_LONG[k - 1].toUpperCase()}` : `KNOCK ON ${DOW_LONG[k - 1].toUpperCase()}`)
  }
  return (
    <Card title="Schedule rules" right={<Btn sm kind="quiet" onClick={onRamp}>Ramp plan</Btn>}>
      <div className="d-stack">
        <div>
          <b>Knock days</b>
          <p className="small muted">The week's bags are shared between these days. Pick two to knock twice a week.</p>
          <div className="d-actions" style={{ flexWrap: 'wrap' }}>
            {DOW_LONG.map((d, i) => (
              <Btn key={d} sm kind={s.knockDays.includes(i + 1) ? 'primary' : 'outline'} onClick={() => toggleDay(i + 1)}>
                {d.slice(0, 3)}
              </Btn>
            ))}
          </div>
        </div>
        <div>
          <b>Steam cook</b>
          <FilterChips label="Steam lead" value={String(s.steamLead)} onPick={(v) => void save((x) => ({ ...x, steamLead: Number(v) }), `STEAM ${v} D BEFORE THE KNOCK`)} options={[0, 1, 2, 3].map((n) => ({ id: String(n), label: n === 0 ? 'Same day' : n === 1 ? 'The day before' : `${n} days before` }))} />
        </div>
        <div>
          <b>Ramp checks</b>
          <FilterChips label="Check lead" value={String(s.checkLead)} onPick={(v) => void save((x) => ({ ...x, checkLead: Number(v) }), `RAMP CHECK ${v} D BEFORE A STEP`)} options={[1, 2, 3, 4, 5, 7].map((n) => ({ id: String(n), label: `${n} day${n === 1 ? '' : 's'} before a step` }))} />
        </div>
        <p className="small muted">The first knock of the ramp is {dayLong(rampStart)}. Move it on the Ramp plan page.</p>
      </div>
    </Card>
  )
}

const SPLIT_LABEL = ['White oyster', 'Grey oyster', "Lion's mane", 'Golden', 'Pink']

function StepsCard({ s, save }: { s: FarmSchedule; save: (c: (s: FarmSchedule) => FarmSchedule, label: string) => Promise<void> }) {
  const [edit, setEdit] = useState<number | null>(null)
  const guide = JSON.stringify(s.steps) === JSON.stringify(DEFAULT_STEPS)
  const steps = rampSteps(s.steps)
  return (
    <Card
      title="Ramp steps"
      right={
        <div className="d-actions">
          {!guide && (
            <Btn sm kind="quiet" onClick={() => void save((x) => ({ ...x, steps: DEFAULT_STEPS }), 'RAMP STEPS BACK TO THE GUIDE')}>
              Back to the guide
            </Btn>
          )}
          <Btn sm onClick={() => setEdit(s.steps.length)}>Add a step</Btn>
        </div>
      }
    >
      <p className="small muted" style={{ marginBottom: 10 }}>Bags a week at each step, how many weeks it knocks before the next, and the split. The last step carries on.</p>
      <div className="d-list">
        {steps.map((st, i) => (
          <button key={i} type="button" className="d-row" onClick={() => setEdit(i)}>
            <span className="main">
              <b>
                Step {st.n}: {st.bags} bags a week
              </b>
              <small>
                {st.to === null ? `from plan week ${st.from}, carries on` : `plan weeks ${st.from} to ${st.to} (${st.to - st.from + 1} knocks)`} · {st.split.map((n, k) => `${SPLIT_LABEL[k]} ${n}`).join(', ')}
              </small>
            </span>
            <span className="end">Change</span>
          </button>
        ))}
      </div>
      {edit !== null && <StepSheet i={edit} s={s} onClose={() => setEdit(null)} save={save} />}
    </Card>
  )
}

function StepSheet({ i, s, onClose, save }: { i: number; s: FarmSchedule; onClose: () => void; save: (c: (s: FarmSchedule) => FarmSchedule, label: string) => Promise<void> }) {
  const was: StepDef = s.steps[i] ?? { ...s.steps[s.steps.length - 1] }
  const [split, setSplit] = useState(was.split.map(String))
  const [knocks, setKnocks] = useState(String(was.knocks))
  const sum = split.reduce((t, v) => t + Math.max(0, Math.round(Number(v) || 0)), 0)
  const next: StepDef = { bags: sum, knocks: Math.max(1, Math.round(Number(knocks) || 1)), split: split.map((v) => Math.max(0, Math.round(Number(v) || 0))) as StepDef['split'] }
  const put = (steps: StepDef[], label: string) => void save((x) => ({ ...x, steps }), label).then(onClose)
  return (
    <Overlay
      title={i < s.steps.length ? `Step ${i + 1}` : 'A new step'}
      onClose={onClose}
      narrow
      foot={
        <div className="d-stack" style={{ width: '100%' }}>
          <Btn kind="primary" big block disabled={sum === 0} onClick={() => put(Object.assign([...s.steps], { [i]: next }), `RAMP STEP ${i + 1}: ${sum} BAGS`)}>
            {sum} bags a week, {next.knocks} knock{next.knocks === 1 ? '' : 's'}
          </Btn>
          {i < s.steps.length && s.steps.length > 1 && (
            <Btn block onClick={() => put(s.steps.filter((_, k) => k !== i), `RAMP STEP ${i + 1} REMOVED`)}>
              Remove this step
            </Btn>
          )}
        </div>
      }
    >
      <div className="d-stack">
        <NumField label="Knock weeks at this size" value={knocks} onChange={setKnocks} decimal={false} unit="weeks" quick={[3, 4, 6, 8]} />
        {SPLIT_LABEL.map((l, k) => (
          <NumField key={l} label={l} value={split[k]} onChange={(v) => setSplit(Object.assign([...split], { [k]: v }))} decimal={false} unit="bags" />
        ))}
        <p className="small muted">Checks, steps on the calendar and the ramp page all move with it.</p>
      </div>
    </Overlay>
  )
}


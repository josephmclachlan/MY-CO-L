import { useMemo, useState } from 'react'
import { useStore } from '../../store/StoreContext'
import { useFacility, type FacilityData } from '../../store/useFacility'
import {
  CLEAN_LABEL,
  CLEAN_TASKS,
  MAINT_CATEGORIES,
  MAINT_CAT_LABEL,
  ROOM_LABEL,
  ROOM_LIST,
  STANDARD_MAINT,
  checkClean,
  checkMaint,
  checkRun,
  genHoursSince,
  maintLoad,
  type CheckItemState,
  type ChecklistRun,
  type CleanEntry,
  type CleanTask,
  type DueState,
  type MaintCategory,
  type MaintInput,
  type MaintItem,
  type MaintLog,
  type MaintStatus,
} from '../../lib/facility'
import { deleteClean, deleteMaint, deleteMaintLog, deleteRun, markMaintDone, saveClean, saveFacility, saveMaint, seedMaint, setMaintActive, signOff } from '../../lib/facilityActions'
import { addDays } from '../../lib/xeno'
import { CHECKLISTS, type CheckTemplate } from '../../data/checklists'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useIntent } from '../nav/route'
import { Attn, Btn, Card, Empty, FilterChips, Kpi, ListPicker, Overlay, Tabs, TextField, dayShort, relDay, usePhone } from '../ui/kit'
import { BarChart, ChartTools, MiniTable } from '../ui/charts'
import { SheetForm, mv, nv, sv, type FieldSpec, type Values } from '../ui/form'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { TwoTap } from '../ui/twotap'
import { plain, typed } from '../plain'
import { getInitials, saveInitials, useSave } from '../forms/frame'
import { Kv } from './labParts'

// Farm > Upkeep and cleaning (Terminal FACILITY LOGS > MAINTENANCE and CLEANING) and Today > Checklists
// (FACILITY LOGS > CHECKLISTS). Due days and states come from src/lib/facility.ts; saves go through facilityActions.

const FARM = sectionById('farm')
const TODAY = sectionById('today')
const LATE = '#B4530A'

type State = DueState | 'none'
/** Chip colours: late is the deep amber (red is only for alarms), due and soon amber, on time green. */
const TONE: Record<State, [string, string]> = {
  late: [LATE, '#fff'],
  due: ['var(--d-soon-tint)', 'var(--d-soon)'],
  soon: ['var(--d-soon-tint)', 'var(--d-soon)'],
  ok: ['var(--d-good-tint)', 'var(--d-good)'],
  never: ['var(--d-sunken)', 'var(--d-ink-2)'],
  none: ['var(--d-sunken)', 'var(--d-ink-2)'],
  off: ['var(--d-sunken)', 'var(--d-ink-2)'],
}
const STATE_WORD: Record<State, string> = { late: 'Late', due: 'Due today', soon: 'Due soon', ok: 'On time', never: 'Never done', none: 'No schedule', off: 'No reminder' }

function Chip({ state, text }: { state: State; text?: string }) {
  const [bg, fg] = TONE[state]
  return (
    <span className="d-chip" style={{ background: bg, color: fg }}>
      {text ?? STATE_WORD[state]}
    </span>
  )
}

/** "Weekly", "Every 3 months", "Every 10 days". */
export function everyWord(days: number | null): string {
  if (!days) return ''
  const named: Record<number, string> = { 1: 'Daily', 7: 'Weekly', 14: 'Every 2 weeks', 30: 'Monthly', 60: 'Every 2 months', 90: 'Every 3 months', 180: 'Every 6 months', 365: 'Yearly' }
  return named[days] ?? (days % 7 === 0 && days <= 56 ? `Every ${days / 7} weeks` : `Every ${days} days`)
}
/** Days left to a due day, in words: "3 days late", "Today", "Tomorrow", "In 5 days", "14 Jan". */
function leftWord(left: number | null, dueOn: string | null): string {
  if (left === null || !dueOn) return '-'
  if (left < 0) return `${-left} ${left === -1 ? 'day' : 'days'} late`
  if (left === 0) return 'Today'
  if (left === 1) return 'Tomorrow'
  if (left <= 14) return `In ${left} days`
  return dayShort(dueOn)
}
/** Chip words for a day still ahead: "Due tomorrow", "Due in 5 days", "Due 14 Jan". */
const dueAhead = (left: number | null, dueOn: string | null) => (left === null || !dueOn ? undefined : left === 1 ? 'Due tomorrow' : left <= 14 ? `Due in ${left} days` : `Due ${dayShort(dueOn)}`)
const scheduleWord = (it: MaintItem) => [everyWord(it.every_days), it.every_hours ? `every ${it.every_hours} generator hours` : ''].filter(Boolean).join(', or ') || 'No schedule'
function whenWord(m: MaintStatus): string {
  const bits: string[] = []
  if (m.daysLeft !== null) bits.push(leftWord(m.daysLeft, m.dueOn))
  if (m.hoursLeft !== null && m.hoursSince !== null) bits.push(m.hoursLeft < 0 ? `${(-m.hoursLeft).toFixed(1)} h past` : `${m.hoursSince.toFixed(1)} of ${m.item.every_hours} h run`)
  return bits.join(' · ') || 'No schedule'
}
const roomWord = (id: string | null | undefined) => (id ? plain(ROOM_LABEL[id] ?? id) : 'Any room')
const jobName = (name: string) => plain(name)
const taskWord = (t: CleanTask) => plain(CLEAN_LABEL[t]?.split(' (')[0] ?? t)
const ROOMS_ALL = [...ROOM_LIST, { id: 'outside', label: 'OUTSIDE' }]

// ==========================================================================================
// Upkeep and cleaning
// ==========================================================================================

type UTab = 'jobs' | 'clean' | 'log'

export function Upkeep(_: { f: Farm }) {
  const d = useFacility()
  const intent = useIntent()
  const s = useSave()
  const [tab, setTab] = useState<UTab>(intent === 'tab:cleaning' ? 'clean' : intent === 'tab:log' ? 'log' : 'jobs')
  const [open, setOpen] = useState<string | null>(intent?.startsWith('open:') ? intent.slice(5) : null)
  const [done, setDone] = useState<string | null>(null)
  const [edit, setEdit] = useState<MaintItem | 'new' | null>(null)
  const [clean, setClean] = useState<{ room: string; entry: CleanEntry | null } | null>(intent?.startsWith('clean:') ? { room: intent.slice(6), entry: null } : null)
  const [ask, setAsk] = useState(intent === 'add')
  const late = d.board.filter((m) => m.state === 'late' || m.state === 'due')
  const roomsDue = d.cleanDue.filter((c) => c.state === 'late' || c.state === 'due')
  const scheduled = d.board.filter((m) => m.state !== 'none')
  const lateOnly = d.board.filter((m) => m.state === 'late').length
  const week = d.board.filter((m) => m.daysLeft !== null && m.daysLeft >= 0 && m.daysLeft <= 7).length
  const cleanOk = d.cleanDue.filter((c) => c.state === 'ok' || c.state === 'soon' || c.state === 'due').length
  const cleanOn = d.cleanDue.filter((c) => c.state !== 'off').length
  const since30 = addDays(d.today, -30)
  const done30 = d.maintLog.filter((l) => l.done_on > since30).length + d.cleanLog.filter((c) => c.cleaned_on > since30).length
  const first = (ids: string[]) => ids.slice(0, 3).join(', ') + (ids.length > 3 ? ` and ${ids.length - 3} more` : '')

  return (
    <Page
      title="Upkeep and cleaning"
      sub="Every machine's upkeep job and every room's cleaning, with what is due first. Tap a job to mark it done."
      actions={
        <>
          <Btn kind="outline" onClick={() => setClean({ room: roomsDue[0]?.room ?? 'lab', entry: null })}>Log a clean</Btn>
          <Btn kind="primary" onClick={() => setAsk(true)}>Tick off a job</Btn>
        </>
      }
    >
      {late.length > 0 && (
        <Attn kind={lateOnly ? 'Late' : 'Due today'} what={`${late.length} upkeep ${late.length === 1 ? 'job' : 'jobs'}: ${first(late.map((m) => jobName(m.item.name)))}.`} action="Mark done" onAction={() => setDone(late[0].item.id)} />
      )}
      {roomsDue.length > 0 && (
        <Attn kind="Clean due" what={roomsDue.map((c) => `${roomWord(c.room)} (${c.state === 'late' ? `${-(c.left as number)} ${c.left === -1 ? 'day' : 'days'} late` : 'today'})`).join(', ') + '.'} action="Log a clean" onAction={() => setClean({ room: roomsDue[0].room, entry: null })} />
      )}
      <div className="d-grid kpi">
        <Kpi label="Late" value={String(lateOnly)} color={lateOnly ? LATE : FARM.color} up={lateOnly ? false : null} sentence={lateOnly ? 'Upkeep jobs past their day.' : 'Nothing late.'} />
        <Kpi label="Due in 7 days" value={String(week)} color={FARM.color} sentence="Upkeep jobs coming up." />
        <Kpi label="Jobs on time" value={scheduled.length ? `${Math.round(((scheduled.length - lateOnly) / scheduled.length) * 100)}%` : '-'} color={FARM.color} sentence={`${scheduled.length - lateOnly} of ${scheduled.length} on schedule.`} />
        <Kpi label="Rooms clean on time" value={cleanOn ? `${cleanOk} of ${cleanOn}` : '-'} color={cleanOk < cleanOn ? LATE : FARM.color} sentence={`${done30} jobs and cleans done in 30 days.`} />
      </div>
      <Tabs value={tab} onPick={setTab} options={[{ id: 'jobs', label: `Upkeep (${d.board.length})` }, { id: 'clean', label: 'Cleaning' }, { id: 'log', label: 'Done log' }]} />
      {tab === 'jobs' && <JobsTab d={d} onOpen={setOpen} onAdd={() => setEdit('new')} seed={() => void s.run('STANDARD SCHEDULE ADDED', () => seedMaint(s.store, d.today), (n) => `${n} standard jobs added. Change any of them to fit.`)} />}
      {tab === 'clean' && <CleanTab d={d} onLog={(room, entry) => setClean({ room, entry })} />}
      {tab === 'log' && <LogTab d={d} />}
      {open && !done && !edit && <JobSheet d={d} id={open} onClose={() => setOpen(null)} onDone={() => setDone(open)} onEdit={(it) => setEdit(it)} />}
      {done && <DoneForm d={d} id={done} onClose={() => (setDone(null), setOpen(null))} />}
      {edit && <JobForm d={d} item={edit === 'new' ? null : edit} onClose={() => (setEdit(null), setOpen(null))} />}
      {clean && <CleanForm d={d} room={clean.room} entry={clean.entry} onClose={() => setClean(null)} />}
      {ask && (
        <ListPicker
          title="What did you do?"
          value={null}
          onClose={() => setAsk(false)}
          options={[
            ...late.map((m) => ({ id: `m:${m.item.id}`, label: jobName(m.item.name), sub: `${STATE_WORD[m.state]} · ${roomWord(m.item.room_id)}` })),
            ...d.cleanDue.map((c) => ({ id: `c:${c.room}`, label: `Cleaned the ${roomWord(c.room).toLowerCase()}`, sub: `Cleaning · ${c.state === 'late' || c.state === 'due' ? 'due' : c.last ? `last ${relDay(c.last.cleaned_on, d.today).toLowerCase()}` : 'none logged'}` })),
            ...d.board.filter((m) => !late.includes(m)).map((m) => ({ id: `m:${m.item.id}`, label: jobName(m.item.name), sub: `${STATE_WORD[m.state]} · ${roomWord(m.item.room_id)}` })),
          ]}
          onPick={(id) => (setAsk(false), id.startsWith('m:') ? setDone(id.slice(2)) : setClean({ room: id.slice(2), entry: null }))}
        />
      )}
    </Page>
  )
}

function JobsTab({ d, onOpen, onAdd, seed }: { d: FacilityData; onOpen: (id: string) => void; onAdd: () => void; seed: () => void }) {
  const [cat, setCat] = useState<'all' | MaintCategory>('all')
  const [table, setTable] = useState(false)
  const load = useMemo(() => maintLoad(d.maint, d.today, 8), [d.maint, d.today])
  const cats = MAINT_CATEGORIES.filter((c) => d.board.some((m) => m.item.category === c))
  const rows = cat === 'all' ? d.board : d.board.filter((m) => m.item.category === cat)
  const gen = genHoursSince(d.cuts, null, d.now)
  if (!d.board.length)
    return (
      <Card>
        <Empty text={`Nothing on the list yet. Start with the standard schedule: ${STANDARD_MAINT.length} jobs for this farm's equipment, checked against your sources. Change any of them after.`} action="Add the standard schedule" onAction={seed} />
        <div className="d-actions" style={{ justifyContent: 'center' }}>
          <Btn kind="quiet" onClick={onAdd}>Or add one job</Btn>
        </div>
      </Card>
    )
  const peak = load.reduce((a, w) => (w.jobs > a.jobs ? w : a), load[0])
  return (
    <>
      {cats.length > 1 && <FilterChips label="Kind" value={cat} onPick={setCat} options={[{ id: 'all', label: 'All' }, ...cats.map((c) => ({ id: c, label: plain(MAINT_CAT_LABEL[c]) }))]} />}
      <RecordTable
        rows={rows}
        rowKey={(m) => m.item.id}
        noun="jobs"
        csv="upkeep-jobs"
        onRow={(m) => onOpen(m.item.id)}
        title={(m) => jobName(m.item.name)}
        find={(m) => `${m.item.name} ${m.item.make_model ?? ''} ${m.item.serial ?? ''} ${ROOM_LABEL[m.item.room_id ?? ''] ?? ''}`}
        cols={[
          { key: 'n', card: false, label: 'Job', cell: (m) => <b style={{ fontWeight: 600 }}>{jobName(m.item.name)}</b>, val: (m) => m.item.name },
          { key: 's', label: 'State', cell: (m) => <Chip state={m.state} />, val: (m) => ['late', 'due', 'soon', 'ok', 'never', 'none', 'off'].indexOf(m.state) },
          { key: 'w', label: 'Next', cell: (m) => <span style={{ color: m.state === 'late' ? LATE : undefined }}>{whenWord(m)}</span>, val: (m) => m.dueOn ?? '9' },
          { key: 'r', card: false, label: 'Room', cell: (m) => roomWord(m.item.room_id), val: (m) => m.item.room_id ?? '' },
          { key: 'e', card: false, label: 'How often', cell: (m) => scheduleWord(m.item), val: (m) => m.item.every_days ?? 0 },
          { key: 'l', label: 'Last done', cell: (m) => (m.item.last_done_on ? relDay(m.item.last_done_on, d.today) : 'Not yet'), val: (m) => m.item.last_done_on ?? '' },
        ]}
      />
      <div className="d-actions">
        <Btn kind="outline" sm onClick={onAdd}>Add a job or machine</Btn>
        {d.board.length < STANDARD_MAINT.length && (
          <Btn kind="quiet" sm onClick={seed}>
            Add missing standard jobs
          </Btn>
        )}
      </div>
      <Card title="Upkeep load, next 8 weeks" right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'upkeep-load', rows: [['Week of', 'Jobs', 'Which'], ...load.map((w) => [w.week, w.jobs, w.names.map(jobName).join('; ')])] }} />}>
        {table ? (
          <MiniTable head={['Week of', 'Jobs', 'Which']} rows={load.map((w) => [dayShort(w.week), w.jobs, w.names.map(jobName).join(', ') || '-'])} />
        ) : (
          <BarChart bars={load.map((w) => ({ key: w.week, label: dayShort(w.week), value: w.jobs, read: `Week of ${dayShort(w.week)}: ${w.jobs} ${w.jobs === 1 ? 'job' : 'jobs'}${w.names.length ? ` (${w.names.map(jobName).join(', ')})` : ''}` }))} color={FARM.color} height={170} fmt={(v) => String(Math.round(v))} label="Upkeep jobs due each week" />
        )}
        <p className="small muted">
          Weeks start on Monday; late jobs count in this week. {peak.jobs > 0 ? `Busiest: the week of ${dayShort(peak.week)}, ${peak.jobs} jobs. Doing one a few days early levels the load: its clock starts again from that day.` : ''} Jobs on generator hours only are left out.
        </p>
      </Card>
      <p className="small muted">
        Generator hours come from the power cuts log: {gen.toFixed(1)} h in total. Marking a job done starts its clock again from the day you pick. The intervals are working numbers: follow the maker's manual where it is stricter.
      </p>
    </>
  )
}

function JobSheet({ d, id, onClose, onDone, onEdit }: { d: FacilityData; id: string; onClose: () => void; onDone: () => void; onEdit: (it: MaintItem) => void }) {
  const s = useSave()
  const m = d.board.find((x) => x.item.id === id)
  const it = m?.item ?? d.maint.find((x) => x.id === id)
  if (!it) return null
  const logs = d.maintLog.filter((l) => l.item_id === id).sort((a, b) => b.done_on.localeCompare(a.done_on))
  return (
    <Overlay
      title={jobName(it.name)}
      onClose={onClose}
      foot={
        <>
          <TwoTap kind="outline" sm={false} onYes={() => void s.run(`REMOVED: ${it.name}`, () => setMaintActive(s.store, it.id, false), () => `${jobName(it.name)} taken off the list. Its history stays; put it back from the done log.`).then((ok) => ok !== null && onClose())}>
            Take off the list
          </TwoTap>
          <Btn kind="outline" onClick={() => onEdit(it)}>Change</Btn>
          <Btn kind="primary" onClick={onDone}>Mark done</Btn>
        </>
      }
    >
      <div className="d-stack">
        <div className="d-kv">
          <Kv k="State" v={m ? <Chip state={m.state} /> : 'Off the list'} />
          <Kv k="Next" v={m ? whenWord(m) : '-'} />
          <Kv k="How often" v={scheduleWord(it)} />
          <Kv k="Last done" v={it.last_done_on ? `${dayShort(it.last_done_on)} (${relDay(it.last_done_on, d.today).toLowerCase()})` : `Not yet. Clock started ${dayShort(it.started_on)}.`} />
          <Kv k="Room" v={roomWord(it.room_id)} />
          <Kv k="Kind" v={plain(MAINT_CAT_LABEL[it.category])} />
          {it.make_model && <Kv k="Make and model" v={typed(it.make_model)} />}
          {it.serial && <Kv k="Serial" v={it.serial} />}
          {it.installed_on && <Kv k="Installed" v={dayShort(it.installed_on)} />}
        </div>
        {it.notes && <p className="small">{it.notes}</p>}
        {s.err && <p className="small" role="alert" style={{ color: 'var(--d-alarm)' }}>{s.err}</p>}
        {logs.length > 0 && (
          <Card title={`Done ${logs.length} ${logs.length === 1 ? 'time' : 'times'}`} flush>
            <MiniTable head={['Day', 'By', 'Notes']} rows={logs.slice(0, 6).map((l) => [dayShort(l.done_on), l.who ?? '-', l.notes ? typed(l.notes) : '-'])} />
          </Card>
        )}
      </div>
    </Overlay>
  )
}

function DoneForm({ d, id, onClose }: { d: FacilityData; id: string; onClose: () => void }) {
  const store = useStore()
  const m = d.board.find((x) => x.item.id === id)
  const it = m?.item ?? d.maint.find((x) => x.id === id)
  if (!it) return null
  const next = (day: string) => (it.every_days ? ` Next due ${dayShort(addDays(day, it.every_days))}.` : '')
  return (
    <SheetForm
      title={`Done: ${jobName(it.name)}`}
      section={FARM}
      today={d.today}
      onClose={onClose}
      initial={{ day: d.today, who: getInitials(), notes: '' }}
      fields={[
        { kind: 'info', key: 'i', label: 'Job', text: () => `${scheduleWord(it)}${m ? ` · ${STATE_WORD[m.state].toLowerCase()}` : ''}.${it.notes ? ` ${it.notes}` : ''}` },
        { kind: 'day', key: 'day', label: 'Done on' },
        { kind: 'text', key: 'who', label: 'Done by', optional: true, upper: true, placeholder: 'Initials' },
        { kind: 'note', key: 'notes', label: 'Notes', optional: true, hint: 'Parts used, readings, anything odd.' },
        { kind: 'info', key: 'n', label: 'Next', text: (v) => next(sv(v, 'day') || d.today).trim() },
      ]}
      check={(v) => ((sv(v, 'day') || d.today) > d.today ? 'The day is in the future.' : null)}
      label={() => `DONE: ${it.name}`}
      saveWord={() => 'Mark done'}
      save={(v) => (sv(v, 'who').trim() && saveInitials(sv(v, 'who').trim().toUpperCase()), markMaintDone(store, it.id, sv(v, 'day') || d.today, sv(v, 'who').trim().toUpperCase() || null, sv(v, 'notes') || null, d.today))}
      done={(v) => `${jobName(it.name)} done.${next(sv(v, 'day') || d.today)}`}
    />
  )
}

function JobForm({ d, item, onClose }: { d: FacilityData; item: MaintItem | null; onClose: () => void }) {
  const store = useStore()
  const str = (x: number | null | undefined) => (x === null || x === undefined ? '' : String(x))
  const build = (v: Values): MaintInput => ({
    name: sv(v, 'name'),
    category: (sv(v, 'cat') || 'other') as MaintCategory,
    room: sv(v, 'room') === 'any' ? null : sv(v, 'room') || null,
    make: sv(v, 'make') || null,
    serial: sv(v, 'serial') || null,
    installed: v.inst === true ? sv(v, 'installed') || d.today : null,
    everyDays: nv(v, 'days'),
    everyHours: nv(v, 'hours'),
    startedOn: sv(v, 'start') || d.today,
    notes: sv(v, 'notes'),
  })
  const fields: FieldSpec[] = [
    { kind: 'text', key: 'name', label: 'Job or machine', upper: true, placeholder: 'e.g. walk-in fridge coil clean' },
    { kind: 'pick', key: 'cat', label: 'Kind', options: MAINT_CATEGORIES.map((c) => ({ id: c, label: plain(MAINT_CAT_LABEL[c]) })) },
    { kind: 'pick', key: 'room', label: 'Room', options: [{ id: 'any', label: 'Any room or none' }, ...ROOMS_ALL.map((r) => ({ id: r.id, label: plain(r.label) }))] },
    { kind: 'number', key: 'days', label: 'Every', unit: 'days', decimal: false, optional: true, quick: [7, 14, 30, 90, 180, 365] },
    { kind: 'number', key: 'hours', label: 'Or every', unit: 'generator h', optional: true, hint: 'Counted from the power cuts log. Use for the generator oil and the like.' },
    { kind: 'day', key: 'start', label: 'Clock starts', hint: 'Until the first time it is marked done.' },
    { kind: 'text', key: 'make', label: 'Make and model', optional: true },
    { kind: 'text', key: 'serial', label: 'Serial number', optional: true, upper: true },
    { kind: 'toggle', key: 'inst', label: 'Install day known' },
    { kind: 'day', key: 'installed', label: 'Installed on', when: (v) => v.inst === true },
    { kind: 'note', key: 'notes', label: 'Notes', optional: true },
  ]
  return (
    <SheetForm
      title={item ? 'Change this job' : 'Add a job or machine'}
      section={FARM}
      today={d.today}
      onClose={onClose}
      initial={{ name: item?.name ?? '', cat: item?.category ?? 'other', room: item?.room_id ?? 'any', days: str(item?.every_days), hours: str(item?.every_hours), start: item?.started_on ?? d.today, make: item?.make_model ?? '', serial: item?.serial ?? '', inst: !!item?.installed_on, installed: item?.installed_on ?? '', notes: item?.notes ?? '' }}
      fields={fields}
      check={(v) => checkMaint(build(v))}
      label={(v) => (item ? `CHANGED: ${sv(v, 'name')}` : `ADDED: ${sv(v, 'name')}`)}
      save={(v) => saveMaint(store, item?.id ?? null, build(v))}
      done={(v) => (item ? `${jobName(sv(v, 'name'))} changed.` : `${jobName(sv(v, 'name'))} added.`)}
      extra={item ? { label: 'Delete for good', run: () => deleteMaint(store, item.id), done: 'Job and its history deleted.', undoLabel: `DELETED: ${item.name}` } : undefined}
    />
  )
}

// ---------- cleaning ----------

const STRIP_DAYS = 28

function CleanTab({ d, onLog }: { d: FacilityData; onLog: (room: string, entry: CleanEntry | null) => void }) {
  const [often, setOften] = useState(false)
  const list = useMemo(() => [...d.cleanLog].sort((a, b) => b.cleaned_on.localeCompare(a.cleaned_on) || (b.created_at ?? '').localeCompare(a.created_at ?? '')), [d.cleanLog])
  const days = useMemo(() => Array.from({ length: STRIP_DAYS }, (_, i) => addDays(d.today, i - STRIP_DAYS + 1)), [d.today])
  return (
    <>
      <div className="d-grid cards">
        {d.cleanDue.map((c) => {
          const on = new Map<string, boolean>()
          for (const e of d.cleanLog) if (e.room_id === c.room && e.cleaned_on >= days[0]) on.set(e.cleaned_on, on.get(e.cleaned_on) || e.tasks.includes('deep'))
          return (
            <Card key={c.room} title={roomWord(c.room)} right={<Chip state={c.state} text={c.state === 'late' ? `${-(c.left as number)} ${c.left === -1 ? 'day' : 'days'} late` : c.state === 'ok' || c.state === 'soon' ? dueAhead(c.left, c.dueOn) : undefined} />}>
              <p className="small" style={{ margin: 0 }}>
                {c.last ? (
                  <>
                    Last cleaned <b>{relDay(c.last.cleaned_on, d.today).toLowerCase()}</b>
                    {c.last.who ? ` by ${c.last.who}` : ''}: {c.last.tasks.map(taskWord).join(', ').toLowerCase()}.
                  </>
                ) : (
                  'No clean logged yet.'
                )}{' '}
                <span className="muted">{c.every ? `${everyWord(c.every)}.` : 'No reminder set.'}</span>
              </p>
              <div className="d-strip" role="img" aria-label={`${roomWord(c.room)}: cleaned on ${on.size} of the last ${STRIP_DAYS} days`}>
                {days.map((x) => (
                  <i key={x} className={on.has(x) ? (on.get(x) ? 'deep' : 'on') : x === d.today ? 'today' : ''} title={`${dayShort(x)}${on.has(x) ? (on.get(x) ? ': deep clean' : ': cleaned') : ''}`} />
                ))}
              </div>
              <div className="d-actions" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="small muted">Last 4 weeks, oldest first</span>
                <Btn kind="outline" sm onClick={() => onLog(c.room, null)}>Log a clean</Btn>
              </div>
            </Card>
          )
        })}
      </div>
      <p className="small muted">Each square is a day; filled = cleaned, dark = deep clean. A gap in the row is easy to see from across the room.</p>
      <RecordTable
        rows={list}
        rowKey={(c) => c.id}
        noun="cleans"
        csv="cleaning-log"
        onRow={(c) => onLog(c.room_id, c)}
        title={(c) => `${roomWord(c.room_id)}, ${dayShort(c.cleaned_on)}`}
        find={(c) => `${c.room_id} ${c.product ?? ''} ${c.who ?? ''} ${c.notes ?? ''}`}
        empty={<Empty text="No cleans logged yet." action="Log a clean" onAction={() => onLog('lab', null)} />}
        cols={[
          { key: 'd', card: false, label: 'Day', cell: (c) => <b style={{ fontWeight: 600 }}>{dayShort(c.cleaned_on)}</b>, val: (c) => c.cleaned_on },
          { key: 'r', card: false, label: 'Room', cell: (c) => roomWord(c.room_id), val: (c) => c.room_id },
          { key: 't', label: 'Done', cell: (c) => c.tasks.map(taskWord).join(', '), val: (c) => c.tasks.join(' ') },
          { key: 'p', label: 'Product', cell: (c) => (c.product ? typed(c.product) : '-'), val: (c) => c.product ?? '' },
          { key: 'w', label: 'By', cell: (c) => c.who ?? '-', val: (c) => c.who ?? '' },
        ]}
      />
      <Card title="How often each room is cleaned" right={<Btn kind="quiet" sm onClick={() => setOften(true)}>Change</Btn>}>
        <p className="small" style={{ margin: 0 }}>{d.cleanDue.map((c) => `${roomWord(c.room)}: ${c.every ? everyWord(c.every).toLowerCase() : 'no reminder'}`).join(' · ')}</p>
      </Card>
      {often && <CleanEveryForm d={d} onClose={() => setOften(false)} />}
    </>
  )
}

function CleanForm({ d, room, entry, onClose }: { d: FacilityData; room: string; entry: CleanEntry | null; onClose: () => void }) {
  const store = useStore()
  const last = (r: string) => d.cleanLog.filter((c) => c.room_id === r).sort((a, b) => b.cleaned_on.localeCompare(a.cleaned_on))[0]
  const build = (v: Values) => ({ day: sv(v, 'day') || d.today, room: sv(v, 'room'), tasks: mv(v, 'tasks') as CleanTask[], product: sv(v, 'product') || null, who: sv(v, 'who').trim().toUpperCase() || null, notes: sv(v, 'notes') || null })
  return (
    <SheetForm
      title={entry ? 'Change this clean' : 'Log a clean'}
      section={FARM}
      today={d.today}
      onClose={onClose}
      initial={{ room, day: entry?.cleaned_on ?? d.today, tasks: (entry?.tasks ?? last(room)?.tasks ?? ['wipe', 'sanitise']).join(','), product: entry?.product ?? last(room)?.product ?? '', who: entry?.who ?? getInitials(), notes: entry?.notes ?? '' }}
      fields={[
        { kind: 'seg', key: 'room', label: 'Room', options: ROOM_LIST.map((r) => ({ id: r.id, label: roomWord(r.id) })) },
        { kind: 'multi', key: 'tasks', label: 'What was done', options: CLEAN_TASKS.map((t) => ({ id: t.id, label: taskWord(t.id) })) },
        { kind: 'day', key: 'day', label: 'Day' },
        { kind: 'text', key: 'product', label: 'Product used', optional: true, placeholder: 'e.g. 70% alcohol' },
        { kind: 'text', key: 'who', label: 'Done by', optional: true, upper: true, placeholder: 'Initials' },
        { kind: 'note', key: 'notes', label: 'Notes', optional: true },
      ]}
      check={(v) => checkClean(build(v), d.today)}
      label={(v) => (entry ? 'CLEANING ENTRY CHANGED' : `CLEANED // ${ROOM_LABEL[sv(v, 'room')] ?? ''}`)}
      save={(v) => (sv(v, 'who').trim() && saveInitials(sv(v, 'who').trim().toUpperCase()), saveClean(store, entry?.id ?? null, build(v), d.today))}
      done={(v) => (entry ? 'Clean changed.' : `${roomWord(sv(v, 'room'))} cleaned.`)}
      extra={entry ? { label: 'Delete', run: () => deleteClean(store, entry.id), done: 'Clean deleted.', undoLabel: 'CLEANING ENTRY DELETED' } : undefined}
    />
  )
}

function CleanEveryForm({ d, onClose }: { d: FacilityData; onClose: () => void }) {
  const store = useStore()
  const read = (v: Values) => Object.fromEntries(ROOM_LIST.map((r) => [r.id, nv(v, r.id) ?? 0]))
  return (
    <SheetForm
      title="How often each room is cleaned"
      section={FARM}
      today={d.today}
      onClose={onClose}
      initial={Object.fromEntries(ROOM_LIST.map((r) => [r.id, String(d.settings.cleanEvery[r.id] ?? 0)]))}
      fields={[...ROOM_LIST.map((r): FieldSpec => ({ kind: 'number', key: r.id, label: roomWord(r.id), unit: 'days', decimal: false, quick: [1, 3, 7, 14] })), { kind: 'info', key: 'i', label: '', text: () => '0 = no reminder for that room.' }]}
      check={(v) => (Object.values(read(v)).some((n) => !Number.isInteger(n) || n < 0 || n > 365) ? 'Days must be a whole number, 0 to 365.' : null)}
      label={() => 'CLEAN INTERVALS'}
      save={(v) => saveFacility(store, d.settings, { cleanEvery: { ...d.settings.cleanEvery, ...read(v) } })}
      done={() => 'Cleaning reminders set.'}
    />
  )
}

// ---------- done log ----------

function LogTab({ d }: { d: FacilityData }) {
  const s = useSave()
  const [line, setLine] = useState<MaintLog | null>(null)
  const nameOf = (id: string) => jobName(d.maint.find((m) => m.id === id)?.name ?? 'Removed job')
  const logs = useMemo(() => [...d.maintLog].sort((a, b) => b.done_on.localeCompare(a.done_on) || (b.created_at ?? '').localeCompare(a.created_at ?? '')), [d.maintLog])
  const off = d.maint.filter((m) => m.active === false)
  return (
    <>
      <RecordTable
        rows={logs}
        rowKey={(l) => l.id}
        noun="entries"
        csv="upkeep-done"
        onRow={setLine}
        title={(l) => nameOf(l.item_id)}
        find={(l) => `${nameOf(l.item_id)} ${l.who ?? ''} ${l.notes ?? ''}`}
        empty={<Empty text="Nothing marked done yet." />}
        cols={[
          { key: 'd', label: 'Day', cell: (l) => dayShort(l.done_on), val: (l) => l.done_on },
          { key: 'j', card: false, label: 'Job', cell: (l) => <b style={{ fontWeight: 600 }}>{nameOf(l.item_id)}</b>, val: (l) => nameOf(l.item_id) },
          { key: 'w', label: 'By', cell: (l) => l.who ?? '-', val: (l) => l.who ?? '' },
          { key: 'n', label: 'Notes', cell: (l) => (l.notes ? typed(l.notes) : '-'), val: (l) => l.notes ?? '' },
        ]}
      />
      <p className="small muted">Cleans are in the Cleaning tab.</p>
      {off.length > 0 && (
        <Card title={`Taken off the list (${off.length})`}>
          <div className="d-list">
            {off.map((m) => (
              <div key={m.id} className="d-row">
                <span className="main">
                  <b>{jobName(m.name)}</b>
                  <small>{scheduleWord(m)}</small>
                </span>
                <Btn kind="outline" sm onClick={() => void s.run('PUT BACK ON THE LIST', () => setMaintActive(s.store, m.id, true), () => `${jobName(m.name)} is back on the list.`)}>Put back</Btn>
                <TwoTap onYes={() => void s.run(`DELETED: ${m.name}`, () => deleteMaint(s.store, m.id), () => `${jobName(m.name)} and its history deleted.`)}>Delete</TwoTap>
              </div>
            ))}
          </div>
        </Card>
      )}
      {line && (
        <Overlay
          title={nameOf(line.item_id)}
          narrow
          onClose={() => setLine(null)}
          foot={<TwoTap kind="outline" sm={false} onYes={() => void s.run('DONE LINE DELETED', () => deleteMaintLog(s.store, line.id), () => 'Line deleted. The job is due again from its last remaining done day.').then((ok) => ok !== null && setLine(null))}>Delete this line</TwoTap>}
        >
          <div className="d-kv">
            <Kv k="Done on" v={dayLong(line.done_on)} />
            <Kv k="By" v={line.who ?? '-'} />
            <Kv k="Notes" v={line.notes ? typed(line.notes) : '-'} />
          </div>
        </Overlay>
      )}
    </>
  )
}
const dayLong = (x: string) => `${dayShort(x)} ${x.slice(0, 4)}`

// ==========================================================================================
// Checklists
// ==========================================================================================

const DRAFT_KEY = (k: string) => `mycol.fac.check.${k}.v1`
function loadDraft(k: string): Record<string, CheckItemState> {
  try {
    const raw = localStorage.getItem(DRAFT_KEY(k))
    const v = raw ? JSON.parse(raw) : {}
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}
function saveDraft(k: string, v: Record<string, CheckItemState>) {
  try {
    if (Object.keys(v).length) localStorage.setItem(DRAFT_KEY(k), JSON.stringify(v))
    else localStorage.removeItem(DRAFT_KEY(k))
  } catch {
    /* storage blocked: the ticks last until the page closes */
  }
}
/** Checklist titles in plain words. */
const listName = (t: CheckTemplate) => plain(t.title)
const SHORT: Record<string, string> = { lab: 'Lab', cook: 'Steam run', knock: 'Knock day', fruit: 'Fruiting room', power: 'Power cut' }
/** Step text names Terminal screens and buttons; in Daily they have other names. */
const DAILY_WORDS: [string, string][] = [
  ['Press POWER WENT OUT in the POWER CUTS log', 'Press Power went out now on the Power cuts page'],
  ['Log GENERATOR STARTED.', 'Press Generator started now on Power cuts.'],
  ['log POWER IS BACK.', 'press Power is back now.'],
  ['in MISSION CONTROL', 'on the Lots page'],
  ['in PROPULSION', 'in Steam cooks'],
  ['the COOK LOG', 'Steam cooks'],
  ['CLEANING log', 'cleaning log'],
  ['GUESS', 'Guess'],
]
export function stepWords(text: string): string {
  let out = text
  for (const [a, b] of DAILY_WORDS) out = out.split(a).join(b)
  return out
}
/** Which step stops the sign-off, in plain words; null when it can be signed. */
function signBlock(t: CheckTemplate, items: Record<string, CheckItemState>, who: string): string | null {
  const i = t.steps.findIndex((x) => !items[x.id])
  const k = t.steps.findIndex((x) => items[x.id]?.state === 'skip' && !(items[x.id].note ?? '').trim())
  if (k >= 0 && (i < 0 || k < i)) return `Step ${k + 1} is skipped: say why.`
  if (i >= 0) return `Step ${i + 1} has no tick or skip yet.`
  if (!who.trim()) return 'Type your initials to sign off.'
  return checkRun(t, Object.values(items), who) ? 'Check the steps.' : null
}

export function Checklists(_: { f: Farm }) {
  const d = useFacility()
  const intent = useIntent()
  const [run, setRun] = useState<string | null>(intent?.startsWith('open:') ? intent.slice(5) : null)
  const [past, setPast] = useState<ChecklistRun | null>(null)
  const [often, setOften] = useState(false)
  const [which, setWhich] = useState('all')
  const [, bump] = useState(0)
  const due = d.checkDue.filter((c) => c.state === 'late' || c.state === 'due' || c.state === 'never')
  const cut = d.summary.open
  const runs = useMemo(() => [...d.runs].sort((a, b) => b.finished_at.localeCompare(a.finished_at)), [d.runs])
  const shown = which === 'all' ? runs : runs.filter((r) => r.template === which)
  const tOf = (k: string) => CHECKLISTS.find((t) => t.key === k)
  const order = [...d.checkDue].sort((a, b) => (cut ? (a.template.key === 'power' ? -1 : b.template.key === 'power' ? 1 : 0) : 0) || ['late', 'due', 'never', 'soon', 'ok', 'off'].indexOf(a.state) - ['late', 'due', 'never', 'soon', 'ok', 'off'].indexOf(b.state))
  return (
    <Page title="Checklists" sub="Step-by-step sign-offs for the jobs that must be done the same way every time. Ticks are kept on this device until you sign off.">
      {cut && <Attn alarm kind="Power is out" what="Work through the power cut response, step by step." action="Start it" onAction={() => setRun('power')} />}
      {due.length > 0 && <Attn kind="Sign-off due" what={due.map((c) => `${listName(c.template)} (${c.state === 'late' ? `${-(c.left as number)} ${c.left === -1 ? 'day' : 'days'} late` : c.state === 'never' ? 'never signed off' : 'today'})`).join(', ') + '.'} action="Start" onAction={() => setRun(due[0].template.key)} />}
      <div className="d-grid cards">
        {order.map((c) => {
          const t = c.template
          const draft = Object.keys(loadDraft(t.key)).length
          return (
            <Card key={t.key} title={listName(t)} right={<Chip state={c.state} text={t.every === null && c.state === 'off' ? 'When needed' : c.state === 'ok' || c.state === 'soon' ? dueAhead(c.left, c.dueOn) : undefined} />}>
              <p className="small" style={{ margin: 0 }}>{stepWords(t.when)}</p>
              <p className="small muted" style={{ margin: '6px 0 10px' }}>
                {t.steps.length} steps · {c.last ? `Last signed off ${relDay(c.last.done_on, d.today).toLowerCase()}${c.last.who ? ` by ${c.last.who}` : ''}.` : 'Never signed off.'}
              </p>
              <div className="d-actions" style={{ alignItems: 'center' }}>
                <Btn kind={draft || c.state === 'late' || c.state === 'due' ? 'primary' : 'outline'} sm onClick={() => setRun(t.key)} style={{ background: draft || c.state === 'late' || c.state === 'due' ? TODAY.color : undefined }}>
                  {draft ? 'Carry on' : 'Start'}
                </Btn>
                {draft > 0 && <span className="small muted">{draft} of {t.steps.length} ticked on this device</span>}
              </div>
            </Card>
          )
        })}
      </div>
      <h2 className="d-subhead">Sign-offs</h2>
      <FilterChips label="Checklist" value={which} onPick={setWhich} options={[{ id: 'all', label: 'All' }, ...CHECKLISTS.map((t) => ({ id: t.key, label: SHORT[t.key] ?? listName(t) }))]} />
        <RecordTable
          rows={shown}
          rowKey={(r) => r.id}
          noun="sign-offs"
          csv="checklist-sign-offs"
          onRow={setPast}
          title={(r) => `${tOf(r.template) ? listName(tOf(r.template)!) : r.template}, ${dayShort(r.done_on)}`}
          empty={<Empty text="No sign-offs yet." />}
          cols={[
            { key: 'd', card: false, label: 'Day', cell: (r) => <b style={{ fontWeight: 600 }}>{dayShort(r.done_on)}</b>, val: (r) => r.finished_at },
            { key: 't', card: false, label: 'Checklist', cell: (r) => (tOf(r.template) ? listName(tOf(r.template)!) : r.template), val: (r) => r.template },
            { key: 'w', label: 'By', cell: (r) => r.who ?? '-', val: (r) => r.who ?? '' },
            { key: 's', label: 'Skipped', cell: (r) => { const n = r.items.filter((i) => i.state === 'skip').length; return n ? <span style={{ color: LATE }}>{n} {n === 1 ? 'step' : 'steps'}</span> : 'None' }, val: (r) => r.items.filter((i) => i.state === 'skip').length },
          ]}
        />
      <Card title="How often each is signed off" right={<Btn kind="quiet" sm onClick={() => setOften(true)}>Change</Btn>}>
        <p className="small" style={{ margin: 0 }}>{d.checkDue.map((c) => `${listName(c.template)}: ${c.every ? everyWord(c.every).toLowerCase() : 'when needed'}`).join(' · ')}</p>
      </Card>
      {run && tOf(run) && <RunSheet t={tOf(run)!} onClose={() => (setRun(null), bump((n) => n + 1))} />}
      {past && <PastSheet r={past} onClose={() => setPast(null)} />}
      {often && <CheckEveryForm d={d} onClose={() => setOften(false)} />}
    </Page>
  )
}

function RunSheet({ t, onClose }: { t: CheckTemplate; onClose: () => void }) {
  const s = useSave()
  const phone = usePhone()
  const [items, setItems] = useState<Record<string, CheckItemState>>(() => loadDraft(t.key))
  const [who, setWho] = useState(getInitials)
  const [note, setNote] = useState('')
  const [tried, setTried] = useState(false)
  const set = (next: Record<string, CheckItemState>) => (setItems(next), saveDraft(t.key, next))
  const put = (id: string, v: CheckItemState | null) => {
    const next = { ...items }
    if (v) next[id] = v
    else delete next[id]
    set(next)
  }
  const answered = t.steps.filter((x) => items[x.id]).length
  const bad = signBlock(t, items, who)
  const sign = () => {
    setTried(true)
    if (bad) return
    void s.run(`SIGNED OFF // ${t.title}`, () => signOff(s.store, t, Object.values(items), who.trim().toUpperCase(), note || null, Date.now()), () => `${listName(t)} signed off.`).then((r) => {
      if (!r) return
      saveInitials(who.trim().toUpperCase())
      saveDraft(t.key, {})
      onClose()
    })
  }
  return (
    <Overlay
      title={listName(t)}
      full={phone}
      onClose={onClose}
      foot={
        <>
          {tried && (bad || s.err) && <p className="small" role="alert" style={{ color: 'var(--d-alarm)', width: '100%', margin: 0 }}>{bad ?? s.err}</p>}
          <Btn kind="quiet" onClick={onClose}>Keep for later</Btn>
          <Btn kind="primary" big block={phone} disabled={s.busy} onClick={sign} style={{ background: TODAY.color, borderColor: TODAY.color }}>
            {answered < t.steps.length ? `Sign off (${answered} of ${t.steps.length})` : 'Sign off'}
          </Btn>
        </>
      }
    >
      <div className="d-stack">
        <p className="small muted" style={{ margin: 0 }}>{stepWords(t.when)}</p>
        <div className="d-clmeter" aria-hidden>
          <i style={{ width: `${(answered / t.steps.length) * 100}%` }} />
        </div>
        <ol className="d-cl">
          {t.steps.map((x, i) => {
            const it = items[x.id]
            return (
              <li key={x.id} className={it ? it.state : ''}>
                <button type="button" role="checkbox" aria-checked={it?.state === 'ok'} className="d-cl-tick" onClick={() => put(x.id, it?.state === 'ok' ? null : { id: x.id, state: 'ok' })}>
                  <span className="n" aria-hidden>{it?.state === 'ok' ? '✓' : i + 1}</span>
                  <span className="t">
                    {stepWords(x.text)}
                    {x.why && <small>{stepWords(x.why)}</small>}
                  </span>
                </button>
                <button type="button" className={`d-cl-skip${it?.state === 'skip' ? ' on' : ''}`} aria-pressed={it?.state === 'skip'} onClick={() => put(x.id, it?.state === 'skip' ? null : { id: x.id, state: 'skip', note: '' })}>
                  Skip
                </button>
                {it?.state === 'skip' && (
                  <input className="d-input d-cl-why" aria-label={`Why step ${i + 1} was skipped`} value={it.note ?? ''} placeholder="Why was this step skipped?" onChange={(e) => put(x.id, { id: x.id, state: 'skip', note: e.target.value })} />
                )}
              </li>
            )
          })}
        </ol>
        <div className="d-actions">
          <Btn kind="quiet" sm onClick={() => set(Object.fromEntries(t.steps.map((x) => [x.id, items[x.id]?.state === 'skip' ? items[x.id] : { id: x.id, state: 'ok' as const }])))}>Tick all the rest</Btn>
          {answered > 0 && <TwoTap onYes={() => set({})}>Clear ticks</TwoTap>}
        </div>
        <TextField label="Signed by" value={who} onChange={(v) => setWho(v.toUpperCase())} placeholder="Initials" />
        <TextField label="Notes (optional)" value={note} onChange={setNote} />
        <p className="small muted" style={{ margin: 0 }}>Every step needs a tick or a skip with a reason. The same ticks show in the Terminal on this device.</p>
      </div>
    </Overlay>
  )
}

function PastSheet({ r, onClose }: { r: ChecklistRun; onClose: () => void }) {
  const s = useSave()
  const t = CHECKLISTS.find((x) => x.key === r.template)
  return (
    <Overlay
      title={`${t ? listName(t) : r.template}, ${dayShort(r.done_on)}`}
      onClose={onClose}
      foot={<TwoTap kind="outline" sm={false} onYes={() => void s.run('SIGN-OFF DELETED', () => deleteRun(s.store, r.id), () => 'Sign-off deleted.').then((ok) => ok !== null && onClose())}>Delete this sign-off</TwoTap>}
    >
      <div className="d-stack">
        <p className="small muted" style={{ margin: 0 }}>
          Signed off by {r.who ?? '-'} at {new Date(r.finished_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Costa_Rica' })}.{r.note ? ` ${typed(r.note)}` : ''}
        </p>
        <ol className="d-cl readonly">
          {(t?.steps ?? []).map((x, i) => {
            const it = r.items.find((y) => y.id === x.id)
            return (
              <li key={x.id} className={it?.state ?? ''}>
                <span className="d-cl-tick">
                  <span className="n" aria-hidden>{it?.state === 'ok' ? '✓' : i + 1}</span>
                  <span className="t">
                    {stepWords(x.text)}
                    {it?.state === 'skip' && <small style={{ color: LATE }}>Skipped: {it.note ?? 'no reason given'}</small>}
                  </span>
                </span>
              </li>
            )
          })}
        </ol>
      </div>
    </Overlay>
  )
}

function CheckEveryForm({ d, onClose }: { d: FacilityData; onClose: () => void }) {
  const store = useStore()
  const read = (v: Values) => Object.fromEntries(CHECKLISTS.map((c) => [c.key, nv(v, c.key) ?? 0]))
  return (
    <SheetForm
      title="How often each checklist is signed off"
      section={TODAY}
      today={d.today}
      onClose={onClose}
      initial={Object.fromEntries(CHECKLISTS.map((c) => [c.key, String(d.settings.checkEvery[c.key] ?? 0)]))}
      fields={[...CHECKLISTS.map((c): FieldSpec => ({ kind: 'number', key: c.key, label: listName(c), unit: 'days', decimal: false, quick: [1, 7, 14, 30] })), { kind: 'info', key: 'i', label: '', text: () => '0 = no reminder. The power cut response has none: it is for when the grid fails.' }]}
      check={(v) => (Object.values(read(v)).some((n) => !Number.isInteger(n) || n < 0 || n > 365) ? 'Days must be a whole number, 0 to 365.' : null)}
      label={() => 'CHECKLIST INTERVALS'}
      save={(v) => saveFacility(store, d.settings, { checkEvery: { ...d.settings.checkEvery, ...read(v) } })}
      done={() => 'Checklist reminders set.'}
    />
  )
}


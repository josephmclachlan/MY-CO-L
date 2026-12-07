import { createPortal } from 'react-dom'
import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../../store/StoreContext'
import { useSafety } from '../../store/useSafety'
import { ROOMS } from '../../data/rooms'
import {
  BLANKS,
  EMERGENCY_STEPS,
  INCIDENT_KINDS,
  OPEN_NAG_DAYS,
  emergencyGaps,
  emergencyText,
  incidentLabel,
  incidentStats,
  type EmergencyContact,
  type EmergencySheet,
  type Incident,
  type IncidentKind,
} from '../../lib/incidents'
import { PEST_ADVICE, PEST_HOWS, PEST_KINDS, TRAP_CHECK_DAYS, TREND_SHARE, howLabel, perTrap, pestLabel, pestStats, type PestEntry, type PestHow, type PestKind, type TrapLine, type Trend } from '../../lib/pests'
import { deleteIncident, deletePest, saveEmergency, saveIncident, savePest } from '../../lib/safetyActions'
import { weekOf } from '../../lib/facility'
import { addDays } from '../../lib/xeno'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useIntent, useNav } from '../nav/route'
import { Attn, Btn, Card, Empty, FilterChips, Kpi, Tabs, dayShort, relDay } from '../ui/kit'
import { ChartTools, LineChart, MiniTable } from '../ui/charts'
import { SheetForm, nv, sv, type FieldSpec, type Values } from '../ui/form'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { copyText } from '../ui/copy'
import { plain, typed } from '../plain'
import { getInitials, saveInitials } from '../forms/frame'

// Farm > Safety (Terminal ENGINEERING 7.9 SAFETY: INCIDENTS, PESTS, EMERGENCY). Counts, trends and the sheet text
// come from src/lib/incidents.ts and src/lib/pests.ts; saves go through src/lib/safetyActions.ts.

const FARM = sectionById('farm')
const LATE = '#B4530A'

const roomName = (id: string | null) => (id ? plain(ROOMS.find((r) => r.id === id)?.name ?? id) : 'Not a room')
const ROOM_OPTS = [...ROOMS.map((r) => ({ id: r.id, label: plain(r.name) })), { id: 'none', label: 'Not a room' }]
const kindWord = (k: string) => plain(incidentLabel(k))
/** Blank labels in plain words ("BE" is kept as a unit elsewhere: here it is the verb). */
const blankWord = (t: string) => plain(t).replace(/\bBE\b/g, 'be')
const pestWord = (k: string) => plain(pestLabel(k))
const rate = (n: number | null) => (n === null ? '-' : Number.isInteger(n) ? String(n) : n.toFixed(1))
const TREND_WORD: Record<Trend, string> = { UP: 'Rising', DOWN: 'Falling', SAME: 'Steady', 'FIRST COUNT': 'First count' }
const TREND_TONE: Record<Trend, [string, string]> = { UP: [LATE, '#fff'], DOWN: ['var(--d-good-tint)', 'var(--d-good)'], SAME: ['var(--d-sunken)', 'var(--d-ink-2)'], 'FIRST COUNT': ['var(--d-sunken)', 'var(--d-ink-2)'] }
const Chip = ({ bg, fg, children }: { bg: string; fg: string; children: string }) => (
  <span className="d-chip" style={{ background: bg, color: fg }}>
    {children}
  </span>
)
/** Source text for the farm in Daily words: the Terminal's button and screen names swapped for Daily's. */
const dailyWords = (t: string) =>
  plain(t)
    .replace(/\(press power went out in power cuts\)/i, '(press Power went out now on the Power cuts page)')
    .replace(/\bco2\b/gi, 'CO2')
    .replace(/\b911\b/g, '911')

type STab = 'incidents' | 'pests' | 'sheet'

export function Safety({ f }: { f: Farm }) {
  const d = useSafety()
  const intent = useIntent()
  const [tab, setTab] = useState<STab>(intent === 'tab:pests' ? 'pests' : intent === 'tab:emergency' ? 'sheet' : 'incidents')
  const [inc, setInc] = useState<Incident | 'new' | null>(intent === 'add' ? 'new' : null)
  const [pest, setPest] = useState<{ entry: PestEntry | null; room?: string | null; pest?: PestKind } | null>(null)
  const st = useMemo(() => incidentStats(d.incidents, f.today), [d.incidents, f.today])
  const ps = useMemo(() => pestStats(d.pests, f.today), [d.pests, f.today])
  const gaps = emergencyGaps(d.sheet)
  const nag = st.open.filter((i) => gapDays(i.day, f.today) >= OPEN_NAG_DAYS)
  return (
    <Page
      title="Safety"
      sub="Injuries and near misses until their cause is fixed, sticky trap counts against last week, and the emergency sheet to print and post."
      actions={
        <>
          <Btn kind="outline" onClick={() => setPest({ entry: null })}>Log pests</Btn>
          <Btn kind="primary" onClick={() => setInc('new')}>Log an incident</Btn>
        </>
      }
    >
      {nag.map((i) => (
        <Attn key={i.id} kind="Still open" what={`${kindWord(i.kind)} of ${dayShort(i.day)}: ${typed(i.what)}`} detail={`Open ${gapDays(i.day, f.today)} days. Fix the cause, then mark it fixed.`} action="Open" onAction={() => setInc(i)} />
      ))}
      {ps.rising.map((l) => (
        <Attn key={l.last.id} kind="Pests rising" what={`${pestWord(l.pest)} in ${roomName(l.room).toLowerCase()}: ${rate(l.lastPerTrap)} a trap, was ${rate(l.prevPerTrap)}.`} detail={plain(PEST_ADVICE[l.pest][0])} action="Log a count" onAction={() => setPest({ entry: null, room: l.room, pest: l.pest })} />
      ))}
      {ps.stale.length > 0 && <Attn kind="Traps not counted" what={ps.stale.map((x) => `${roomName(x.room)} (${x.age} days)`).join(', ') + '.'} detail={`Count each room's traps every ${TRAP_CHECK_DAYS} days, then change them.`} action="Log a count" onAction={() => setPest({ entry: null, room: ps.stale[0].room })} />}
      <div className="d-grid kpi">
        <Kpi label="Days since an injury" value={st.sinceInjury === null ? 'None logged' : String(st.sinceInjury)} color={FARM.color} sentence={st.last90.length ? `Last 90 days: ${st.last90.map((x) => `${x.n} ${kindWord(x.kind).toLowerCase()}`).join(', ')}.` : 'Nothing logged in 90 days.'} />
        <Kpi label="Open, cause not fixed" value={String(st.open.length)} color={st.open.length ? LATE : FARM.color} up={st.open.length ? false : null} sentence={st.oldestOpen !== null ? `Oldest ${st.oldestOpen} days.` : 'All fixed.'} />
        <Kpi label="Trap counts rising" value={String(ps.rising.length)} color={ps.rising.length ? LATE : FARM.color} up={ps.rising.length ? false : null} sentence={`${ps.sightings30} ${ps.sightings30 === 1 ? 'sighting' : 'sightings'} or damage in 30 days.`} />
        <Kpi label="Emergency sheet" value={gaps.total ? `${gaps.total} blank` : 'Complete'} color={gaps.total ? LATE : FARM.color} sentence={gaps.total ? `${gaps.contacts} numbers, ${gaps.blanks} answers missing.` : 'Print it and post it.'} />
      </div>
      <Tabs value={tab} onPick={setTab} options={[{ id: 'incidents', label: `Incidents (${d.incidents.length})` }, { id: 'pests', label: 'Pests' }, { id: 'sheet', label: 'Emergency sheet' }]} />
      {tab === 'incidents' && <IncidentsTab f={f} list={d.incidents} onOpen={setInc} />}
      {tab === 'pests' && <PestsTab f={f} list={d.pests} lines={ps.lines} onOpen={setPest} />}
      {tab === 'sheet' && <SheetTab sheet={d.sheet} />}
      {inc && <IncidentForm f={f} inc={inc === 'new' ? null : inc} onClose={() => setInc(null)} />}
      {pest && <PestForm f={f} list={d.pests} entry={pest.entry} room={pest.room} pest={pest.pest} onClose={() => setPest(null)} />}
    </Page>
  )
}
const gapDays = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000)

// ---------- incidents ----------

const WEEKS = 8

function IncidentsTab({ f, list, onOpen }: { f: Farm; list: Incident[]; onOpen: (i: Incident | 'new') => void }) {
  const rows = useMemo(() => [...list].sort((a, b) => b.day.localeCompare(a.day) || (b.created_at ?? '').localeCompare(a.created_at ?? '')), [list])
  const start = addDays(weekOf(f.today), -(WEEKS - 1) * 7)
  const days = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i))
  const byDay = new Map<string, Incident[]>()
  for (const i of list) if (i.day >= start) (byDay.get(i.day) ?? byDay.set(i.day, []).get(i.day)!).push(i)
  const clear = days.filter((x) => x <= f.today && !byDay.has(x)).length
  const shown = days.filter((x) => x <= f.today).length
  return (
    <>
      <Card title="Safety calendar, last 8 weeks">
        <div className="d-cross" role="img" aria-label={`Safety calendar: ${clear} of ${shown} days with nothing logged`}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x, i) => (
            <b key={i}>{x}</b>
          ))}
          {days.map((x) => {
            const hits = byDay.get(x) ?? []
            const cls = x > f.today ? 'later' : hits.some((i) => i.kind === 'injury') ? 'hurt' : hits.length ? 'event' : 'clear'
            return <i key={x} className={`${cls}${x === f.today ? ' today' : ''}`} title={`${dayShort(x)}${hits.length ? `: ${hits.map((i) => kindWord(i.kind).toLowerCase()).join(', ')}` : ''}`} />
          })}
        </div>
        <div className="d-legend small muted">
          <span><i className="clear" /> Nothing logged</span>
          <span><i className="event" /> Near miss or other</span>
          <span><i className="hurt" /> Injury</span>
        </div>
        <p className="small muted">
          <b style={{ color: 'var(--d-ink)', fontWeight: 600 }}>{clear} of {shown} days with nothing logged.</b> Write a near miss down the same day, even when nobody was hurt: it is a free warning. Most of the textbook's safety chapter comes from other farms' near misses.
        </p>
      </Card>
      <RecordTable
        rows={rows}
        rowKey={(i) => i.id}
        noun="incidents"
        csv="incidents"
        onRow={onOpen}
        title={(i) => `${kindWord(i.kind)}, ${dayShort(i.day)}`}
        find={(i) => `${i.what} ${i.action ?? ''} ${i.kind} ${i.who ?? ''}`}
        empty={<Empty text="Nothing logged yet." action="Log an incident" onAction={() => onOpen('new')} />}
        cols={[
          { key: 'd', card: false, label: 'Day', cell: (i) => <b style={{ fontWeight: 600 }}>{dayShort(i.day)}</b>, val: (i) => i.day },
          { key: 'k', card: false, label: 'Kind', cell: (i) => kindWord(i.kind), val: (i) => i.kind },
          { key: 'w', label: 'What happened', cell: (i) => typed(i.what), val: (i) => i.what },
          { key: 'r', card: false, label: 'Where', cell: (i) => roomName(i.room), val: (i) => i.room ?? '' },
          { key: 's', label: 'Cause', cell: (i) => (i.fixed_on ? <Chip bg="var(--d-good-tint)" fg="var(--d-good)">{`Fixed ${dayShort(i.fixed_on)}`}</Chip> : <Chip bg="var(--d-soon-tint)" fg="var(--d-soon)">{`Open ${gapDays(i.day, f.today)} days`}</Chip>), val: (i) => i.fixed_on ?? '0' },
        ]}
      />
      <p className="small muted">An open incident shows in Reminders after {OPEN_NAG_DAYS} days (a guess to review).</p>
    </>
  )
}

function IncidentForm({ f, inc, onClose }: { f: Farm; inc: Incident | null; onClose: () => void }) {
  const store = useStore()
  const build = (v: Values) => ({
    day: sv(v, 'day') || f.today,
    kind: sv(v, 'kind') as IncidentKind,
    room: sv(v, 'room') === 'none' ? null : sv(v, 'room') || null,
    what: sv(v, 'what'),
    action: sv(v, 'action') || null,
    fixed: v.fixed === true ? sv(v, 'fixedOn') || f.today : null,
    who: sv(v, 'who').trim().toUpperCase() || null,
  })
  return (
      <SheetForm
        title={inc ? `${kindWord(inc.kind)}, ${dayShort(inc.day)}` : 'Log an incident or a near miss'}
        section={FARM}
        today={f.today}
        onClose={onClose}
        initial={{ kind: inc?.kind ?? 'near_miss', day: inc?.day ?? f.today, room: inc ? inc.room ?? 'none' : '', what: inc?.what ?? '', action: inc?.action ?? '', fixed: !!inc?.fixed_on, fixedOn: inc?.fixed_on ?? f.today, who: inc?.who ?? getInitials() }}
        fields={[
          { kind: 'pick', key: 'kind', label: 'What kind', options: INCIDENT_KINDS.map((k) => ({ id: k.id, label: plain(k.label) })) },
          { kind: 'day', key: 'day', label: 'Day' },
          { kind: 'pick', key: 'room', label: 'Where', options: ROOM_OPTS },
          { kind: 'note', key: 'what', label: 'What happened', placeholder: 'e.g. hot cart wheel caught the door sill and the top row slid' },
          { kind: 'note', key: 'action', label: 'What you did, and what changes so it does not happen again', optional: true },
          { kind: 'toggle', key: 'fixed', label: 'The cause is fixed', sub: 'It stays open, and in Reminders, until it is.' },
          { kind: 'day', key: 'fixedOn', label: 'Fixed on', when: (v) => v.fixed === true },
          { kind: 'text', key: 'who', label: 'Who was there', optional: true, upper: true, placeholder: 'Initials' },
        ]}
        check={(v) => {
          const i = build(v)
          return i.what.trim().length < 3 ? 'Write what happened.' : i.fixed && i.fixed < i.day ? 'The fixed day is before the day it happened.' : null
        }}
        label={(v) => (inc ? 'INCIDENT CHANGED' : `${incidentLabel(sv(v, 'kind'))} LOGGED`)}
        save={(v) => (sv(v, 'who').trim() && saveInitials(sv(v, 'who').trim().toUpperCase()), saveIncident(store, inc?.id ?? null, build(v), f.today))}
        done={(v) => (inc ? 'Incident changed.' : `${kindWord(sv(v, 'kind'))} logged.${v.fixed === true ? '' : ' It stays open until the cause is fixed.'}`)}
        extra={inc ? { label: 'Delete', run: () => deleteIncident(store, inc.id), done: 'Incident deleted.', undoLabel: 'INCIDENT DELETED' } : undefined}
      />
  )
}

// ---------- pests ----------

function PestsTab({ f, list, lines, onOpen }: { f: Farm; list: PestEntry[]; lines: TrapLine[]; onOpen: (p: { entry: PestEntry | null; room?: string | null; pest?: PestKind }) => void }) {
  const [table, setTable] = useState(false)
  const keyOf = (l: { room: string | null; pest: string }) => `${l.room ?? ''}|${l.pest}`
  const [pick, setPick] = useState<string>(lines[0] ? keyOf(lines[0]) : '')
  const rows = useMemo(() => [...list].sort((a, b) => b.day.localeCompare(a.day) || (b.created_at ?? '').localeCompare(a.created_at ?? '')), [list])
  const line = lines.find((l) => keyOf(l) === pick) ?? lines[0]
  const series = line ? list.filter((e) => e.how === 'trap' && e.count !== null && keyOf(e) === keyOf(line)).sort((a, b) => a.day.localeCompare(b.day)).slice(-16) : []
  return (
    <>
      <RecordTable
        rows={lines}
        rowKey={keyOf}
        noun="trap lines"
        onRow={(l) => onOpen({ entry: null, room: l.room, pest: l.pest })}
        title={(l) => `${pestWord(l.pest)}, ${roomName(l.room).toLowerCase()}`}
        empty={<Empty text="No trap counts yet. Hang sticky traps, about 8 a room or one on every shelf, and log the first count." action="Log a count" onAction={() => onOpen({ entry: null })} />}
        cols={[
          { key: 'r', card: false, label: 'Room', cell: (l) => <b style={{ fontWeight: 600 }}>{roomName(l.room)}</b>, val: (l) => l.room ?? '' },
          { key: 'p', card: false, label: 'What', cell: (l) => pestWord(l.pest), val: (l) => l.pest },
          { key: 'n', label: 'Now, a trap', cell: (l) => rate(l.lastPerTrap), val: (l) => l.lastPerTrap, right: true },
          { key: 'b', label: 'Before', cell: (l) => (l.prev ? rate(l.prevPerTrap) : '-'), val: (l) => l.prevPerTrap ?? -1, right: true },
          { key: 't', label: 'Trend', cell: (l) => <Chip bg={TREND_TONE[l.trend][0]} fg={TREND_TONE[l.trend][1]}>{TREND_WORD[l.trend]}</Chip>, val: (l) => ['UP', 'FIRST COUNT', 'SAME', 'DOWN'].indexOf(l.trend) },
          { key: 'c', label: 'Counted', cell: (l) => <span style={{ color: l.age > TRAP_CHECK_DAYS ? LATE : undefined }}>{relDay(l.last.day, f.today)}</span>, val: (l) => l.last.day },
        ]}
      />
      <p className="small muted">A trap = the count divided by the traps counted, so rooms with more traps compare. Rising or falling = moved more than {Math.round(TREND_SHARE * 100)}% against the count before (a guess to review). Tap a line to log this week's count.</p>
      {line && (
        <Card title="Insects a trap, over time" right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'trap-counts', rows: [['Day', 'Room', 'What', 'Count', 'Traps', 'A trap'], ...series.map((e) => [e.day, e.room ?? '', e.pest, e.count ?? '', e.traps ?? 1, perTrap(e) ?? ''])] }} />}>
          {lines.length > 1 && <FilterChips label="Trap line" value={keyOf(line)} onPick={setPick} options={lines.map((l) => ({ id: keyOf(l), label: `${pestWord(l.pest)}, ${roomName(l.room).toLowerCase()}` }))} />}
          {series.length < 2 ? (
            <p className="small muted">One count so far. The line starts at the second.</p>
          ) : table ? (
            <MiniTable head={['Day', 'Count', 'Traps', 'A trap']} rows={series.map((e) => [dayShort(e.day), e.count ?? '-', e.traps ?? 1, rate(perTrap(e))])} />
          ) : (
            <LineChart labels={series.map((e) => dayShort(e.day))} series={[{ key: 'v', name: 'A trap', color: FARM.color, values: series.map((e) => perTrap(e) ?? 0) }]} label={`${pestWord(line.pest)} a trap in ${roomName(line.room).toLowerCase()}`} />
          )}
        </Card>
      )}
      <RecordTable
        rows={rows}
        rowKey={(e) => e.id}
        noun="entries"
        csv="pest-log"
        onRow={(e) => onOpen({ entry: e })}
        title={(e) => `${pestWord(e.pest)}, ${dayShort(e.day)}`}
        find={(e) => `${e.pest} ${e.room ?? ''} ${e.action ?? ''} ${e.notes ?? ''}`}
        empty={<Empty text="Nothing logged yet." />}
        cols={[
          { key: 'd', card: false, label: 'Day', cell: (e) => <b style={{ fontWeight: 600 }}>{dayShort(e.day)}</b>, val: (e) => e.day },
          { key: 'p', card: false, label: 'What', cell: (e) => pestWord(e.pest), val: (e) => e.pest },
          { key: 'r', label: 'Where', cell: (e) => roomName(e.room), val: (e) => e.room ?? '' },
          { key: 'h', label: 'How', cell: (e) => (e.how === 'trap' ? `${e.count} on ${e.traps ?? 1} ${e.traps === 1 || !e.traps ? 'trap' : 'traps'}` : `${plain(howLabel(e.how))}${e.count !== null ? `, ${e.count}` : ''}`), val: (e) => e.how },
          { key: 'a', label: 'What was done', cell: (e) => (e.action ? typed(e.action) : <span className="muted">Not written yet</span>), val: (e) => e.action ?? '' },
        ]}
      />
    </>
  )
}

function PestForm({ f, list, entry, room, pest, onClose }: { f: Farm; list: PestEntry[]; entry: PestEntry | null; room?: string | null; pest?: PestKind; onClose: () => void }) {
  const store = useStore()
  const str = (x: number | null | undefined) => (x === null || x === undefined ? '' : String(x))
  // A new trap count starts with the traps counted last time in that room, so only the count needs typing.
  const startRoomId = entry ? entry.room : room ?? null
  const last = !entry && room !== undefined ? list.filter((e) => e.how === 'trap' && e.room === startRoomId && (!pest || e.pest === pest)).sort((a, b) => b.day.localeCompare(a.day))[0] : undefined
  const build = (v: Values) => ({
    day: sv(v, 'day') || f.today,
    pest: sv(v, 'pest') as PestKind,
    how: sv(v, 'how') as PestHow,
    room: sv(v, 'room') === 'none' ? null : sv(v, 'room') || null,
    count: nv(v, 'count'),
    traps: sv(v, 'how') === 'trap' ? nv(v, 'traps') : null,
    action: sv(v, 'action') || null,
    who: sv(v, 'who').trim().toUpperCase() || null,
    notes: sv(v, 'notes') || null,
  })
  const startRoom = entry ? entry.room ?? 'none' : room === undefined ? '' : room ?? 'none'
  return (
    <SheetForm
      title={entry ? `${pestWord(entry.pest)}, ${dayShort(entry.day)}` : 'Log a trap count, a sighting or damage'}
      section={FARM}
      today={f.today}
      onClose={onClose}
      initial={{ pest: entry?.pest ?? pest ?? 'gnat', how: entry?.how ?? 'trap', room: startRoom, day: entry?.day ?? f.today, count: str(entry?.count), traps: str(entry?.traps ?? last?.traps), action: entry?.action ?? '', who: entry?.who ?? getInitials(), notes: entry?.notes ?? '' }}
      fields={[
        { kind: 'pick', key: 'pest', label: 'What', options: PEST_KINDS.map((k) => ({ id: k.id, label: plain(k.label) })) },
        { kind: 'seg', key: 'how', label: 'How it was noticed', options: PEST_HOWS.map((k) => ({ id: k.id, label: k.id === 'trap' ? 'Trap count' : plain(k.label) })) },
        { kind: 'pick', key: 'room', label: 'Where', options: ROOM_OPTS },
        { kind: 'day', key: 'day', label: 'Day' },
        { kind: 'number', key: 'count', label: 'Insects on all the traps', decimal: false, hint: '0 if none.', when: (v) => sv(v, 'how') === 'trap' },
        { kind: 'number', key: 'traps', label: 'Traps counted', decimal: false, optional: true, quick: [4, 8, 12], hint: 'So a room with more traps is not read as a worse room. 1 if blank.', when: (v) => sv(v, 'how') === 'trap' },
        { kind: 'number', key: 'count', label: 'How many', decimal: false, optional: true, when: (v) => sv(v, 'how') !== 'trap' },
        { kind: 'text', key: 'action', label: 'What you did about it', optional: true, placeholder: 'e.g. taped the gap under the door, new traps on every shelf' },
        { kind: 'text', key: 'who', label: 'Who', optional: true, upper: true, placeholder: 'Initials' },
        { kind: 'note', key: 'notes', label: 'Notes', optional: true },
        { kind: 'info', key: 'adv', label: 'What the sources say', text: (v) => <Advice pest={(sv(v, 'pest') || 'gnat') as PestKind} /> },
      ]}
      check={(v) => {
        const i = build(v)
        if (i.how === 'trap' && i.count === null) return 'Type how many were on the traps (0 if none).'
        if (i.count !== null && (!Number.isInteger(i.count) || i.count < 0)) return 'The count is a whole number, 0 or more.'
        if (i.traps !== null && (!Number.isInteger(i.traps) || i.traps < 1)) return 'Traps counted is a whole number, 1 or more.'
        return null
      }}
      label={(v) => (entry ? 'PEST ENTRY CHANGED' : `${pestLabel(sv(v, 'pest'))} LOGGED`)}
      save={(v) => (sv(v, 'who').trim() && saveInitials(sv(v, 'who').trim().toUpperCase()), savePest(store, entry?.id ?? null, build(v), f.today))}
      done={(v) => (entry ? 'Entry changed.' : `${pestWord(sv(v, 'pest'))} logged.`)}
      extra={entry ? { label: 'Delete', run: () => deletePest(store, entry.id), done: 'Entry deleted.', undoLabel: 'PEST ENTRY DELETED' } : undefined}
    />
  )
}

function Advice({ pest }: { pest: PestKind }) {
  return (
    <span className="d-advice">
      <b>What your sources say about {pestWord(pest).toLowerCase()}</b>
      <ul>
        {PEST_ADVICE[pest].map((a) => (
          <li key={a}>{plain(a)}</li>
        ))}
      </ul>
      Textbook t17, insects and rodents. The sources give no guide to tell one insect from another, and no control beyond these steps.
    </span>
  )
}

// ---------- emergency sheet ----------

function SheetTab({ sheet }: { sheet: EmergencySheet }) {
  const nav = useNav()
  const [contact, setContact] = useState<EmergencyContact | 'new' | null>(null)
  const [blank, setBlank] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const [printing, setPrinting] = useState(false)
  const gaps = emergencyGaps(sheet)
  useEffect(() => {
    if (!printing) return
    const t = window.setTimeout(() => (window.print(), setPrinting(false)), 80)
    return () => window.clearTimeout(t)
  }, [printing])
  return (
    <>
      <Card>
        <div className="d-actions" style={{ alignItems: 'center' }}>
          <Btn kind="primary" onClick={() => setPrinting(true)} style={{ background: FARM.color, borderColor: FARM.color }}>Print the sheet</Btn>
          <Btn kind="outline" onClick={() => void copyText(plain(emergencyText(sheet))).then((ok) => setSaid(ok ? 'Copied. Paste it into a note or a message.' : 'Could not copy on this device.'))}>Copy as text</Btn>
          <Btn kind="quiet" onClick={() => nav.go('checklists', 'open:power')}>Power cut checklist</Btn>
          {said && <span className="small muted">{said}</span>}
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>
          {gaps.total ? `${gaps.total} blanks left: fill them in before the rainy season. ` : ''}Print it and post it in the lab and by the generator. A phone with no signal or no power cannot show you this page.
        </p>
      </Card>
      <div className="d-grid two">
        <Card title="Who to call" right={<Btn kind="quiet" sm onClick={() => setContact('new')}>Add a line</Btn>} flush>
          <div className="d-list">
            {sheet.contacts.map((c) => (
              <div key={c.id} className="d-row" role="button" tabIndex={0} onClick={() => setContact(c)} onKeyDown={(e) => e.key === 'Enter' && setContact(c)} style={{ cursor: 'pointer' }}>
                <span className="main">
                  <b>{plain(c.label)}</b>
                  <small>{c.name || (c.phone ? '' : <span style={{ color: LATE }}>No number yet</span>)}</small>
                </span>
                {c.phone ? (
                  <a className="d-tel" href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} onClick={(e) => e.stopPropagation()}>
                    {c.phone}
                  </a>
                ) : null}
              </div>
            ))}
          </div>
        </Card>
        <Card title="The farm" flush>
          <div className="d-list">
            {BLANKS.map((b) => (
              <div key={b.id} className="d-row" role="button" tabIndex={0} onClick={() => setBlank(b.id)} onKeyDown={(e) => e.key === 'Enter' && setBlank(b.id)} style={{ cursor: 'pointer' }}>
                <span className="main">
                  <b>{blankWord(b.label)}</b>
                  <small>{sheet.blanks[b.id] ? typed(sheet.blanks[b.id]) : <span style={{ color: LATE }}>Not filled in</span>}</small>
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>
      <h2 className="d-subhead">What to do</h2>
      <div className="d-grid two">
        {EMERGENCY_STEPS.map((e) => (
          <Card key={e.event} title={plain(e.event)}>
            <ol className="d-olist">
              {e.steps.map((x) => (
                <li key={x}>{dailyWords(x)}</li>
              ))}
            </ol>
          </Card>
        ))}
      </div>
      <p className="small muted">From the textbook's emergency plan for this farm (t22). The breaker numbers are on the power cut checklist, so they are kept in one place only.</p>
      {contact && <ContactForm sheet={sheet} c={contact === 'new' ? null : contact} onClose={() => setContact(null)} />}
      {blank && <BlankForm sheet={sheet} id={blank} onClose={() => setBlank(null)} />}
      {printing && createPortal(<PrintSheet sheet={sheet} />, document.body)}
    </>
  )
}

function PrintSheet({ sheet }: { sheet: EmergencySheet }) {
  return (
    <div className="cook-print d-print-sheet">
      <h1>MY/CO/L emergency sheet</h1>
      <h2>Who to call</h2>
      <table>
        <tbody>
          {sheet.contacts.map((c) => (
            <tr key={c.id}>
              <td>{plain(c.label)}</td>
              <td>{c.name}</td>
              <td>{c.phone || '________________'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>The farm</h2>
      <table>
        <tbody>
          {BLANKS.map((b) => (
            <tr key={b.id}>
              <td>{blankWord(b.label)}</td>
              <td>{sheet.blanks[b.id] || '________________'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {EMERGENCY_STEPS.map((e) => (
        <section key={e.event}>
          <h2>{plain(e.event)}</h2>
          <ol>
            {e.steps.map((x) => (
              <li key={x}>{dailyWords(x)}</li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  )
}

function ContactForm({ sheet, c, onClose }: { sheet: EmergencySheet; c: EmergencyContact | null; onClose: () => void }) {
  const store = useStore()
  const fields: FieldSpec[] = [
    ...(c?.id === '911' ? [] : [{ kind: 'text', key: 'label', label: 'For', upper: true, placeholder: 'e.g. generator mechanic' } as FieldSpec]),
    { kind: 'text', key: 'name', label: 'Name', optional: true },
    { kind: 'text', key: 'phone', label: 'Phone', optional: true, placeholder: 'e.g. 8888 8888' },
  ]
  const next = (v: Values): EmergencySheet => {
    const row = { id: c?.id ?? `c${Date.now().toString(36)}`, label: c?.id === '911' ? c.label : sv(v, 'label').trim().toUpperCase(), name: sv(v, 'name').trim(), phone: sv(v, 'phone').trim() }
    return { ...sheet, contacts: c ? sheet.contacts.map((x) => (x.id === c.id ? row : x)) : [...sheet.contacts, row] }
  }
  return (
    <SheetForm
      title={c ? plain(c.label) : 'Add a contact'}
      section={FARM}
      today=""
      onClose={onClose}
      initial={{ label: c?.label ?? '', name: c?.name ?? '', phone: c?.phone ?? '' }}
      fields={fields}
      label={() => (c ? 'CONTACT SAVED' : 'CONTACT LINE ADDED')}
      save={(v) => saveEmergency(store, next(v))}
      done={() => (c ? 'Contact saved.' : 'Contact added.')}
      extra={c && c.id !== '911' ? { label: 'Remove', run: () => saveEmergency(store, { ...sheet, contacts: sheet.contacts.filter((x) => x.id !== c.id) }), done: 'Contact removed.', undoLabel: 'CONTACT REMOVED' } : undefined}
    />
  )
}

function BlankForm({ sheet, id, onClose }: { sheet: EmergencySheet; id: string; onClose: () => void }) {
  const store = useStore()
  const b = BLANKS.find((x) => x.id === id)
  if (!b) return null
  return (
    <SheetForm
      title={blankWord(b.label)}
      section={FARM}
      today=""
      onClose={onClose}
      initial={{ v: sheet.blanks[id] ?? '' }}
      fields={[{ kind: 'note', key: 'v', label: 'Answer', optional: true, placeholder: plain(b.hint) }]}
      label={() => 'SAVED'}
      save={(v) => saveEmergency(store, { ...sheet, blanks: { ...sheet.blanks, [id]: sv(v, 'v').trim() } })}
      done={() => 'Saved.'}
    />
  )
}

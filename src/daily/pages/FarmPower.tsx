import { useMemo, useState } from 'react'
import { useStore } from '../../store/StoreContext'
import { useFacility, type FacilityData } from '../../store/useFacility'
import {
  DEFAULT_LIMITS,
  FUELS,
  ROOM_LABEL,
  ROOM_LIST,
  WATER_FIELDS,
  WATER_POINTS,
  checkCut,
  checkWater,
  cutStats,
  evalWater,
  farmDay,
  farmTime,
  fromFarm,
  isOpenCut,
  lastMonths,
  limitFor,
  outageReport,
  waterPassRate,
  waterSeries,
  type CutInput,
  type Fuel,
  type Limit,
  type PowerCut,
  type WaterField,
  type WaterInput,
  type WaterPoint,
  type WaterTest,
} from '../../lib/facility'
import { cutInput, deleteCut, deleteWater, genStart, genStop, powerBack, powerOut, saveCut, saveFacility, saveWater } from '../../lib/facilityActions'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useIntent } from '../nav/route'
import { Attn, Btn, Card, Empty, FilterChips, Kpi, Tabs, dayShort, monthShort, relDay } from '../ui/kit'
import { ChartTools, LineChart, MiniTable, StackChart } from '../ui/charts'
import { SheetForm, mv, nv, sv, type FieldSpec, type Values } from '../ui/form'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { copyText } from '../ui/copy'
import { plain, typed } from '../plain'
import { getInitials, saveInitials, useSave } from '../forms/frame'

// Farm > Power cuts and Water tests (Terminal FACILITY LOGS > POWER CUTS and WATER). Times are the farm clock
// (Costa Rica). Sums live in src/lib/facility.ts; these pages only show them and save through facilityActions.

const FARM = sectionById('farm')
const DARK = '#B4530A'

/** Minutes in plain words: "2 h 15 min". */
export function hm(min: number): string {
  const m = Math.round(min)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const r = m % 60
  if (h >= 48 && r === 0) return `${Math.round((h / 24) * 10) / 10} days`
  return r ? `${h} h ${r} min` : `${h} h`
}
const hrs = (min: number) => `${(Math.round((min / 60) * 10) / 10).toFixed(1)} h`
const at = (iso: string) => {
  const ms = Date.parse(iso)
  return `${dayShort(farmDay(ms))}, ${farmTime(ms)}`
}
const roomName = (id: string) => plain(ROOM_LABEL[id] ?? id)
const fuelText = (c: { propaneKg: number; gasolineL: number }) => [c.propaneKg ? `${Math.round(c.propaneKg * 10) / 10} kg propane` : '', c.gasolineL ? `${Math.round(c.gasolineL * 10) / 10} L gasoline` : ''].filter(Boolean).join(', ') || '-'

// ==========================================================================================
// Power cuts
// ==========================================================================================

export function PowerCuts(_: { f: Farm }) {
  const d = useFacility()
  const intent = useIntent()
  const s = useSave()
  const [table, setTable] = useState(false)
  const [edit, setEdit] = useState<PowerCut | 'new' | null>(intent === 'add' ? 'new' : null)
  const [said, setSaid] = useState<string | null>(null)
  const open = d.summary.open
  const st = open ? cutStats(open, d.now) : null
  const genOpen = d.cuts.find((c) => (c.gen_runs ?? []).some((r) => r.off === null) && (c.kind === 'test' || c.up_at === null)) ?? null
  const months = useMemo(() => lastMonths(d.cuts, d.now, 12), [d.cuts, d.now])
  const list = useMemo(() => [...d.cuts].sort((a, b) => b.down_at.localeCompare(a.down_at)), [d.cuts])
  const y = d.summary.year
  const tm = d.summary.thisMonth
  const who = getInitials() || null
  const live = (label: string, fn: () => Promise<unknown>, done: string) => void s.run(label, fn, () => done)
  const stacks = months.map((m) => ({
    key: m.month,
    label: monthShort(m.month),
    parts: [
      { key: 'gen', value: Math.round((m.onGenMin / 60) * 10) / 10, color: FARM.color, name: 'On generator' },
      { key: 'dark', value: Math.round((m.darkMin / 60) * 10) / 10, color: DARK, name: 'Fully dark' },
    ],
    read: `${monthShort(m.month)}: ${m.cuts} ${m.cuts === 1 ? 'cut' : 'cuts'}, ${hrs(m.gridMin)} without grid, ${hrs(m.darkMin)} fully dark`,
  }))
  const csv = [['Month', 'Cuts', 'Tests', 'No grid h', 'On generator h', 'Fully dark h', 'Generator h', 'Propane kg', 'Gasoline L', 'Grid up %'], ...months.map((m) => [m.month, m.cuts, m.tests, +(m.gridMin / 60).toFixed(2), +(m.onGenMin / 60).toFixed(2), +(m.darkMin / 60).toFixed(2), +m.genHours.toFixed(1), m.propaneKg, m.gasolineL, +m.gridUpPct.toFixed(2)])]

  return (
    <Page title="Power cuts" sub="Every cut and how long it lasted, on the farm clock. Press the button the moment the power fails: the log counts the time." actions={<Btn kind="outline" onClick={() => setEdit('new')}>Log a past cut</Btn>}>
      {open && st ? (
        <section className="d-livecut" role="status">
          <div className="d-livecut-head">
            <b>Power is out</b>
            <span>since {at(open.down_at)}</span>
          </div>
          <div className="d-grid kpi">
            <Kpi label="No grid for" value={hm(st.gridMin)} color="var(--d-alarm)" />
            <Kpi label="On generator" value={hm(st.onGenMin)} color={FARM.color} />
            <Kpi label="Fully dark" value={hm(st.darkMin)} color={st.darkMin > 0 ? 'var(--d-alarm)' : FARM.color} sentence="No grid and no generator." />
          </div>
          <div className="d-actions">
            {genOpen ? <Btn kind="outline" big onClick={() => live('GENERATOR STOPPED', () => genStop(s.store, Date.now()), 'Generator stopped.')}>Generator stopped now</Btn> : <Btn kind="outline" big onClick={() => live('GENERATOR STARTED', () => genStart(s.store, Date.now(), who), 'Generator started. The clock is running.')}>Generator started now</Btn>}
            <Btn kind="primary" big onClick={() => live('POWER BACK', () => powerBack(s.store, Date.now()), 'Power back. The cut is logged.')}>Power is back now</Btn>
          </div>
          {st.gridMin > 3 * 1440 && <p className="small">Open for {hm(st.gridMin)}. If the power is back, tap the cut in the list below and fix the times.</p>}
          <p className="small muted">Run the power cut response checklist under Checklists. Restart each machine in the order on the emergency sheet.</p>
        </section>
      ) : (
        <Card>
          <div className="d-actions" style={{ alignItems: 'center' }}>
            <Btn kind="primary" big onClick={() => live('POWER CUT STARTED', () => powerOut(s.store, Date.now(), who), 'Power cut started. Tap Power is back when it returns.')}>Power went out now</Btn>
            {genOpen ? <Btn kind="outline" onClick={() => live('TEST RUN STOPPED', () => genStop(s.store, Date.now()), 'Generator test stopped.')}>Generator test stopped now</Btn> : <Btn kind="outline" onClick={() => live('GENERATOR TEST STARTED', () => genStart(s.store, Date.now(), who), 'Generator test started.')}>Generator test started now</Btn>}
            <span className="small muted" style={{ flex: '1 1 220px' }}>Grid is up. {d.summary.last && !isOpenCut(d.summary.last) && d.summary.last.kind === 'cut' ? `Last cut ${relDay(farmDay(Date.parse(d.summary.last.down_at)), d.today).toLowerCase()}, ${hm(cutStats(d.summary.last, d.now).gridMin)}.` : ''}</span>
          </div>
        </Card>
      )}

      <div className="d-grid kpi">
        <Kpi label="This month, no grid" value={hrs(tm.gridMin)} color={FARM.color} sentence={`${tm.cuts} ${tm.cuts === 1 ? 'cut' : 'cuts'}.`} />
        <Kpi label="Last 12 months, no grid" value={hrs(y.gridMin)} color={FARM.color} sentence={`${y.cuts} cuts, longest ${hm(y.longestMin)}.`} />
        <Kpi label="Fully dark, 12 months" value={hrs(y.darkMin)} color={y.darkMin > 0 ? DARK : FARM.color} up={y.darkMin > 0 ? false : null} sentence="No grid and no generator." />
        <Kpi label="Generator, 12 months" value={`${y.genHours.toFixed(1)} h`} color={FARM.color} sentence="Run hours, tests included." />
      </div>

      <Card title="Hours without power, by month" right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'power-cuts-by-month', rows: csv }} />}>
        {table ? (
          <MiniTable head={['Month', 'Cuts', 'No grid', 'On generator', 'Fully dark', 'Generator h', 'Fuel', 'Grid up']} rows={[...months].reverse().map((m) => [monthShort(m.month) + ' ' + m.month.slice(0, 4), m.cuts + (m.tests ? ` + ${m.tests} test` : ''), hrs(m.gridMin), hrs(m.onGenMin), hrs(m.darkMin), m.genHours.toFixed(1), fuelText(m), `${m.gridUpPct.toFixed(2)}%`])} />
        ) : (
          <StackChart stacks={stacks} label="Hours without grid power by month" />
        )}
        <div className="d-actions" style={{ marginTop: 10 }}>
          <Btn kind="quiet" sm onClick={() => void copyText(plain(outageReport(d.cuts, d.now, 12))).then((ok) => setSaid(ok ? 'Report copied. Paste it into WhatsApp or an email to ICE.' : 'Could not copy. Use Show as table and copy it by hand.'))}>Copy the 12-month report for ICE</Btn>
          {said && <span className="small muted">{said}</span>}
        </div>
        <p className="small muted">A cut that crosses midnight at a month end is split between the two months.</p>
      </Card>

      <RecordTable
        rows={list}
        rowKey={(c) => c.id}
        noun="entries"
        csv="power-cuts"
        onRow={(c) => setEdit(c)}
        title={(c) => (c.kind === 'test' ? `Generator test, ${at(c.down_at)}` : at(c.down_at))}
        find={(c) => `${c.down_at} ${c.notes ?? ''} ${c.losses ?? ''}`}
        empty={<Empty text="No cuts logged yet." action="Log a past cut" onAction={() => setEdit('new')} />}
        cols={[
          { key: 'w', card: false, label: 'Started', cell: (c) => <b style={{ fontWeight: 600 }}>{at(c.down_at)}</b>, val: (c) => c.down_at },
          { key: 'k', label: 'What', cell: (c) => (c.kind === 'test' ? 'Generator test' : isOpenCut(c) ? <b style={{ color: 'var(--d-alarm)' }}>Out now</b> : 'Cut'), val: (c) => c.kind },
          { key: 'g', label: 'No grid', cell: (c) => (c.kind === 'test' ? '-' : hm(cutStats(c, d.now).gridMin)), val: (c) => cutStats(c, d.now).gridMin, right: true },
          { key: 'd', label: 'Fully dark', cell: (c) => (c.kind === 'test' ? '-' : hm(cutStats(c, d.now).darkMin)), val: (c) => cutStats(c, d.now).darkMin, right: true },
          { key: 'h', card: false, label: 'Generator', cell: (c) => `${cutStats(c, d.now).genHours.toFixed(1)} h`, val: (c) => cutStats(c, d.now).genHours, right: true },
          { key: 'a', card: false, label: 'Affected', cell: (c) => (c.affected ?? []).map(roomName).join(', ') || '-', val: (c) => (c.affected ?? []).join(' ') },
        ]}
      />
      {edit && <CutForm d={d} cut={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Page>
  )
}

const ms = (day: string, time: string): number | null => (!day && !time ? null : fromFarm(day, time) ?? Number.NaN)
const RUNS = [1, 2, 3]

function CutForm({ d, cut, onClose }: { d: FacilityData; cut: PowerCut | null; onClose: () => void }) {
  const store = useStore()
  const input = cut ? cutInput(cut) : null
  const now = Date.now()
  const split = (x: number | null) => (x === null ? { day: '', time: '' } : { day: farmDay(x), time: farmTime(x) })
  const initial: Values = {
    kind: input?.kind ?? 'cut',
    downDay: split(input?.down ?? now).day,
    downTime: split(input?.down ?? now).time,
    back: input && input.up === null && input.kind === 'cut' ? 'no' : 'yes',
    upDay: split(input?.up ?? now).day,
    upTime: input?.up != null ? split(input.up).time : '',
    runs: String(Math.min(3, input?.runs.length ?? 0)),
    hours: input?.genHours != null ? String(input.genHours) : '',
    fuel: input?.fuel ?? 'none',
    fuelAmt: input?.fuelAmount != null ? String(input.fuelAmount) : '',
    affected: (input?.affected ?? []).join(','),
    losses: input?.losses ?? '',
    notes: input?.notes ?? '',
    who: input?.who ?? getInitials(),
  }
  RUNS.forEach((i) => {
    const r = input?.runs[i - 1]
    initial[`r${i}OnDay`] = r?.on != null ? split(r.on).day : farmDay(now)
    initial[`r${i}OnTime`] = r?.on != null ? split(r.on).time : ''
    initial[`r${i}OffDay`] = r?.off != null ? split(r.off).day : ''
    initial[`r${i}OffTime`] = r?.off != null ? split(r.off).time : ''
  })
  const build = (v: Values): CutInput => {
    const kind = sv(v, 'kind') as 'cut' | 'test'
    const n = Number(sv(v, 'runs'))
    const runs = RUNS.filter((i) => i <= n).map((i) => ({ on: ms(sv(v, `r${i}OnDay`), sv(v, `r${i}OnTime`)), off: sv(v, `r${i}OffTime`) ? ms(sv(v, `r${i}OffDay`) || sv(v, `r${i}OnDay`), sv(v, `r${i}OffTime`)) : null }))
    return {
      kind,
      down: kind === 'test' ? runs[0]?.on ?? null : ms(sv(v, 'downDay'), sv(v, 'downTime')),
      up: kind === 'cut' && sv(v, 'back') === 'yes' ? ms(sv(v, 'upDay'), sv(v, 'upTime')) : null,
      runs,
      genHours: nv(v, 'hours'),
      fuel: sv(v, 'fuel') === 'none' ? null : (sv(v, 'fuel') as Fuel),
      fuelAmount: sv(v, 'fuel') === 'none' ? null : nv(v, 'fuelAmt'),
      affected: mv(v, 'affected'),
      losses: sv(v, 'losses'),
      notes: sv(v, 'notes'),
      who: sv(v, 'who').trim().toUpperCase() || null,
    }
  }
  const preview = (v: Values) => {
    const i = build(v)
    if (checkCut(i, Date.now(), d.cuts.filter((c) => c.id !== cut?.id)) || i.kind !== 'cut' || i.up === null) return null
    const fake = { id: 'x', kind: 'cut', down_at: new Date(i.down!).toISOString(), up_at: new Date(i.up).toISOString(), gen_runs: i.runs.map((r) => ({ on: new Date(r.on!).toISOString(), off: r.off === null ? null : new Date(r.off).toISOString() })), gen_hours: null } as unknown as PowerCut
    const st = cutStats(fake, Date.now())
    return `No grid ${hm(st.gridMin)}, on generator ${hm(st.onGenMin)}, fully dark ${hm(st.darkMin)}.`
  }
  const isCut = (v: Values) => sv(v, 'kind') === 'cut'
  const fields: FieldSpec[] = [
    { kind: 'seg', key: 'kind', label: 'What', options: [{ id: 'cut', label: 'Power cut' }, { id: 'test', label: 'Generator test' }] },
    { kind: 'day', key: 'downDay', label: 'Power went out', when: isCut },
    { kind: 'time', key: 'downTime', label: 'At', when: isCut },
    { kind: 'seg', key: 'back', label: 'Power came back?', when: isCut, options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'Still out' }] },
    { kind: 'day', key: 'upDay', label: 'Came back', when: (v) => isCut(v) && sv(v, 'back') === 'yes' },
    { kind: 'time', key: 'upTime', label: 'At', when: (v) => isCut(v) && sv(v, 'back') === 'yes' },
    { kind: 'seg', key: 'runs', label: 'Generator runs', options: [{ id: '0', label: 'None' }, { id: '1', label: '1' }, { id: '2', label: '2' }, { id: '3', label: '3' }] },
    ...RUNS.flatMap((i): FieldSpec[] => [
      { kind: 'day', key: `r${i}OnDay`, label: `Run ${i} started`, when: (v) => Number(sv(v, 'runs')) >= i },
      { kind: 'time', key: `r${i}OnTime`, label: 'At', when: (v) => Number(sv(v, 'runs')) >= i },
      { kind: 'time', key: `r${i}OffTime`, label: `Run ${i} stopped at`, optional: true, hint: 'Same day as it started unless you change the day below. Blank = still running.', when: (v) => Number(sv(v, 'runs')) >= i },
      { kind: 'day', key: `r${i}OffDay`, label: `Run ${i} stopped on`, optional: true, when: (v) => Number(sv(v, 'runs')) >= i && !!sv(v, `r${i}OffTime`) },
    ]),
    { kind: 'number', key: 'hours', label: 'Generator meter hours', unit: 'h', optional: true, hint: 'Used in place of the run times for generator hours.' },
    { kind: 'seg', key: 'fuel', label: 'Fuel used', options: [{ id: 'none', label: 'None' }, ...FUELS.map((x) => ({ id: x.id, label: plain(x.label) }))] },
    { kind: 'number', key: 'fuelAmt', label: 'How much', unit: (FUELS.find((x) => x.id === 'gasoline')?.unit ?? 'L').toLowerCase(), optional: true, when: (v) => sv(v, 'fuel') === 'gasoline' },
    { kind: 'number', key: 'fuelAmt', label: 'How much', unit: 'kg', optional: true, when: (v) => sv(v, 'fuel') === 'propane' },
    { kind: 'multi', key: 'affected', label: 'What was affected', options: [...ROOM_LIST, { id: 'outside', label: 'OUTSIDE' }].map((r) => ({ id: r.id, label: plain(r.label) })) },
    { kind: 'text', key: 'losses', label: 'Lost or at risk', optional: true, placeholder: 'e.g. 6 bags warm, fridge reached 7 °C' },
    { kind: 'note', key: 'notes', label: 'Notes', optional: true },
    { kind: 'text', key: 'who', label: 'Logged by', optional: true, upper: true, placeholder: 'Initials' },
    { kind: 'info', key: 'p', label: 'This entry', text: (v) => preview(v) ?? '' },
  ]
  return (
    <SheetForm
      title={cut ? 'Change this entry' : 'Log a past cut or a generator test'}
      section={FARM}
      today={farmDay(now)}
      onClose={onClose}
      initial={initial}
      fields={fields}
      check={(v) => checkCut(build(v), Date.now(), d.cuts.filter((c) => c.id !== cut?.id))}
      label={(v) => (cut ? 'POWER CUT CHANGED' : sv(v, 'kind') === 'test' ? 'GENERATOR TEST LOGGED' : 'POWER CUT LOGGED')}
      save={(v) => (sv(v, 'who').trim() && saveInitials(sv(v, 'who').trim().toUpperCase()), saveCut(store, cut?.id ?? null, build(v), Date.now()))}
      done={() => (cut ? 'Entry changed.' : 'Logged.')}
      extra={cut ? { label: 'Delete', run: () => deleteCut(store, cut.id), done: 'Entry deleted.', undoLabel: 'POWER CUT DELETED' } : undefined}
    />
  )
}

// ==========================================================================================
// Water tests
// ==========================================================================================

const POINT_WORD: Record<WaterPoint, string> = { raw: 'Raw source', filtered: 'After filters', ro: 'After RO (humidifier feed)', tank: 'Humidifier tank', mix: 'Substrate mix water' }
const FIELD_WORD: Record<WaterField, string> = { ph: 'pH', tds: 'TDS', hardness: 'Hardness', cl: 'Chlorine' }
const fieldWord = (p: WaterPoint, f: WaterField) => (f === 'cl' && p === 'tank' ? 'Bleach dose' : FIELD_WORD[f])
const COL: Record<WaterField, keyof WaterTest> = { ph: 'ph', tds: 'tds_ppm', hardness: 'hardness_ppm', cl: 'cl_ppm' }
const fmtV = (v: unknown, dp = 1) => (v === null || v === undefined ? '-' : String(Math.round(Number(v) * 10 ** dp) / 10 ** dp))
const limWord = (l: Limit) => (l.min !== undefined && l.max !== undefined ? `${l.min} to ${l.max}` : l.max !== undefined ? `up to ${l.max}` : l.min !== undefined ? `at least ${l.min}` : 'no limit')
/** Water issue text in plain words. */
const issueText = (t: string) => plain(t).replace(/\bph\b/gi, 'pH').replace(/\bTds\b/g, 'TDS').replace(/\bppm\b/gi, 'ppm')

type WTab = 'points' | 'tests' | 'limits'

export function WaterTests(_: { f: Farm }) {
  const d = useFacility()
  const intent = useIntent()
  const [tab, setTab] = useState<WTab>(intent === 'tab:limits' ? 'limits' : 'points')
  const [log, setLog] = useState<{ point: WaterPoint; test: WaterTest | null } | null>(intent === 'add' ? { point: 'ro', test: null } : null)
  const [chartPoint, setChartPoint] = useState<WaterPoint>('ro')
  const [chartField, setChartField] = useState<WaterField>('tds')
  const [table, setTable] = useState(false)
  const out = d.waterDue.filter((w) => w.issues.length)
  const late = d.waterDue.filter((w) => w.state === 'late' || w.state === 'due' || w.state === 'never')
  const rate = waterPassRate(d.water, d.settings)
  const list = useMemo(() => [...d.water].sort((a, b) => b.tested_on.localeCompare(a.tested_on) || (b.tested_time ?? '').localeCompare(a.tested_time ?? '')), [d.water])
  const series = waterSeries(d.water, chartPoint, chartField, 20)
  const lim = limitFor(d.settings, chartPoint, chartField)
  const stateText = (w: (typeof d.waterDue)[number]) => (w.issues.length ? 'Out of limit' : w.state === 'never' ? 'No test yet' : w.state === 'off' ? 'No reminder' : w.state === 'late' ? `Overdue ${-(w.left as number)} days` : w.state === 'due' ? 'Due today' : `Next ${dayShort(w.dueOn)}`)
  const tone = (w: (typeof d.waterDue)[number]) => (w.issues.length || w.state === 'late' ? DARK : w.state === 'due' || w.state === 'soon' || w.state === 'never' ? 'var(--d-soon)' : 'var(--d-good)')
  return (
    <Page title="Water tests" sub="Each sampling point: the last reading against its limits, and when the next test is due." actions={<Btn kind="primary" onClick={() => setLog({ point: late[0]?.point ?? 'ro', test: null })}>Log a test</Btn>}>
      {out.map((w) => (
        <Attn key={w.point} kind="Out of limit" what={`${POINT_WORD[w.point]}: ${w.issues.map((i) => issueText(i.text)).join('; ')}.`} detail={w.last?.action ? `Action taken: ${typed(w.last.action)}.` : 'Fix the cause, then test again.'} action="Test again" onAction={() => setLog({ point: w.point, test: null })} />
      ))}
      {late.length > 0 && <Attn kind="Test due" what={late.map((w) => `${POINT_WORD[w.point]} (${stateText(w).toLowerCase()})`).join(', ') + '.'} action="Log a test" onAction={() => setLog({ point: late[0].point, test: null })} />}
      <div className="d-grid kpi">
        <Kpi label="Points inside limits" value={`${d.waterDue.filter((w) => w.last && !w.issues.length).length} of ${WATER_POINTS.length}`} color={FARM.color} sentence="On their last test." />
        <Kpi label="Due or overdue" value={String(late.length)} color={late.length ? DARK : FARM.color} up={late.length ? false : null} sentence={late.length ? 'Tap Log a test.' : 'All up to date.'} />
        <Kpi label="Pass rate" value={rate === null ? '-' : `${Math.round(rate)}%`} color={FARM.color} sentence="Last 20 tests with nothing out of limit." />
        <Kpi label="Tests logged" value={String(d.water.length)} color={FARM.color} sentence={list[0] ? `Last ${dayShort(list[0].tested_on)}.` : 'None yet.'} />
      </div>
      <Tabs value={tab} onPick={setTab} options={[{ id: 'points', label: 'By point' }, { id: 'tests', label: `All tests (${d.water.length})` }, { id: 'limits', label: 'Limits' }]} />
      {tab === 'points' && (
        <>
          <RecordTable
            rows={d.waterDue}
            rowKey={(w) => w.point}
            noun="points"
            onRow={(w) => setLog({ point: w.point, test: null })}
            title={(w) => POINT_WORD[w.point]}
            cols={[
              { key: 'p', card: false, label: 'Point', cell: (w) => <b style={{ fontWeight: 600 }}>{POINT_WORD[w.point]}</b>, val: (w) => w.point },
              { key: 'l', label: 'Last test', cell: (w) => (w.last ? dayShort(w.last.tested_on) : 'Never'), val: (w) => w.last?.tested_on ?? '' },
              ...WATER_FIELDS.map((fl) => ({
                key: fl.id,
                card: fl.id === 'tds' || fl.id === 'ph',
                label: FIELD_WORD[fl.id],
                right: true,
                cell: (w: (typeof d.waterDue)[number]) => <span style={{ color: w.issues.some((i) => i.field === fl.id) ? DARK : undefined, fontWeight: w.issues.some((i) => i.field === fl.id) ? 650 : undefined }}>{fmtV(w.last?.[COL[fl.id]], fl.id === 'ph' || fl.id === 'cl' ? 1 : 0)}</span>,
                val: (w: (typeof d.waterDue)[number]) => Number(w.last?.[COL[fl.id]] ?? -1),
              })),
              { key: 's', label: 'State', cell: (w) => <b style={{ color: tone(w), fontWeight: 600 }}>{stateText(w)}</b>, val: (w) => w.left ?? -999 },
            ]}
          />
          <Card title="Readings over time" right={<ChartTools asTable={table} onTable={setTable} csv={{ name: `water-${chartPoint}-${chartField}`, rows: [['Day', fieldWord(chartPoint, chartField)], ...series.map((x) => [x.day, x.v])] }} />}>
            <FilterChips label="Point" value={chartPoint} onPick={setChartPoint} options={WATER_POINTS.map((p) => ({ id: p.id, label: POINT_WORD[p.id] }))} />
            <FilterChips label="Reading" value={chartField} onPick={setChartField} options={WATER_FIELDS.map((x) => ({ id: x.id, label: fieldWord(chartPoint, x.id) }))} />
            {series.length < 2 ? (
              <p className="small muted">{series.length ? 'One test so far. The line starts at the second.' : 'No readings here yet.'}</p>
            ) : table ? (
              <MiniTable head={['Day', fieldWord(chartPoint, chartField)]} rows={series.map((x) => [dayShort(x.day), x.v])} />
            ) : (
              <LineChart labels={series.map((x) => dayShort(x.day))} series={[{ key: 'v', name: fieldWord(chartPoint, chartField), color: FARM.color, values: series.map((x) => x.v) }]} refLine={lim.max !== undefined ? { value: lim.max, text: `Limit ${lim.max}` } : lim.min !== undefined ? { value: lim.min, text: `Floor ${lim.min}` } : undefined} zero={chartField !== 'ph'} label={`${fieldWord(chartPoint, chartField)} at ${POINT_WORD[chartPoint]}`} />
            )}
            <p className="small muted">Limit for this point: {limWord(lim)}. pH 7 is neutral; TDS is dissolved solids (a pen meter reads it); hardness is calcium and magnesium.</p>
          </Card>
        </>
      )}
      {tab === 'tests' && (
        <RecordTable
          rows={list}
          rowKey={(t) => t.id}
          noun="tests"
          csv="water-tests"
          onRow={(t) => setLog({ point: t.point, test: t })}
          title={(t) => `${POINT_WORD[t.point]}, ${dayShort(t.tested_on)}`}
          empty={<Empty text="No tests yet." action="Log a test" onAction={() => setLog({ point: 'ro', test: null })} />}
          cols={[
            { key: 'd', card: false, label: 'Day', cell: (t) => <b style={{ fontWeight: 600 }}>{dayShort(t.tested_on)}</b>, val: (t) => t.tested_on },
            { key: 'p', card: false, label: 'Point', cell: (t) => POINT_WORD[t.point], val: (t) => t.point },
            { key: 'ph', label: 'pH', cell: (t) => fmtV(t.ph), val: (t) => t.ph ?? -1, right: true },
            { key: 'tds', label: 'TDS', cell: (t) => fmtV(t.tds_ppm, 0), val: (t) => t.tds_ppm ?? -1, right: true },
            { key: 'h', card: false, label: 'Hardness', cell: (t) => fmtV(t.hardness_ppm, 0), val: (t) => t.hardness_ppm ?? -1, right: true },
            { key: 'cl', card: false, label: 'Chlorine', cell: (t) => fmtV(t.cl_ppm), val: (t) => t.cl_ppm ?? -1, right: true },
            { key: 'r', label: 'Result', cell: (t) => (evalWater(t, d.settings).length ? <b style={{ color: DARK, fontWeight: 600 }}>{t.action ? typed(t.action) : 'Out of limit'}</b> : 'Inside limits'), val: (t) => evalWater(t, d.settings).length },
          ]}
        />
      )}
      {tab === 'limits' && <LimitsTab d={d} />}
      {log && <WaterForm d={d} point={log.point} test={log.test} onClose={() => setLog(null)} />}
    </Page>
  )
}

function WaterForm({ d, point, test, onClose }: { d: FacilityData; point: WaterPoint; test: WaterTest | null; onClose: () => void }) {
  const store = useStore()
  const str = (x: number | null | undefined) => (x === null || x === undefined ? '' : String(x))
  const build = (v: Values): WaterInput => ({ day: sv(v, 'day'), time: sv(v, 'time') || null, point: sv(v, 'point') as WaterPoint, ph: nv(v, 'ph'), tds: nv(v, 'tds'), hardness: nv(v, 'hard'), cl: nv(v, 'cl'), temp: nv(v, 'temp'), action: sv(v, 'action'), notes: sv(v, 'notes'), who: sv(v, 'who').trim().toUpperCase() || null })
  const live = (v: Values) => {
    const i = build(v)
    const issues = evalWater({ id: 'x', tested_on: i.day, tested_time: null, point: i.point, ph: i.ph, tds_ppm: i.tds, hardness_ppm: i.hardness, cl_ppm: i.cl, temp_c: i.temp, action: null, notes: null, who: null }, d.settings)
    if (i.ph === null && i.tds === null && i.hardness === null && i.cl === null) return ''
    return issues.length ? `Out of limit: ${issues.map((x) => issueText(x.text)).join('; ')}. Say what you did below.` : 'All readings are inside the limits for this point.'
  }
  const p = (v: Values) => sv(v, 'point') as WaterPoint
  return (
    <SheetForm
      title={test ? 'Change this test' : 'Log a water test'}
      section={FARM}
      today={d.today}
      onClose={onClose}
      initial={{ point: test?.point ?? point, day: test?.tested_on ?? d.today, time: test?.tested_time ?? '', ph: str(test?.ph), tds: str(test?.tds_ppm), hard: str(test?.hardness_ppm), cl: str(test?.cl_ppm), temp: str(test?.temp_c), action: test?.action ?? '', notes: test?.notes ?? '', who: test?.who ?? getInitials() }}
      fields={[
        { kind: 'pick', key: 'point', label: 'Where the sample came from', options: WATER_POINTS.map((x) => ({ id: x.id, label: POINT_WORD[x.id], sub: x.where })) },
        { kind: 'day', key: 'day', label: 'Day' },
        { kind: 'number', key: 'ph', label: 'pH', optional: true, step: 0.1, hint: `Limit ${limWord(limitFor(d.settings, point, 'ph'))}.` },
        { kind: 'number', key: 'tds', label: 'TDS', unit: 'ppm', optional: true },
        { kind: 'number', key: 'hard', label: 'Hardness', unit: 'ppm', optional: true },
        { kind: 'number', key: 'cl', label: 'Chlorine or bleach dose', unit: 'ppm', optional: true, hint: 'In the humidifier tank this is the bleach dose (150 to 250 ppm, F15-0087).' },
        { kind: 'info', key: 'live', label: 'Check', text: (v) => live(v) },
        { kind: 'text', key: 'action', label: 'Action taken', optional: true, placeholder: 'e.g. changed the cartridge, re-dosed bleach', when: (v) => evalWater({ id: 'x', tested_on: '', tested_time: null, point: p(v), ph: nv(v, 'ph'), tds_ppm: nv(v, 'tds'), hardness_ppm: nv(v, 'hard'), cl_ppm: nv(v, 'cl'), temp_c: null, action: null, notes: null, who: null }, d.settings).length > 0 },
        { kind: 'number', key: 'temp', label: 'Water temperature', unit: '°C', optional: true },
        { kind: 'time', key: 'time', label: 'Time', optional: true },
        { kind: 'note', key: 'notes', label: 'Notes', optional: true },
        { kind: 'text', key: 'who', label: 'Tested by', optional: true, upper: true, placeholder: 'Initials' },
      ]}
      check={(v) => {
        const i = build(v)
        if (i.ph === null && i.tds === null && i.hardness === null && i.cl === null) return 'Type at least one reading.'
        return checkWater(i, d.today)
      }}
      label={(v) => (test ? 'WATER TEST CHANGED' : `WATER TEST LOGGED // ${sv(v, 'point').toUpperCase()}`)}
      save={(v) => (sv(v, 'who').trim() && saveInitials(sv(v, 'who').trim().toUpperCase()), saveWater(store, test?.id ?? null, build(v), d.today))}
      done={(v) => `Test logged for ${POINT_WORD[p(v)].toLowerCase()}.`}
      extra={test ? { label: 'Delete', run: () => deleteWater(store, test.id), done: 'Test deleted.', undoLabel: 'WATER TEST DELETED' } : undefined}
    />
  )
}

function LimitsTab({ d }: { d: FacilityData }) {
  const [edit, setEdit] = useState<WaterPoint | null>(null)
  return (
    <>
      <RecordTable
        rows={WATER_POINTS}
        rowKey={(p) => p.id}
        noun="points"
        onRow={(p) => setEdit(p.id)}
        title={(p) => POINT_WORD[p.id]}
        cols={[
          { key: 'p', card: false, label: 'Point', cell: (p) => <b style={{ fontWeight: 600 }}>{POINT_WORD[p.id]}</b>, val: (p) => p.id },
          ...WATER_FIELDS.map((fl) => ({ key: fl.id, card: fl.id !== 'hardness', label: FIELD_WORD[fl.id], cell: (p: (typeof WATER_POINTS)[number]) => limWord(limitFor(d.settings, p.id, fl.id)), val: (p: (typeof WATER_POINTS)[number]) => limitFor(d.settings, p.id, fl.id).max ?? 0 })),
          { key: 'e', label: 'Test every', cell: (p) => (d.settings.waterEvery[p.id] ? `${d.settings.waterEvery[p.id]} days` : 'No reminder'), val: (p) => d.settings.waterEvery[p.id] },
        ]}
      />
      <p className="small muted">Working numbers, not from your sources, except the humidifier tank bleach dose (150 to 250 ppm, F15-0087). Set them from your first real tests. Tap a point to change it.</p>
      {edit && <LimitForm d={d} point={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function LimitForm({ d, point, onClose }: { d: FacilityData; point: WaterPoint; onClose: () => void }) {
  const store = useStore()
  const initial: Values = { every: String(d.settings.waterEvery[point]) }
  for (const fl of WATER_FIELDS) {
    const l = limitFor(d.settings, point, fl.id)
    initial[`${fl.id}Min`] = l.min !== undefined ? String(l.min) : ''
    initial[`${fl.id}Max`] = l.max !== undefined ? String(l.max) : ''
  }
  const fields: FieldSpec[] = [
    ...WATER_FIELDS.flatMap((fl): FieldSpec[] => {
      const def = DEFAULT_LIMITS[point][fl.id]
      const unit = fl.id === 'ph' ? undefined : 'ppm'
      return [
        { kind: 'number', key: `${fl.id}Min`, label: `${fieldWord(point, fl.id)}, lowest`, unit, optional: true },
        { kind: 'number', key: `${fl.id}Max`, label: `${fieldWord(point, fl.id)}, highest`, unit, optional: true, hint: def ? `Working number: ${limWord(def)}.` : 'No working number.' },
      ]
    }),
    { kind: 'number', key: 'every', label: 'Test every', unit: 'days', decimal: false, hint: '0 = no reminder.' },
  ]
  return (
    <SheetForm
      title={`Limits · ${POINT_WORD[point]}`}
      section={FARM}
      today={d.today}
      onClose={onClose}
      initial={initial}
      fields={fields}
      check={(v) => {
        for (const fl of WATER_FIELDS) {
          const a = nv(v, `${fl.id}Min`)
          const b = nv(v, `${fl.id}Max`)
          if (a !== null && b !== null && a > b) return `${fieldWord(point, fl.id)}: the lowest is above the highest.`
        }
        const e = nv(v, 'every')
        return e === null || !Number.isInteger(e) || e < 0 || e > 365 ? 'Test every: a whole number of days, 0 to 365.' : null
      }}
      label={() => `WATER LIMITS SAVED // ${point.toUpperCase()}`}
      save={async (v) => {
        const lims: Partial<Record<WaterField, Limit>> = {}
        for (const fl of WATER_FIELDS) {
          const l: Limit = {}
          const a = nv(v, `${fl.id}Min`)
          const b = nv(v, `${fl.id}Max`)
          if (a !== null) l.min = a
          if (b !== null) l.max = b
          lims[fl.id] = l
        }
        await saveFacility(store, d.settings, { limits: { ...d.settings.limits, [point]: lims }, waterEvery: { ...d.settings.waterEvery, [point]: nv(v, 'every') ?? 0 } })
      }}
      done={() => 'Limits saved.'}
    />
  )
}

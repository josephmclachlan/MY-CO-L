import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore, useTable } from '../../store/StoreContext'
import { useRates } from '../../store/useRates'
import { usePower } from '../../power/PowerContext'
import { CONFIRMED_HOLD_MIN, DEFAULT_PURPOSE, GAP_WARN_MIN, isJudged, KIND_LONG, PURPOSE_LABEL, TARGETS, type CookKind, type Purpose } from '../../data/cook'
import { HEATER_OPTIONS, ICE_PEAKS, type HeaterOption } from '../../data/power'
import { analyseRun, crParts, crToMs, energyFor, failAdvice, fToC, hm, MIN, parseLoggerCsv, plannedPeaks, readingsFromCsv, type CookReading, type CookRun, type CsvParse, type Status } from '../../lib/cook'
import { addReadings, linkLoad, newRun, removeReadings, removeRun, saveRun } from '../../lib/cookActions'
import { closeAt, cookSummary, curveGrid, lossByVerdict, readingRows, zonesFor, type RunInfo } from '../../lib/cookView'
import { outcomeFor } from '../../lib/cookOutcome'
import type { HazardLog, LotLoss } from '../../lib/hazard'
import type { BlockLot, GrainRun } from '../../lib/xeno'
import type { Move } from '../../lib/cargo'
import { rates } from '../../lib/rates'
import { uuid } from '../../lib/store'
import type { Farm } from '../data'
import { useIntent } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { Attn, Btn, Card, Check, Empty, Kpi, Overlay, Segmented, Tabs, TextField, crc, dayShort, usePhone } from '../ui/kit'
import { ChartTools, LineChart, MiniTable } from '../ui/charts'
import { NumField, SheetForm, TimeField, nv, sv, validTime, type Values } from '../ui/form'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { TwoTap } from '../ui/twotap'
import { useSave } from '../forms/frame'
import { plain } from '../plain'

// Steam cooks (Terminal PROPULSION): every steam box, 75X and MegaChef cook, its curve, the checks against the
// 4 h hold, the power it used and what became of the load. Maths in src/lib/cook.ts and cookView.ts.

const GROW = sectionById('grow')
const KINDS: CookKind[] = ['steam_box', 'pressure_75x', 'megachef', 'other']
const KIND_WORD: Record<CookKind, string> = { steam_box: 'Steam box', pressure_75x: '75X sterilizer', megachef: 'MegaChefs', other: 'Other' }
const KIND_SHORT: Record<CookKind, string> = { steam_box: 'Steam box', pressure_75x: '75X', megachef: 'MegaChef', other: 'Other' }
const PROBE_COLOR: Record<string, string> = { CORE: GROW.color, AIR: '#7A847F', TOP: '#2E6DB4', MID: '#7B4FB8', BOTTOM: '#B4530A' }
const MORE_COLORS = ['#0E7C86', '#A23B72', '#5C6B00', '#3D4A9C']
const probeColor = (z: string, i: number) => PROBE_COLOR[z] ?? MORE_COLORS[i % MORE_COLORS.length]
const UNIT_KEY = 'mycol.cook.unit' // shared with the Terminal

const TONE: Record<Status | 'pending', [string, string]> = {
  pass: ['var(--d-good-tint)', 'var(--d-good)'],
  fail: ['var(--d-alarm-tint)', 'var(--d-alarm)'],
  warn: ['var(--d-soon-tint)', 'var(--d-soon)'],
  short: ['var(--d-soon-tint)', 'var(--d-soon)'],
  info: ['var(--d-sunken)', 'var(--d-ink-2)'],
  none: ['var(--d-sunken)', 'var(--d-ink-2)'],
  pending: ['var(--d-soon-tint)', 'var(--d-soon)'],
}
const STATUS_WORD: Record<Status, string> = { pass: 'Pass', fail: 'Fail', warn: 'Check', short: 'Short', info: 'Info', none: '-' }
function Chip({ tone, children }: { tone: Status | 'pending'; children: React.ReactNode }) {
  return <span className="d-chip" style={{ background: TONE[tone][0], color: TONE[tone][1] }}>{children}</span>
}

function useNow(ms = 30000) {
  const [n, setN] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setN(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return n
}

function useCooks() {
  const raw = useTable<CookRun>('cook_runs')
  const readings = useTable<CookReading>('cook_readings')
  const lots = useTable<BlockLot>('block_lots')
  const grain = useTable<GrainRun>('grain_runs')
  const losses = useTable<LotLoss>('lot_losses')
  const logs = useTable<HazardLog>('hazard_logs')
  const now = useNow()
  const rt = useRates() // a tariff change re-prices every run
  const runs = useMemo(() => [...raw].sort((a, b) => (b.started_at ?? b.created_at ?? '').localeCompare(a.started_at ?? a.created_at ?? '')), [raw])
  const info = useMemo(() => {
    const m = new Map<string, RunInfo>()
    for (const r of runs) {
      const an = analyseRun(r, readings, now)
      m.set(r.id, { an, en: energyFor(r, an) })
    }
    return m
  }, [runs, readings, now, rt])
  const of = (id: string) => outcomeFor(id, lots, grain, losses, logs)
  return { runs, readings, info, now, lots, grain, of }
}
type Cooks = ReturnType<typeof useCooks>

function useUnit(): ['F' | 'C', (u: 'F' | 'C') => void] {
  const [u, setU] = useState<'F' | 'C'>(() => {
    try {
      return localStorage.getItem(UNIT_KEY) === 'C' ? 'C' : 'F'
    } catch {
      return 'F'
    }
  })
  const set = (x: 'F' | 'C') => {
    setU(x)
    try {
      localStorage.setItem(UNIT_KEY, x)
    } catch {
      // blocked storage: the unit resets next time
    }
  }
  return [u, set]
}
const deg = (f: number | null | undefined, u: 'F' | 'C') => (f === null || f === undefined ? '-' : u === 'C' ? `${fToC(f).toFixed(1)} °C` : `${f.toFixed(1)} °F`)
const when = (iso: string | null) => {
  if (!iso) return '-'
  const p = crParts(Date.parse(iso))
  return `${dayShort(p.date)}, ${p.time}`
}
/** Text someone typed: kept as typed, unless it came from the Terminal in capitals. */
const typed = (t: string | null | undefined) => (!t ? '' : /[a-z]/.test(t) ? t : plain(t).replace(/\b([a-z])$/, (m) => m.toUpperCase()))
const kindName = (r: CookRun) => `${KIND_WORD[r.kind]}${r.unit_label ? ` · ${typed(r.unit_label)}` : ''}`
const agoWord = (min: number) => (min < 90 ? `${min} min` : min < 48 * 60 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} days`)
const n0 = (n: number) => n.toLocaleString('en-US')

/** The headline of a run: hold above 200 F for steam, time at pressure for the 75X, cook time for MegaChefs. */
function holdOf(r: CookRun, i: RunInfo | undefined): string {
  if (!i) return '-'
  if (r.kind === 'pressure_75x') return i.an.psi ? `${hm(i.an.psi.atPsi)} at pressure` : r.cook_minutes !== null ? `${hm(r.cook_minutes)} at pressure` : '-'
  if (r.kind === 'megachef') return r.cook_minutes !== null ? `${r.cook_minutes} min cook` : '-'
  return i.an.slow ? `${hm(i.an.slow.above[200])} above 200 °F` : '-'
}
function resultOf(r: CookRun, i: RunInfo | undefined): { tone: Status | 'pending'; word: string } {
  const v = i?.an.verdict ?? 'pending'
  if (v === 'pass') return { tone: 'pass', word: 'Passed' }
  if (v === 'fail') return { tone: 'fail', word: 'Failed' }
  return { tone: 'pending', word: r.ended_at ? 'No verdict' : 'Running' }
}

// ---------- the page ----------

export function Cooks({ f }: { f: Farm }) {
  const intent = useIntent()
  const d = useCooks()
  const [tab, setTab] = useState<'cooks' | 'targets'>(intent === 'tab:targets' ? 'targets' : 'cooks')
  const [start, setStart] = useState(intent === 'add')
  const [openId, setOpenId] = useState<string | null>(intent?.startsWith('open:') ? intent.slice(5) : null)
  const [readFor, setReadFor] = useState<string | null>(null)
  const sum = cookSummary(d.runs, d.info, d.now)
  const lv = lossByVerdict(d.runs, d.info, d.of)
  const open = openId ? d.runs.find((r) => r.id === openId) ?? null : null
  const recentFails = d.runs.filter((r) => d.info.get(r.id)?.an.verdict === 'fail' && r.ended_at && Date.parse(r.ended_at) > d.now - 7 * 24 * 3600000)

  return (
    <Page title="Steam cooks" sub="Every steam box, 75X and MegaChef cook: the curve, the checks against the 4-hour hold, the power it used and what became of the load." actions={<Btn kind="primary" onClick={() => setStart(true)}>Start a cook</Btn>}>
      {sum.open.map((r) => {
        const i = d.info.get(r.id)
        const mine = d.readings.filter((x) => x.cook_run_id === r.id)
        const last = mine.reduce((n, x) => Math.max(n, Date.parse(x.taken_at)), 0)
        const ago = last ? Math.round((d.now - last) / MIN) : null
        const late = ago !== null && ago > GAP_WARN_MIN
        return (
          <Attn
            key={r.id}
            alarm={late}
            kind={late ? 'Reading due' : 'Cooking now'}
            what={`${kindName(r)}, started ${when(r.started_at)}. ${plain(i?.an.verdictText ?? '')}.`}
            detail={ago === null ? 'No readings yet. Put the needle in the coldest bag: bottom shelf, centre.' : `Last reading ${agoWord(ago)} ago.${late ? ` Readings more than ${GAP_WARN_MIN} min apart leave a gap in the curve.` : ''}`}
            action="Add a reading"
            onAction={() => setReadFor(r.id)}
          />
        )
      })}
      {recentFails.map((r) => (
        <Attn key={r.id} alarm kind="Cook failed" what={`${kindName(r)}, ${when(r.started_at)}: ${plain(d.info.get(r.id)?.an.verdictText ?? '')}.`} detail={plain(failAdvice(r, d.info.get(r.id)!.an)?.replace(/^WHAT NOW:\s*/, '') ?? '')} action="Open" onAction={() => setOpenId(r.id)} />
      ))}
      <Tabs value={tab} onPick={setTab} options={[{ id: 'cooks', label: 'Cooks' }, { id: 'targets', label: 'Targets and sources' }]} />
      {tab === 'cooks' ? (
        <>
          <div className="d-grid kpi">
            <Kpi label="Cooks this month" value={sum.monthRuns} color={GROW.color} sentence={`${sum.monthKwh.toFixed(0)} kWh, about ${crc(sum.monthKwh * rates().ice.energyCrcPerKwh)} before taxes.`} />
            <Kpi label="Passed" value={sum.passRate === null ? '-' : `${Math.round(sum.passRate * 100)}%`} color={GROW.color} sentence={sum.closed ? `${sum.passed} of ${sum.closed} closed cooks.` : 'No closed cooks yet.'} up={sum.passRate === null ? null : sum.passRate >= 0.95} />
            <Kpi label="Lost after a pass" value={lv.pass.share === null ? '-' : `${(lv.pass.share * 100).toFixed(1)}%`} color={GROW.color} sentence={lv.pass.loaded ? `${n0(lv.pass.lost)} of ${n0(lv.pass.loaded)} blocks or bags. ${lv.fail.loaded ? `After a fail: ${((lv.fail.share ?? 0) * 100).toFixed(1)}% of ${n0(lv.fail.loaded)}.` : 'No failed cook with linked lots.'}` : 'Link the lots to their cook to see this.'} />
          </div>
          <Card title="Every cook">
            <RecordTable
              rows={d.runs}
              rowKey={(r) => r.id}
              title={(r) => kindName(r)}
              onRow={(r) => setOpenId(r.id)}
              noun="cooks"
              csv="steam-cooks"
              sortBy="start"
              find={(r) => `${KIND_WORD[r.kind]} ${r.unit_label ?? ''} ${r.load_desc ?? ''} ${r.notes ?? ''}`}
              empty={<Empty text="No cooks logged yet. Start one when the boiler fires, then add core readings as it heats." action="Start a cook" onAction={() => setStart(true)} />}
              cols={[
                { key: 'start', label: 'Started', cell: (r) => when(r.started_at), val: (r) => r.started_at },
                { key: 'what', label: 'Equipment', cell: (r) => kindName(r), val: (r) => r.kind, card: false },
                { key: 'load', label: 'Load', cell: (r) => (r.bag_count ? `${r.bag_count} bags` : typed(r.load_desc) || '-'), val: (r) => r.bag_count },
                { key: 'result', label: 'Result', cell: (r) => { const x = resultOf(r, d.info.get(r.id)); return <Chip tone={x.tone}>{x.word}</Chip> }, val: (r) => d.info.get(r.id)?.an.verdict ?? 'pending' },
                { key: 'hold', label: 'Hold', cell: (r) => holdOf(r, d.info.get(r.id)), val: (r) => d.info.get(r.id)?.an.slow?.above[200] ?? null },
                { key: 'kwh', label: 'Power', cell: (r) => { const e = d.info.get(r.id)?.en; return e?.kwh === null || e?.kwh === undefined ? '-' : `${e.kwh.toFixed(1)} kWh · ${crc(e.cost)}` }, val: (r) => d.info.get(r.id)?.en.kwh ?? null, right: true, card: false },
              ]}
            />
          </Card>
          <PeakNote />
        </>
      ) : (
        <TargetsTab />
      )}
      {start && <StartCook f={f} onClose={() => setStart(false)} onStarted={(id) => setReadFor(id)} />}
      {open && <RunSheet run={open} d={d} f={f} onClose={() => setOpenId(null)} onRead={() => setReadFor(open.id)} />}
      {readFor && d.runs.some((r) => r.id === readFor) && <ReadingSheet run={d.runs.find((r) => r.id === readFor)!} d={d} onClose={() => setReadFor(null)} />}
    </Page>
  )
}

function PeakNote() {
  const { state } = usePower()
  const h = state.heater
  return (
    <p className="small muted">
      Heavy loads belong outside the ICE peak hours, {ICE_PEAKS.map((w) => `${w.from} to ${w.to}`).join(' and ')}. A steam cook runs about {hm(plannedPeaks('steam_box', h, 0).minutes)} on {plain(HEATER_OPTIONS[h].short)} (heat-up plus the 4-hour hold), the 75X about {hm(plannedPeaks('pressure_75x', h, 0).minutes)}, the MegaChefs about {hm(plannedPeaks('megachef', h, 0).minutes)}.
    </p>
  )
}

function TargetsTab() {
  return (
    <Card title="What a cook is judged by">
      <p className="small muted">From Joseph's own files. Where they disagree, Cap n Stem is final and the others show as context. The farm hold is the 4 hours Joseph confirmed. Lines marked guess wait for his review.</p>
      <div className="d-judges">
        {TARGETS.map((t) => (
          <div key={t.id} className="d-judge">
            <div className="body">
              <b>{plain(t.what)}</b>
              <span>{plain(t.want)}</span>
              <span className="small muted">{plain(t.source)}</span>
            </div>
            {t.guess && <span className="d-tag">Guess</span>}
          </div>
        ))}
      </div>
    </Card>
  )
}

// ---------- start a cook ----------

function StartCook({ f, onClose, onStarted }: { f: Farm; onClose: () => void; onStarted: (id: string) => void }) {
  const { state } = usePower()
  const heater: HeaterOption = state.heater
  const nowP = crParts(Date.now())
  const atOf = (v: Values) => crToMs(sv(v, 'day') || f.today, sv(v, 'time') || nowP.time)
  const store = useStore()
  const made = useRef<string | null>(null)
  return (
    <SheetForm
      title="Start a cook"
      section={GROW}
      today={f.today}
      initial={{ kind: 'steam_box', day: nowP.date, time: nowP.time, unit: '', bags: '', load: '' }}
      fields={[
        { kind: 'seg', key: 'kind', label: 'Equipment', options: KINDS.map((k) => ({ id: k, label: KIND_SHORT[k] })) },
        { kind: 'day', key: 'day', label: 'Started on' },
        { kind: 'time', key: 'time', label: 'Started at' },
        {
          kind: 'info',
          key: 'peak',
          label: 'ICE peak hours',
          text: (v) => {
            const k = sv(v, 'kind') as CookKind
            const at = atOf(v)
            if (k === 'other' || !Number.isFinite(at)) return null
            const p = plannedPeaks(k, heater, at)
            const end = crParts(at + p.minutes * MIN).time
            return p.hits.length ? (
              <span style={{ color: 'var(--d-soon)' }}>Runs to about {end}. {p.hits.map((h) => `${Math.round(h.minutes)} min inside the ${h.label} peak (${h.kwh.toFixed(1)} kWh)`).join(', ')}. Move the start or stage the heater.</span>
            ) : (
              <span>Runs to about {end}, clear of the ICE peak hours.</span>
            )
          },
        },
        { kind: 'text', key: 'unit', label: 'Round or vessel', optional: true, placeholder: 'Round A, cart 1' },
        { kind: 'number', key: 'bags', label: 'Bags', optional: true, decimal: false, step: 1 },
        { kind: 'text', key: 'load', label: 'What is in it', optional: true, placeholder: '52 oyster, 46 lion’s mane' },
        { kind: 'info', key: 'heater', label: 'Steam heater', when: (v) => v.kind === 'steam_box', text: () => `${plain(HEATER_OPTIONS[heater].label)}, from the power settings. Saved on the cook when it starts.` },
      ]}
      check={(v) => (!validTime(sv(v, 'time')) ? 'Type the start time as HH:MM.' : atOf(v) > Date.now() + 12 * 3600000 ? 'That start is more than 12 hours away.' : null)}
      label={(v) => `${KIND_WORD[sv(v, 'kind') as CookKind].toUpperCase()} RUN STARTED`}
      saveWord={() => 'Start'}
      save={async (v) => {
        const k = sv(v, 'kind') as CookKind
        const bags = nv(v, 'bags')
        const r = newRun(k, { heater, startedAt: atOf(v), unit_label: sv(v, 'unit').trim() || null, load_desc: sv(v, 'load').trim() || null, bag_count: bags === null ? null : Math.round(bags) })
        await store.put('cook_runs', r)
        made.current = r.id
      }}
      done={(v) => `${KIND_WORD[sv(v, 'kind') as CookKind]} cook started. Add the first reading now.`}
      onClose={() => {
        onClose()
        if (made.current) onStarted(made.current)
      }}
    />
  )
}
// ---------- one run ----------

function RunSheet({ run, d, f, onClose, onRead }: { run: CookRun; d: Cooks; f: Farm; onClose: () => void; onRead: () => void }) {
  const s = useSave()
  const phone = usePhone()
  const [unit, setUnit] = useUnit()
  const [edit, setEdit] = useState(false)
  const [link, setLink] = useState(false)
  const [csv, setCsv] = useState(false)
  const [table, setTable] = useState(false)
  const i = d.info.get(run.id)!
  const { an, en } = i
  const mine = useMemo(() => d.readings.filter((r) => r.cook_run_id === run.id).sort((a, b) => b.taken_at.localeCompare(a.taken_at)), [d.readings, run.id])
  const grid = useMemo(() => {
    const g = curveGrid(mine)
    return { ...g, zones: [...g.zones].sort((a, b) => Number(isJudged(b.zone)) - Number(isJudged(a.zone))) }
  }, [mine])
  // One row a time of day, with every probe read then.
  const byTime = useMemo(() => {
    const m = new Map<string, CookReading[]>()
    for (const r of mine) m.set(r.taken_at, [...(m.get(r.taken_at) ?? []), r])
    return [...m.entries()].map(([at, rs]) => ({ at, rs: rs.sort((a, b) => Number(isJudged(b.zone)) - Number(isJudged(a.zone))) }))
  }, [mine])
  const out = d.of(run.id)
  const res = resultOf(run, i)
  const advice = failAdvice(run, an)?.replace(/^WHAT NOW:\s*/, '') ?? null
  const conv = (v: number | null) => (v === null ? null : unit === 'C' ? Math.round(fToC(v) * 10) / 10 : v)
  const span = grid.at.length ? grid.at[grid.at.length - 1] - grid.at[0] : 0
  const labels = grid.at.map((t) => (span > 20 * 3600000 ? `${dayShort(crParts(t).date)} ${crParts(t).time}` : crParts(t).time))
  const save = (label: string, patch: Partial<CookRun>, said: string) => s.run(label, () => saveRun(s.store, run, patch), () => said)
  const ice = rates().ice
  const purpose: Purpose = run.purpose ?? DEFAULT_PURPOSE[run.kind]
  const curveTools = (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      <Segmented label="Unit" value={unit} onPick={setUnit} options={[{ id: 'F', label: '°F' }, { id: 'C', label: '°C' }]} />
      <ChartTools asTable={table} onTable={setTable} csv={{ name: 'cook-readings', rows: [['Time (Costa Rica)', 'Probe', 'Deg F', 'Deg C', 'psi'], ...[...mine].reverse().map((r) => [`${crParts(Date.parse(r.taken_at)).date} ${crParts(Date.parse(r.taken_at)).time}`, r.zone, r.temp_f ?? '', r.temp_f === null ? '' : Math.round(fToC(r.temp_f) * 10) / 10, r.psi ?? ''])] }} />
    </div>
  )

  return (
    <Overlay
      title={kindName(run)}
      onClose={onClose}
      full
      foot={
        <>
          <TwoTap kind="outline" sm={false} onYes={async () => ((await s.run('COOK RUN DELETED', () => removeRun(s.store, run.id).then(() => true), () => 'Cook deleted, with its readings. Its lots are unlinked.')) ? onClose() : undefined)}>
            Delete
          </TwoTap>
          {run.ended_at ? (
            <Btn kind="outline" onClick={() => void save('RUN REOPENED', { ended_at: null }, 'Cook reopened.')}>Reopen</Btn>
          ) : (
            <Btn kind="outline" onClick={() => void save('RUN CLOSED', { ended_at: new Date(closeAt(an)).toISOString() }, 'Cook closed.')}>Close the cook</Btn>
          )}
          <Btn kind="primary" onClick={onRead}>Add a reading</Btn>
        </>
      }
    >
      <div className="d-stack">
        <div className="d-verdict">
          <Chip tone={res.tone}>{res.word}</Chip>
          <span>{plain(an.verdictText)}</span>
        </div>
        {advice && <Attn alarm kind="What now" what={plain(advice)} />}
        <div className="d-grid kpi">
          <Kpi label={run.kind === 'steam_box' || run.kind === 'other' ? 'Hold above 200 °F' : run.kind === 'pressure_75x' ? 'At pressure' : 'Cook'} value={holdOf(run, i).replace(/ (above 200 °F|at pressure|min cook)$/, '')} color={GROW.color} sentence={run.kind === 'steam_box' ? `${hm(CONFIRMED_HOLD_MIN)} needed on the slowest core.` : undefined} />
          <Kpi label="Heat-up" value={hm(an.comeUp ?? run.come_up_minutes)} color={GROW.color} sentence={run.kind === 'steam_box' ? 'Start to 200 °F on the slowest core.' : 'Start to pressure.'} />
          <Kpi label="Power" value={en.kwh === null ? '-' : `${en.kwh.toFixed(1)} kWh`} color={GROW.color} sentence={en.kwh === null ? 'No times yet.' : `${crc(en.cost)}, ${crc(en.costTax)} with taxes.${en.basis === 'ESTIMATE' ? ' An estimate.' : en.basis === 'METERED' ? ' From the meter.' : ' From the on-time.'}`} />
          {run.bag_count ? <Kpi label="A bag" value={en.kwh === null ? '-' : crc((en.cost ?? 0) / run.bag_count)} color={GROW.color} sentence={en.kwh === null ? '' : `${(en.kwh / run.bag_count).toFixed(2)} kWh a bag.`} /> : null}
        </div>

        {(run.kind === 'steam_box' || run.kind === 'other' || grid.zones.length > 0) && (
          <Card title="Temperature curve" right={phone ? undefined : curveTools}>
            {phone && curveTools}
            {table ? (
              <MiniTable head={['Time', 'Probe', unit === 'C' ? '°C' : '°F', 'psi']} rows={mine.slice(0, 200).map((r) => [crParts(Date.parse(r.taken_at)).time, r.zone, r.temp_f === null ? '' : deg(r.temp_f, unit), r.psi ?? ''])} />
            ) : grid.zones.length ? (
              <LineChart labels={labels} series={grid.zones.map((z, k) => ({ key: z.zone, name: plain(z.zone), color: probeColor(z.zone, k), values: z.values.map(conv), dashed: z.zone === 'AIR' }))} fmt={(v) => `${Math.round(v)}°`} label="Temperature of each probe through the cook" refLine={{ value: unit === 'C' ? 93.3 : 200, text: unit === 'C' ? 'Hold line 93 °C' : 'Hold line 200 °F' }} zero={false} legend />
            ) : (
              <Empty text="No temperatures yet. The curve draws itself as readings come in." action="Add a reading" onAction={onRead} />
            )}
            {an.gaps.length > 0 && <p className="small" style={{ color: 'var(--d-soon)' }}>{an.gaps.length} {an.gaps.length === 1 ? 'gap' : 'gaps'} of more than {GAP_WARN_MIN} min between readings. The curve runs straight across them.</p>}
            {an.slow && an.zones.filter((z) => z.judged).length > 1 && <p className="small muted">Judged on the slowest core: {plain(an.slow.zone)}. Box air is never judged.</p>}
          </Card>
        )}

        <Card title="Checks">
          {an.checks.length === 0 ? (
            <p className="muted">{run.kind === 'megachef' ? 'Type the time to pressure and the cook time under Details.' : run.kind === 'pressure_75x' ? 'Add gauge readings in psi, or type the minutes at pressure under Details.' : 'Add core readings or import a logger file.'}</p>
          ) : (
            <div className="d-judges">
              {an.checks.map((c) => (
                <div key={c.id} className="d-judge">
                  <div className="body">
                    <b>{plain(c.label)}</b>
                    <span>
                      {plain(c.got)} <span className="muted">· target {plain(c.want)}</span>
                    </span>
                    <span className="small muted">{plain(c.source)}{c.guess ? ' (a guess)' : ''}</span>
                  </div>
                  <Chip tone={c.status}>{STATUS_WORD[c.status]}</Chip>
                </div>
              ))}
            </div>
          )}
          <p className="small muted">The verdict comes from the checks that decide it (the hold on the slowest core); the rest are warnings.</p>
        </Card>

        {en.peaks.length > 0 && <Attn kind="ICE peak" what={en.peaks.map((p) => `On for ${Math.round(p.minutes)} min of the ${p.label} peak, about ${p.kwh.toFixed(1)} kWh.`).join(' ')} detail="Heavy loads belong outside the peak. The heater also raises the month's demand above 8 kW, billed on top." />}

        <Card title="The load and what became of it" right={<Btn sm kind="outline" onClick={() => setLink(true)}>Link {purpose === 'grain' || purpose === 'agar' ? 'grain runs' : 'lots'}</Btn>}>
          {out.loaded === 0 ? (
            <p className="muted">Nothing linked yet. Link the {purpose === 'grain' || purpose === 'agar' ? 'grain runs' : 'block lots'} that came out of this cook; losses logged against them later show here.</p>
          ) : (
            <>
              <div className="d-facts wide">
                <div><b>{out.loaded}</b><span>blocks or bags loaded</span></div>
                <div><b style={{ color: out.lost ? 'var(--d-alarm)' : undefined }}>{out.lost}</b><span>lost since, {((out.lost / out.loaded) * 100).toFixed(1)}%</span></div>
              </div>
              <MiniTable
                head={['Load', 'Size', 'Now', 'Lost']}
                rows={[
                  ...out.lots.map((x) => [x.lot.lot_code, `${x.lot.bag_count} blocks`, plain(x.lot.status), `${x.lost}${x.causes.length ? ` · ${x.causes.map(plain).join(', ')}` : ''}`]),
                  ...out.grain.map((x) => [`${x.g.generation} ${x.g.label ?? x.g.inoculated_on}`, `${x.g.bag_count} bags`, plain(x.g.status), `${x.lost}${x.causes.length ? ` · ${x.causes.map(plain).join(', ')}` : ''}`]),
                ]}
              />
            </>
          )}
        </Card>

        <Card title={`Readings (${mine.length})`} right={<Btn sm kind="outline" onClick={() => setCsv(true)}>Import a logger file</Btn>}>
          {byTime.length === 0 ? (
            <p className="muted">None yet.</p>
          ) : (
            <div className="d-list">
              {byTime.slice(0, 30).map((g) => (
                <div key={g.at} className="d-row">
                  <span className="num" style={{ width: 56 }}>{crParts(Date.parse(g.at)).time}</span>
                  <span style={{ flex: 1, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                    {g.rs.map((r) => (
                      <span key={r.id}>
                        <span className="muted">{plain(r.zone)}</span> <b className="num">{r.temp_f !== null ? deg(r.temp_f, unit) : `${r.psi} psi`}</b>
                      </span>
                    ))}
                  </span>
                  <TwoTap onYes={() => void s.run('READINGS DELETED', () => removeReadings(s.store, run.id, g.rs.map((r) => r.id)), () => (g.rs.length === 1 ? 'Reading deleted.' : `${g.rs.length} readings deleted.`))}>Delete</TwoTap>
                </div>
              ))}
              {byTime.length > 30 && <p className="small muted" style={{ padding: '8px 14px' }}>The 30 latest times. The table view and CSV above hold them all.</p>}
            </div>
          )}
        </Card>

        <Card title="Details" right={<Btn sm kind="outline" onClick={() => setEdit(true)}>Edit</Btn>}>
          <div className="d-facts wide">
            <div><b>{KIND_LONG[run.kind] ? plain(KIND_LONG[run.kind]) : KIND_WORD[run.kind]}</b><span>for {plain(PURPOSE_LABEL[purpose])}</span></div>
            <div><b>{when(run.started_at)}</b><span>{run.ended_at ? `to ${when(run.ended_at)}` : 'still running'}</span></div>
            <div><b>{run.bag_count ?? '-'}</b><span>{run.load_desc ? typed(run.load_desc) : 'bags'}</span></div>
            {run.kind === 'steam_box' && <div><b>{plain(HEATER_OPTIONS[run.heater_option ?? '2x4500'].short)}</b><span>steam heater</span></div>}
            {run.seq_run_ref && <div><b>{run.seq_run_ref}</b><span>booked run</span></div>}
          </div>
          {run.notes && <p style={{ marginTop: 10 }}>{run.notes}</p>}
          <p className="small muted">Power at ₡{ice.energyCrcPerKwh} a kWh before {Math.round((ice.tax - 1) * 100)}% taxes (set in the price book). Type a meter reading or the heater on-time under Edit and the estimate becomes real.</p>
        </Card>
      </div>
      {edit && <EditRun run={run} f={f} onClose={() => setEdit(false)} />}
      {link && <LinkLoads run={run} d={d} purpose={purpose} onClose={() => setLink(false)} />}
      {csv && <CsvSheet run={run} zones={zonesFor(run.kind, mine)} onClose={() => setCsv(false)} />}
    </Overlay>
  )
}

// ---------- add readings ----------

function ReadingSheet({ run, d, onClose }: { run: CookRun; d: Cooks; onClose: () => void }) {
  const s = useSave()
  const [unit, setUnit] = useUnit()
  const mine = useMemo(() => d.readings.filter((r) => r.cook_run_id === run.id), [d.readings, run.id])
  // The probes that judge the cook come first: the core is the reading that matters.
  const zones = useMemo(() => [...zonesFor(run.kind, mine)].sort((a, b) => Number(isJudged(b)) - Number(isJudged(a))), [run.kind, mine])
  const [vals, setVals] = useState<Record<string, string>>({})
  const [time, setTime] = useState('')
  const [extra, setExtra] = useState('')
  const [extraV, setExtraV] = useState('')
  const [every, setEvery] = useState(0)
  const [due, setDue] = useState(0)
  const now = useNow(1000)
  const [err, setErr] = useState<string | null>(null)
  const last = mine.reduce((n, x) => Math.max(n, Date.parse(x.taken_at)), 0)
  const add = async () => {
    const typed: Record<string, string> = { ...vals }
    if (extra.trim()) typed[extra.trim()] = extraV
    const r = readingRows(run.id, typed, unit, time)
    if ('err' in r) return setErr(r.err)
    setErr(null)
    const ok = await s.run('READINGS ADDED', () => addReadings(s.store, run.id, r.rows).then(() => true), () => `${r.rows.length} ${r.rows.length === 1 ? 'reading' : 'readings'} saved at ${crParts(r.at).time}.`)
    if (!ok) return
    setVals({})
    setTime('')
    setExtra('')
    setExtraV('')
    if (every) setDue(Date.now() + every * MIN)
    else onClose()
  }
  const left = due ? Math.max(0, Math.ceil((due - now) / 1000)) : null
  return (
    <Overlay
      title={`Reading: ${kindName(run)}`}
      onClose={onClose}
      foot={
        <>
          {(err || s.err) && <p className="small" role="alert" style={{ color: 'var(--d-alarm)', width: '100%' }}>{err ?? s.err}</p>}
          <Btn kind="primary" big block disabled={s.busy} onClick={() => void add()}>Save the reading</Btn>
        </>
      }
    >
      <div className="d-stack">
        {run.kind === 'steam_box' && <p className="small muted">The core decides the cook: the needle in the coldest bag, bottom shelf, centre. Box air is for comparison only.</p>}
        <div style={{ display: 'flex', gap: 10, alignItems: 'end', flexWrap: 'wrap' }}>
          {zones.some((z) => z !== 'GAUGE') && <Segmented label="Unit" value={unit} onPick={setUnit} options={[{ id: 'F', label: '°F' }, { id: 'C', label: '°C' }]} />}
          <TimeField label="Time" value={time} onChange={setTime} hint={last ? `Empty means now. Last reading ${crParts(last).time}.` : 'Empty means now.'} />
        </div>
        <div className="d-formgrid">
          {zones.map((z) => (
            <NumField key={z} label={z === 'GAUGE' ? 'Gauge' : plain(z)} unit={z === 'GAUGE' ? 'psi' : unit === 'C' ? '°C' : '°F'} value={vals[z] ?? ''} onChange={(v) => setVals((o) => ({ ...o, [z]: v }))} />
          ))}
        </div>
        <details className="d-more">
          <summary>Another probe</summary>
          <div className="d-formgrid">
            <TextField label="Probe name" value={extra} onChange={(v) => setExtra(v.toUpperCase().slice(0, 14))} placeholder="TOP, MID, BOTTOM" />
            <NumField label="Reading" unit={unit === 'C' ? '°C' : '°F'} value={extraV} onChange={setExtraV} />
          </div>
        </details>
        <Card title="Remind me">
          <Segmented label="Remind every" value={every} onPick={(n) => (setEvery(n), setDue(n ? Date.now() + n * MIN : 0))} options={[0, 10, 15, 20, 30, 60].map((n) => ({ id: n, label: n ? String(n) : 'Off' }))} />
          <p className="small muted">Minutes between readings.</p>
          {left !== null && <p className={left === 0 ? 'd-note-soon' : 'small muted'} role={left === 0 ? 'alert' : undefined}>{left === 0 ? 'Reading due now.' : `Next reading in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}.`}</p>}
          <p className="small muted">With a reminder on, the sheet stays open after each save. It only works while this screen is open and the phone is awake; for a long cook use a logger and import its file.</p>
        </Card>
      </div>
    </Overlay>
  )
}

// ---------- details ----------

function EditRun({ run, f, onClose }: { run: CookRun; f: Farm; onClose: () => void }) {
  const moves = useTable<Move>('stock_moves')
  const booked = useMemo(() => {
    const m = new Map<string, { ref: string; note: string; at: string }>()
    for (const mv of moves) if (mv.run_ref && !m.has(mv.run_ref)) m.set(mv.run_ref, { ref: mv.run_ref, note: mv.notes ?? '', at: mv.moved_at })
    return [...m.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30)
  }, [moves])
  const sp = (iso: string | null) => (iso ? crParts(Date.parse(iso)) : null)
  const st = sp(run.started_at)
  const en = sp(run.ended_at)
  const num = (n: number | null) => (n === null ? '' : String(n))
  const store = useStore()
  const isCook = (v: Values) => v.kind === 'megachef' || v.kind === 'pressure_75x'
  const purposes: Purpose[] = ['substrate', 'grain', 'agar', 'other']
  return (
    <SheetForm
      title="Cook details"
      section={GROW}
      today={f.today}
      initial={{
        kind: run.kind,
        purpose: run.purpose ?? DEFAULT_PURPOSE[run.kind],
        unit: run.unit_label ?? '',
        load: run.load_desc ?? '',
        bags: num(run.bag_count),
        pots: num(run.pots),
        heater: run.heater_option ?? '2x4500',
        sday: st?.date ?? f.today,
        stime: st?.time ?? '',
        eday: en?.date ?? '',
        etime: en?.time ?? '',
        comeup: num(run.come_up_minutes),
        cook: num(run.cook_minutes),
        meter: num(run.kwh_metered),
        ontime: num(run.heater_on_min),
        seq: run.seq_run_ref ?? '',
        notes: run.notes ?? '',
      }}
      fields={[
        { kind: 'seg', key: 'kind', label: 'Equipment', options: KINDS.map((k) => ({ id: k, label: KIND_SHORT[k] })) },
        { kind: 'seg', key: 'purpose', label: 'For', options: purposes.map((p) => ({ id: p, label: plain(PURPOSE_LABEL[p]) })) },
        { kind: 'text', key: 'unit', label: 'Round or vessel', optional: true, placeholder: 'Round A, cart 1' },
        { kind: 'text', key: 'load', label: 'What is in it', optional: true },
        { kind: 'number', key: 'bags', label: 'Bags', optional: true, decimal: false },
        { kind: 'number', key: 'pots', label: 'Pots (1 to 4)', optional: true, decimal: false, when: (v) => v.kind === 'megachef' },
        { kind: 'pick', key: 'heater', label: 'Steam heater', when: (v) => v.kind === 'steam_box', options: (Object.keys(HEATER_OPTIONS) as HeaterOption[]).map((h) => ({ id: h, label: plain(HEATER_OPTIONS[h].label) })) },
        { kind: 'day', key: 'sday', label: 'Started on' },
        { kind: 'time', key: 'stime', label: 'Started at' },
        { kind: 'day', key: 'eday', label: 'Ended on', optional: true, hint: 'Empty while it is still cooking.' },
        { kind: 'time', key: 'etime', label: 'Ended at', optional: true },
        { kind: 'number', key: 'comeup', label: 'Minutes to pressure', optional: true, decimal: false, when: isCook },
        { kind: 'number', key: 'cook', label: 'Cook minutes (or minutes at pressure with no gauge log)', optional: true, when: isCook },
        { kind: 'number', key: 'meter', label: 'Meter reading for this cook', unit: 'kWh', optional: true, hint: 'Best: read the ICE meter before and after.' },
        { kind: 'number', key: 'ontime', label: 'Heater on-time', unit: 'min', optional: true, hint: 'From the controller, if it shows it.' },
        { kind: 'pick', key: 'seq', label: 'Booked run', optional: true, placeholder: 'None', options: [{ id: '', label: 'None' }, ...booked.map((b) => ({ id: b.ref, label: b.ref, sub: plain(b.note) || 'Booked run' }))], hint: booked.length ? 'Runs booked from the run planner.' : 'No booked runs yet.' },
        { kind: 'note', key: 'notes', label: 'Notes', optional: true, placeholder: 'Door openings, water, what went wrong' },
      ]}
      check={(v) => {
        if (!validTime(sv(v, 'stime'))) return 'Type the start time as HH:MM.'
        if (sv(v, 'eday') && !validTime(sv(v, 'etime'))) return 'Type the end time as HH:MM.'
        if (sv(v, 'eday') && crToMs(sv(v, 'eday'), sv(v, 'etime')) <= crToMs(sv(v, 'sday'), sv(v, 'stime'))) return 'The end must be after the start.'
        const p = nv(v, 'pots')
        if (v.kind === 'megachef' && p !== null && (p < 1 || p > 4)) return 'Pots: 1 to 4.'
        return null
      }}
      label={() => 'COOK RUN SAVED'}
      save={async (v) => {
        const k = sv(v, 'kind') as CookKind
        const n = (key: string) => nv(v, key)
        const i = (key: string) => (n(key) === null ? null : Math.round(n(key)!))
        const seq = sv(v, 'seq') || null
        const bagsFromSeq = seq && i('bags') === null ? /^(\d+) BAGS/.exec(booked.find((b) => b.ref === seq)?.note ?? '')?.[1] : undefined
        await saveRun(store, run, {
          kind: k,
          purpose: sv(v, 'purpose') as Purpose,
          unit_label: sv(v, 'unit').trim() || null,
          load_desc: sv(v, 'load').trim() || null,
          bag_count: bagsFromSeq ? Number(bagsFromSeq) : i('bags'),
          pots: k === 'megachef' ? i('pots') ?? 4 : null,
          heater_option: k === 'steam_box' ? (sv(v, 'heater') as HeaterOption) : null,
          started_at: new Date(crToMs(sv(v, 'sday'), sv(v, 'stime'))).toISOString(),
          ended_at: sv(v, 'eday') ? new Date(crToMs(sv(v, 'eday'), sv(v, 'etime'))).toISOString() : null,
          come_up_minutes: k === 'megachef' || k === 'pressure_75x' ? i('comeup') : run.come_up_minutes,
          cook_minutes: k === 'megachef' || k === 'pressure_75x' ? n('cook') : null,
          kwh_metered: n('meter'),
          heater_on_min: n('ontime'),
          seq_run_ref: seq,
          notes: sv(v, 'notes').trim() || null,
        })
      }}
      done={() => 'Cook saved.'}
      onClose={onClose}
    />
  )
}

// ---------- link loads ----------

function LinkLoads({ run, d, purpose, onClose }: { run: CookRun; d: Cooks; purpose: Purpose; onClose: () => void }) {
  const s = useSave()
  const grainRun = purpose === 'grain' || purpose === 'agar'
  const lots = d.lots.filter((l) => !l.cook_run_id || l.cook_run_id === run.id).sort((a, b) => b.knock_date.localeCompare(a.knock_date)).slice(0, 20)
  const grain = d.grain.filter((g) => !g.cook_run_id || g.cook_run_id === run.id).sort((a, b) => b.inoculated_on.localeCompare(a.inoculated_on)).slice(0, 20)
  const toggle = (table: 'block_lots' | 'grain_runs', row: BlockLot | GrainRun, on: boolean) => void s.run(on ? 'LOAD LINKED' : 'LOAD UNLINKED', () => linkLoad(s.store, table, row, on ? run.id : null), () => (on ? 'Linked to this cook.' : 'Unlinked.'))
  return (
    <Overlay title={grainRun ? 'Grain runs from this cook' : 'Lots from this cook'} onClose={onClose} narrow foot={<Btn kind="primary" big block onClick={onClose}>Done</Btn>}>
      <p className="small muted">The 20 latest that are not linked to another cook.</p>
      <div className="d-stack">
        {grainRun
          ? grain.map((g) => <Check key={g.id} on={g.cook_run_id === run.id} onChange={(on) => toggle('grain_runs', g, on)} label={`${g.generation} ${g.label ?? ''} · ${g.bag_count} bags · ${dayShort(g.inoculated_on)}`} />)
          : lots.map((l) => <Check key={l.id} on={l.cook_run_id === run.id} onChange={(on) => toggle('block_lots', l, on)} label={`${l.lot_code} · ${l.bag_count} blocks · knocked ${dayShort(l.knock_date)}`} />)}
        {(grainRun ? grain : lots).length === 0 && <p className="muted">Nothing to link.</p>}
      </div>
    </Overlay>
  )
}

// ---------- logger file ----------

function CsvSheet({ run, zones, onClose }: { run: CookRun; zones: string[]; onClose: () => void }) {
  const s = useSave()
  const phone = usePhone()
  const [text, setText] = useState('')
  const [parse, setParse] = useState<CsvParse | null>(null)
  const [chan, setChan] = useState<CsvParse['channels']>([])
  const [order, setOrder] = useState<CsvParse['dateOrder']>('DMY')
  const [err, setErr] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const read = (t: string) => {
    setText(t)
    const p = parseLoggerCsv(t)
    setParse(p)
    setChan(p.channels)
    setOrder(p.dateOrder)
  }
  const onFile = async (fl: File | undefined) => {
    if (!fl) return
    if (fl.size > 8 * 1024 * 1024) return setErr('That file is over 8 MB. Export a shorter range from the logger.')
    setErr(null)
    read(await fl.text())
  }
  const base = run.started_at ? Date.parse(run.started_at) : Date.now()
  const built = parse?.ok ? readingsFromCsv({ ...parse, dateOrder: order, channels: chan }, run.id, base, uuid) : null
  const set = (i: number, p: Partial<CsvParse['channels'][number]>) => setChan((c) => c.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const go = async () => {
    if (!built?.readings.length) return
    const ok = await s.run('READINGS IMPORTED', () => addReadings(s.store, run.id, built.readings).then(() => true), () => `${built.readings.length} readings imported${built.skipped ? `, ${built.skipped} rows skipped` : ''}.`)
    if (ok) onClose()
  }
  const first = built?.readings[0]
  const lastR = built?.readings[built.readings.length - 1]
  return (
    <Overlay
      title="Import a logger file"
      onClose={onClose}
      foot={
        <>
          {(err || s.err) && <p className="small" role="alert" style={{ color: 'var(--d-alarm)', width: '100%' }}>{err ?? s.err}</p>}
          <Btn kind="primary" big block={phone} disabled={s.busy || !built?.readings.length} onClick={() => void go()}>{built?.readings.length ? `Import ${built.readings.length} readings` : 'Choose a file'}</Btn>
        </>
      }
    >
      <div className="d-stack">
        <p className="small muted">MadgeTech, Govee or any spreadsheet saved as CSV: a time column, then one column a probe. Clock times are read as Costa Rica time. One reading a probe a minute is kept.</p>
        <div>
          <input ref={file} type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" style={{ display: 'none' }} onChange={(e) => void onFile(e.target.files?.[0])} />
          <Btn kind="outline" onClick={() => file.current?.click()}>Choose a CSV file</Btn>
        </div>
        <details className="d-more">
          <summary>Or paste the text</summary>
          <TextField label="File text" area value={text} onChange={read} placeholder="Date and Time,Channel 1 (F)" />
        </details>
        {parse && !parse.ok && <p style={{ color: 'var(--d-alarm)' }}>{plain(parse.error)}</p>}
        {parse?.ok && (
          <>
            <p className="small muted">{parse.rows.length} rows. {parse.timeKind === 'datetime' ? 'Clock times.' : `Elapsed time from the cook start (${run.started_at ? crParts(base).time : 'not set'}).`}</p>
            {parse.timeKind === 'datetime' && <Segmented label="Date order" value={order} onPick={setOrder} options={[{ id: 'DMY', label: 'Day first' }, { id: 'MDY', label: 'Month first' }, { id: 'YMD', label: 'Year first' }]} />}
            {chan.map((c, i) => (
              <Card key={c.col} title={c.name}>
                <div className="d-stack">
                  <Segmented label="Unit" value={c.unit} onPick={(u) => set(i, { unit: u })} options={[{ id: 'F', label: '°F' }, { id: 'C', label: '°C' }, { id: 'PSI', label: 'psi' }]} />
                  <TextField label="Probe name (empty to skip)" value={c.zone} onChange={(v) => set(i, { zone: v.toUpperCase() })} />
                  <div className="d-chips-wrap">
                    {zones.map((z) => (
                      <Btn key={z} sm kind={c.zone === z ? 'ink' : 'quiet'} onClick={() => set(i, { zone: z })}>{plain(z)}</Btn>
                    ))}
                  </div>
                </div>
              </Card>
            ))}
            {built && first && lastR && (
              <p className="small">
                {built.readings.length} readings ready, {dayShort(crParts(Date.parse(first.taken_at)).date)} {crParts(Date.parse(first.taken_at)).time} to {crParts(Date.parse(lastR.taken_at)).time}
                {built.skipped ? `. ${built.skipped} rows had no readable time.` : '.'}
              </p>
            )}
          </>
        )}
      </div>
    </Overlay>
  )
}

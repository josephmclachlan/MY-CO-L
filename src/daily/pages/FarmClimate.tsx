import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../../store/StoreContext'
import { useSensors, type SensorData } from '../../store/useSensors'
import { farmDay, farmTime, fromFarm } from '../../lib/facility'
import {
  AC_LABEL,
  AC_MODES,
  AC_STATES,
  AC_UNITS,
  DEFAULT_BANDS,
  DEFAULT_SENSOR_SETTINGS,
  MEASURES,
  MOCK_FAULTS,
  PLACES,
  PLACE_LABEL,
  SENSOR_GUESSES,
  SOURCE_LABEL,
  TARGETS,
  VENDORS,
  bandFor,
  buckets,
  dailyStats,
  excursions,
  latestAc,
  parseSensorCsv,
  planImport,
  readingsCsv,
  timeInBand,
  type AcCheck,
  type AcMode,
  type AcState,
  type Alarm,
  type Band,
  type Measure,
  type MockFault,
  type PlaceBands,
  type PlaceId,
  type PlaceNow,
  type Reading,
  type Sensor,
  type Vendor,
} from '../../lib/sensors'
import { ALARM_ROUTES, FEEDS } from '../../lib/sensorFeeds'
import { ackAlarms, addMock, addReading, deleteAc, deleteBatch, deleteReading, deleteSensor, importReadings, removeMock, saveAc, saveSensor, saveSensorSettings, setSensorActive } from '../../lib/sensorActions'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useIntent } from '../nav/route'
import { Attn, Btn, Card, Empty, FilterChips, Kpi, Overlay, Segmented, Tabs, dayShort, usePhone } from '../ui/kit'
import { Spark } from '../ui/charts'
import { SheetForm, mv, nv, sv, type FieldSpec, type Values } from '../ui/form'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { TwoTap } from '../ui/twotap'
import { copyText } from '../ui/copy'
import { downloadFile } from '../../lib/download'
import { plain, typed } from '../plain'
import { getInitials, saveInitials, useSave } from '../forms/frame'
import { Kv } from './labParts'
import { hm } from './FarmPower'

// Farm > Climate (Terminal ATMOSPHERICS): rooms now, graphs, alarms, hand readings, air conditioner checks and set-up.
// Every sum (bands, alarms, time in band, out-of-band runs, day figures, slices for the graph) is in src/lib/sensors.ts;
// saves go through src/lib/sensorActions.ts. Times are the farm clock.

const FARM = sectionById('farm')
const LATE = '#B4530A'
const RANGES = [
  { id: '6h', label: '6 h', ms: 6 * 3600000 },
  { id: '24h', label: '24 h', ms: 24 * 3600000 },
  { id: '7d', label: '7 days', ms: 7 * 86400000 },
  { id: '30d', label: '30 days', ms: 30 * 86400000 },
  { id: '1y', label: 'Year', ms: 365 * 86400000 },
] as const
type RangeId = (typeof RANGES)[number]['id']

const UNIT: Record<Measure, string> = { temp: '°C', rh: '%', co2: 'ppm' }
const MEAS_WORD: Record<Measure, string> = { temp: 'Temperature', rh: 'Humidity', co2: 'CO2' }
export const valWord = (v: number | null | undefined, m: Measure) => (v === null || v === undefined || !Number.isFinite(v) ? '-' : m === 'temp' ? `${v.toFixed(1)} °C` : m === 'rh' ? `${Math.round(v)}%` : `${Math.round(v).toLocaleString('en-US')} ppm`)
const bandWord = (b: Band | null, m: Measure) => (!b || (b.lo === null && b.hi === null) ? 'No alarm' : b.lo !== null && b.hi !== null ? `${b.lo} to ${b.hi} ${UNIT[m]}` : b.hi !== null ? `Up to ${b.hi} ${UNIT[m]}` : `At least ${b.lo} ${UNIT[m]}`)
const placeWord = (p: PlaceId) => plain(PLACE_LABEL[p])
const ago = (ms: number, now: number) => {
  const m = Math.max(0, Math.round((now - ms) / 60000))
  return m < 1 ? 'just now' : `${hm(m)} ago`
}
const at = (ms: number) => `${dayShort(farmDay(ms))}, ${farmTime(ms)}`
const ALARM_WORD: Record<string, string> = { HIGH: 'Too high', LOW: 'Too low', SILENT: 'Sensor silent', 'ALL SILENT': 'All sensors silent', POWER: 'Power cut', 'AC FAULT': 'AC fault' }
const alarmText = (t: string) => plain(t).replace(/\bco2\b/gi, 'CO2').replace(/\bppm\b/gi, 'ppm').replace(/(\d) C\b/g, '$1 °C')

type CTab = 'now' | 'graphs' | 'alarms' | 'readings' | 'ac' | 'setup'
interface G {
  place: PlaceId
  measure: Measure
  range: RangeId
}

export function Climate(_: { f: Farm }) {
  const d = useSensors()
  const intent = useIntent()
  const s = useSave()
  const [tab, setTab] = useState<CTab>(intent === 'tab:alarms' ? 'alarms' : intent === 'tab:ac' ? 'ac' : intent === 'tab:setup' ? 'setup' : 'now')
  const [g, setG] = useState<G>({ place: 'fruiting', measure: 'temp', range: '24h' })
  const [log, setLog] = useState<PlaceId | null>(intent === 'add' ? 'fruiting' : null)
  const [ac, setAc] = useState<{ unit: string; check: AcCheck | null } | null>(null)
  const live = d.alarms.filter((a) => !a.acked)
  const withData = d.board.filter((p) => p.last !== null)
  const inBand = withData.filter((p) => !p.out).length
  const day = d.now - 86400000
  const last24 = useMemo(() => d.readings.filter((r) => Date.parse(r.taken_at) >= day).length, [d.readings, day])
  const acs = latestAc(d.ac)
  const acOk = AC_UNITS.filter((u) => acs.find((c) => c.unit === u.id)?.state === 'running').length
  const seen = (keys: string[], n: number) => void s.run(n === 1 ? 'ALARM MARKED AS SEEN' : `${n} ALARMS MARKED AS SEEN`, () => ackAlarms(s.store, d.settings, keys, Date.now()), () => (n === 1 ? 'Marked as seen.' : `${n} alarms marked as seen.`))
  const open = (place: PlaceId, measure?: Measure) => (setG({ ...g, place, measure: measure ?? (d.board.find((p) => p.place === place)?.measures.find((m) => m.value !== null)?.measure ?? 'temp') }), setTab('graphs'))
  return (
    <Page
      title="Climate"
      sub="Each room against its alarm band, its history, and the air conditioners. Hand readings count until the live sensors are in."
      actions={
        <>
          <Btn kind="outline" onClick={() => setAc({ unit: AC_UNITS[0].id, check: null })}>Check an AC</Btn>
          <Btn kind="primary" onClick={() => setLog(g.place)}>Log a reading</Btn>
        </>
      }
    >
      {live.slice(0, 3).map((a) => (
        <Attn key={a.key} alarm kind={ALARM_WORD[a.kind] ?? plain(a.kind)} what={alarmText(a.text)} detail={/since/i.test(a.text) ? undefined : `Since ${at(a.since)}.`} action="Seen" onAction={() => seen([a.key], 1)} />
      ))}
      {live.length > 3 && <Attn alarm kind="More alarms" what={`${live.length - 3} more alarms.`} action="Open alarms" onAction={() => setTab('alarms')} />}
      <div className="d-grid kpi">
        <Kpi label="Rooms in band" value={withData.length ? `${inBand} of ${withData.length}` : '-'} color={inBand < withData.length ? LATE : FARM.color} sentence={withData.length ? 'On their newest reading.' : 'No readings yet.'} />
        <Kpi label="Alarms now" value={String(live.length)} color={live.length ? 'var(--d-alarm)' : FARM.color} up={live.length ? false : null} sentence={live.length ? 'Tap Seen once dealt with.' : 'All clear.'} />
        <Kpi label="Readings, 24 h" value={last24.toLocaleString('en-US')} color={FARM.color} sentence={`${d.sensors.filter((x) => x.active).length} sensors in use.`} />
        <Kpi label="Air conditioners running" value={`${acOk} of ${AC_UNITS.length}`} color={acs.some((c) => c.state === 'fault') ? 'var(--d-alarm)' : FARM.color} sentence={acs.length ? `Last check ${ago(Math.max(...acs.map((c) => Date.parse(c.logged_at))), d.now)}.` : 'Not checked yet.'} />
      </div>
      <Tabs
        value={tab}
        onPick={setTab}
        options={[
          { id: 'now', label: 'Rooms now' },
          { id: 'graphs', label: 'Graphs' },
          { id: 'alarms', label: live.length ? `Alarms (${live.length})` : 'Alarms' },
          { id: 'readings', label: 'Readings' },
          { id: 'ac', label: 'Air conditioners' },
          { id: 'setup', label: 'Set-up' },
        ]}
      />
      {tab === 'now' && <NowTab d={d} onOpen={open} onLog={setLog} onSetup={() => setTab('setup')} />}
      {tab === 'graphs' && <GraphsTab d={d} g={g} setG={setG} />}
      {tab === 'alarms' && <AlarmsTab d={d} onSeen={seen} />}
      {tab === 'readings' && <ReadingsTab d={d} />}
      {tab === 'ac' && <AcTab d={d} onLog={(unit, check) => setAc({ unit, check })} />}
      {tab === 'setup' && <SetupTab d={d} />}
      {log && <ReadingForm d={d} place={log} onClose={() => setLog(null)} />}
      {ac && <AcForm d={d} unit={ac.unit} check={ac.check} onClose={() => setAc(null)} />}
    </Page>
  )
}

// ---------- rooms now ----------

function stateOf(p: PlaceNow): { word: string; bg: string; fg: string } {
  if (p.alarm) return { word: 'Alarm', bg: 'var(--d-alarm-tint)', fg: 'var(--d-alarm)' }
  if (p.out) return { word: 'Out of band', bg: 'var(--d-soon-tint)', fg: 'var(--d-soon)' }
  if (p.last === null) return { word: 'No readings', bg: 'var(--d-sunken)', fg: 'var(--d-ink-2)' }
  return { word: 'In band', bg: 'var(--d-good-tint)', fg: 'var(--d-good)' }
}

function NowTab({ d, onOpen, onLog, onSetup }: { d: SensorData; onOpen: (p: PlaceId, m?: Measure) => void; onLog: (p: PlaceId) => void; onSetup: () => void }) {
  const shown = d.board.filter((p) => p.last !== null || (p.place !== 'outside' && p.place !== 'boiling'))
    .map((p, i) => ({ p, i, r: p.alarm ? 0 : p.out ? 1 : p.last !== null ? 2 : 3 }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.p)
  return (
    <>
      {d.readings.length === 0 && (
        <Card>
          <Empty text="No readings yet. The sensors go in after construction. Until then, type a reading, import a Govee file, or try the screens with mock data." action="Log a reading" onAction={() => onLog('fruiting')} />
          <div className="d-actions" style={{ justifyContent: 'center' }}>
            <Btn kind="quiet" onClick={onSetup}>Import a file or try mock data</Btn>
          </div>
        </Card>
      )}
      <div className="d-grid cards">
        {shown.map((p) => {
          const st = stateOf(p)
          const vals = p.measures.filter((m) => m.value !== null || m.band)
          const idx = d.idx.get(p.place)
          const main = vals.find((m) => m.value !== null)?.measure ?? 'temp'
          const spark = buckets(idx, main, d.now - 86400000, d.now, 24).map((b) => b.avg)
          return (
            <Card key={p.place} title={placeWord(p.place)} right={<span className="d-chip" style={{ background: st.bg, color: st.fg }}>{st.word}</span>}>
              <button type="button" className="d-roomnow" onClick={() => onOpen(p.place, main)} aria-label={`${placeWord(p.place)}: open its graph`}>
                <span className="vals">
                  {vals.length === 0 ? (
                    <span className="small muted">No readings and no alarm set.</span>
                  ) : (
                    vals.map((m) => (
                      <span key={m.measure} className={`v${m.alarm ? ' alarm' : m.side !== 'ok' && m.value !== null ? ' out' : ''}`}>
                        <b className="num">{valWord(m.value, m.measure)}</b>
                        <small>{MEAS_WORD[m.measure]} · {bandWord(m.band, m.measure).replace(/^[A-Z]/, (c) => c.toLowerCase())}</small>
                        {m.value !== null && m.side !== 'ok' && <small className="whyv">{m.side === 'high' ? 'High' : 'Low'}{m.outMin ? ` for ${hm(m.outMin)}` : ''}{m.stale ? ' (old reading)' : ''}</small>}
                      </span>
                    ))
                  )}
                </span>
                {spark.length > 1 && <Spark values={spark} color={p.alarm ? 'var(--d-alarm)' : FARM.color} label={`${placeWord(p.place)} ${MEAS_WORD[main].toLowerCase()}, last 24 hours`} />}
              </button>
              <div className="d-actions" style={{ justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                <span className="small muted">{p.last === null ? 'No readings yet' : `Last reading ${ago(p.last, d.now)}`}</span>
                <Btn kind="quiet" sm onClick={() => onLog(p.place)}>Log a reading</Btn>
              </div>
            </Card>
          )
        })}
      </div>
      <p className="small muted">A room alarms when it stays out of its band longer than its delay (set-up). A hand reading out of band alarms at once. Tap a room for its graph.</p>
    </>
  )
}

// ---------- graphs ----------

function GraphsTab({ d, g, setG }: { d: SensorData; g: G; setG: (g: G) => void }) {
  const s = d.idx.get(g.place)
  const band = bandFor(d.settings, g.place, g.measure)
  const range = RANGES.find((r) => r.id === g.range) ?? RANGES[1]
  const to = d.now
  const from = to - range.ms
  const tib = useMemo(() => timeInBand(s, g.measure, band, from, to), [s, g.measure, band, from, to])
  const ex = useMemo(() => excursions(s, g.measure, band, d.settings.delayMin[g.place], from, to), [s, g.measure, band, d.settings.delayMin, g.place, from, to])
  const days = useMemo(() => dailyStats(s, g.measure, d.now, 14), [s, g.measure, d.now])
  const count = useMemo(() => {
    if (!s) return 0
    let c = 0
    for (let i = s.t.length - 1; i >= 0 && s.t[i] >= from; i--) if (s.t[i] <= to) c++
    return c
  }, [s, from, to])
  const withData = PLACES.filter((p) => d.idx.has(p.id))
  const places = withData.length ? withData : PLACES
  const label = `${placeWord(g.place)}, ${MEAS_WORD[g.measure].toLowerCase()}`
  return (
    <>
      <FilterChips label="Place" value={g.place} onPick={(place) => setG({ ...g, place })} options={places.map((p) => ({ id: p.id, label: placeWord(p.id) }))} />
      <div className="d-actions" style={{ alignItems: 'center' }}>
        <Segmented label="Measure" value={g.measure} onPick={(measure) => setG({ ...g, measure })} options={MEASURES.map((m) => ({ id: m.id, label: MEAS_WORD[m.id] }))} />
        <Segmented label="Time" value={g.range} onPick={(range) => setG({ ...g, range })} options={RANGES.map((r) => ({ id: r.id, label: r.label }))} />
      </div>
      <Card title={`${label}, last ${range.label}`} right={<Btn kind="quiet" sm disabled={!d.readings.length} onClick={() => downloadFile(`mycol-readings-${farmDay(Date.now())}.csv`, readingsCsv(d.readings, d.sensors), 'text/csv')}>Export all readings</Btn>}>
        <ClimateChart s={s} m={g.measure} band={band} from={from} to={to} label={label} />
        <div className="d-kv d-kv-row">
          <Kv k="Time in band" v={<span style={{ color: tib.pct !== null && tib.pct < 95 ? LATE : undefined }}>{tib.pct === null ? '-' : `${tib.pct}%`}</span>} />
          <Kv k="Times out of band" v={ex.length ? `${ex.length} (${ex.filter((e) => e.alarmed).length} alarmed)` : 'None'} />
          <Kv k="Alarm band" v={bandWord(band, g.measure)} />
          <Kv k="Readings" v={count.toLocaleString('en-US')} />
        </div>
        <p className="small muted">Target: {alarmText(TARGETS[g.place])}. Time in band counts only the time the readings cover (each one stands for up to an hour).</p>
      </Card>
      {ex.length > 0 && (
        <RecordTable
          rows={[...ex].reverse()}
          rowKey={(e) => String(e.start)}
          noun="times out of band"
          title={(e) => at(e.start)}
          cols={[
            { key: 's', card: false, label: 'Started', cell: (e) => <b style={{ fontWeight: 600 }}>{at(e.start)}</b>, val: (e) => e.start },
            { key: 'l', label: 'How long', cell: (e) => (e.end === null ? `${hm(e.minutes)} so far` : hm(e.minutes)), val: (e) => e.minutes, right: true },
            { key: 'w', label: 'Way', cell: (e) => (e.side === 'high' ? 'High' : 'Low'), val: (e) => e.side },
            { key: 'p', label: 'Worst', cell: (e) => <b style={{ color: LATE, fontWeight: 600 }}>{valWord(e.peak, g.measure)}</b>, val: (e) => e.peak, right: true },
            { key: 'a', label: 'Alarmed', cell: (e) => (e.alarmed ? 'Yes' : 'No, short'), val: (e) => (e.alarmed ? 1 : 0) },
          ]}
        />
      )}
      <RecordTable
        rows={days}
        rowKey={(r) => r.day}
        noun="days"
        csv={`climate-${g.place}-${g.measure}-days`}
        title={(r) => dayShort(r.day)}
        empty={<Empty text="No readings in the last 14 days." />}
        cols={[
          { key: 'd', card: false, label: 'Day', cell: (r) => <b style={{ fontWeight: 600 }}>{dayShort(r.day)}</b>, val: (r) => r.day },
          { key: 'lo', label: 'Lowest', cell: (r) => <span style={{ color: band?.lo != null && r.min < band.lo ? LATE : undefined }}>{valWord(r.min, g.measure)}</span>, val: (r) => r.min, right: true },
          { key: 'av', label: 'Average', cell: (r) => valWord(r.avg, g.measure), val: (r) => r.avg, right: true },
          { key: 'hi', label: 'Highest', cell: (r) => <span style={{ color: band?.hi != null && r.max > band.hi ? LATE : undefined }}>{valWord(r.max, g.measure)}</span>, val: (r) => r.max, right: true },
          { key: 'n', card: false, label: 'Readings', cell: (r) => r.n, val: (r) => r.n, right: true },
        ]}
      />
      <p className="small muted">Readings are not in the app's backup file (they grow without end). Export them now and then and keep the file.</p>
    </>
  )
}

/** One place and one measure over time: the line is the average of each slice, the shade the lowest to highest
 *  reading in it, dashed lines the alarm band. Drawn in screen pixels so the text stays readable on a phone. */
function ClimateChart({ s, m, band, from, to, label }: { s: ReturnType<SensorData['idx']['get']>; m: Measure; band: Band | null; from: number; to: number; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  const phone = usePhone()
  const [w, setW] = useState(600)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(260, Math.floor(el.clientWidth))))
    ro.observe(el)
    setW(Math.max(260, Math.floor(el.clientWidth)))
    return () => ro.disconnect()
  }, [])
  const H = phone ? 200 : 240
  const padL = 44
  const padR = 10
  const padT = 12
  const padB = 24
  const n = Math.max(20, Math.min(400, Math.floor((w - padL - padR) / 3)))
  const bs = useMemo(() => buckets(s, m, from, to, n), [s, m, from, to, n])
  if (!bs.length)
    return (
      <div ref={box} className="d-cchart empty" role="img" aria-label={`${label}: no readings in this time`}>
        <span className="small muted">No {MEAS_WORD[m].toLowerCase()} readings in this time. Pick a longer range, or log a reading.</span>
      </div>
    )
  let lo = Math.min(...bs.map((b) => b.min))
  let hi = Math.max(...bs.map((b) => b.max))
  if (band?.lo != null) lo = Math.min(lo, band.lo)
  if (band?.hi != null) hi = Math.max(hi, band.hi)
  const padV = (hi - lo) * 0.08 || (m === 'co2' ? 50 : 1)
  lo -= padV
  hi += padV
  if (m === 'rh') (lo = Math.max(0, lo), (hi = Math.min(100, hi)))
  const X = (t: number) => padL + ((t - from) / (to - from)) * (w - padL - padR)
  const Y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB)
  const slice = (to - from) / n
  const gaps = bs.slice(1).map((b, i) => b.t0 - bs[i].t1).filter((x) => x >= 0).sort((a, b) => a - b)
  const typical = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0
  const breakAt = Math.max(3 * slice, 3 * (typical + slice))
  const runs: { x: number; y: number }[][] = [[]]
  bs.forEach((b, i) => {
    if (i > 0 && b.t0 - bs[i - 1].t1 > breakAt) runs.push([])
    runs[runs.length - 1].push({ x: X((b.t0 + b.t1) / 2), y: Y(b.avg) })
  })
  const lines = runs.filter((r) => r.length > 1).map((r) => r.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '))
  const dots = runs.filter((r) => r.length === 1).map((r) => r[0])
  const area = bs.map((b) => `M${X(b.t0).toFixed(1)},${Y(b.max).toFixed(1)}H${Math.max(X(b.t1), X(b.t0) + 1).toFixed(1)}V${Y(b.min).toFixed(1)}H${X(b.t0).toFixed(1)}Z`).join('')
  const step = (() => {
    const raw = (hi - lo) / (phone ? 3 : 4)
    const mag = 10 ** Math.floor(Math.log10(raw || 1))
    return [1, 2, 2.5, 5, 10].map((k) => k * mag).find((x) => x >= raw) ?? raw
  })()
  const yt: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) yt.push(Math.round(v * 1000) / 1000)
  const span = to - from
  const nx = phone ? 3 : 5
  const xt = Array.from({ length: nx + 1 }, (_, i) => from + (i * span) / nx)
  const fmtX = (t: number) => (span <= 36 * 3600000 ? farmTime(t) : dayShort(farmDay(t)))
  const hb = hover !== null ? bs[hover] : null
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const t = from + ((e.clientX - r.left - padL) / (w - padL - padR)) * span
    let best = 0
    for (let i = 1; i < bs.length; i++) if (Math.abs((bs[i].t0 + bs[i].t1) / 2 - t) < Math.abs((bs[best].t0 + bs[best].t1) / 2 - t)) best = i
    setHover(best)
  }
  const last = bs[bs.length - 1]
  return (
    <div ref={box} className="d-cchart">
      <div className="d-readout" aria-live="polite">
        {hb ? (
          <>
            <b>{at(hb.t0)}</b> · {valWord(hb.avg, m)}
            {hb.n > 1 ? ` (${valWord(hb.min, m)} to ${valWord(hb.max, m)}, ${hb.n} readings)` : ''}
          </>
        ) : (
          <>Latest {valWord(last.avg, m)}. {phone ? 'Touch' : 'Point at'} the line to read a value; the shade is lowest to highest, dashes the alarm band.</>
        )}
      </div>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={`${label}: lowest ${valWord(Math.min(...bs.map((b) => b.min)), m)}, highest ${valWord(Math.max(...bs.map((b) => b.max)), m)}, latest ${valWord(last.avg, m)}.`} onPointerMove={move} onPointerDown={move} onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}>
        {band && band.lo !== null && band.hi !== null && <rect className="ok" x={padL} width={w - padL - padR} y={Y(band.hi)} height={Math.max(0, Y(band.lo) - Y(band.hi))} />}
        {yt.map((v) => (
          <g key={`y${v}`}>
            <line className="grid" x1={padL} x2={w - padR} y1={Y(v)} y2={Y(v)} />
            <text className="ylab" x={padL - 6} y={Y(v) + 4} textAnchor="end">
              {m === 'co2' ? Math.round(v) : v}
            </text>
          </g>
        ))}
        {xt.map((t, i) => (
          <text key={`x${i}`} className="xlab" x={X(t)} y={H - 6} textAnchor={i === 0 ? 'start' : i === nx ? 'end' : 'middle'}>
            {fmtX(t)}
          </text>
        ))}
        <path className="range" d={area} />
        {band?.hi != null && <line className="lim" x1={padL} x2={w - padR} y1={Y(band.hi)} y2={Y(band.hi)} />}
        {band?.lo != null && <line className="lim" x1={padL} x2={w - padR} y1={Y(band.lo)} y2={Y(band.lo)} />}
        {lines.map((p, i) => (
          <path key={i} className="avg" d={p} />
        ))}
        {dots.map((p, i) => (
          <circle key={`d${i}`} className="pt" cx={p.x} cy={p.y} r="3" />
        ))}
        {hb && <line className="cursor" x1={X((hb.t0 + hb.t1) / 2)} x2={X((hb.t0 + hb.t1) / 2)} y1={padT} y2={H - padB} />}
        {hb && <circle className="pt" cx={X((hb.t0 + hb.t1) / 2)} cy={Y(hb.avg)} r="4" />}
        <text className="unit" x={padL + 4} y={padT + 11}>
          {UNIT[m]}
        </text>
      </svg>
    </div>
  )
}

// ---------- alarms ----------

function AlarmsTab({ d, onSeen }: { d: SensorData; onSeen: (keys: string[], n: number) => void }) {
  const [said, setSaid] = useState<string | null>(null)
  const live = d.alarms.filter((a) => !a.acked)
  const from = d.now - 30 * 86400000
  const history = useMemo(() => {
    const out: { place: PlaceId; measure: Measure; e: ReturnType<typeof excursions>[number] }[] = []
    for (const p of PLACES)
      for (const m of MEASURES) {
        const band = bandFor(d.settings, p.id, m.id)
        for (const e of excursions(d.idx.get(p.id), m.id, band, d.settings.delayMin[p.id], from, d.now)) if (e.alarmed) out.push({ place: p.id, measure: m.id, e })
      }
    return out.sort((a, b) => b.e.start - a.e.start)
  }, [d.idx, d.settings, from, d.now])
  return (
    <>
      <Card title={`Alarms now (${live.length})`} right={<Btn kind="quiet" sm disabled={!live.length} onClick={() => onSeen(live.map((a) => a.key), live.length)}>Mark all as seen</Btn>}>
        {d.alarms.length === 0 ? (
          <p className="small muted" style={{ margin: 0 }}>No alarms. Every room with readings is inside its band.</p>
        ) : (
          <div className="d-list">
            {d.alarms.map((a: Alarm) => (
              <div key={a.key} className="d-row">
                <span aria-hidden style={{ width: 4, alignSelf: 'stretch', borderRadius: 4, background: a.acked ? 'var(--d-line)' : 'var(--d-alarm)' }} />
                <span className="main">
                  <b>{ALARM_WORD[a.kind] ?? plain(a.kind)}{a.acked ? ' (seen)' : ''}</b>
                  <small>{alarmText(a.text)}{/since/i.test(a.text) ? "" : ` · since ${at(a.since)}`}</small>
                </span>
                {!a.acked && (
                  <Btn kind="outline" sm onClick={() => onSeen([a.key], 1)}>
                    Seen
                  </Btn>
                )}
              </div>
            ))}
          </div>
        )}
        <div className="d-actions" style={{ marginTop: 10, alignItems: 'center' }}>
          <Btn kind="outline" sm onClick={() => void copyText(alarmText(alarmMessageText(d))).then((ok) => setSaid(ok ? 'Copied. Paste it into WhatsApp.' : 'Could not copy on this device.'))}>Copy the alarm text for WhatsApp</Btn>
          {said && <span className="small muted">{said}</span>}
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>Seen hides an alarm from the board. If the room goes out again later, that is a new alarm.</p>
      </Card>
      <RecordTable
        rows={history}
        rowKey={(h) => `${h.place}${h.measure}${h.e.start}`}
        noun="alarms in 30 days"
        csv="climate-alarm-history"
        title={(h) => `${placeWord(h.place)}, ${MEAS_WORD[h.measure].toLowerCase()} ${h.e.side === 'high' ? 'high' : 'low'}`}
        empty={<Empty text="No room went out of its band long enough to alarm in the last 30 days." />}
        cols={[
          { key: 's', label: 'Started', cell: (h) => at(h.e.start), val: (h) => h.e.start },
          { key: 'p', card: false, label: 'Place', cell: (h) => placeWord(h.place), val: (h) => h.place },
          { key: 'w', card: false, label: 'What', cell: (h) => `${MEAS_WORD[h.measure]} ${h.e.side === 'high' ? 'high' : 'low'}`, val: (h) => h.measure },
          { key: 'l', label: 'How long', cell: (h) => (h.e.end === null ? `${hm(h.e.minutes)} so far` : hm(h.e.minutes)), val: (h) => h.e.minutes, right: true },
          { key: 'k', label: 'Worst', cell: (h) => <b style={{ color: LATE, fontWeight: 600 }}>{valWord(h.e.peak, h.measure)}</b>, val: (h) => h.e.peak, right: true },
        ]}
      />
      <Card title="Where alarms go">
        <div className="d-list">
          {ALARM_ROUTES.map((r) => (
            <div key={r.id} className="d-row">
              <span className="main">
                <b>{plain(r.label)}</b>
                <small>{plain(r.text).replace(/\(g13\)/i, '(the farm computer)').replace(/facility logs > reminders/i, 'Settings').replace(/main menu status board/i, 'Today page')}</small>
              </span>
              <span className="d-chip" style={r.ready ? { background: 'var(--d-good-tint)', color: 'var(--d-good)' } : { background: 'var(--d-sunken)', color: 'var(--d-ink-2)' }}>
                {r.ready ? 'Works now' : 'After construction'}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </>
  )
}
function alarmMessageText(d: SensorData): string {
  const live = d.alarms.filter((a) => !a.acked)
  if (!live.length) return `MY/CO/L climate ${at(d.now)}: all clear.`
  return [`MY/CO/L climate alarm ${at(d.now)} (${live.length})`, ...live.slice(0, 12).map((a) => `- ${a.text}`), ...(live.length > 12 ? [`+${live.length - 12} more`] : [])].join('\n')
}

// ---------- readings ----------

function ReadingsTab({ d }: { d: SensorData }) {
  const s = useSave()
  const [one, setOne] = useState<Reading | null>(null)
  const names = useMemo(() => new Map(d.sensors.map((x) => [x.id, x.name])), [d.sensors])
  const rows = useMemo(() => [...d.readings].sort((a, b) => b.taken_at.localeCompare(a.taken_at) || b.id.localeCompare(a.id)).slice(0, 500), [d.readings])
  return (
    <>
      <RecordTable
        rows={rows}
        rowKey={(r) => r.id}
        noun="readings"
        onRow={setOne}
        title={(r) => `${placeWord(r.place)}, ${at(Date.parse(r.taken_at))}`}
        find={(r) => `${r.place} ${r.note ?? ''} ${r.source}`}
        empty={<Empty text="Nothing saved yet." />}
        cols={[
          { key: 'w', card: false, label: 'When', cell: (r) => <b style={{ fontWeight: 600 }}>{at(Date.parse(r.taken_at))}</b>, val: (r) => r.taken_at },
          { key: 'p', card: false, label: 'Place', cell: (r) => placeWord(r.place) + (r.sensor_id ? ` · ${typed(names.get(r.sensor_id) ?? '?')}` : ''), val: (r) => r.place },
          { key: 't', label: 'Temperature', cell: (r) => valWord(r.temp_c, 'temp'), val: (r) => r.temp_c ?? -999, right: true },
          { key: 'h', label: 'Humidity', cell: (r) => valWord(r.rh, 'rh'), val: (r) => r.rh ?? -1, right: true },
          { key: 'c', label: 'CO2', cell: (r) => valWord(r.co2_ppm, 'co2'), val: (r) => r.co2_ppm ?? -1, right: true },
          { key: 's', card: false, label: 'From', cell: (r) => plain(SOURCE_LABEL[r.source] ?? r.source), val: (r) => r.source },
        ]}
      />
      <p className="small muted">The newest 500 of {d.readings.length.toLocaleString('en-US')} readings. All of them are in the export on Graphs.</p>
      {one && (
        <Overlay
          title={`${placeWord(one.place)}, ${at(Date.parse(one.taken_at))}`}
          narrow
          onClose={() => setOne(null)}
          foot={<TwoTap kind="outline" sm={false} onYes={() => void s.run('READING DELETED', () => deleteReading(s.store, one.id), () => 'Reading deleted.').then((ok) => ok !== null && setOne(null))}>Delete this reading</TwoTap>}
        >
          <div className="d-kv">
            <Kv k="Temperature" v={valWord(one.temp_c, 'temp')} />
            <Kv k="Humidity" v={valWord(one.rh, 'rh')} />
            <Kv k="CO2" v={valWord(one.co2_ppm, 'co2')} />
            <Kv k="From" v={plain(SOURCE_LABEL[one.source] ?? one.source)} />
            {one.sensor_id && <Kv k="Sensor" v={typed(names.get(one.sensor_id) ?? '?')} />}
            {one.note && <Kv k="Note" v={typed(one.note)} />}
            {one.who && <Kv k="By" v={one.who} />}
          </div>
        </Overlay>
      )}
    </>
  )
}

function ReadingForm({ d, place, onClose }: { d: SensorData; place: PlaceId; onClose: () => void }) {
  const store = useStore()
  const now = Date.now()
  const p = (v: Values) => (sv(v, 'place') || place) as PlaceId
  const sensorOpts = (v: Values) => [{ id: 'none', label: 'None, a hand meter' }, ...d.sensors.filter((x) => x.active && x.place === p(v)).map((x) => ({ id: x.id, label: typed(x.name), sub: x.model ?? undefined }))]
  const build = (v: Values) => {
    const ms = fromFarm(sv(v, 'day') || farmDay(now), sv(v, 'time') || farmTime(now))
    return { place: p(v), sensor_id: sv(v, 'sensor') && sv(v, 'sensor') !== 'none' ? sv(v, 'sensor') : null, at: ms === null ? Number.NaN : ms, temp: nv(v, 'temp'), rh: nv(v, 'rh'), co2: nv(v, 'co2'), note: sv(v, 'note'), who: sv(v, 'who').trim().toUpperCase() }
  }
  const hint = (v: Values, m: Measure) => `Band ${bandWord(bandFor(d.settings, p(v), m), m).toLowerCase()}.`
  const live = (v: Values) => {
    const i = build(v)
    const out = MEASURES.filter((m) => {
      const x = m.id === 'temp' ? i.temp : m.id === 'rh' ? i.rh : i.co2
      const b = bandFor(d.settings, i.place, m.id)
      return x !== null && b && ((b.lo !== null && x < b.lo) || (b.hi !== null && x > b.hi))
    })
    return out.length ? `Out of band: ${out.map((m) => MEAS_WORD[m.id].toLowerCase()).join(', ')}. Saving raises an alarm.` : ''
  }
  return (
    <SheetForm
      title="Log a reading"
      section={FARM}
      today={farmDay(now)}
      onClose={onClose}
      initial={{ place, sensor: 'none', day: farmDay(now), time: farmTime(now), temp: '', rh: '', co2: '', note: '', who: getInitials() }}
      fields={[
        { kind: 'pick', key: 'place', label: 'Where', options: PLACES.map((x) => ({ id: x.id, label: placeWord(x.id), sub: plain(x.long) })) },
        { kind: 'pick', key: 'sensor', label: 'Which sensor', options: sensorOpts, when: (v) => d.sensors.some((x) => x.active && x.place === p(v)) },
        { kind: 'number', key: 'temp', label: 'Temperature', unit: '°C', optional: true, step: 0.1, hint: '' },
        { kind: 'number', key: 'rh', label: 'Humidity', unit: '%', optional: true, decimal: false },
        { kind: 'number', key: 'co2', label: 'CO2', unit: 'ppm', optional: true, decimal: false },
        { kind: 'info', key: 'bands', label: 'Bands', text: (v) => `${placeWord(p(v))}: temperature ${hint(v, 'temp').slice(5).toLowerCase()} Humidity ${hint(v, 'rh').slice(5).toLowerCase()} CO2 ${hint(v, 'co2').slice(5).toLowerCase()}` },
        { kind: 'info', key: 'live', label: 'Check', text: (v) => <b style={{ color: 'var(--d-alarm)', fontWeight: 600 }}>{live(v)}</b> },
        { kind: 'day', key: 'day', label: 'Day' },
        { kind: 'time', key: 'time', label: 'Time' },
        { kind: 'text', key: 'note', label: 'Note', optional: true, placeholder: 'e.g. door was open' },
        { kind: 'text', key: 'who', label: 'By', optional: true, upper: true, placeholder: 'Initials' },
      ]}
      check={(v) => {
        const i = build(v)
        if (i.temp === null && i.rh === null && i.co2 === null) return 'Type at least one value.'
        return null
      }}
      label={(v) => `READING SAVED // ${PLACE_LABEL[p(v)]}`}
      save={(v) => (sv(v, 'who').trim() && saveInitials(sv(v, 'who').trim().toUpperCase()), addReading(store, build(v), Date.now()))}
      done={(v) => `Reading saved for ${placeWord(p(v)).toLowerCase()}.`}
    />
  )
}

// ---------- air conditioners ----------

const acStateWord = (s: AcState) => plain(AC_STATES.find((x) => x.id === s)?.label ?? s)
const acModeWord = (m: AcMode) => plain(AC_MODES.find((x) => x.id === m)?.label ?? m)

function AcTab({ d, onLog }: { d: SensorData; onLog: (unit: string, check: AcCheck | null) => void }) {
  const latest = latestAc(d.ac)
  const list = useMemo(() => [...d.ac].sort((a, b) => b.logged_at.localeCompare(a.logged_at)), [d.ac])
  return (
    <>
      <div className="d-grid cards">
        {AC_UNITS.map((u) => {
          const c = latest.find((x) => x.unit === u.id)
          const tone = !c ? ['var(--d-sunken)', 'var(--d-ink-2)'] : c.state === 'fault' ? ['var(--d-alarm-tint)', 'var(--d-alarm)'] : c.state === 'running' ? ['var(--d-good-tint)', 'var(--d-good)'] : ['var(--d-soon-tint)', 'var(--d-soon)']
          return (
            <Card key={u.id} title={plain(u.label)} right={<span className="d-chip" style={{ background: tone[0], color: tone[1] }}>{c ? acStateWord(c.state) : 'Not checked'}</span>}>
              <p className="small" style={{ margin: 0 }}>
                {placeWord(u.place)}
                {c ? ` · ${acModeWord(c.mode)}${c.set_c !== null ? `, set ${c.set_c} °C` : ''}${c.shown_c !== null ? `, shows ${c.shown_c} °C` : ''}${c.fault_code ? ` · code ${c.fault_code}` : ''}` : ''}
              </p>
              <div className="d-actions" style={{ justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                <span className="small muted">{c ? `Checked ${ago(Date.parse(c.logged_at), d.now)}` : 'No check yet'}</span>
                <Btn kind="outline" sm onClick={() => onLog(u.id, null)}>Log a check</Btn>
              </div>
            </Card>
          )
        })}
      </div>
      <p className="small muted">The Lennox units have no feed, so check them by hand: mode, set temperature and any error code. A fault alarms until a later check says running.</p>
      <RecordTable
        rows={list}
        rowKey={(c) => c.id}
        noun="checks"
        csv="ac-checks"
        onRow={(c) => onLog(c.unit, c)}
        title={(c) => `${plain(AC_LABEL[c.unit] ?? c.unit)}, ${at(Date.parse(c.logged_at))}`}
        empty={<Empty text="No checks yet." />}
        cols={[
          { key: 'w', card: false, label: 'When', cell: (c) => <b style={{ fontWeight: 600 }}>{at(Date.parse(c.logged_at))}</b>, val: (c) => c.logged_at },
          { key: 'u', card: false, label: 'Unit', cell: (c) => plain(AC_LABEL[c.unit] ?? c.unit), val: (c) => c.unit },
          { key: 's', label: 'State', cell: (c) => <span style={{ color: c.state === 'fault' ? 'var(--d-alarm)' : undefined, fontWeight: c.state === 'fault' ? 600 : undefined }}>{acStateWord(c.state)}{c.fault_code ? ` ${c.fault_code}` : ''}</span>, val: (c) => c.state },
          { key: 'm', label: 'Mode', cell: (c) => acModeWord(c.mode), val: (c) => c.mode },
          { key: 't', label: 'Set', cell: (c) => (c.set_c !== null ? `${c.set_c} °C` : '-'), val: (c) => c.set_c ?? -1, right: true },
        ]}
      />
    </>
  )
}

function AcForm({ d, unit, check, onClose }: { d: SensorData; unit: string; check: AcCheck | null; onClose: () => void }) {
  const store = useStore()
  const when = check ? Date.parse(check.logged_at) : Date.now()
  const str = (x: number | null | undefined) => (x === null || x === undefined ? '' : String(x))
  const prev = latestAc(d.ac).find((c) => c.unit === unit)
  const build = (v: Values) => {
    const ms = fromFarm(sv(v, 'day'), sv(v, 'time'))
    return { unit: sv(v, 'unit'), at: ms === null ? Number.NaN : ms, mode: sv(v, 'mode') as AcMode, set: nv(v, 'set'), shown: nv(v, 'shown'), state: sv(v, 'state') as AcState, fault: sv(v, 'fault'), notes: sv(v, 'notes'), who: getInitials() }
  }
  return (
    <SheetForm
      title={check ? `Change this check` : 'Log an AC check'}
      section={FARM}
      today={farmDay(Date.now())}
      onClose={onClose}
      initial={{ unit, day: farmDay(when), time: farmTime(when), state: check?.state ?? 'running', mode: check?.mode ?? prev?.mode ?? 'cool', set: str(check?.set_c ?? prev?.set_c), shown: str(check?.shown_c), fault: check?.fault_code ?? '', notes: check?.notes ?? '' }}
      fields={[
        { kind: 'seg', key: 'unit', label: 'Which unit', options: AC_UNITS.map((u) => ({ id: u.id, label: plain(u.label) })) },
        { kind: 'seg', key: 'state', label: 'It is', options: AC_STATES.map((x) => ({ id: x.id, label: plain(x.label) })) },
        { kind: 'text', key: 'fault', label: 'Error code', upper: true, placeholder: 'e.g. E1', when: (v) => sv(v, 'state') === 'fault' },
        { kind: 'pick', key: 'mode', label: 'Mode', options: AC_MODES.map((x) => ({ id: x.id, label: plain(x.label) })) },
        { kind: 'number', key: 'set', label: 'Set to', unit: '°C', optional: true, step: 0.5 },
        { kind: 'number', key: 'shown', label: 'Display shows', unit: '°C', optional: true, step: 0.5 },
        { kind: 'day', key: 'day', label: 'Day' },
        { kind: 'time', key: 'time', label: 'Time' },
        { kind: 'text', key: 'notes', label: 'Notes', optional: true, placeholder: 'e.g. drip line cleared' },
      ]}
      check={(v) => (sv(v, 'state') === 'fault' && !sv(v, 'fault').trim() ? 'Type the error code or what the unit shows.' : null)}
      label={(v) => `AC CHECK SAVED // ${AC_LABEL[sv(v, 'unit')] ?? ''}`}
      save={(v) => saveAc(store, check?.id ?? null, build(v), Date.now())}
      done={(v) => `${plain(AC_LABEL[sv(v, 'unit')] ?? 'AC')} check saved.`}
      extra={check ? { label: 'Delete', run: () => deleteAc(store, check.id), done: 'Check deleted.', undoLabel: 'AC CHECK DELETED' } : undefined}
    />
  )
}

// ---------- set-up ----------

function SetupTab({ d }: { d: SensorData }) {
  const [band, setBand] = useState<PlaceId | null>(null)
  const [timing, setTiming] = useState(false)
  const [sensor, setSensor] = useState<Sensor | 'new' | null>(null)
  const [retired, setRetired] = useState(false)
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of d.readings) if (r.sensor_id) m.set(r.sensor_id, (m.get(r.sensor_id) ?? 0) + 1)
    return m
  }, [d.readings])
  const sensors = d.sensors.filter((x) => x.active !== retired)
  return (
    <>
      <RecordTable
        rows={PLACES}
        rowKey={(p) => p.id}
        noun="places"
        onRow={(p) => setBand(p.id)}
        title={(p) => placeWord(p.id)}
        cols={[
          { key: 'p', card: false, label: 'Place', cell: (p) => <b style={{ fontWeight: 600 }}>{placeWord(p.id)}</b>, val: (p) => p.id },
          ...MEASURES.map((m) => ({ key: m.id, label: MEAS_WORD[m.id], cell: (p: (typeof PLACES)[number]) => bandWord(bandFor(d.settings, p.id, m.id), m.id), val: (p: (typeof PLACES)[number]) => bandFor(d.settings, p.id, m.id)?.hi ?? 0 })),
          { key: 'd', card: false, label: 'Alarm after', cell: (p) => `${d.settings.delayMin[p.id]} min`, val: (p) => d.settings.delayMin[p.id], right: true },
        ]}
      />
      <p className="small muted">Alarm bands: the farm's written limits where they exist (rooms 13 to 20 °C, Joseph 6 Nov 2026); the rest are working numbers to review. Tap a place to change it.</p>
      <Card title="Sensor timing" right={<Btn kind="quiet" sm onClick={() => setTiming(true)}>Change</Btn>}>
        <p className="small" style={{ margin: 0 }}>An automatic sensor is silent after {d.settings.silentMin} minutes without a reading. Readings older than {d.settings.staleHours} hours are shown but do not alarm.</p>
      </Card>
      <Card title={`Sensors (${sensors.length}${retired ? ' retired' : ''})`} right={<span className="d-actions"><Btn kind="quiet" sm onClick={() => setRetired(!retired)}>{retired ? 'Show in use' : 'Show retired'}</Btn><Btn kind="outline" sm onClick={() => setSensor('new')}>Add a sensor</Btn></span>} flush>
        {sensors.length === 0 ? (
          <p className="small muted" style={{ padding: '0 16px 14px' }}>{retired ? 'None retired.' : 'No sensors yet. A hand thermometer needs no entry: log its readings as a hand meter.'}</p>
        ) : (
          <div className="d-list">
            {sensors.map((x) => (
              <div key={x.id} className="d-row" role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => setSensor(x)} onKeyDown={(e) => e.key === 'Enter' && setSensor(x)}>
                <span className="main">
                  <b>{typed(x.name)}{x.mock ? ' (mock)' : ''}</b>
                  <small>
                    {placeWord(x.place)} · {plain(VENDORS.find((v) => v.id === x.vendor)?.label ?? x.vendor)}{x.model ? ` ${x.model}` : ''} · {x.measures.map((m) => MEAS_WORD[m].toLowerCase()).join(', ')} · {(counts.get(x.id) ?? 0).toLocaleString('en-US')} readings{d.lastSeen.get(x.id) ? `, last ${ago(d.lastSeen.get(x.id)!, d.now)}` : ''}
                  </small>
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
      <ImportCard d={d} />
      <MockCard d={d} />
      <Card title="Live feeds, after construction">
        <p className="small" style={{ marginTop: 0 }}>Automatic readings need the sensors installed and the small always-on farm computer. Until then, type readings or import Govee files.</p>
        <div className="d-list">
          {FEEDS.map((x) => (
            <div key={x.id} className="d-row">
              <span className="main">
                <b>{plain(x.label)}</b>
                <small>{plain(x.verdict)}</small>
              </span>
              <span className="d-chip" style={x.built ? { background: 'var(--d-good-tint)', color: 'var(--d-good)' } : { background: 'var(--d-sunken)', color: 'var(--d-ink-2)' }}>
                {x.built ? 'Built' : 'Not yet'}
              </span>
            </div>
          ))}
        </div>
      </Card>
      <Card title="Guesses to review">
        <ul className="d-olist" style={{ listStyle: 'disc' }}>
          {SENSOR_GUESSES.map((x) => (
            <li key={x}>{plain(x).replace(/\bco2\b/gi, 'CO2').replace(/\bppm\b/gi, 'ppm')}</li>
          ))}
        </ul>
      </Card>
      {band && <BandForm d={d} place={band} onClose={() => setBand(null)} />}
      {timing && <TimingForm d={d} onClose={() => setTiming(false)} />}
      {sensor && <SensorForm sensor={sensor === 'new' ? null : sensor} readings={sensor === 'new' ? 0 : counts.get(sensor.id) ?? 0} onClose={() => setSensor(null)} />}
    </>
  )
}

function BandForm({ d, place, onClose }: { d: SensorData; place: PlaceId; onClose: () => void }) {
  const store = useStore()
  const str = (x: number | null | undefined) => (x === null || x === undefined ? '' : String(x))
  const initial: Values = { delay: String(d.settings.delayMin[place]) }
  for (const m of MEASURES) {
    const b = bandFor(d.settings, place, m.id)
    initial[`${m.id}Lo`] = str(b?.lo)
    initial[`${m.id}Hi`] = str(b?.hi)
  }
  const read = (v: Values): PlaceBands => Object.fromEntries(MEASURES.map((m) => [m.id, { lo: nv(v, `${m.id}Lo`), hi: nv(v, `${m.id}Hi`) }])) as PlaceBands
  const changed = !!d.settings.bands[place] || d.settings.delayMin[place] !== DEFAULT_SENSOR_SETTINGS.delayMin[place]
  return (
    <SheetForm
      title={`Alarm band, ${placeWord(place).toLowerCase()}`}
      section={FARM}
      today=""
      onClose={onClose}
      initial={initial}
      fields={[
        { kind: 'info', key: 't', label: 'Target', text: () => `Target: ${alarmText(TARGETS[place])}. Leave a box empty for no alarm on that side.` },
        ...MEASURES.flatMap((m): FieldSpec[] => [
          { kind: 'number', key: `${m.id}Lo`, label: `${MEAS_WORD[m.id]}, alarm below`, unit: UNIT[m.id], optional: true, decimal: m.id === 'temp' },
          { kind: 'number', key: `${m.id}Hi`, label: `${MEAS_WORD[m.id]}, alarm above`, unit: UNIT[m.id], optional: true, decimal: m.id === 'temp', hint: DEFAULT_BANDS[place][m.id] ? `Starting number: ${bandWord(DEFAULT_BANDS[place][m.id] as Band, m.id).toLowerCase()}.` : undefined },
        ]),
        { kind: 'number', key: 'delay', label: 'Alarm only after this long out', unit: 'min', decimal: false, quick: [0, 10, 30, 60] },
      ]}
      check={(v) => {
        for (const m of MEASURES) {
          const lo = nv(v, `${m.id}Lo`)
          const hi = nv(v, `${m.id}Hi`)
          if (lo !== null && hi !== null && lo >= hi) return `${MEAS_WORD[m.id]}: the low limit must be below the high limit.`
          for (const x of [lo, hi]) if (x !== null && (x < m.lo || x > m.hi)) return `${MEAS_WORD[m.id]}: ${x} is outside what a sensor can read.`
        }
        const dl = nv(v, 'delay')
        return dl === null || dl < 0 || dl > 1440 ? 'The delay is 0 to 1,440 minutes.' : null
      }}
      label={() => `SET POINTS SAVED // ${PLACE_LABEL[place]}`}
      save={(v) => saveSensorSettings(store, d.settings, { bands: { ...d.settings.bands, [place]: read(v) }, delayMin: { ...d.settings.delayMin, [place]: Math.round(nv(v, 'delay') ?? 10) } })}
      done={() => `${placeWord(place)} band saved.`}
      extra={
        changed
          ? {
              label: 'Back to the starting numbers',
              run: () => {
                const rest = { ...d.settings.bands }
                delete rest[place]
                return saveSensorSettings(store, d.settings, { bands: rest, delayMin: { ...d.settings.delayMin, [place]: DEFAULT_SENSOR_SETTINGS.delayMin[place] } })
              },
              done: 'Back to the starting numbers.',
              undoLabel: `SET POINTS RESET ${PLACE_LABEL[place]}`,
            }
          : undefined
      }
    />
  )
}

function TimingForm({ d, onClose }: { d: SensorData; onClose: () => void }) {
  const store = useStore()
  return (
    <SheetForm
      title="Sensor timing"
      section={FARM}
      today=""
      onClose={onClose}
      initial={{ silent: String(d.settings.silentMin), stale: String(d.settings.staleHours) }}
      fields={[
        { kind: 'number', key: 'silent', label: 'An automatic sensor is silent after', unit: 'min', decimal: false, quick: [15, 30, 60] },
        { kind: 'number', key: 'stale', label: 'Readings older than this do not alarm', unit: 'h', quick: [6, 12, 24] },
      ]}
      check={(v) => {
        const a = nv(v, 'silent')
        const b = nv(v, 'stale')
        if (a === null || a < 5 || a > 1440) return 'Silent after is 5 to 1,440 minutes.'
        if (b === null || b < 1 || b > 336) return 'Old after is 1 to 336 hours.'
        return null
      }}
      label={() => 'SENSOR TIMING SAVED'}
      save={(v) => saveSensorSettings(store, d.settings, { silentMin: Math.round(nv(v, 'silent') as number), staleHours: nv(v, 'stale') as number })}
      done={() => 'Sensor timing saved.'}
    />
  )
}

function SensorForm({ sensor, readings, onClose }: { sensor: Sensor | null; readings: number; onClose: () => void }) {
  const store = useStore()
  const build = (v: Values) => ({ name: sv(v, 'name'), place: sv(v, 'place') as PlaceId, vendor: sv(v, 'vendor') as Vendor, model: sv(v, 'model'), device_id: sv(v, 'dev'), measures: mv(v, 'measures') as Measure[], auto: v.auto === true, notes: sv(v, 'notes') })
  return (
    <>
      <SheetForm
        title={sensor ? typed(sensor.name) : 'Add a sensor'}
        section={FARM}
        today=""
        onClose={onClose}
        initial={{ name: sensor?.name ?? '', place: sensor?.place ?? 'fruiting', vendor: sensor?.vendor ?? 'govee', model: sensor?.model ?? '', dev: sensor?.device_id ?? '', measures: (sensor?.measures ?? ['temp', 'rh']).join(','), auto: sensor?.auto ?? false, notes: sensor?.notes ?? '', active: sensor?.active ?? true }}
        fields={[
          { kind: 'text', key: 'name', label: 'Name', placeholder: 'e.g. fruiting north' },
          { kind: 'pick', key: 'place', label: 'Where', options: PLACES.map((x) => ({ id: x.id, label: placeWord(x.id) })) },
          { kind: 'pick', key: 'vendor', label: 'Maker', options: VENDORS.map((x) => ({ id: x.id, label: plain(x.label) })) },
          { kind: 'multi', key: 'measures', label: 'Measures', options: MEASURES.map((m) => ({ id: m.id, label: MEAS_WORD[m.id] })) },
          { kind: 'text', key: 'model', label: 'Model', optional: true, upper: true, placeholder: 'e.g. H5179' },
          { kind: 'text', key: 'dev', label: 'Device id, for the feed later', optional: true },
          { kind: 'toggle', key: 'auto', label: 'It sends readings by itself', sub: 'Warn if it goes quiet. Leave off until its feed runs.' },
          { kind: 'text', key: 'notes', label: 'Notes', optional: true, placeholder: 'e.g. top shelf, north wall' },
        ]}
        check={(v) => (!mv(v, 'measures').length ? 'Pick what it measures.' : null)}
        label={(v) => (sensor ? `SENSOR SAVED // ${sv(v, 'name').toUpperCase()}` : `SENSOR ADDED // ${sv(v, 'name').toUpperCase()}`)}
        save={(v) => saveSensor(store, sensor?.id ?? null, build(v))}
        done={(v) => (sensor ? `${typed(sv(v, 'name'))} saved.` : `${typed(sv(v, 'name'))} added.`)}
        extra={
          sensor
            ? readings === 0
              ? { label: 'Delete', run: () => deleteSensor(store, sensor.id), done: 'Sensor deleted.', undoLabel: `SENSOR DELETED // ${sensor.name}` }
              : { label: sensor.active ? 'Retire' : 'Bring back', run: () => setSensorActive(store, sensor.id, !sensor.active), done: sensor.active ? 'Sensor retired. Its readings stay.' : 'Sensor back in use.', undoLabel: sensor.active ? `SENSOR RETIRED // ${sensor.name}` : `SENSOR BACK IN USE // ${sensor.name}` }
            : undefined
        }
      />
    </>
  )
}

function ImportCard({ d }: { d: SensorData }) {
  const s = useSave()
  const [place, setPlace] = useState<PlaceId>('fruiting')
  const [sensor, setSensor] = useState('')
  const [text, setText] = useState('')
  const [file, setFile] = useState('')
  const [order, setOrder] = useState<'auto' | 'month' | 'day'>('auto')
  const [unit, setUnit] = useState<'auto' | 'C' | 'F'>('auto')
  const fileRef = useRef<HTMLInputElement>(null)
  const parsed = useMemo(() => (text.trim() ? parseSensorCsv(text, { dayFirst: order === 'auto' ? null : order === 'day', unit: unit === 'auto' ? null : unit }) : null), [text, order, unit])
  const target = useMemo(() => ({ sensor_id: sensor || null, place }), [sensor, place])
  const plan = useMemo(() => (parsed ? planImport(parsed.rows, target, d.idx) : null), [parsed, d.idx, target])
  const batches = useMemo(() => {
    const by = new Map<string, { batch: string; place: PlaceId; n: number; from: string; to: string; at: string }>()
    for (const r of d.readings) {
      if (r.source !== 'csv' || !r.batch) continue
      const b = by.get(r.batch) ?? { batch: r.batch, place: r.place, n: 0, from: r.taken_at, to: r.taken_at, at: r.created_at }
      b.n++
      if (r.taken_at < b.from) b.from = r.taken_at
      if (r.taken_at > b.to) b.to = r.taken_at
      by.set(r.batch, b)
    }
    return [...by.values()].sort((a, b) => b.at.localeCompare(a.at))
  }, [d.readings])
  const list = d.sensors.filter((x) => x.active && x.place === place)
  const onFile = (f: File | undefined) => {
    if (!f) return
    if (f.size > 30 * 1024 * 1024) return s.setErr('That file is over 30 MB. Split it into smaller files.')
    const r = new FileReader()
    r.onload = () => (setText(String(r.result ?? '')), setFile(f.name))
    r.onerror = () => s.setErr('Could not read that file.')
    r.readAsText(f)
  }
  const save = () =>
    plan &&
    void s.run(`IMPORTED ${plan.add.length} READINGS // ${PLACE_LABEL[place]}`, () => importReadings(s.store, plan, target, getInitials() || null), () => `${plan.add.length.toLocaleString('en-US')} readings saved to ${placeWord(place).toLowerCase()}.`).then((ok) => {
      if (ok === null) return
      setText('')
      setFile('')
      if (fileRef.current) fileRef.current.value = ''
    })
  return (
    <Card title="Import a Govee file">
      <div className="d-stack">
        <p className="small muted" style={{ margin: 0 }}>In the Govee Home app: open the sensor, tap the graph, then Export data. Save the file to this device and pick it here. Other loggers work too if the first line names the columns.</p>
        <FilterChips label="Where the sensor is" value={place} onPick={(p) => (setPlace(p), setSensor(''))} options={PLACES.map((p) => ({ id: p.id, label: placeWord(p.id) }))} />
        {list.length > 0 && <FilterChips label="Sensor" value={sensor} onPick={setSensor} options={[{ id: '', label: 'Not linked to a sensor' }, ...list.map((x) => ({ id: x.id, label: typed(x.name) }))]} />}
        <div className="d-actions" style={{ alignItems: 'center' }}>
          <label className="d-btn outline" style={{ cursor: 'pointer' }}>
            Pick the file
            <input ref={fileRef} type="file" accept=".csv,.txt,text/csv,text/plain" style={{ display: 'none' }} onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          <span className="small muted">{file ? `Loaded ${file}.` : 'Or paste the text below.'}</span>
        </div>
        <textarea className="d-input" rows={3} value={text} placeholder={'Timestamp,Temperature_Fahrenheit,Relative_Humidity\n2026-11-05 10:00:00,60.8,85.0'} onChange={(e) => (setText(e.target.value), setFile(''))} />
        <div className="d-actions">
          <Segmented label="Dates like 03/04/2026 are" value={order} onPick={setOrder} options={[{ id: 'auto', label: 'Work out dates' }, { id: 'month', label: 'Month first' }, { id: 'day', label: 'Day first' }]} />
          <Segmented label="Temperature in" value={unit} onPick={setUnit} options={[{ id: 'auto', label: 'Work out unit' }, { id: 'C', label: '°C' }, { id: 'F', label: '°F' }]} />
        </div>
        {parsed && plan && (
          <div className="d-advice">
            <b>
              {parsed.rows.length.toLocaleString('en-US')} lines read: {plan.add.length.toLocaleString('en-US')} new, {plan.dup.toLocaleString('en-US')} already saved{parsed.errors.length ? `, ${parsed.errors.length}${parsed.errors.length >= 50 ? '+' : ''} not readable` : ''}.
            </b>
            <br />
            {parsed.unit ? `Temperature read as ${parsed.unit === 'F' ? 'Fahrenheit (turned into Celsius)' : 'Celsius'}. ` : ''}
            {plan.from !== null && plan.to !== null ? `From ${at(plan.from)} to ${at(plan.to)}. ` : ''}
            {plan.add.slice(0, 2).map((r) => `${at(r.ms)}: ${valWord(r.temp_c, 'temp')}, ${valWord(r.rh, 'rh')}`).join('; ')}
            {parsed.errors.length > 0 && <span style={{ display: 'block', color: LATE }}>{parsed.errors.slice(0, 3).map((e) => `Line ${e.line}: ${plain(e.text)}`).join(' · ')}</span>}
          </div>
        )}
        {s.err && <p className="small" role="alert" style={{ color: 'var(--d-alarm)', margin: 0 }}>{s.err}</p>}
        {plan && (
          <div>
            <Btn kind="primary" disabled={!plan.add.length || s.busy} onClick={save} style={{ background: FARM.color, borderColor: FARM.color }}>
              {plan.add.length ? `Save ${plan.add.length.toLocaleString('en-US')} readings to ${placeWord(place).toLowerCase()}` : 'Nothing new to save'}
            </Btn>
          </div>
        )}
        {batches.length > 0 && (
          <div className="d-list">
            {batches.slice(0, 12).map((b) => (
              <div key={b.batch} className="d-row">
                <span className="main">
                  <b>{placeWord(b.place)}, {b.n.toLocaleString('en-US')} readings</b>
                  <small>Imported {at(Date.parse(b.at))} · covers {at(Date.parse(b.from))} to {at(Date.parse(b.to))}</small>
                </span>
                <TwoTap onYes={() => void s.run(`IMPORT REMOVED // ${b.n} READINGS`, () => deleteBatch(s.store, b.batch), (n) => `${n} readings removed.`)}>Remove</TwoTap>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  )
}

function MockCard({ d }: { d: SensorData }) {
  const s = useSave()
  const [fault, setFault] = useState<MockFault>('none')
  const mockN = useMemo(() => d.readings.filter((r) => r.source === 'mock').length, [d.readings])
  const mockS = d.sensors.filter((x) => x.mock).length
  const places: PlaceId[] = ['fruiting', 'incubation', 'lab', 'fridge']
  return (
    <Card title="Try the screens with mock data">
      <p className="small muted" style={{ marginTop: 0 }}>Makes one mock sensor per room (fruiting, incubation, lab, culture fridge) and 7 days of made-up readings up to now, with a fault if you pick one. All of it is marked mock and removed with one button.</p>
      <FilterChips label="What goes wrong" value={fault} onPick={setFault} options={MOCK_FAULTS.map((x) => ({ id: x.id, label: plain(x.label) }))} />
      <p className="small muted">{plain(MOCK_FAULTS.find((x) => x.id === fault)!.what)}{fault !== 'none' ? ' In fruiting, 2 hours ago.' : ''}</p>
      <div className="d-actions" style={{ alignItems: 'center' }}>
        <Btn kind="outline" disabled={s.busy} onClick={() => void s.run('MOCK DATA ADDED', () => addMock(s.store, { places, hours: 168, stepMin: 30, fault, faultPlace: fault === 'power' ? null : 'fruiting', faultAgoMin: 120, seed: Math.floor(Math.random() * 100000) }, Date.now()), (r) => `${r.readings.toLocaleString('en-US')} mock readings added.`)}>
          Add 7 days of mock readings
        </Btn>
        {(mockN > 0 || mockS > 0) && <TwoTap onYes={() => void s.run('MOCK DATA REMOVED', () => removeMock(s.store), (r) => `${r.readings.toLocaleString('en-US')} mock readings removed.`)}>Remove all mock data</TwoTap>}
        <span className="small muted">{mockN ? `${mockN.toLocaleString('en-US')} mock readings now.` : ''}</span>
      </div>
    </Card>
  )
}

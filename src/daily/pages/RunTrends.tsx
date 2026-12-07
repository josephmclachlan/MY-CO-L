import { useMemo, useState } from 'react'
import { useRuns, type RunsData } from '../../store/useRuns'
import { MIN_GROUP, MIN_RUNS, oddsText, type Link } from '../../lib/runstats'
import { KNOCK_CORE_MAX_C, KNOCK_CORE_NEVER_C, MIX_METHODS, RECIPE_DEFAULT, RUN_DIM, RUN_DIMS, RUN_GUESSES, RUN_VARS, SQUEEZES, TARGET_HYDRATION_PCT, VAR_GROUPS, fmtVar, mixHydration, runSheetRows, runValue, runValueSoFar, type MixMethod, type Run, type RunVar, type Squeeze, type SubstrateMix, type VarGroup } from '../../lib/runs'
import { deleteMix, saveMix } from '../../lib/runsActions'
import { compareRuns, numDay, trendDots } from '../../lib/runview'
import { project } from '../../lib/runproject'
import { salePrice } from '../../lib/rates'
import { weekSplit } from '../../data/cropplan'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { speciesLook, bySpeciesOrder } from '../species'
import { Attn, Btn, Card, Empty, FilterChips, Kpi, Overlay, PickField, Segmented, SpeciesBadge, Tabs, Toggle, crc, crcShort, dayShort, kgf, type PickOption } from '../ui/kit'
import { BarList, ChartTools, MiniTable, ScatterChart, StackChart } from '../ui/charts'
import { SheetForm, nv, sv, type Values } from '../ui/form'
import { Page } from '../ui/page'
import { RecordTable, type Col } from '../ui/table'
import { csvDownload } from '../ui/csv'
import { plain, typed } from '../plain'
import { useSave } from '../forms/frame'

// Run trends (Terminal RUN TRENDS): one run = one block lot, with its cook, mix, rooms, yield and money side by side.
// Trend lines, group averages and the 12-week projection all come from src/lib (runs, runstats, runview, runproject).

const GROW = sectionById('grow')
type Tab = 'runs' | 'trends' | 'compare' | 'project' | 'mixes'

/** Daily's short column names: the Terminal's 8-letter codes in plain words. */
const SHORT: Record<string, string> = {
  blocks: 'Blocks', hydration: 'Moisture', cookMax: 'Cook max', hold190: 'Min at 190 °F', hold200: 'Min at 200 °F', comeUp: 'Heat-up', fValue: 'F-value', knockCore: 'Core at knock', soakH: 'Grain soak', simmerMin: 'Grain simmer',
  incDays: 'Incubation days', incTemp: 'Incubation °C', incTempMax: 'Incubation high', incCo2: 'Incubation CO2', incOutH: 'Incubation off band', fruitDays: 'Fruiting days', fruitTemp: 'Fruiting °C', fruitTempMax: 'Fruiting high', fruitRh: 'Fruiting RH', fruitRhMin: 'RH low', fruitCo2: 'Fruiting CO2', fruitOutH: 'Fruiting off band', gridDownH: 'No power',
  contam: 'Lost', daysToPin: 'To pins', daysToPick: 'To first pick', kg: 'Kilos', kgPerBlock: 'A block', be: 'BE%', vsCatawba: 'Vs Catawba',
  cost: 'Cost', costPerBlock: 'Cost a block', costPerKg: 'Cost a kilo', sales: 'Sales', pricePerKg: 'Price a kilo', soldPct: 'Sold fresh', wasteKg: 'Not sold', sampleKg: 'Samples', profit: 'Profit', profitPerBlock: 'Profit a block', margin: 'Margin',
}
const GROUP_WORD: Record<VarGroup, string> = { INPUTS: 'What went in', CONDITIONS: 'Rooms and power', RESULTS: 'Results', MONEY: 'Money' }
const UNIT: Record<string, string> = { MIN: 'min', D: 'd', KG: 'kg', H: 'h', PPM: 'ppm', '%': '%', '°F': '°F', '°C': '°C' }
const short = (v: RunVar) => SHORT[v.id] ?? plain(v.short)
const long = (v: RunVar) => plain(v.label)
/** A value with its unit, in Daily's words. */
const val = (v: RunVar, x: number | null) => (x === null ? '-' : v.crc ? crc(x) : `${fmtVar(v, x)}${v.unit ? `${v.unit === '%' ? '' : ' '}${UNIT[v.unit] ?? v.unit.toLowerCase()}` : ''}`)
const axis = (v: RunVar, x: number) => (v.crc ? crcShort(x) : Math.abs(x) >= 1000 ? `${(x / 1000).toFixed(1)}k` : String(Math.round(x * 100) / 100))
const varOptions = (withDate: boolean): PickOption[] => [...(withDate ? [{ id: 'date', label: 'Knock date (over time)' }] : []), ...RUN_VARS.map((v) => ({ id: v.id, label: long(v), sub: GROUP_WORD[v.group] }))]

function stateOf(r: Run): string {
  if (r.lot.status === 'lost') return 'Lost'
  if (r.settled) return 'Done'
  if (r.final) return 'Selling'
  return r.lot.status === 'incubating' ? 'Incubating' : 'Fruiting'
}

export function RunTrends({ f }: { f: Farm }) {
  const intent = useIntent()
  const d = useRuns()
  const nav = useNav()
  const [tab, setTab] = useState<Tab>(intent?.startsWith('tab:') ? (intent.slice(4) as Tab) : 'runs')
  const [sp, setSp] = useState('all')
  const [open, setOpen] = useState<string | null>(intent?.startsWith('open:') ? intent.slice(5) : null)
  const a = d.attribution
  const runs = useMemo(() => (sp === 'all' ? d.runs : d.runs.filter((r) => r.species === sp)), [d.runs, sp])
  const species = useMemo(() => [...new Set(d.runs.map((r) => r.species))].sort(bySpeciesOrder), [d.runs])
  const cur = open ? d.runs.find((r) => r.id === open) ?? null : null
  const chips = <FilterChips label="Species" value={sp} onPick={setSp} options={[{ id: 'all', label: 'All' }, ...species.map((k) => ({ id: k, label: speciesLook(k).name }))]} />
  return (
    <Page title="Run trends" sub="Every run (one block lot) on one line: its cook, mix, rooms, yield and money. See what goes with better runs, and what the next 12 weeks should bring.">
      {a.unknownCodes.length > 0 && <Attn kind="Check the typing" what={`Lot codes on sales or waste that match no lot knocked before that day: ${a.unknownCodes.join(', ')}.`} detail="Their money reaches no run until the code is fixed." action="Open sales" onAction={() => nav.go('saleslog')} />}
      {a.coveragePct !== null && a.coveragePct < 80 && <Attn kind="Sales without a lot" what={`Only ${a.coveragePct.toFixed(0)}% of sales name a lot. ${a.loose.sales} ${a.loose.sales === 1 ? 'sale' : 'sales'} (${crc(a.loose.crc)}) reach no run.`} detail="Put the lot code on each sale so its money lands on the right run." />}
      <div className="d-grid kpi">
        <Kpi label="Runs on file" value={d.runs.length} color={GROW.color} sentence={`${d.runs.filter((r) => r.final).length} done growing, ${d.runs.filter((r) => r.settled).length} with the money in.`} />
        <Kpi label="Sales that name a lot" value={a.coveragePct === null ? '-' : `${a.coveragePct.toFixed(0)}%`} color={GROW.color} sentence={a.loose.sales ? `${a.loose.sales} name no lot.` : 'Every sale reached a run.'} up={a.coveragePct === null ? null : a.coveragePct >= 80} />
        <Kpi label="Mixes logged" value={d.mixes.length} color={GROW.color} sentence={`${d.runs.filter((r) => r.hyd.pct !== null).length} runs have a moisture figure.`} onClick={() => setTab('mixes')} />
      </div>
      <Tabs value={tab} onPick={setTab} options={[{ id: 'runs', label: 'Runs' }, { id: 'trends', label: 'Trends' }, { id: 'compare', label: 'Compare' }, { id: 'project', label: 'Next 12 weeks' }, { id: 'mixes', label: 'Mix log' }]} />
      {tab === 'runs' && <RunsTab d={d} runs={runs} chips={chips} onOpen={setOpen} />}
      {tab === 'trends' && <TrendsTab d={d} runs={runs} chips={chips} sp={sp} onOpen={setOpen} />}
      {tab === 'compare' && <CompareTab runs={runs} chips={chips} />}
      {tab === 'project' && <ProjectTab d={d} />}
      {tab === 'mixes' && <MixesTab d={d} f={f} />}
      {cur && <RunSheet r={cur} onClose={() => setOpen(null)} onTrends={() => (setSp(cur.species), setTab('trends'), setOpen(null))} />}
    </Page>
  )
}

// ---------- runs ----------

function RunsTab({ d, runs, chips, onOpen }: { d: RunsData; runs: Run[]; chips: React.ReactNode; onOpen: (id: string) => void }) {
  const [group, setGroup] = useState<VarGroup>('RESULTS')
  const vars = RUN_VARS.filter((v) => v.group === group)
  const cols: Col<Run>[] = [
    { key: 'lot', label: 'Run', cell: (r) => r.code, val: (r) => r.code, card: false },
    { key: 'knock', label: 'Knocked', cell: (r) => dayShort(r.startDay), val: (r) => r.startDay },
    ...vars.map((v, i) => ({
      key: v.id,
      label: short(v),
      right: true,
      card: i < 2,
      cell: (r: Run) => {
        const x = runValue(r, v)
        const so = x === null ? runValueSoFar(r, v) : null
        return x !== null ? val(v, x) : so !== null ? <span className="muted" title="So far: the run is still going">{val(v, so)}*</span> : '-'
      },
      val: (r: Run) => runValue(r, v) ?? runValueSoFar(r, v),
    })),
    { key: 'state', label: 'State', cell: (r) => stateOf(r), val: (r) => stateOf(r) },
  ]
  const exportAll = () => {
    const rows = runSheetRows(runs, (k) => speciesLook(k).name)
    if (!rows.length) return
    const head = Object.keys(rows[0])
    csvDownload(`run-sheet-${d.today}`, [head, ...rows.map((r) => head.map((h) => (r[h] === null || r[h] === undefined ? '' : String(r[h]))))])
  }
  if (!d.runs.length) return <Empty text="No block lots yet. Each lot knocked becomes a run here, with its cook, mix, rooms, picks and sales side by side." />
  return (
    <Card title="Every run" right={<Btn sm kind="quiet" onClick={exportAll}>Every column as CSV</Btn>}>
      <div className="d-stack">
        {chips}
        <Segmented label="Columns" value={group} onPick={setGroup} options={VAR_GROUPS.map((g) => ({ id: g, label: GROUP_WORD[g] }))} />
        <RecordTable rows={runs} rowKey={(r) => r.id} title={(r) => r.code} lead={(r) => <SpeciesBadge species={r.species} />} onRow={(r) => onOpen(r.id)} cols={cols} noun="runs" find={(r) => `${r.code} ${speciesLook(r.species).name}`} />
        <p className="small muted">* So far: the run is still going, so the figure can still change. It is left out of trends, compare and the projection.</p>
      </div>
    </Card>
  )
}

/** A cook key is "2026-10-11 ROUND A": the day, then the unit. */
const cookName = (k: string) => `${dayShort(k.slice(0, 10))}${k.length > 11 ? ` ${typed(k.slice(11))}` : ''}`

function RunSheet({ r, onClose, onTrends }: { r: Run; onClose: () => void; onTrends: () => void }) {
  const hydNote = r.hyd.pct === null ? (r.hyd.link === 'NONE' ? 'No mix logged for this cook or knock day.' : 'Mix logged, with no weights or measured figure.') : `${r.hyd.basis === 'MEASURED' ? 'Measured' : r.hyd.basis === 'WEIGHTS' ? 'From the weights' : 'Measured and from the weights'}, ${r.hyd.mixes.length} ${r.hyd.mixes.length === 1 ? 'mix' : 'mixes'}${r.hyd.link === 'BY DAY' ? ', matched by day (the mix names no cook)' : ''}.`
  const batches = (['subBatch', 'bagBatch', 'grainBatch'] as const).map((k) => { const v = RUN_DIM.get(k)!.get(r); return v ? `${plain(RUN_DIM.get(k)!.label.replace(' BATCH NUMBER', ''))} ${v}` : null }).filter(Boolean).join(' · ')
  const core = r.lot.knock_core_c ?? null
  const dim = (id: string, none: string) => { const v = RUN_DIM.get(id)!.get(r); return !v ? none : id === 'cook' ? cookName(v) : plain(v) }
  return (
    <Overlay title={`Run ${r.code} · ${speciesLook(r.species).name}`} onClose={onClose} foot={<Btn kind="outline" onClick={onTrends}>{speciesLook(r.species).name} trends</Btn>}>
      <div className="d-stack">
        <p className="small muted">{stateOf(r)} · {dayShort(r.startDay)} to {dayShort(r.endDay)} · strain {r.strain?.code ?? 'not set'} · spawn {dim('spawn', 'not set')} · grain {dim('grain', 'not set')} · cook {dim('cook', 'not linked')}</p>
        <p className="small">Moisture: {hydNote}{r.hyd.squeeze ? ` Squeeze test ${plain(r.hyd.squeeze)}.` : ''}</p>
        {batches && <p className="small muted">Batch numbers: {batches}</p>}
        {core !== null && core > KNOCK_CORE_MAX_C && <Attn kind="Hot knock" what={`The block core was ${core.toFixed(1)} °C at the knock.`} detail={`The checklist says below ${KNOCK_CORE_MAX_C} °C, never above ${KNOCK_CORE_NEVER_C} °C.`} />}
        {!r.moveDay && r.lot.status !== 'incubating' && r.lot.status !== 'lost' && <p className="d-note-soon">No move-to-fruiting day logged, so the room columns stay blank for this run.</p>}
        {r.cost === null && <p className="small muted">No cost on file for this lot, so profit stays blank.</p>}
        {VAR_GROUPS.map((g) => (
          <Card key={g} title={GROUP_WORD[g]}>
            <div className="d-kv">
              {RUN_VARS.filter((v) => v.group === g).map((v) => {
                const x = runValue(r, v)
                const so = x === null ? runValueSoFar(r, v) : null
                return (
                  <div key={v.id}>
                    <span>{long(v)}</span>
                    <b className={so !== null ? 'muted' : ''}>{x !== null ? val(v, x) : so !== null ? `${val(v, so)} so far` : '-'}</b>
                  </div>
                )
              })}
            </div>
          </Card>
        ))}
      </div>
    </Overlay>
  )
}

// ---------- trends ----------

const PRESETS: [string, string, string][] = [
  ['date', 'be', 'Yield over time'],
  ['hydration', 'be', 'Yield against mix moisture'],
  ['hold190', 'contam', 'Blocks lost against cook time'],
  ['fruitTemp', 'daysToPick', 'Days to first pick against room temperature'],
  ['fruitRh', 'kgPerBlock', 'Kilos a block against room humidity'],
  ['date', 'profitPerBlock', 'Profit a block over time'],
]

/** One plain sentence for a link between two columns. */
function linkWords(l: Link, xName: string, yName: string, overTime: boolean): { text: string; strong: boolean } {
  if (l.level === 'TOO FEW') return { text: `Too few finished runs to judge: ${l.n} of ${MIN_RUNS}. ${l.need} more needed.`, strong: false }
  if (l.level === 'FLAT') return { text: 'One of the two never changes across these runs, so no link can be seen.', strong: false }
  const odds = oddsText(l.p).toLowerCase()
  if (l.level === 'NONE') return { text: `No clear link over ${l.n} runs: luck alone would give a line like this ${odds} times.`, strong: false }
  const head = l.level === 'LIKELY' ? (overTime ? 'Likely trend' : 'Likely link') : overTime ? 'Possible trend, not sure yet' : 'Possible link, not sure yet'
  if (overTime) return { text: `${head}: ${yName.toLowerCase()} is going ${l.dir === 'up' ? 'up' : 'down'} over time (${l.n} runs, chance ${odds}).`, strong: l.level === 'LIKELY' }
  return { text: `${head}: more ${xName.toLowerCase()} goes with ${l.dir === 'up' ? 'higher' : 'lower'} ${yName.toLowerCase()} (${l.n} runs, chance ${odds}). A link is not proof of cause: check what else changed.`, strong: l.level === 'LIKELY' }
}

function TrendsTab({ d, runs, chips, sp, onOpen }: { d: RunsData; runs: Run[]; chips: React.ReactNode; sp: string; onOpen: (id: string) => void }) {
  const [xId, setX] = useState('date')
  const [yId, setY] = useState('be')
  const [table, setTable] = useState(false)
  const t = useMemo(() => trendDots(runs, xId, yId), [runs, xId, yId])
  const byId = useMemo(() => new Map(d.runs.map((r) => [r.id, r])), [d.runs])
  const overTime = xId === 'date'
  const xName = t.x ? long(t.x) : 'Time'
  const yName = long(t.y)
  const fmtX = (v: number) => (overTime ? dayShort(numDay(v)) : val(t.x!, v))
  const lw = linkWords(t.link, xName, yName, overTime)
  const slope = t.fit && t.fit.slope !== null && t.link.level !== 'TOO FEW' && t.link.level !== 'FLAT' ? (overTime ? `Best-fit line: ${t.fit.slope >= 0 ? '+' : ''}${val(t.y, t.fit.slope * 30)} every 30 days.` : `Best-fit line: each 1 ${UNIT[t.x?.unit ?? ''] ?? ''} more goes with ${t.fit.slope >= 0 ? '+' : ''}${val(t.y, t.fit.slope)}.`) : null
  const mixed = sp === 'all' && new Set(t.dots.filter((p) => !p.open).map((p) => byId.get(p.key)?.species)).size > 1
  const points = t.dots.map((p) => {
    const r = byId.get(p.key)
    return { key: p.key, x: p.x, y: p.y, color: p.open ? '#B9C1BC' : speciesLook(r?.species).color, read: `${r?.code ?? ''} ${speciesLook(r?.species).name}: ${yName} ${val(t.y, p.y)}, ${overTime ? `knocked ${dayShort(r?.startDay)}` : `${xName} ${val(t.x!, p.x)}`}${p.open ? ' (still growing)' : ''}` }
  })
  return (
    <>
      <Card title="Ask a question of the runs">
        <div className="d-stack">
          <div className="d-chips-wrap">
            {PRESETS.map(([a, b, words]) => (
              <Btn key={words} sm kind={xId === a && yId === b ? 'ink' : 'outline'} onClick={() => (setX(a), setY(b))}>{words}</Btn>
            ))}
          </div>
          <div className="d-formgrid">
            <PickField label="Up the side (what you want more or less of)" title="Up the side" value={yId} options={varOptions(false)} onPick={setY} />
            <PickField label="Along the bottom" title="Along the bottom" value={xId} options={varOptions(true)} onPick={setX} />
          </div>
          {chips}
        </div>
      </Card>
      <Card title={`${yName} ${overTime ? 'by knock date' : `against ${xName.toLowerCase()}`}`} right={<ChartTools asTable={table} onTable={setTable} csv={{ name: `run-trend-${yId}-${xId}`, rows: [['Run', 'Species', overTime ? 'Knocked' : xName, yName, 'Still growing'], ...t.dots.map((p) => [byId.get(p.key)?.code ?? '', speciesLook(byId.get(p.key)?.species).name, overTime ? numDay(p.x) : p.x, p.y, p.open ? 'yes' : ''])] }} />}>
        <div className="d-stack">
          {!t.dots.length ? (
            <p className="muted">No run has both figures yet.{xId === 'hydration' || yId === 'hydration' ? ' Log mixes in the mix log.' : ''}{['incTemp', 'fruitTemp', 'fruitRh', 'fruitCo2', 'incCo2'].some((k) => k === xId || k === yId) ? ' Room figures come from the climate readings and the logged move day.' : ''}</p>
          ) : table ? (
            <MiniTable head={['Run', overTime ? 'Knocked' : short(t.x!), short(t.y)]} rows={t.dots.map((p) => [`${byId.get(p.key)?.code ?? ''}${p.open ? ' (growing)' : ''}`, fmtX(p.x), val(t.y, p.y)])} />
          ) : (
            <>
            <div className="d-legend">
              {[...new Set(t.dots.filter((p) => !p.open).map((p) => byId.get(p.key)?.species ?? ''))].sort(bySpeciesOrder).map((k) => (
                <span key={k}><i style={{ background: speciesLook(k).color }} />{speciesLook(k).name}</span>
              ))}
              {t.dots.some((p) => p.open) && <span><i style={{ background: '#B9C1BC' }} />Still growing</span>}
            </div>
            <ScatterChart points={points} xName={overTime ? 'Knocked' : xName} yName={yName} fit={t.fit && t.fit.slope !== null && t.fit.intercept !== null && t.link.level !== 'TOO FEW' ? { a: t.fit.intercept, b: t.fit.slope } : null} fmtX={fmtX} fmtY={(v) => axis(t.y, v)} onPick={(p) => onOpen(p.key)} hint="Point at a dot to read the run. Tap it to open the run." />
            </>
          )}
          <p className={lw.strong ? 'd-note-soon' : ''}><b>{lw.text}</b></p>
          {slope && <p className="small muted">{slope}</p>}
          {mixed && <p className="small muted">Several species are mixed here. They grow differently, so pick one species for a fair read.</p>}
          <p className="small muted">Only finished runs count toward the line; grey dots are still growing. A link is called likely only when luck would give it under 1 time in 20, and never with fewer than {MIN_RUNS} runs. Tap a dot to open the run.</p>
        </div>
      </Card>
    </>
  )
}

// ---------- compare ----------

const BAND_VARS = RUN_VARS.filter((v) => v.group === 'INPUTS' || v.group === 'CONDITIONS')

function CompareTab({ runs, chips }: { runs: Run[]; chips: React.ReactNode }) {
  const [dim, setDim] = useState('species')
  const [metric, setMetric] = useState('be')
  const [table, setTable] = useState(false)
  const c = useMemo(() => compareRuns(runs, dim, metric, (k) => speciesLook(k).name), [runs, dim, metric])
  const dimOptions: PickOption[] = [...RUN_DIMS.map((g) => ({ id: g.id, label: plain(g.label), sub: 'What the run was' })), ...BAND_VARS.map((v) => ({ id: `band:${v.id}`, label: long(v), sub: `A number, in bands of ${v.step}${v.unit ? ` ${UNIT[v.unit] ?? v.unit.toLowerCase()}` : ''}` }))]
  const dimName = c.band ? `${long(c.band).toLowerCase()} band` : plain(RUN_DIM.get(dim)?.label ?? 'SPECIES').toLowerCase()
  const name = (k: string) => (c.band ? `${k.replace(' TO ', ' to ')}${c.band.unit ? ` ${UNIT[c.band.unit] ?? ''}` : ''}` : dim === 'cook' ? cookName(k) : dim === 'species' ? k : plain(k))
  return (
    <>
      <Card title="Compare groups of runs">
        <div className="d-stack">
          <div className="d-formgrid">
            <PickField label="Group runs by" value={dim} options={dimOptions} onPick={setDim} />
            <PickField label="Show the average of" value={metric} options={varOptions(false)} onPick={setMetric} />
          </div>
          {chips}
        </div>
      </Card>
      <Card title={`${long(c.metric)} by ${dimName}`} right={<ChartTools asTable={table} onTable={setTable} csv={{ name: `run-compare-${metric}-${dim.replace(':', '-')}`, rows: [['Group', 'Runs', 'Average', 'Low', 'High'], ...c.groups.map((g) => [name(g.key), g.n, g.mean ?? '', g.min ?? '', g.max ?? ''])] }} />}>
        {!c.groups.length ? (
          <p className="muted">No finished run has both figures yet.</p>
        ) : table ? (
          <MiniTable head={['Group', 'Runs', 'Average', 'Low', 'High']} rows={c.groups.map((g) => [`${name(g.key)}${g.few ? ' (few runs)' : c.top?.key === g.key ? (c.metric.good === 'low' ? ' (lowest)' : ' (highest)') : ''}`, g.n, val(c.metric, g.mean), val(c.metric, g.min), val(c.metric, g.max)])} />
        ) : (
          <BarList rows={c.groups.slice(0, 20).map((g) => ({ key: g.key, label: name(g.key), value: g.mean ?? 0, color: g.few ? '#C7CDC9' : GROW.color, note: `${g.n} ${g.n === 1 ? 'run' : 'runs'}${g.few ? ', few runs' : c.top?.key === g.key ? (c.metric.good === 'low' ? ', lowest' : ', highest') : ''}` }))} fmt={(v) => val(c.metric, v)} />
        )}
        <p className="small muted">Only finished runs count. A group with fewer than {MIN_GROUP} runs shows pale: one odd batch can swing it. Groups often differ in more than one thing (species, month, room), so check before changing practice.</p>
      </Card>
    </>
  )
}

// ---------- next 12 weeks ----------

function ProjectTab({ d }: { d: RunsData }) {
  const [planned, setPlanned] = useState(true)
  const [table, setTable] = useState(false)
  const planBlock = (sp: string) => d.plan.species.find((s) => s.key === sp)?.perBlock ?? d.plan.all.perBlock ?? null
  const p = useMemo(
    () => project({ runs: d.runs, sales: d.sales, harvests: d.harvests, planFor: (day) => weekSplit(day), planCostPerBlock: planBlock, bookPrice: (sp) => salePrice(sp, 'fresh').price, lostTargetPct: d.practice.contamTargetPct, today: d.today, includePlanned: planned }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [d.runs, d.sales, d.harvests, d.plan, d.practice.contamTargetPct, d.today, planned],
  )
  const stacks = p.weeks.map((w) => ({
    key: w.week,
    label: dayShort(w.week),
    parts: [{ key: 'live', value: Math.round(w.liveKg * 10) / 10, color: GROW.color, name: 'Lots in the rooms' }, ...(planned ? [{ key: 'plan', value: Math.round(w.plannedKg * 10) / 10, color: '#9CCBB0', name: 'Planned knocks' }] : [])],
    read: `Week of ${dayShort(w.week)}: ${kgf(w.kg)}, sales ${crc(w.sales)}, growing profit ${crc(w.profit)}`,
  }))
  return (
    <>
      {p.noMoney.length > 0 && <Attn kind="No price or cost" what={`${p.noMoney.map((k) => speciesLook(k).name).join(', ')}: kilos are counted, money is not.`} detail="Set a price in the price book." />}
      {p.noFigure.length > 0 && <Attn kind="No yield figure" what={`Nothing is projected for ${p.noFigure.map((k) => speciesLook(k).name).join(', ')}.`} />}
      <div className="d-grid kpi">
        <Kpi label="Kilos, next 12 weeks" value={kgf(p.total.kg, 0)} color={GROW.color} sentence={`${kgf(p.total.liveKg, 0)} from lots in the rooms, ${kgf(p.total.plannedKg, 0)} from planned knocks.`} />
        <Kpi label="Sales" value={crcShort(p.total.sales)} color={GROW.color} sentence="Kilos × share sold × price." />
        <Kpi label="Growing profit" value={crcShort(p.total.profit)} color={GROW.color} sentence={`After ${crcShort(p.total.cost)} growing cost. Fixed costs are in profit and loss.`} up={p.total.profit >= 0} />
      </div>
      <Card title="Kilos each week" right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'run-projection', rows: [['Week of', 'Kg from lots in the rooms', 'Kg from planned knocks', 'Kg', 'Sales (CRC)', 'Growing cost (CRC)', 'Growing profit (CRC)'], ...p.weeks.map((w) => [w.week, Math.round(w.liveKg * 10) / 10, Math.round(w.plannedKg * 10) / 10, Math.round(w.kg * 10) / 10, Math.round(w.sales), Math.round(w.cost), Math.round(w.profit)])] }} />}>
        <div className="d-stack">
          <Toggle on={planned} onChange={setPlanned} label="Count planned knocks" sub="Blocks the crop plan will knock in the coming weeks." />
          {table ? (
            <MiniTable head={['Week of', 'Kilos', 'Sales', 'Cost', 'Profit']} rows={p.weeks.map((w) => [dayShort(w.week), kgf(w.kg), crc(w.sales), crc(w.cost), crc(w.profit)])} />
          ) : (
            <StackChart stacks={stacks} label="Projected kilos each week" />
          )}
        </div>
      </Card>
      <Card title="What each species is projected on">
        <p className="small muted">Your rule (6 Dec 2026): Catawba's real figures until a species has {MIN_RUNS} finished runs of your own, then your farm's averages, with Catawba beside them. Standing orders use the same rule.</p>
        {p.basis.length ? (
          <MiniTable
            head={['Species', 'Using', 'Kilos a block', 'Catawba', 'First pick', 'Lost', 'Cost a block', 'Price a kilo', 'Sold']}
            rows={p.basis.map((b) => [
              speciesLook(b.species).name,
              b.own ? `Own (${b.ownRuns} runs)` : `Catawba (${b.ownRuns} of ${b.need})`,
              `${b.fig.kgPerBlock === null ? '-' : kgf(b.fig.kgPerBlock, 2)}${!b.own && b.ownKgPerBlock !== null ? ` (own so far ${kgf(b.ownKgPerBlock, 2)})` : ''}`,
              b.catKgPerBlock === null ? '-' : kgf(b.catKgPerBlock, 2),
              `day ${b.fig.firstDays}`,
              `${b.lostPct.toFixed(1)}% ${b.lostSrc === 'OWN' ? 'own' : 'target'}`,
              b.costPerBlock === null ? '-' : `${crc(b.costPerBlock)} ${b.costSrc.toLowerCase()}`,
              b.pricePerKg === null ? '-' : `${crc(b.pricePerKg)} ${b.priceSrc === 'OWN SALES' ? 'sales' : b.priceSrc === 'PRICE BOOK' ? 'book' : ''}`,
              `${b.sellPct.toFixed(0)}%${b.sellSrc === 'OWN' ? ' own' : ''}`,
            ])}
          />
        ) : (
          <p className="muted">Nothing to project: no lots in the rooms{planned ? ' and no crop plan' : ''}.</p>
        )}
      </Card>
      <Card title="Guesses waiting for review">
        <ul className="d-bullets">{RUN_GUESSES.map((g) => <li key={g} className="small">{plain(g)}</li>)}</ul>
      </Card>
    </>
  )
}

// ---------- substrate mix log ----------

function MixesTab({ d, f }: { d: RunsData; f: Farm }) {
  const [edit, setEdit] = useState<SubstrateMix | 'new' | null>(null)
  const list = useMemo(() => [...d.mixes].sort((a, b) => b.mixed_on.localeCompare(a.mixed_on) || (b.created_at ?? '').localeCompare(a.created_at ?? '')), [d.mixes])
  const cookName = (id: string | null) => {
    const c = id ? d.cooks.find((k) => k.id === id) : null
    return c ? `${dayShort((c.started_at ?? '').slice(0, 10))} ${plain(c.unit_label ?? c.kind)}` : id ? 'Cook not found' : 'No cook'
  }
  return (
    <Card title="Substrate mix log" right={<Btn sm kind="primary" onClick={() => setEdit('new')}>Log a mix</Btn>}>
      <p className="small muted">One line a batch mixed. Pick the steam cook it went into and every lot from that cook gets its moisture. Target {TARGET_HYDRATION_PCT}% (4 lb dry + 6 lb water a 10 lb block).</p>
      <RecordTable
        rows={list}
        rowKey={(m) => m.id}
        title={(m) => `${dayShort(m.mixed_on)} · ${cookName(m.cook_run_id)}`}
        onRow={(m) => setEdit(m)}
        noun="mixes"
        csv="substrate-mixes"
        empty={<Empty text="No mixes yet." action="Log a mix" onAction={() => setEdit('new')} />}
        cols={[
          { key: 'day', label: 'Mixed', cell: (m) => dayShort(m.mixed_on), val: (m) => m.mixed_on, card: false },
          { key: 'cook', label: 'Cook', cell: (m) => cookName(m.cook_run_id), val: (m) => m.cook_run_id ?? '', card: false },
          { key: 'dry', label: 'Dry kg', cell: (m) => m.dry_kg ?? '-', val: (m) => m.dry_kg, right: true },
          { key: 'water', label: 'Water L', cell: (m) => m.water_l ?? '-', val: (m) => m.water_l, right: true },
          { key: 'pct', label: 'Moisture', cell: (m) => { const h = mixHydration(m); return h.pct === null ? '-' : `${h.pct.toFixed(1)}%${h.basis === 'MEASURED' ? ' measured' : ''}` }, val: (m) => mixHydration(m).pct, right: true },
          { key: 'sq', label: 'Squeeze', cell: (m) => (m.squeeze ? plain(SQUEEZES.find((q) => q.id === m.squeeze)?.label ?? m.squeeze) : '-'), val: (m) => m.squeeze ?? '' },
          { key: 'who', label: 'Who', cell: (m) => m.who ?? '-', val: (m) => m.who ?? '', card: false },
        ]}
      />
      {edit && <MixForm d={d} f={f} m={edit === 'new' ? null : edit} cookName={cookName} onClose={() => setEdit(null)} />}
    </Card>
  )
}

function MixForm({ d, f, m, cookName, onClose }: { d: RunsData; f: Farm; m: SubstrateMix | null; cookName: (id: string | null) => string; onClose: () => void }) {
  const s = useSave()
  const cooks = [...d.cooks].filter((c) => c.kind === 'steam_box' || c.kind === 'megachef' || !c.kind).sort((a, b) => (b.started_at ?? '').localeCompare(a.started_at ?? '')).slice(0, 30)
  const n = (x: number | null | undefined) => (x === null || x === undefined ? '' : String(x))
  const live = (v: Values) => mixHydration({ dry_kg: nv(v, 'dry'), water_l: nv(v, 'water'), measured_pct: nv(v, 'measured') })
  return (
    <SheetForm
      title={m ? `Mix of ${dayShort(m.mixed_on)}` : 'Log a substrate mix'}
      section={GROW}
      today={f.today}
      initial={{ day: m?.mixed_on ?? f.today, cook: m?.cook_run_id ?? '', recipe: m?.recipe ?? RECIPE_DEFAULT, dry: n(m?.dry_kg), water: n(m?.water_l), measured: n(m?.measured_pct), method: m?.method ?? '', squeeze: m?.squeeze ?? '', batch: m?.batch_no ?? '', who: m?.who ?? '', notes: m?.notes ?? '' }}
      fields={[
        { kind: 'day', key: 'day', label: 'Day mixed' },
        { kind: 'pick', key: 'cook', label: 'Steam cook it went into', optional: true, placeholder: 'Not linked (matched by day)', options: [{ id: '', label: 'Not linked', sub: 'Matched to lots by day' }, ...cooks.map((c) => ({ id: c.id, label: cookName(c.id), sub: c.bag_count ? `${c.bag_count} bags` : undefined }))] },
        { kind: 'text', key: 'recipe', label: 'Recipe', optional: true },
        { kind: 'number', key: 'dry', label: 'Dry ingredients', unit: 'kg', optional: true, hint: 'As weighed, straight from the sacks.' },
        { kind: 'number', key: 'water', label: 'Water added', unit: 'L', optional: true, hint: '1 L = 1 kg.' },
        { kind: 'number', key: 'measured', label: 'Measured moisture', unit: '%', optional: true, hint: 'A measured figure beats the one from the weights.' },
        { kind: 'seg', key: 'method', label: 'How it was measured', optional: true, when: (v) => nv(v, 'measured') !== null, options: [{ id: '', label: 'Not said' }, ...MIX_METHODS.map((x) => ({ id: x.id, label: plain(x.label) }))] },
        { kind: 'seg', key: 'squeeze', label: 'Squeeze test', optional: true, options: [{ id: '', label: 'Not done' }, ...SQUEEZES.map((x) => ({ id: x.id, label: plain(x.label) }))] },
        {
          kind: 'info',
          key: 'live',
          label: 'Moisture',
          text: (v) => {
            const h = live(v)
            if (h.pct === null) return 'Type the weights or a measured figure to see the moisture.'
            const off = h.pct - TARGET_HYDRATION_PCT
            return <span style={Math.abs(off) >= 3 ? { color: 'var(--d-soon)' } : undefined}>{h.pct.toFixed(1)}% {h.basis === 'MEASURED' ? '(measured)' : '(from the weights)'}{Math.abs(off) >= 3 ? `, ${off > 0 ? '+' : ''}${off.toFixed(1)} points from the ${TARGET_HYDRATION_PCT}% target` : ', on target'}.</span>
          },
        },
        { kind: 'text', key: 'batch', label: 'Substrate batch number', optional: true, placeholder: 'As printed on the sack', upper: true },
        { kind: 'text', key: 'who', label: 'Who', optional: true, placeholder: 'Initials', upper: true },
        { kind: 'note', key: 'notes', label: 'Notes', optional: true },
      ]}
      label={(v) => (m ? `MIX ${sv(v, 'day')} CHANGED` : `MIX ${sv(v, 'day')} SAVED`)}
      save={(v) =>
        saveMix(s.store, { id: m?.id ?? null, mixed_on: sv(v, 'day'), cook_run_id: sv(v, 'cook') || null, recipe: sv(v, 'recipe') || null, dry_kg: nv(v, 'dry'), water_l: nv(v, 'water'), measured_pct: nv(v, 'measured'), method: (sv(v, 'method') || null) as MixMethod | null, squeeze: (sv(v, 'squeeze') || null) as Squeeze | null, batch_no: sv(v, 'batch'), who: sv(v, 'who') || null, notes: sv(v, 'notes') || null }, d.today)
      }
      done={(v) => `Mix of ${dayShort(sv(v, 'day'))} saved.`}
      extra={m ? { label: 'Delete', run: () => deleteMix(s.store, m.id), done: 'Mix deleted.', undoLabel: `MIX ${m.mixed_on} DELETED` } : undefined}
      onClose={onClose}
    />
  )
}

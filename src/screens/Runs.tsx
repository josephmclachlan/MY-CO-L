import { useMemo, useState } from 'react'
import { useApp } from '../settings/AppContext'
import { useStore } from '../store/StoreContext'
import { useRuns, type RunsData } from '../store/useRuns'
import { speciesName } from '../store/useLedger'
import { Select } from '../components/Select'
import { PickInput } from '../components/PickInput'
import { Columns, Tile, shortCrc, shortNum } from '../components/Charts'
import { ScatterFit, type Dot } from '../components/ScatterFit'
import { HistoryButton } from './History'
import { Guess } from './CookParts'
import { toCsv } from '../lib/csv'
import { downloadFile } from '../lib/download'
import { addDays, daysBetween } from '../lib/xeno'
import { salePrice } from '../lib/rates'
import { MIN_GROUP, MIN_RUNS, bandOf, groupMeans, linFit, linkOf, oddsText, type Link } from '../lib/runstats'
import {
  KNOCK_CORE_MAX_C, KNOCK_CORE_NEVER_C, MIX_METHODS, RECIPE_DEFAULT, RUN_DIM, RUN_DIMS, RUN_GUESSES, RUN_VAR, RUN_VARS, SQUEEZES, TARGET_HYDRATION_PCT, VAR_GROUPS,
  fmtVar, mixHydration, runSheetRows, runValue, runValueSoFar,
  type MixMethod, type Run, type RunVar, type Squeeze, type SubstrateMix, type VarGroup,
} from '../lib/runs'
import { deleteMix, saveMix } from '../lib/runsActions'
import { project, type SpeciesBasis } from '../lib/runproject'
import { weekSplit } from '../data/cropplan'

// RUN TRENDS: every production run (block lot) on one line with its inputs, room conditions, results and money;
// any column over time or against another; groups compared; the next 12 weeks projected; the substrate mix log.

export type RunsTab = 'SHEET' | 'TRENDS' | 'COMPARE' | 'PROJECT' | 'MIXES' | 'GUESSES'
export const RUNS_TABS: RunsTab[] = ['SHEET', 'TRENDS', 'COMPARE', 'PROJECT', 'MIXES', 'GUESSES']
const TAB_LABEL: Record<RunsTab, string> = { SHEET: 'RUN SHEET', TRENDS: 'TRENDS', COMPARE: 'COMPARE', PROJECT: 'PROJECT', MIXES: 'SUBSTRATE MIX LOG', GUESSES: 'GUESSES' }

export interface RunsState {
  tab: RunsTab
  run: string | null
  species: string | null
  group: VarGroup
  x: string // 'date' or a column id
  y: string
  dim: string // a RUN_DIMS id, or 'band:<column id>'
  metric: string
  planned: boolean
  mix: string | null
}
export const RUNS_START: RunsState = { tab: 'SHEET', run: null, species: null, group: 'RESULTS', x: 'date', y: 'be', dim: 'species', metric: 'be', planned: true, mix: null }
type SetRuns = (p: Partial<RunsState>) => void
type Say = (t: string, warn?: boolean) => void

const num = (s: string): number | null => {
  const n = Number(s.replace(/[,\s]/g, ''))
  return s.trim() && Number.isFinite(n) ? n : null
}
const crc = (n: number) => `${n < 0 ? '-' : ''}₡${Math.abs(Math.round(n)).toLocaleString('en-US')}`
const pct = (n: number | null, dp = 0) => (n === null ? '-' : `${n.toFixed(dp)}%`)
const DAY0 = '2020-01-01'
const dayNum = (d: string) => daysBetween(DAY0, d)
const numDay = (n: number) => addDays(DAY0, Math.round(n))

function useRun(say: Say) {
  const { sound } = useApp()
  const store = useStore()
  return async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await store.action(ok, fn)
      sound.confirm()
      say(ok)
      return true
    } catch (e) {
      say(e instanceof Error ? e.message : String(e), true)
      return false
    }
  }
}

const inSpecies = (runs: Run[], sp: string | null) => (sp ? runs.filter((r) => r.species === sp) : runs)

function SpeciesPick({ d, x, set }: { d: RunsData; x: RunsState; set: SetRuns }) {
  const keys = useMemo(() => [...new Set(d.runs.map((r) => r.species))].sort(), [d.runs])
  return (
    <label className="ck-field">
      <span>SPECIES</span>
      <Select value={x.species ?? ''} onChange={(e) => set({ species: e.target.value || null, run: null })}>
        <option value="">ALL SPECIES</option>
        {keys.map((k) => <option key={k} value={k}>{speciesName(k)}</option>)}
      </Select>
    </label>
  )
}

function VarPick({ label, value, onChange, withDate }: { label: string; value: string; onChange: (v: string) => void; withDate?: boolean }) {
  return (
    <label className="ck-field">
      <span>{label}</span>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {withDate && <option value="date">KNOCK DATE (OVER TIME)</option>}
        {VAR_GROUPS.map((g) => (
          <optgroup key={g} label={g}>
            {RUN_VARS.filter((v) => v.group === g).map((v) => <option key={v.id} value={v.id}>{v.label}{v.unit && v.unit !== '₡' ? ` (${v.unit})` : ''}</option>)}
          </optgroup>
        ))}
      </Select>
    </label>
  )
}

// ---------------------------------------------------------------------------------------------
// INDEX (left panel)
// ---------------------------------------------------------------------------------------------

export function RunsIndex({ x, set }: { x: RunsState; set: SetRuns }) {
  const { sound } = useApp()
  const d = useRuns()
  const fin = d.runs.filter((r) => r.final).length
  return (
    <>
      <div className="section-title">RUN TRENDS</div>
      <ul className="index-list">
        {RUNS_TABS.map((t) => (
          <li tabIndex={0} key={t} className={x.tab === t ? 'sel' : ''} onClick={() => (sound.chirp(), set({ tab: t }))}>
            <span>{TAB_LABEL[t]}</span>
            {t === 'SHEET' && <span className="k">{d.runs.length}</span>}
            {t === 'MIXES' && <span className="k">{d.mixes.length}</span>}
          </li>
        ))}
      </ul>
      <div className="section-title" style={{ marginTop: 10 }}>NOW</div>
      <div className="lg-mini">
        <div>{d.runs.length} RUNS ON FILE</div>
        <div>{fin} GROWING DONE</div>
        <div>{d.runs.filter((r) => r.settled).length} WITH MONEY IN</div>
      </div>
    </>
  )
}

export function Runs({ x, set, say }: { x: RunsState; set: SetRuns; say: Say }) {
  const { sound } = useApp()
  const d = useRuns()
  return (
    <div className="cook ledger runs">
      <label className="ck-picker">
        <span>SHOW</span>
        <Select value={x.tab} onChange={(e) => (sound.chirp(), set({ tab: e.target.value as RunsTab }))}>
          {RUNS_TABS.map((t) => <option key={t} value={t}>{TAB_LABEL[t]}</option>)}
        </Select>
      </label>
      {x.tab === 'SHEET' && <Sheet d={d} x={x} set={set} say={say} />}
      {x.tab === 'TRENDS' && <Trends d={d} x={x} set={set} />}
      {x.tab === 'COMPARE' && <Compare d={d} x={x} set={set} />}
      {x.tab === 'PROJECT' && <Project d={d} x={x} set={set} />}
      {x.tab === 'MIXES' && <Mixes d={d} x={x} set={set} say={say} />}
      {x.tab === 'GUESSES' && <Guesses />}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// RUN SHEET
// ---------------------------------------------------------------------------------------------

const LIMIT = 40

function Sheet({ d, x, set, say }: { d: RunsData; x: RunsState; set: SetRuns; say: Say }) {
  const [all, setAll] = useState(false)
  const runs = inSpecies(d.runs, x.species)
  const cur = runs.find((r) => r.id === x.run) ?? null
  const vars = RUN_VARS.filter((v) => v.group === x.group)
  const shown = all ? runs : runs.slice(0, LIMIT)
  const a = d.attribution
  const exportCsv = () => {
    const rows = runSheetRows(runs, speciesName)
    if (!rows.length) return say('NO RUNS TO EXPORT YET.', true)
    downloadFile(`mycol-runs-${d.today}.csv`, toCsv(rows, undefined, { bom: true }), 'text/csv;charset=utf-8')
    say(`RUN SHEET EXPORTED // ${rows.length} RUNS`)
  }
  if (!d.runs.length)
    return (
      <div className="ck-box">
        <div className="section-title">RUN SHEET</div>
        <div className="dim">NO BLOCK LOTS YET. EACH LOT LOGGED IN NEW BLOCK LOT BECOMES A RUN HERE, WITH ITS COOK, MIX, ROOMS, PICKS AND SALES SIDE BY SIDE.</div>
      </div>
    )
  return (
    <div className="lg-stack">
      <div className="cx-tiles">
        <Tile label="RUNS ON FILE" value={d.runs.length} sub={`${d.runs.filter((r) => r.final).length} GROWING DONE, ${d.runs.filter((r) => r.settled).length} WITH MONEY IN`} />
        <Tile
          label="SALES THAT NAME A LOT"
          value={a.coveragePct === null ? '--' : `${a.coveragePct.toFixed(0)}%`}
          sub={a.loose.sales ? `${a.loose.sales} SALE${a.loose.sales > 1 ? 'S' : ''} (${crc(a.loose.crc)}) NAME NO LOT: IN NO RUN` : 'EVERY SALE REACHED A RUN'}
          warn={a.coveragePct !== null && a.coveragePct < 80}
          tip="Put the lot code on each sale (NEW SALE) so its money lands on the right run."
        />
        <Tile label="MIXES LOGGED" value={d.mixes.length} sub={`${d.runs.filter((r) => r.hyd.pct !== null).length} RUNS HAVE A HYDRATION FIGURE`} onClick={() => set({ tab: 'MIXES' })} />
      </div>
      {a.unknownCodes.length > 0 && (
        <div className="ck-box">
          <div className="lg-warn-text">LOT CODES ON SALES OR WASTE THAT MATCH NO LOT KNOCKED BEFORE THAT DAY: {a.unknownCodes.join(', ')}. CHECK THE TYPING ON THOSE LINES.</div>
        </div>
      )}
      {cur && <RunCard r={cur} set={set} />}
      <div className="ck-box">
        <div className="section-title">EVERY RUN // TAP ONE TO OPEN IT</div>
        <div className="ck-fields">
          <SpeciesPick d={d} x={x} set={set} />
          <label className="ck-field">
            <span>COLUMNS</span>
            <Select value={x.group} onChange={(e) => set({ group: e.target.value as VarGroup })}>
              {VAR_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
            </Select>
          </label>
        </div>
        <div className="rc-wrap">
          <table className="lg-table rc-table">
            <thead>
              <tr>
                <th>LOT</th>
                <th>KNOCK</th>
                {vars.map((v) => <th key={v.id} title={v.label}>{v.short}</th>)}
                <th>STATE</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} tabIndex={0} className={r.id === cur?.id ? 'sel' : ''} onClick={() => set({ run: r.id === cur?.id ? null : r.id })}>
                  <td>{r.code}</td>
                  <td>{r.startDay.slice(5)}</td>
                  {vars.map((v) => {
                    const val = runValue(r, v)
                    const so = val === null ? runValueSoFar(r, v) : null
                    return <td key={v.id} className={so !== null ? 'dim' : ''} title={so !== null ? 'SO FAR: THE RUN IS NOT FINISHED' : undefined}>{val !== null ? fmtVar(v, val) : so !== null ? `${fmtVar(v, so)}*` : '-'}</td>
                  })}
                  <td>{stateOf(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="dim tiny">* = SO FAR: THE RUN IS STILL GOING, SO THE FIGURE CAN STILL CHANGE. IT IS LEFT OUT OF TRENDS, COMPARE AND PROJECT.</div>
        <div className="lg-actions">
          {runs.length > LIMIT && <button type="button" className="btn" onClick={() => setAll(!all)}>{all ? 'SHOW NEWEST ONLY' : `SHOW ALL ${runs.length}`}</button>}
          <button type="button" className="btn" onClick={exportCsv}>EXPORT RUN SHEET (CSV)</button>
        </div>
      </div>
    </div>
  )
}

function stateOf(r: Run): string {
  if (r.lot.status === 'lost') return 'LOST'
  if (r.settled) return 'DONE'
  if (r.final) return 'SELLING'
  return r.lot.status === 'incubating' ? 'INCUB' : 'FRUIT'
}

function RunCard({ r, set }: { r: Run; set: SetRuns }) {
  const row = (v: RunVar) => {
    const val = runValue(r, v)
    const so = val === null ? runValueSoFar(r, v) : null
    return (
      <tr key={v.id}>
        <td>{v.label}</td>
        <td className={so !== null ? 'dim' : ''}>{val !== null ? fmtVar(v, val) : so !== null ? `${fmtVar(v, so)} SO FAR` : '-'}{(val ?? so) !== null && v.unit && !v.crc ? ` ${v.unit}` : ''}</td>
      </tr>
    )
  }
  const hydNote = r.hyd.pct === null ? (r.hyd.link === 'NONE' ? 'NO MIX LOGGED FOR THIS COOK OR KNOCK DAY' : 'MIX LOGGED, NO WEIGHTS OR MEASURED FIGURE') : `${r.hyd.basis === 'MEASURED' ? 'MEASURED' : r.hyd.basis === 'WEIGHTS' ? 'FROM THE WEIGHTS' : 'MEASURED AND FROM WEIGHTS'}, ${r.hyd.mixes.length} MIX${r.hyd.mixes.length > 1 ? 'ES' : ''}${r.hyd.link === 'BY DAY' ? ', MATCHED BY DAY (NO COOK RUN ON THE MIX)' : ''}`
  const batches = (['subBatch', 'bagBatch', 'grainBatch'] as const)
    .map((k) => { const v = RUN_DIM.get(k)!.get(r); return v ? `${RUN_DIM.get(k)!.label.replace(' BATCH NUMBER', '')} ${v}` : null })
    .filter(Boolean)
    .join(' // ')
  const core = r.lot.knock_core_c ?? null
  return (
    <div className="ck-box">
      <div className="section-title">RUN {r.code} // {speciesName(r.species)} // {r.startDay} TO {r.endDay}</div>
      <div className="dim tiny">
        {stateOf(r)} // STRAIN {r.strain?.code ?? 'NOT SET'} // SPAWN {RUN_DIM.get('spawn')!.get(r) ?? 'NOT SET'} // GRAIN {RUN_DIM.get('grain')!.get(r) ?? 'NOT SET'} // COOK {RUN_DIM.get('cook')!.get(r) ?? 'NOT LINKED'}
      </div>
      <div className="dim tiny">HYDRATION: {hydNote}{r.hyd.squeeze ? ` // SQUEEZE TEST ${r.hyd.squeeze.toUpperCase()}` : ''}</div>
      {batches && <div className="dim tiny">BATCH NUMBERS: {batches}</div>}
      {core !== null && core > KNOCK_CORE_MAX_C && <div className="lg-warn-text tiny">BLOCK CORE WAS {core.toFixed(1)} °C AT THE KNOCK. THE CHECKLIST SAYS BELOW {KNOCK_CORE_MAX_C} °C, NEVER ABOVE {KNOCK_CORE_NEVER_C} °C.</div>}
      {!r.moveDay && r.lot.status !== 'incubating' && r.lot.status !== 'lost' && <div className="lg-warn-text tiny">NO MOVE-TO-FRUITING DAY LOGGED, SO THE ROOM COLUMNS STAY BLANK FOR THIS RUN.</div>}
      {r.cost === null && <div className="dim tiny">NO COST ON FILE FOR THIS LOT IN COST OF GOODS, SO PROFIT STAYS BLANK.</div>}
      <div className="rt-card">
        {VAR_GROUPS.map((g) => (
          <div key={g} className="rc-wrap">
            <table className="lg-table">
              <thead><tr><th colSpan={2}>{g}</th></tr></thead>
              <tbody>{RUN_VARS.filter((v) => v.group === g).map(row)}</tbody>
            </table>
          </div>
        ))}
      </div>
      <div className="lg-actions">
        <button type="button" className="btn" onClick={() => set({ run: null })}>CLOSE</button>
        <button type="button" className="btn" onClick={() => set({ tab: 'TRENDS', species: r.species })}>SEE {speciesName(r.species)} TRENDS</button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// TRENDS
// ---------------------------------------------------------------------------------------------

/** One plain sentence for a link between two columns. */
export function linkText(l: Link, xName: string, yName: string): { text: string; warn: boolean } {
  if (l.level === 'TOO FEW') return { text: `TOO FEW FINISHED RUNS TO JUDGE: ${l.n} OF ${MIN_RUNS}. ${l.need} MORE NEEDED.`, warn: false }
  if (l.level === 'FLAT') return { text: `ONE OF THE TWO NEVER CHANGES ACROSS THESE RUNS, SO NO LINK CAN BE SEEN.`, warn: false }
  const odds = oddsText(l.p)
  if (l.level === 'NONE') return { text: `NO CLEAR LINK OVER ${l.n} RUNS: LUCK ALONE WOULD GIVE A LINE LIKE THIS ${odds} TIMES.`, warn: false }
  const way = l.dir === 'up' ? 'HIGHER' : 'LOWER'
  const head = l.level === 'LIKELY' ? 'LIKELY LINK' : 'POSSIBLE LINK, NOT SURE YET'
  return { text: `${head}: MORE ${xName} GOES WITH ${way} ${yName} (${l.n} RUNS, CHANCE ${odds}). A LINK IS NOT PROOF OF CAUSE: CHECK WHAT ELSE CHANGED.`, warn: l.level === 'LIKELY' }
}

function Trends({ d, x, set }: { d: RunsData; x: RunsState; set: SetRuns }) {
  const yv = RUN_VAR.get(x.y) ?? RUN_VAR.get('be')!
  const xv = x.x === 'date' ? null : RUN_VAR.get(x.x) ?? null
  const runs = inSpecies(d.runs, x.species)
  const xOf = (r: Run, final: boolean) => (xv ? (final ? runValue(r, xv) : runValueSoFar(r, xv)) : dayNum(r.startDay))
  const done: Dot[] = []
  const open: Dot[] = []
  for (const r of runs) {
    const yf = runValue(r, yv)
    const xf = xOf(r, true)
    // Only a run whose growing is over goes into the line, even when both figures are already known.
    if (r.final && yf !== null && xf !== null) {
      done.push({ key: r.id, x: xf, y: yf, title: `${r.code} ${speciesName(r.species)}` })
      continue
    }
    const ys = runValueSoFar(r, yv)
    const xs = xOf(r, false)
    if (ys !== null && xs !== null) open.push({ key: r.id, x: xs, y: ys, title: `${r.code} ${speciesName(r.species)}`, open: true })
  }
  const fit = linFit(done)
  const link = linkOf(fit)
  const xName = xv ? xv.label : 'TIME'
  const lt = x.x === 'date' && link.level !== 'TOO FEW' && link.level !== 'FLAT' && link.level !== 'NONE'
    ? { text: `${link.level === 'LIKELY' ? 'LIKELY TREND' : 'POSSIBLE TREND, NOT SURE YET'}: ${yv.label} IS GOING ${link.dir === 'up' ? 'UP' : 'DOWN'} OVER TIME (${link.n} RUNS, CHANCE ${oddsText(link.p)}).`, warn: link.level === 'LIKELY' }
    : linkText(link, xName, yv.label)
  const slopeText = fit && fit.slope !== null && link.level !== 'TOO FEW' && link.level !== 'FLAT'
    ? x.x === 'date'
      ? `BEST-FIT LINE: ${fit.slope >= 0 ? '+' : ''}${fmtNum(yv, fit.slope * 30)} ${yv.crc ? '' : yv.unit} EVERY 30 DAYS.`
      : `BEST-FIT LINE: EACH 1 ${xv?.unit ?? ''} MORE ${xv?.label ?? ''} GOES WITH ${fit.slope >= 0 ? '+' : ''}${fmtNum(yv, fit.slope)} ${yv.crc ? '' : yv.unit} ${yv.label}.`
    : null
  const mixedSpecies = !x.species && new Set(done.map((p) => d.runs.find((r) => r.id === p.key)?.species)).size > 1
  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">TRENDS // ONE COLUMN OVER TIME, OR ONE AGAINST ANOTHER</div>
        <div className="ck-fields">
          <SpeciesPick d={d} x={x} set={set} />
          <VarPick label="UP THE SIDE (WHAT YOU WANT MORE OR LESS OF)" value={yv.id} onChange={(v) => set({ y: v })} />
          <VarPick label="ALONG THE BOTTOM" value={x.x} withDate onChange={(v) => set({ x: v })} />
        </div>
        <div className="lg-actions">
          {/* Plain words, not the run sheet's short column codes (usability review, 6 Dec 2026). */}
          {([
            ['date', 'be', 'YIELD % OVER TIME'],
            ['hydration', 'be', 'YIELD % AGAINST MIX MOISTURE'],
            ['hold190', 'contam', 'BLOCKS LOST AGAINST COOK TIME'],
            ['fruitTemp', 'daysToPick', 'DAYS TO FIRST PICK AGAINST ROOM TEMPERATURE'],
            ['fruitRh', 'kgPerBlock', 'KG PER BLOCK AGAINST ROOM HUMIDITY'],
            ['date', 'profitPerBlock', 'PROFIT PER BLOCK OVER TIME'],
          ] as const).map(([a, b, words]) => (
            <button key={`${a}-${b}`} type="button" className={`btn${x.x === a && x.y === b ? ' on' : ''}`} title={`${RUN_VAR.get(b)!.label} // ${a === 'date' ? 'KNOCK DATE' : RUN_VAR.get(a)!.label}`} onClick={() => set({ x: a, y: b })}>
              {words}
            </button>
          ))}
        </div>
      </div>
      <div className="ck-box">
        <div className="section-title">{yv.label} // {x.x === 'date' ? 'BY KNOCK DATE' : `AGAINST ${xName}`} // {x.species ? speciesName(x.species) : 'ALL SPECIES'}</div>
        {done.length + open.length === 0 ? (
          <div className="dim">NO RUN HAS BOTH FIGURES YET.{x.y === 'hydration' || x.x === 'hydration' ? ' LOG MIXES IN THE SUBSTRATE MIX LOG.' : ''}{['incTemp', 'fruitTemp', 'fruitRh', 'fruitCo2', 'incCo2'].some((k) => k === x.x || k === x.y) ? ' ROOM FIGURES COME FROM LIFE SUPPORT READINGS AND THE LOGGED MOVE DAY.' : ''}</div>
        ) : (
          <ScatterFit
            dots={[...done, ...open]}
            fit={fit}
            label={`${yv.label} against ${xName}`}
            xName={x.x === 'date' ? 'KNOCKED' : xv!.short}
            yName={yv.short}
            fmtX={x.x === 'date' ? (v) => numDay(v).slice(2) : (v) => fmtAxis(xv!, v)}
            fmtY={(v) => fmtAxis(yv, v)}
            onPick={(k) => set({ tab: 'SHEET', run: k })}
          />
        )}
        <div className={lt.warn ? 'rt-link likely' : 'rt-link'}>{lt.text}</div>
        {slopeText && <div className="dim tiny">{slopeText}</div>}
        {mixedSpecies && <div className="dim tiny">SEVERAL SPECIES ARE MIXED HERE. THEY GROW DIFFERENTLY, SO PICK ONE SPECIES FOR A FAIR READ.</div>}
        <div className="dim tiny">ONLY FINISHED RUNS COUNT TOWARD THE LINE. HOLLOW DOTS ARE STILL GROWING. A LINK IS CALLED LIKELY ONLY WHEN LUCK WOULD GIVE IT UNDER 1 TIME IN 20, AND NEVER WITH FEWER THAN {MIN_RUNS} RUNS.</div>
      </div>
    </div>
  )
}

const fmtNum = (v: RunVar, n: number) => (v.crc ? crc(n) : n.toFixed(Math.max(v.dp, Math.abs(n) < 1 ? 2 : v.dp)))
const fmtAxis = (v: RunVar, n: number) => (v.crc ? shortCrc(n) : shortNum(n))

// ---------------------------------------------------------------------------------------------
// COMPARE
// ---------------------------------------------------------------------------------------------

const BAND_VARS = RUN_VARS.filter((v) => v.group === 'INPUTS' || v.group === 'CONDITIONS')

function Compare({ d, x, set }: { d: RunsData; x: RunsState; set: SetRuns }) {
  const mv = RUN_VAR.get(x.metric) ?? RUN_VAR.get('be')!
  const runs = inSpecies(d.runs, x.species)
  const band = x.dim.startsWith('band:') ? RUN_VAR.get(x.dim.slice(5)) ?? null : null
  const dim = band ? null : RUN_DIM.get(x.dim) ?? RUN_DIM.get('species')!
  const keyOf = (r: Run): string | null => {
    if (band) {
      const v = runValueSoFar(r, band)
      return v === null ? null : bandOf(v, band.step).key
    }
    const k = dim!.get(r)
    return k && dim!.id === 'species' ? speciesName(k) : k
  }
  const sortKey = (k: string) => (band ? Number(k.split(' ')[0]) : 0)
  const groups = groupMeans(runs, keyOf, (r) => (r.final ? runValue(r, mv) : null)).sort((a, b) => (band ? sortKey(a.key) - sortKey(b.key) : (b.mean ?? 0) - (a.mean ?? 0)))
  const best = groups.filter((g) => !g.few && g.mean !== null)
  const top = best.length >= 2 ? (mv.good === 'low' ? [...best].sort((a, b) => (a.mean as number) - (b.mean as number))[0] : [...best].sort((a, b) => (b.mean as number) - (a.mean as number))[0]) : null
  const label = band ? `${band.label} (BANDS OF ${band.step} ${band.unit})` : dim!.label
  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">COMPARE // THE AVERAGE RESULT OF EACH GROUP OF RUNS</div>
        <div className="ck-fields">
          <SpeciesPick d={d} x={x} set={set} />
          <label className="ck-field">
            <span>GROUP RUNS BY</span>
            <Select value={x.dim} onChange={(e) => set({ dim: e.target.value })}>
              <optgroup label="WHAT THE RUN WAS">
                {RUN_DIMS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
              </optgroup>
              <optgroup label="A NUMBER, CUT INTO BANDS">
                {BAND_VARS.map((v) => <option key={v.id} value={`band:${v.id}`}>{v.label}</option>)}
              </optgroup>
            </Select>
          </label>
          <VarPick label="SHOW THE AVERAGE OF" value={mv.id} onChange={(v) => set({ metric: v })} />
        </div>
      </div>
      <div className="ck-box">
        <div className="section-title">{mv.label} BY {label}</div>
        {!groups.length ? (
          <div className="dim">NO FINISHED RUN HAS BOTH FIGURES YET.</div>
        ) : (
          <>
            <Columns
              data={groups.map((g) => ({ key: g.key, label: g.key.length > 10 ? `${g.key.slice(0, 9)}.` : g.key, title: `${g.key} (${g.n} RUN${g.n > 1 ? 'S' : ''})`, value: g.mean ?? 0, warn: g.few }))}
              label={`${mv.label} by ${label}`}
              fmt={(v) => fmtAxis(mv, v)}
            />
            <div className="rc-wrap">
              <table className="lg-table rc-table">
                <thead><tr><th>GROUP</th><th>RUNS</th><th>AVERAGE</th><th>LOW</th><th>HIGH</th><th></th></tr></thead>
                <tbody>
                  {groups.map((g) => (
                    <tr key={g.key}>
                      <td>{g.key}</td>
                      <td>{g.n}</td>
                      <td>{fmtVar(mv, g.mean)}</td>
                      <td>{fmtVar(mv, g.min)}</td>
                      <td>{fmtVar(mv, g.max)}</td>
                      <td className={g.few ? 'lg-warn-text' : 'dim'}>{g.few ? 'FEW RUNS' : top?.key === g.key ? (mv.good === 'low' ? 'LOWEST' : 'HIGHEST') : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="dim tiny">ONLY FINISHED RUNS COUNT. A GROUP WITH FEWER THAN {MIN_GROUP} RUNS IS MARKED FEW RUNS (AMBER): ONE ODD BATCH CAN SWING IT. GROUPS OFTEN DIFFER IN MORE THAN ONE THING (SPECIES, MONTH, ROOM), SO CHECK BEFORE CHANGING PRACTICE.</div>
          </>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// PROJECT
// ---------------------------------------------------------------------------------------------

function Project({ d, x, set }: { d: RunsData; x: RunsState; set: SetRuns }) {
  const planBlock = (sp: string) => d.plan.species.find((s) => s.key === sp)?.perBlock ?? d.plan.all.perBlock ?? null
  const p = useMemo(
    () =>
      project({
        runs: d.runs, sales: d.sales, harvests: d.harvests,
        planFor: (day) => planSplit(day),
        planCostPerBlock: planBlock,
        bookPrice: (sp) => salePrice(sp, 'fresh').price,
        lostTargetPct: d.practice.contamTargetPct,
        today: d.today,
        includePlanned: x.planned,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [d.runs, d.sales, d.harvests, d.plan, d.practice.contamTargetPct, d.today, x.planned],
  )
  return (
    <div className="lg-stack">
      <div className="cx-tiles">
        <Tile label="KG, NEXT 12 WEEKS" value={`${p.total.kg.toFixed(0)} KG`} sub={`${p.total.liveKg.toFixed(0)} FROM LOTS IN THE ROOMS, ${p.total.plannedKg.toFixed(0)} FROM PLANNED KNOCKS`} />
        <Tile label="SALES" value={shortCrc(p.total.sales)} sub="KG x SHARE SOLD x PRICE" />
        <Tile label="GROWING PROFIT" value={shortCrc(p.total.profit)} sub={`AFTER ${shortCrc(p.total.cost)} GROWING COST. FIXED COSTS ARE IN PROFIT + LOSS.`} warn={p.total.profit < 0} />
      </div>
      <div className="ck-box">
        <div className="section-title">KG EACH WEEK // NEXT 12 WEEKS</div>
        <div className="lg-actions">
          <button type="button" className={`btn${x.planned ? ' on' : ''}`} onClick={() => set({ planned: !x.planned })}>{x.planned ? 'PLANNED KNOCKS: ON' : 'PLANNED KNOCKS: OFF'}</button>
        </div>
        <Columns
          data={p.weeks.map((w) => ({ key: w.week, label: w.week.slice(5), title: `WEEK OF ${w.week}`, value: w.liveKg, alt: x.planned ? w.plannedKg : undefined }))}
          label="Projected kilos per week"
          legend={['LOTS IN THE ROOMS', x.planned ? 'PLANNED KNOCKS' : undefined]}
          fmt={(v) => `${shortNum(v)}`}
        />
        <div className="rc-wrap">
          <table className="lg-table rc-table">
            <thead><tr><th>WEEK OF</th><th>KG</th><th>SALES</th><th>COST</th><th>PROFIT</th></tr></thead>
            <tbody>
              {p.weeks.map((w) => (
                <tr key={w.week}>
                  <td>{w.week}</td>
                  <td>{w.kg.toFixed(1)}</td>
                  <td>{crc(w.sales)}</td>
                  <td>{crc(w.cost)}</td>
                  <td className={w.profit < 0 ? 'lg-warn-text' : ''}>{crc(w.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {p.noMoney.length > 0 && <div className="lg-warn-text tiny">NO PRICE OR NO COST FOR {p.noMoney.map(speciesName).join(', ')}: THEIR KILOS ARE COUNTED, THEIR MONEY IS NOT. SET A PRICE IN THE PRICE BOOK.</div>}
        {p.noFigure.length > 0 && <div className="lg-warn-text tiny">NO YIELD FIGURE FOR {p.noFigure.map(speciesName).join(', ')}: NOTHING IS PROJECTED FOR THEM.</div>}
      </div>
      <div className="ck-box">
        <div className="section-title">WHAT EACH SPECIES IS PROJECTED ON</div>
        <div className="dim tiny">YOUR RULE (6 DEC 2026): CATAWBA'S REAL FIGURES UNTIL A SPECIES HAS {MIN_RUNS} FINISHED RUNS OF YOUR OWN, THEN YOUR FARM'S AVERAGES. CATAWBA STAYS BESIDE THEM. THE HARVEST FORECAST ON STANDING ORDERS USES THE SAME RULE.</div>
        <div className="rc-wrap">
          <table className="lg-table rc-table">
            <thead><tr><th>SPECIES</th><th>USING</th><th>KG/BLK</th><th>CATAWBA</th><th>1ST PICK</th><th>LOST</th><th>₡/BLK</th><th>₡/KG</th><th>SOLD</th></tr></thead>
            <tbody>
              {p.basis.map((b) => <BasisRow key={b.species} b={b} />)}
            </tbody>
          </table>
        </div>
        {!p.basis.length && <div className="dim">NOTHING TO PROJECT: NO LOTS IN THE ROOMS{x.planned ? ' AND NO CROP PLAN' : ''}.</div>}
      </div>
    </div>
  )
}

function BasisRow({ b }: { b: SpeciesBasis }) {
  const kg = (n: number | null) => (n === null ? '-' : n.toFixed(2))
  return (
    <tr>
      <td>{speciesName(b.species)}</td>
      <td>{b.own ? `OWN (${b.ownRuns} RUNS)` : `CATAWBA (${b.ownRuns}/${b.need})`}</td>
      <td>{kg(b.fig.kgPerBlock)}{!b.own && b.ownKgPerBlock !== null ? <span className="dim"> // OWN SO FAR {kg(b.ownKgPerBlock)}</span> : null}</td>
      <td>{kg(b.catKgPerBlock)}</td>
      <td>DAY {b.fig.firstDays}</td>
      <td>{pct(b.lostPct, 1)} <span className="dim">{b.lostSrc === 'OWN' ? 'OWN' : 'TARGET'}</span></td>
      <td>{b.costPerBlock === null ? '-' : crc(b.costPerBlock)} <span className="dim">{b.costSrc}</span></td>
      <td>{b.pricePerKg === null ? '-' : crc(b.pricePerKg)} <span className="dim">{b.priceSrc === 'OWN SALES' ? 'SALES' : b.priceSrc === 'PRICE BOOK' ? 'BOOK' : ''}</span></td>
      <td>{pct(b.sellPct)} <span className="dim">{b.sellSrc === 'OWN' ? 'OWN' : ''}</span></td>
    </tr>
  )
}

/** The crop plan's bags per species for the week holding a day (the plan's own week edits included). */
const planSplit = (day: string) => weekSplit(day)

// ---------------------------------------------------------------------------------------------
// SUBSTRATE MIX LOG
// ---------------------------------------------------------------------------------------------

interface MixDraft {
  mixed_on: string
  cook: string
  recipe: string
  dry: string
  water: string
  measured: string
  method: string
  squeeze: string
  batch: string
  who: string
  notes: string
}
const emptyDraft = (today: string): MixDraft => ({ mixed_on: today, cook: '', recipe: RECIPE_DEFAULT, dry: '', water: '', measured: '', method: '', squeeze: '', batch: '', who: '', notes: '' })
const draftOf = (m: SubstrateMix): MixDraft => ({
  mixed_on: m.mixed_on, cook: m.cook_run_id ?? '', recipe: m.recipe ?? '', dry: m.dry_kg === null ? '' : String(m.dry_kg), water: m.water_l === null ? '' : String(m.water_l),
  measured: m.measured_pct === null ? '' : String(m.measured_pct), method: m.method ?? '', squeeze: m.squeeze ?? '', batch: m.batch_no ?? '', who: m.who ?? '', notes: m.notes ?? '',
})

function Mixes({ d, x, set, say }: { d: RunsData; x: RunsState; set: SetRuns; say: Say }) {
  const run = useRun(say)
  const store = useStore()
  const editing = x.mix ? d.mixes.find((m) => m.id === x.mix) ?? null : null
  const [draft, setDraft] = useState<MixDraft>(() => (editing ? draftOf(editing) : emptyDraft(d.today)))
  const [forId, setForId] = useState<string | null>(editing?.id ?? null)
  if ((editing?.id ?? null) !== forId) {
    setForId(editing?.id ?? null)
    setDraft(editing ? draftOf(editing) : emptyDraft(d.today))
  }
  const up = (p: Partial<MixDraft>) => setDraft((c) => ({ ...c, ...p }))
  const cooks = useMemo(
    () => [...d.cooks].filter((c) => c.kind === 'steam_box' || c.kind === 'megachef' || !c.kind).sort((a, b) => (b.started_at ?? '').localeCompare(a.started_at ?? '')).slice(0, 30),
    [d.cooks],
  )
  const live = mixHydration({ dry_kg: num(draft.dry), water_l: num(draft.water), measured_pct: num(draft.measured) })
  const save = async () => {
    const ok = await run(
      () => saveMix(store, {
        id: editing?.id ?? null, mixed_on: draft.mixed_on, cook_run_id: draft.cook || null, recipe: draft.recipe, dry_kg: num(draft.dry), water_l: num(draft.water),
        measured_pct: num(draft.measured), method: (draft.method || null) as MixMethod | null, squeeze: (draft.squeeze || null) as Squeeze | null, batch_no: draft.batch, who: draft.who, notes: draft.notes,
      }, d.today),
      editing ? `MIX ${draft.mixed_on} CHANGED` : `MIX ${draft.mixed_on} SAVED`,
    )
    if (ok) {
      set({ mix: null })
      setDraft(emptyDraft(d.today))
    }
  }
  const list = [...d.mixes].sort((a, b) => b.mixed_on.localeCompare(a.mixed_on) || (b.created_at ?? '').localeCompare(a.created_at ?? ''))
  const cookName = (id: string | null) => {
    const c = id ? d.cooks.find((k) => k.id === id) : null
    return c ? `${(c.started_at ?? '').slice(0, 10) || 'NO DAY'} ${(c.unit_label ?? c.kind).toUpperCase()}` : id ? 'COOK NOT FOUND' : 'NO COOK'
  }
  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">{editing ? `CHANGE THE MIX OF ${editing.mixed_on}` : 'LOG A SUBSTRATE MIX'}</div>
        <div className="dim tiny">ONE LINE PER BATCH MIXED. PICK THE STEAM COOK IT WENT INTO: EVERY LOT FROM THAT COOK GETS ITS HYDRATION. TYPE THE WEIGHTS, A MEASURED MOISTURE, THE SQUEEZE TEST, OR ANY MIX OF THEM. TARGET {TARGET_HYDRATION_PCT}% (4 LB DRY + 6 LB WATER PER 10 LB BLOCK).</div>
        <div className="ck-fields">
          <label className="ck-field"><span>DAY MIXED</span><PickInput type="date" value={draft.mixed_on} onChange={(e) => up({ mixed_on: e.target.value })} /></label>
          <label className="ck-field">
            <span>STEAM COOK</span>
            <Select value={draft.cook} onChange={(e) => up({ cook: e.target.value })}>
              <option value="">NOT LINKED (MATCHED BY DAY)</option>
              {cooks.map((c) => <option key={c.id} value={c.id}>{cookName(c.id)}</option>)}
            </Select>
          </label>
          <label className="ck-field"><span>RECIPE</span><input value={draft.recipe} maxLength={80} onChange={(e) => up({ recipe: e.target.value })} /></label>
          <label className="ck-field"><span>DRY INGREDIENTS (KG)</span><input inputMode="decimal" value={draft.dry} placeholder="AS WEIGHED" onChange={(e) => up({ dry: e.target.value })} /></label>
          <label className="ck-field"><span>WATER ADDED (L)</span><input inputMode="decimal" value={draft.water} placeholder="1 L = 1 KG" onChange={(e) => up({ water: e.target.value })} /></label>
          <label className="ck-field"><span>MEASURED MOISTURE (%)</span><input inputMode="decimal" value={draft.measured} placeholder="OPTIONAL" onChange={(e) => up({ measured: e.target.value })} /></label>
          <label className="ck-field">
            <span>HOW IT WAS MEASURED</span>
            <Select value={draft.method} onChange={(e) => up({ method: e.target.value })}>
              <option value="">NOT MEASURED</option>
              {MIX_METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}: {m.what}</option>)}
            </Select>
          </label>
          <label className="ck-field">
            <span>SQUEEZE TEST</span>
            <Select value={draft.squeeze} onChange={(e) => up({ squeeze: e.target.value })}>
              <option value="">NOT DONE</option>
              {SQUEEZES.map((s) => <option key={s.id} value={s.id}>{s.label}: {s.what}</option>)}
            </Select>
          </label>
          <label className="ck-field"><span>SUBSTRATE BATCH NUMBER</span><input value={draft.batch} maxLength={40} placeholder="AS PRINTED ON THE SACK" onChange={(e) => up({ batch: e.target.value })} /></label>
          <label className="ck-field"><span>WHO</span><input value={draft.who} maxLength={4} placeholder="INITIALS" onChange={(e) => up({ who: e.target.value })} /></label>
          <label className="ck-field wide"><span>NOTES</span><input value={draft.notes} maxLength={300} placeholder="OPTIONAL" onChange={(e) => up({ notes: e.target.value })} /></label>
        </div>
        <div className="rt-link">
          HYDRATION: {live.pct === null ? 'TYPE THE WEIGHTS OR A MEASURED FIGURE' : `${live.pct.toFixed(1)}% ${live.basis === 'MEASURED' ? '(MEASURED)' : '(FROM THE WEIGHTS)'}`}
          {live.pct !== null && Math.abs(live.pct - TARGET_HYDRATION_PCT) >= 3 ? ` // ${(live.pct - TARGET_HYDRATION_PCT).toFixed(1)} POINTS FROM THE ${TARGET_HYDRATION_PCT}% TARGET` : ''}
        </div>
        <div className="lg-actions">
          <button type="button" className="btn on" onClick={() => void save()}>{editing ? 'SAVE CHANGES' : 'SAVE MIX'}</button>
          {editing && <button type="button" className="btn" onClick={() => set({ mix: null })}>CANCEL</button>}
          {editing && <button type="button" className="btn" onClick={() => void run(() => deleteMix(store, editing.id), `MIX ${editing.mixed_on} DELETED`).then((ok) => ok && set({ mix: null }))}>DELETE</button>}
          {editing && <HistoryButton table="substrate_mixes" id={editing.id} />}
        </div>
      </div>
      <div className="ck-box">
        <div className="section-title">MIXES ON FILE // TAP ONE TO CHANGE IT</div>
        {!list.length ? (
          <div className="dim">NO MIXES YET.</div>
        ) : (
          <div className="rc-wrap">
            <table className="lg-table rc-table">
              <thead><tr><th>DAY</th><th>COOK</th><th>DRY KG</th><th>WATER L</th><th>HYDR%</th><th>SQUEEZE</th><th>WHO</th></tr></thead>
              <tbody>
                {list.map((m) => {
                  const h = mixHydration(m)
                  return (
                    <tr key={m.id} tabIndex={0} className={m.id === editing?.id ? 'sel' : ''} onClick={() => set({ mix: m.id === editing?.id ? null : m.id })}>
                      <td>{m.mixed_on}</td>
                      <td>{cookName(m.cook_run_id)}</td>
                      <td>{m.dry_kg ?? '-'}</td>
                      <td>{m.water_l ?? '-'}</td>
                      <td>{h.pct === null ? '-' : `${h.pct.toFixed(1)}${h.basis === 'MEASURED' ? ' M' : ''}`}</td>
                      <td>{m.squeeze ? m.squeeze.toUpperCase() : '-'}</td>
                      <td>{m.who ?? '-'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="dim tiny">M = MEASURED. A MEASURED FIGURE ALWAYS BEATS THE ONE WORKED OUT FROM THE WEIGHTS.</div>
      </div>
    </div>
  )
}

function Guesses() {
  return (
    <div className="ck-box">
      <div className="section-title">GUESSES WAITING FOR REVIEW</div>
      <ul className="ck-guesses">{RUN_GUESSES.map((g) => <li key={g}><Guess /> {g}</li>)}</ul>
    </div>
  )
}

import { Select } from '../components/Select'
import { cleanBatch } from '../lib/runsActions'
import { KNOCK_CORE_MAX_C, KNOCK_CORE_NEVER_C } from '../lib/runs'
import { useStationTabs } from '../nav/StationContext'
import { HistoryButton } from './History'
import { PickInput } from '../components/PickInput'
import { useMemo, useState } from 'react'
import { useApp } from '../settings/AppContext'
import { useT } from '../settings/useT'
import { useStore, useTable } from '../store/StoreContext'
import { useCargo } from '../store/useCargo'
import { speciesName } from '../store/useLedger'
import { SPECIES } from '../data/species'
import { weekLines, weekSplit } from '../data/cropplan'
import { defaultSource, isBoughtSource, sourceChoices, sourceLabel } from '../lib/spawnbuy'
import { GRADES } from '../data/ledger'
import { HazardPick } from '../components/HazardPick'
import { hazardName, type LotLoss } from '../lib/hazard'
import { addDays, notFuture, RATIO, todayIso, type BlockLot, type Culture, type GrainRun, type Strain } from '../lib/xeno'
import { lossLot, setLotStatus } from '../lib/xenoActions'
import { uuid } from '../lib/store'
import type { Harvest } from '../lib/ledger'
import type { CookRun } from '../lib/cook'
import { board, expectFor, lotLost, nextFlush, suggestCode, todayList, type BoardRow } from '../lib/mission'
import { knockFits } from '../lib/roomspace'
import { usePractice } from '../store/usePractice'
import { Confirm, Guess } from './CookParts'
import { Bulk, type BulkMode } from './MissionBulk'
import { ScanTab } from './MissionScan'
import { PhotoStrip } from '../components/PhotoStrip'
import { SplitForm } from './MissionBulk'
import { ROOM_CHOICES, roomName } from '../lib/records'
import { checkPickKg, setLotPlace } from '../lib/recordsActions'
import { useRecords } from '../store/useRecords'
import { useOrders } from '../store/useOrders'
import { EPS } from '../lib/orders'

// MISSION CONTROL: every active block lot on one board, the harvest log and the TODAY list.

export type MissionTab = 'BOARD' | 'TODAY' | 'HARVEST' | 'NEWLOT' | 'BULK' | 'SCAN' | 'GUESSES'
export const MISSION_TABS: MissionTab[] = ['BOARD', 'TODAY', 'HARVEST', 'NEWLOT', 'BULK', 'SCAN', 'GUESSES']
const TAB_LABEL: Record<MissionTab, string> = { BOARD: 'BOARD', TODAY: 'TODAY', HARVEST: 'LOG HARVEST', NEWLOT: 'NEW BLOCK LOT', BULK: 'BULK ACTIONS', SCAN: 'SCAN A LABEL', GUESSES: 'GUESSES' }
export interface MissionState {
  tab: MissionTab
  bulk: BulkMode
  /** A code or label address to read as soon as SCAN opens (a cart tag opened the app). */
  scan: string | null
}
export const MISSION_START: MissionState = { tab: 'BOARD', bulk: 'HARVEST', scan: null }
type SetMission = (p: Partial<MissionState>) => void
type Say = (t: string, warn?: boolean) => void

const INITIALS_KEY = 'mycol.initials.v1'
const getInitials = () => {
  try {
    return localStorage.getItem(INITIALS_KEY) ?? ''
  } catch {
    return ''
  }
}
const num = (s: string): number | null => {
  const n = Number(s.replace(/[,\s]/g, ''))
  return s.trim() && Number.isFinite(n) ? n : null
}
const kg1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1)

/** Everything the board and TODAY need, from the store. */
function useMission() {
  const lots = useTable<BlockLot>('block_lots')
  const losses = useTable<LotLoss>('lot_losses')
  const harvests = useTable<Harvest>('harvests')
  const cultures = useTable<Culture>('cultures')
  const grain = useTable<GrainRun>('grain_runs')
  const strains = useTable<Strain>('strains')
  const cook = useTable<CookRun>('cook_runs')
  const cargo = useCargo()
  const rows = useMemo(() => board(lots, losses, harvests), [lots, losses, harvests])
  const reorders = useMemo(() => cargo.rows.filter((r) => r.state === 'LOW' || r.state === 'OUT').map((r) => ({ id: r.item.id, name: r.item.name, state: r.state as string, weeks: r.weeks })), [cargo.rows])
  const today = useMemo(() => todayList({ rows, cultures, grain, strains, reorders }), [rows, cultures, grain, strains, reorders])
  return { lots, losses, harvests, cultures, grain, strains, cook, rows, today }
}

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

export function MissionIndex({ x, set }: { x: MissionState; set: SetMission }) {
  const { sound } = useApp()
  const { t: tt, tf } = useT()
  const m = useMission()
  const due = m.today.filter((t) => t.kind === 'MOVE' || t.kind === 'HARVEST').length
  const tabs = useStationTabs(MISSION_TABS)
  return (
    <>
      {tabs.length > 1 && <div className="section-title">{tt('MISSION CONTROL')}</div>}
      {tabs.length > 1 && <ul className="index-list">
        {tabs.map((t) => (
          <li tabIndex={0} key={t} className={x.tab === t ? 'sel' : ''} onClick={() => (sound.chirp(), set({ tab: t }))}>
            <span>{tt(TAB_LABEL[t])}</span>
            {t === 'BOARD' && <span className="k">{m.rows.length}</span>}
            {t === 'TODAY' && <span className="k">{m.today.length}</span>}
          </li>
        ))}
      </ul>}
      <div className="section-title" style={{ marginTop: 10 }}>{tt('NOW')}</div>
      <div className="lg-mini">
        <div>{tf('{n} ACTIVE LOTS', { n: m.rows.length })}</div>
        <div>{tf('{n} BLOCKS', { n: m.rows.reduce((n, r) => n + r.blocks, 0) })}</div>
        <div className={due ? 'lg-warn-text' : ''}>{due === 1 ? tt('1 LOT NEEDS ACTION') : tf('{n} LOTS NEED ACTION', { n: due })}</div>
      </div>
    </>
  )
}

export function Mission({ x, set, say, openRecord, onOpenOrders }: { x: MissionState; set: SetMission; say: Say; openRecord: (key: string, strainId: string | null) => void; onOpenOrders?: (tab: 'ORDERS' | 'FORECAST' | 'PICK') => void }) {
  const { sound } = useApp()
  const { t: tt } = useT()
  const m = useMission()
  const tabs = useStationTabs(MISSION_TABS)
  return (
    <div className="cook ledger">
      {tabs.length > 1 && <label className="ck-picker">
        <span>{tt('SHOW')}</span>
        <Select value={x.tab} onChange={(e) => (sound.chirp(), set({ tab: e.target.value as MissionTab }))}>
          {tabs.map((t) => <option key={t} value={t}>{tt(TAB_LABEL[t])}</option>)}
        </Select>
      </label>}
      {x.tab === 'BOARD' && <Board m={m} say={say} />}
      {x.tab === 'TODAY' && <Today m={m} onOpenOrders={onOpenOrders} />}
      {x.tab === 'HARVEST' && <HarvestForm m={m} say={say} />}
      {x.tab === 'NEWLOT' && <NewLot m={m} say={say} done={() => set({ tab: 'BOARD' })} />}
      {x.tab === 'BULK' && <Bulk m={m} mode={x.bulk} setMode={(b) => set({ bulk: b })} say={say} />}
      {x.tab === 'SCAN' && <ScanTab say={say} openRecord={openRecord} initial={x.scan} clearInitial={() => set({ scan: null })} />}
      {x.tab === 'GUESSES' && <Guesses />}
    </div>
  )
}

type M = ReturnType<typeof useMission>

const FLAG_CLASS: Record<string, string> = { DUE: 'lg-warn-text', LATE: 'lg-warn-text' }

function Board({ m, say }: { m: M; say: Say }) {
  if (!m.rows.length)
    return (
      <div className="ck-box">
        <div className="section-title">BOARD</div>
        <div className="dim">NO ACTIVE BLOCK LOTS. AFTER A KNOCK, OPEN NEW BLOCK LOT.</div>
      </div>
    )
  return (
    <div className="lg-stack">
      {m.rows.map((r) => <LotCard key={r.lot.id} r={r} m={m} say={say} />)}
      <div className="dim tiny">SRC: KNOCK TO FIRST HARVEST AND KG PER BLOCK = CATAWBA REAL PICKS (SPECIES FILES). MOVE WINDOW = TEXTBOOK BLOCK INCUBATION DAYS. NO FIGURE = NO DATA.</div>
    </div>
  )
}

function LotCard({ r, m, say }: { r: BoardRow; m: M; say: Say }) {
  const store = useStore()
  const run = useRun(say)
  const [lostOpen, setLostOpen] = useState(false)
  const [haz, setHaz] = useState('')
  const [n, setN] = useState('')
  const [more, setMore] = useState(false)
  const l = r.lot
  const ex = r.ex
  const move = () => run(() => store.put('block_lots', { ...l, status: 'fruiting', to_fruiting_on: todayIso(), room: 'fruiting' }), `${l.lot_code} MOVED TO FRUITING`)
  const spent = () => run(() => setLotStatus(store, l, 'spent'), `${l.lot_code} MARKED SPENT`)
  const lost = async () => {
    const blocks = num(n) ?? r.blocks
    const ok = await run(() => lossLot(store, l, m.losses, blocks, haz || null), `${blocks} BLOCKS OF ${l.lot_code} LOST: ${hazardName(haz || null)}`)
    if (ok) setLostOpen(false)
  }
  const moveTxt = r.move === 'DONE' ? `IN FRUITING${l.to_fruiting_on ? ` SINCE ${l.to_fruiting_on}` : ''}` : r.move === 'WAIT' ? `MOVE FROM ${r.moveOn} (DAY ${ex.moveOpen})` : r.move === 'DUE' ? `MOVE NOW (WINDOW DAY ${ex.moveOpen}-${ex.moveLate})` : `MOVE IS LATE (WINDOW ENDED DAY ${ex.moveLate})`
  return (
    <div className={`ck-box ${r.move === 'LATE' || r.harvestFlag === 'LATE' ? 'due' : ''}`}>
      <div className="section-title">{l.lot_code} // {speciesName(l.species_key)} // {r.blocks}{r.lost ? `/${l.bag_count}` : ''} BLOCKS</div>
      <div className="ck-fields">
        <div className="ck-field"><span>DAYS SINCE KNOCK</span><b>{r.days}</b><em>KNOCKED {l.knock_date}</em></div>
        <div className="ck-field">
          <span>FRUITING MOVE</span>
          <b className={FLAG_CLASS[r.move]}>{r.move === 'DONE' ? 'DONE' : r.move}</b>
          <em>{moveTxt}{ex.moveGuess && r.move !== 'DONE' ? ' GUESS - REVIEW' : ''}</em>
        </div>
        <div className="ck-field">
          <span>FIRST HARVEST</span>
          <b className={FLAG_CLASS[r.harvestFlag]}>{r.harvestOn ?? 'NO DATA'}</b>
          <em>{r.harvestFlag === 'NO DATA' ? 'NO FIGURE IN SOURCES' : `${r.harvestFlag}${r.harvestFlag === 'PICKING' ? (ex.flushTest ? ` // FLUSH ${r.flushesDone} // FLUSH TEST: MARK SPENT WHEN DONE` : ` // FLUSH ${r.flushesDone} OF ${ex.flushes}`) : ''} // ${ex.src}`}</em>
        </div>
        <div className="ck-field">
          <span>KG EXPECTED / LOGGED</span>
          <b>{r.expKg === null ? 'NO DATA' : kg1(r.expKg)} / {kg1(r.gotKg)}</b>
          <em>{r.expKg === null ? '' : `${Math.round((r.gotKg / r.expKg) * 100)}% OF EXPECTED`}{ex.flushTest ? ' // EXPECTED = CATAWBA ONE FLUSH' : ''}</em>
        </div>
      </div>
      <div className="lg-btns">
        {l.status === 'incubating' && <button type="button" className={`btn ${r.move === 'DUE' || r.move === 'LATE' ? 'on' : ''}`} onClick={() => void move()}>MOVE TO FRUITING</button>}
        <Confirm label="SPENT" onYes={() => void spent()} />
        <button type="button" className="btn hazard" onClick={() => setLostOpen(!lostOpen)}>LOST...</button>
        <button type="button" className={`btn ${more ? 'on' : ''}`} onClick={() => setMore(!more)}>{more ? 'LESS' : 'PLACE, SPLIT, PHOTOS'}</button>
        <HistoryButton table="block_lots" id={l.id} />
      </div>
      <div className="dim tiny">{sourceLabel(l.spawn_source) ? `SPAWN ${sourceLabel(l.spawn_source)} // ` : ''}CART {l.cart ?? 'NOT SET'} // ROOM {roomName(l.room)}{l.knocked_by ? ` // KNOCKED BY ${l.knocked_by}` : ''}{l.parent_lot_id ? ' // SPLIT FROM ANOTHER LOT' : ''}</div>
      {more && <LotMore l={l} m={m} say={say} />}
      {lostOpen && (
        <div className="ck-fields">
          <label className="ck-field"><span>BLOCKS LOST (BLANK = ALL {r.blocks})</span><input inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} placeholder={String(r.blocks)} /></label>
          <label className="ck-field"><span>WHAT WAS IT (HAZARD INDEX)</span><HazardPick value={haz} onChange={setHaz} /></label>
          <div className="ck-field"><span>&nbsp;</span><Confirm label="LOG LOSS" onYes={() => void lost()} /></div>
        </div>
      )}
    </div>
  )
}

function LotMore({ l, m, say }: { l: BlockLot; m: M; say: Say }) {
  const store = useStore()
  const run = useRun(say)
  const [cart, setCart] = useState(l.cart ?? '')
  const [room, setRoom] = useState(l.room ?? '')
  const [by, setBy] = useState(l.knocked_by ?? '')
  const [dry, setDry] = useState(l.dry_kg_per_block ? String(l.dry_kg_per_block) : '')
  const [core, setCore] = useState(l.knock_core_c != null ? String(l.knock_core_c) : '')
  const [bagBatch, setBagBatch] = useState(l.bag_batch ?? '')
  const save = () => {
    const d = dry.trim() ? num(dry) : null
    if (dry.trim() && d === null) return say('DRY KG PER BLOCK MUST BE A NUMBER.', true)
    const c = core.trim() ? num(core) : null
    if (core.trim() && c === null) return say('CORE TEMPERATURE MUST BE A NUMBER.', true)
    return void run(() => setLotPlace(store, l, { cart: cart || null, room: room || null, knocked_by: by || null, dry_kg_per_block: d, knock_core_c: c, bag_batch: bagBatch }), `${l.lot_code} PLACE SAVED`)
  }
  return (
    <div className="rc-more">
      <div className="ck-fields">
        <label className="ck-field"><span>CART</span><input value={cart} maxLength={20} onChange={(e) => setCart(e.target.value.toUpperCase())} /></label>
        <label className="ck-field">
          <span>ROOM</span>
          <Select value={room} onChange={(e) => setRoom(e.target.value)}>
            <option value="">NOT SET</option>
            {ROOM_CHOICES.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
        </label>
        <label className="ck-field"><span>KNOCKED BY (INITIALS)</span><input value={by} maxLength={4} onChange={(e) => setBy(e.target.value.toUpperCase())} /></label>
        <label className="ck-field"><span>DRY KG PER BLOCK (BLANK = 4 LB)</span><input inputMode="decimal" value={dry} placeholder="1.81" onChange={(e) => setDry(e.target.value)} /></label>
        <label className="ck-field"><span>BLOCK CORE AT THE KNOCK (°C)</span><input inputMode="decimal" value={core} placeholder="NOT TAKEN" onChange={(e) => setCore(e.target.value)} /></label>
        <label className="ck-field"><span>GROW BAG BATCH NUMBER</span><input value={bagBatch} maxLength={40} placeholder="NOT SET" onChange={(e) => setBagBatch(e.target.value)} /></label>
      </div>
      <div className="lg-btns"><button type="button" className="btn on" onClick={save}>SAVE PLACE</button></div>
      <SplitForm m={m} lot={l} say={say} />
      <PhotoStrip table="block_lots" id={l.id} say={say} />
    </div>
  )
}

function Today({ m, onOpenOrders }: { m: M; onOpenOrders?: (tab: 'ORDERS' | 'FORECAST' | 'PICK') => void }) {
  const rec = useRecords()
  const ord = useOrders(null)
  const nextOrd = useOrders(ord.nextWeek)
  const shorts = [ord, nextOrd].flatMap((o) => o.plan.filter((p) => p.status === 'SHORT').map((p) => `${speciesName(p.species).toUpperCase()} WEEK OF ${o.week}: ORDERS ${p.ordersKg.toFixed(1)} KG, FORECAST ${p.supplyKg.toFixed(1)} KG, SHORT ${p.shortKg.toFixed(1)} KG`))
  const overCap = ord.dep.rows.filter((r) => r.level === 'over')
  const fading = rec.fading.filter((f) => f.fading)
  const groups: { kind: 'MOVE' | 'HARVEST' | 'CULTURE' | 'REORDER'; title: string; empty: string }[] = [
    { kind: 'MOVE', title: 'LOTS TO MOVE TO FRUITING', empty: 'NONE DUE' },
    { kind: 'HARVEST', title: 'LOTS DUE TO HARVEST', empty: 'NONE DUE' },
    { kind: 'CULTURE', title: 'CULTURES AND GRAIN DUE (XENOGENETICS)', empty: 'ALL WITHIN LIMITS' },
    { kind: 'REORDER', title: 'REORDER (CARGO)', empty: 'NOTHING LOW' },
  ]
  return (
    <div className="lg-stack">
      {groups.map((g) => {
        const items = m.today.filter((t) => t.kind === g.kind)
        return (
          <div key={g.kind} className="ck-box">
            <div className="section-title">{g.title} // {items.length}</div>
            {items.length ? (
              <ul className="ck-guesses">
                {items.map((t, i) => <li key={i} className={t.warn ? 'lg-warn-text' : ''}>{t.text}</li>)}
              </ul>
            ) : (
              <div className="dim">{g.empty}</div>
            )}
          </div>
        )
      })}
      <div className="ck-box" data-testid="today-orders">
        <div className="section-title">STANDING ORDERS // {shorts.length + overCap.length}</div>
        {shorts.length + overCap.length ? (
          <ul className="ck-guesses">
            {shorts.map((t) => <li key={t} className="lg-warn-text">SHORT: {t}</li>)}
            {overCap.map((r) => <li key={r.buyer} className="lg-warn-text">{r.buyer.toUpperCase()} IS {r.sharePct.toFixed(0)}% OF THIS WEEK&apos;S ORDERS (CAP {ord.practice.buyerCapPct}%)</li>)}
          </ul>
        ) : (
          <div className="dim">{ord.lines.some((l) => l.kg > EPS) ? 'ORDERS COVERED FOR THIS WEEK AND NEXT' : 'NO STANDING ORDERS THIS WEEK'}</div>
        )}
        {onOpenOrders && (
          <div className="lg-btns">
            <button type="button" className="btn" onClick={() => onOpenOrders('PICK')}>OPEN PICK + PACK LIST</button>
            <button type="button" className="btn" onClick={() => onOpenOrders('FORECAST')}>OPEN HARVEST FORECAST</button>
          </div>
        )}
      </div>
      <div className="ck-box">
        <div className="section-title">FADING STRAINS (PRODUCTION RECORDS) // {fading.length}</div>
        {fading.length ? (
          <ul className="ck-guesses">
            {fading.map((f) => <li key={f.strain.id} className="lg-warn-text">{f.strain.code}: BE% DOWN {f.dropPct.toFixed(0)}% ({pctText(f.recentBe)} NOW, {pctText(f.earlierBe)} BEFORE). START A FRESH PLATE FROM THE BANK.</li>)}
          </ul>
        ) : (
          <div className="dim">NONE FADING</div>
        )}
      </div>
    </div>
  )
}
const pctText = (n: number) => `${n.toFixed(1)}%`

function HarvestForm({ m, say }: { m: M; say: Say }) {
  const store = useStore()
  const { t: tt, tf } = useT()
  const [lotId, setLotId] = useState('')
  const [flush, setFlush] = useState('')
  const [kg, setKg] = useState('')
  const [grade, setGrade] = useState<string>('A')
  const [initials, setInitials] = useState(getInitials)
  const [day, setDay] = useState(todayIso())
  const active = useMemo(() => [...m.rows].sort((a, b) => Number(b.lot.status === 'fruiting') - Number(a.lot.status === 'fruiting')), [m.rows])
  const row = active.find((r) => r.lot.id === (lotId || active[0]?.lot.id))
  const fl = num(flush) ?? (row ? nextFlush(m.harvests, row.lot.id) : 1)
  const recent = useMemo(() => [...m.harvests].sort((a, b) => b.harvested_on.localeCompare(a.harvested_on) || String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''))).slice(0, 12), [m.harvests])
  const codeOf = (id: string) => m.lots.find((l) => l.id === id)?.lot_code ?? '?'

  const save = async () => {
    const k = num(kg)
    if (!row) return say(tt('NO ACTIVE LOT. CREATE ONE FIRST.'), true)
    if (k === null || k <= 0) return say(tt('TYPE THE KG PICKED.'), true)
    if (!initials.trim()) return say(tt('TYPE YOUR INITIALS.'), true)
    if (fl < 1 || fl > 9) return say(tt('FLUSH MUST BE 1 TO 9.'), true)
    const slip = checkPickKg(k, row.lot)
    if (slip) return say(slip, true)
    try {
      notFuture(day, 'HARVEST')
      // One UNDO step and one history line, even when the pick also moves the lot to fruiting.
      await store.action(`HARVEST ${row.lot.lot_code}`, async () => {
        if (row.lot.status === 'incubating') await store.put('block_lots', { ...row.lot, status: 'fruiting', to_fruiting_on: row.lot.to_fruiting_on ?? day, room: 'fruiting' })
        await store.put('harvests', { id: uuid(), block_lot_id: row.lot.id, harvested_on: day, flush: Math.floor(fl), kg: k, grade, initials: initials.trim().toUpperCase(), notes: null, created_at: new Date().toISOString() })
      })
      try {
        localStorage.setItem(INITIALS_KEY, initials.trim().toUpperCase())
      } catch {
        // blocked storage: asked again next time
      }
      say(tf('HARVEST SAVED // {lot} FLUSH {fl} // {kg} KG // GRADE {grade}', { lot: row.lot.lot_code, fl: Math.floor(fl), kg: kg1(k), grade }) + (row.lot.status === 'incubating' ? ` // ${tt('LOT MARKED FRUITING')}` : ''))
      setKg('')
      setFlush('')
    } catch (e) {
      say(e instanceof Error ? e.message.toUpperCase() : tt('SAVE FAILED'), true)
    }
  }

  const after = row && num(kg) ? row.gotKg + (num(kg) ?? 0) : null
  return (
    <div className="lg-stack lg-sale">
      <div className="ck-box">
        <div className="section-title">{tt('LOG HARVEST')}</div>
        {!active.length ? (
          <div className="dim">{tt('NO ACTIVE LOTS. CREATE A BLOCK LOT FIRST.')}</div>
        ) : (
          <>
            <label className="ck-field">
              <span>{tt('LOT')}</span>
              <Select value={row?.lot.id ?? ''} onChange={(e) => (setLotId(e.target.value), setFlush(''))}>
                {active.map((r) => <option key={r.lot.id} value={r.lot.id}>{r.lot.lot_code} {speciesName(r.lot.species_key)} // {r.lot.status.toUpperCase()}</option>)}
              </Select>
            </label>
            <div className="ck-fields ck-quick">
              <label className="ck-field"><span>{tt('KG')}</span><input inputMode="decimal" autoFocus value={kg} placeholder="0.0" onChange={(e) => setKg(e.target.value)} /></label>
              <label className="ck-field"><span>{tt('FLUSH')}</span><input inputMode="numeric" value={flush} placeholder={String(fl)} onChange={(e) => setFlush(e.target.value)} /></label>
              <label className="ck-field"><span>{tt('INITIALS')}</span><input value={initials} maxLength={4} onChange={(e) => setInitials(e.target.value.toUpperCase())} /></label>
            </div>
            <div className="ck-field">
              <span>{tt('GRADE')} <Guess /></span>
              <div className="lg-btns">
                {GRADES.map((g) => <button key={g} type="button" className={`btn ${grade === g ? 'on' : ''}`} onClick={() => setGrade(g)}>{g}</button>)}
              </div>
            </div>
            <label className="ck-field"><span>{tt('DAY')}</span><PickInput type="date" value={day} onChange={(e) => setDay(e.target.value || todayIso())} /></label>
            {row && (
              <div className="dim">
                {row.expKg === null ? tt('EXPECTED KG: NO DATA') : `${tf('EXPECTED {e} KG ALL FLUSHES // LOGGED {g}', { e: kg1(row.expKg), g: kg1(row.gotKg) })}${after !== null ? ` -> ${kg1(after)} (${Math.round((after / row.expKg) * 100)}%)` : ''}`}
              </div>
            )}
            <button type="button" className="btn on" onClick={() => void save()}>{tt('SAVE HARVEST')}</button>
          </>
        )}
      </div>
      <div className="ck-box">
        <div className="section-title">{tt('RECENT PICKS // LEDGER AND TRADE USE THESE KG')}</div>
        {recent.length ? (
          <table className="lg-table">
            <thead><tr><th>{tt('DAY')}</th><th>{tt('LOT')}</th><th>FL</th><th>KG</th><th>GR</th><th>{tt('BY')}</th><th /></tr></thead>
            <tbody>
              {recent.map((h) => (
                <tr key={h.id}>
                  <td>{h.harvested_on}</td><td>{codeOf(h.block_lot_id)}</td><td>{h.flush}</td><td>{kg1(Number(h.kg))}</td><td>{h.grade ?? ''}</td><td>{h.initials ?? ''}</td>
                  <td><Confirm label={tt('DEL')} onYes={() => void store.del('harvests', h.id).then(() => say(tt('PICK DELETED')))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="dim">{tt('NOTHING LOGGED YET.')}</div>
        )}
      </div>
    </div>
  )
}

function NewLot({ m, say, done }: { m: M; say: Say; done: () => void }) {
  const store = useStore()
  const practice = usePractice()
  const species = useMemo(() => SPECIES.filter((s) => s.cat || s.plan), [])
  const [sp, setSp] = useState('blue-oyster')
  const [knock, setKnock] = useState(todayIso())
  const [strainId, setStrainId] = useState('')
  const [grainId, setGrainId] = useState('')
  const [cookId, setCookId] = useState('')
  // The spawn line: white and grey oyster are one species file, so the lot records which spawn it was knocked with.
  // undefined = follow the plan (first line of the species not logged yet that day); '' = not set.
  const [srcPick, setSrcPick] = useState<string | undefined>(undefined)
  const weekPlan = weekLines(knock)
  const choices = sourceChoices(sp, weekPlan)
  const source = srcPick ?? defaultSource(sp, weekPlan, m.lots.filter((l) => l.knock_date === knock))
  const bought = isBoughtSource(source)
  const planned = (() => {
    const line = choices.find((c) => c.source === source)?.planned
    const b = line ?? (source ? null : weekSplit(knock).find((x) => x.key === sp)?.bags ?? null)
    return b ? Math.round(b) : null
  })()
  const [blocks, setBlocks] = useState('')
  const [code, setCode] = useState('')
  const [notes, setNotes] = useState('')
  const [cart, setCart] = useState('')
  const [by, setBy] = useState(getInitials)
  const [core, setCore] = useState('')
  const [bagBatch, setBagBatch] = useState('')
  const autoCode = suggestCode(sp, knock, m.lots)
  const n = num(blocks) ?? planned ?? 0
  const strains = m.strains.filter((s) => s.species_key === sp && s.active !== false)
  const grain = m.grain.filter((g) => g.generation === 'G2' && (strainId ? g.strain_id === strainId : strains.some((s) => s.id === g.strain_id)) && !['used_up', 'discarded', 'contaminated'].includes(g.status))
  const cooks = [...m.cook].sort((a, b) => (b.started_at ?? b.created_at ?? '').localeCompare(a.started_at ?? a.created_at ?? '')).slice(0, 15)
  const finalCode = (code || autoCode).toUpperCase().trim()
  const dup = m.lots.some((l) => l.lot_code.toUpperCase() === finalCode && l.knock_date === knock)
  const ex = expectFor(sp)
  // Room space: live blocks already in incubation plus these, against the spaces set in PRODUCTION SEQUENCE.
  const incNow = m.lots.filter((l) => l.status === 'incubating').reduce((t, l) => t + Math.max(0, l.bag_count - lotLost(m.losses, l.id)), 0)
  const full = knockFits(Math.floor(n), incNow, practice.roomIncBlocks)

  const save = async () => {
    if (!finalCode) return say('TYPE A LOT CODE.', true)
    if (dup) return say(`LOT ${finalCode} ALREADY EXISTS FOR ${knock}.`, true)
    if (!(n > 0)) return say('TYPE HOW MANY BLOCKS.', true)
    const coreC = core.trim() ? num(core) : null
    if (core.trim() && (coreC === null || coreC < 5 || coreC > 60)) return say('CORE TEMPERATURE AT THE KNOCK MUST BE 5 TO 60 °C.', true)
    const now = new Date().toISOString()
    const strain = m.strains.find((s) => s.id === (strainId || grain.find((g) => g.id === grainId)?.strain_id)) ?? null
    const row: BlockLot = {
      id: uuid(),
      lot_code: finalCode,
      species_key: sp,
      strain_id: strain?.id ?? null,
      grain_run_id: grainId || null,
      g2_bags_used: grainId ? Math.ceil(n / RATIO.blocksPerG2) : null,
      cook_run_id: cookId || null,
      bag_count: Math.floor(n),
      knock_date: knock,
      status: 'incubating',
      notes: notes.trim() || null,
      cart: cart.trim() ? cart.trim().toUpperCase() : null,
      room: 'incubation',
      knocked_by: by.trim() ? by.trim().toUpperCase().slice(0, 4) : null,
      spawn_source: source || null,
      knock_core_c: coreC === null ? null : Math.round(coreC * 10) / 10,
      bag_batch: cleanBatch(bagBatch),
      created_at: now,
      updated_at: now,
    }
    try {
      await store.put('block_lots', row)
      say(`LOT ${finalCode} LOGGED // ${row.bag_count} BLOCKS // MOVE FROM ${addDays(knock, ex.moveOpen)}`)
      setBlocks('')
      setCode('')
      setNotes('')
      setCore('')
      done()
    } catch (e) {
      say(e instanceof Error ? e.message.toUpperCase() : 'SAVE FAILED', true)
    }
  }

  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">NEW BLOCK LOT (AFTER THE KNOCK)</div>
        <div className="ck-fields">
          <label className="ck-field">
            <span>SPECIES</span>
            <Select value={sp} onChange={(e) => (setSp(e.target.value), setSrcPick(undefined), setStrainId(''), setGrainId(''), setCode(''))}>
              {species.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </label>
          <label className="ck-field">
            <span>SPAWN LINE</span>
            <Select value={source} onChange={(e) => (setSrcPick(e.target.value), setBlocks(''))}>
              <option value="">NOT SET</option>
              {choices.map((c) => <option key={c.source} value={c.source}>{c.label}</option>)}
            </Select>
            <em>{!source ? 'WHICH SPAWN THE BLOCKS WERE KNOCKED WITH' : bought ? 'BOUGHT SPAWN: NO GRAIN RUN NEEDED' : 'SPAWN MADE HERE: PICK THE GRAIN RUN BELOW'}</em>
          </label>
          <label className="ck-field"><span>KNOCK DAY</span><PickInput type="date" value={knock} onChange={(e) => (setKnock(e.target.value || todayIso()), setCode(''))} /></label>
          <label className="ck-field">
            <span>BLOCKS</span>
            <input inputMode="numeric" value={blocks} placeholder={planned ? String(planned) : '0'} onChange={(e) => setBlocks(e.target.value)} />
            <em>{planned ? `THIS WEEK'S PLAN (SEQUENCE): ${planned}` : 'NOT IN THE CROP PLAN, TYPE IT'}</em>
          </label>
          <label className="ck-field">
            <span>LOT CODE</span>
            <input value={code} placeholder={autoCode} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <em className={dup ? 'lg-warn-text' : ''}>{dup ? 'ALREADY USED THAT DAY' : 'SPECIES LETTER + KNOCK MMDD'}</em>
          </label>
        </div>
        <div className="ck-fields">
          <label className="ck-field">
            <span>STRAIN</span>
            <Select value={strainId} onChange={(e) => (setStrainId(e.target.value), setGrainId(''))}>
              <option value="">NOT SET</option>
              {strains.map((s) => <option key={s.id} value={s.id}>{s.code}{s.name ? ` ${s.name}` : ''}</option>)}
            </Select>
          </label>
          <label className="ck-field">
            <span>GRAIN RUN (G2)</span>
            <Select value={grainId} onChange={(e) => (setGrainId(e.target.value), e.target.value && choices.some((c) => c.source === `own-${sp}`) ? setSrcPick(`own-${sp}`) : undefined)}>
              <option value="">NOT SET</option>
              {grain.map((g) => <option key={g.id} value={g.id}>{g.label ?? `G2 ${g.inoculated_on}`}{g.grain_mix ? ` // ${g.grain_mix}` : ''} // {g.bag_count - (g.bags_lost || 0)} BAGS</option>)}
            </Select>
          </label>
          <label className="ck-field">
            <span>COOK RUN (STEAM)</span>
            <Select value={cookId} onChange={(e) => setCookId(e.target.value)}>
              <option value="">NOT SET</option>
              {cooks.map((c) => <option key={c.id} value={c.id}>{(c.started_at ?? c.created_at ?? '').slice(0, 10)} {c.unit_label ?? c.kind.toUpperCase()}{c.bag_count ? ` // ${c.bag_count} BAGS` : ''}</option>)}
            </Select>
          </label>
        </div>
        <div className="ck-fields">
          <label className="ck-field"><span>CART (OPTIONAL)</span><input value={cart} maxLength={20} placeholder="C-07" onChange={(e) => setCart(e.target.value.toUpperCase())} /></label>
          <label className="ck-field"><span>KNOCKED BY (INITIALS)</span><input value={by} maxLength={4} onChange={(e) => setBy(e.target.value.toUpperCase())} /></label>
          <label className="ck-field"><span>NOTES</span><input value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        </div>
        <div className="ck-fields">
          <label className="ck-field">
            <span>BLOCK CORE AT THE KNOCK (°C)</span>
            <input inputMode="decimal" value={core} placeholder="INFRARED" onChange={(e) => setCore(e.target.value)} />
            <em className={(num(core) ?? 0) > KNOCK_CORE_MAX_C ? 'lg-warn-text' : ''}>{(num(core) ?? 0) > KNOCK_CORE_NEVER_C ? `OVER ${KNOCK_CORE_NEVER_C} °C: TOO HOT TO KNOCK` : (num(core) ?? 0) > KNOCK_CORE_MAX_C ? `OVER ${KNOCK_CORE_MAX_C} °C: LET THEM COOL` : `BELOW ${KNOCK_CORE_MAX_C} °C, NEVER ABOVE ${KNOCK_CORE_NEVER_C} °C`}</em>
          </label>
          <label className="ck-field"><span>GROW BAG BATCH NUMBER</span><input value={bagBatch} maxLength={40} placeholder="AS PRINTED ON THE BOX" onChange={(e) => setBagBatch(e.target.value)} /></label>
        </div>
        <div className="dim">
          EXPECT MOVE FROM {addDays(knock, ex.moveOpen)}{ex.moveGuess ? ' (GUESS)' : ''}, FIRST HARVEST {ex.firstDays === null ? 'NO DATA' : addDays(knock, ex.firstDays)}.
        </div>
        {full && <div className="lg-warn" data-testid="room-full">{full} THE LOT STILL SAVES.</div>}
        <button type="button" className="btn on" onClick={() => void save()}>LOG BLOCK LOT</button>
      </div>
    </div>
  )
}

const GUESS_LIST = [
  'Move-to-fruiting window: species without a stated block incubation range use 14 days (golden, pink, phoenix, comb tooth, king and others).',
  'Flushes: every species is IN TEST until you commit a count in PRODUCTION RECORDS > FLUSH TEST (your call, 6 Nov 2026). A lot in test stays open for up to 4 flushes; mark it SPENT when the blocks stop.',
  'Expected kg uses Catawba lb per block for ALL flushes, times surviving blocks. Your own yields replace it as picks are logged.',
  'Harvest grades A or SECONDS (your call, 6 Nov 2026; same as TRADE).',
  'Lot codes use Catawba letters (your call, 6 Nov 2026): B, L, CT, Y golden, X phoenix, PK, BK, KG, C, P, GF maitake; SH, RS, CM are ours. A second lot of the same species on one day gets -2.',
  'A harvest logged on a lot still marked incubating moves it to fruiting automatically.',
  'Block count prefilled from the species share of the 130-bag week; the split itself is still unconfirmed.',
  'A new lot starts in the INCUBATION room; moving it to fruiting (or its first pick) sets the room to FRUITING. Change either in PLACE, SPLIT, PHOTOS.',
  'Bulk actions: a harvest session uses ONE grade for all its lots; CHANGE MANY LOTS > MARK LOST logs every live block of each ticked lot as lost; every bulk button is ONE undo step.',
  'Split a lot: only before its first pick, never all the blocks. The new lot is named with -S1, -S2 ... and keeps the same knock day, strain, grain run and steam run.',
  'Photos are shrunk to 960 px (JPEG) and kept inside the app data, so they travel with backups. 24 photos per record.',
  'Cart tags: a cart is just a name on the lots (C-07). Scanning the tag lists the lots that are still incubating or fruiting.',
]
function Guesses() {
  return (
    <div className="ck-box">
      <div className="section-title">GUESSES WAITING FOR REVIEW</div>
      <ul className="ck-guesses">{GUESS_LIST.map((g) => <li key={g}><Guess /> {g}</li>)}</ul>
    </div>
  )
}


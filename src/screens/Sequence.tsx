import { useEffect, useRef, useState } from 'react'
import { useApp } from '../settings/AppContext'
import { TypeText } from '../components/TypeText'
import { bySpecies, lineSpecies, usePlan } from '../data/cropplan'
import { useTable } from '../store/StoreContext'
import { pipeline } from '../lib/overview'
import { planLoad, roomSpace, spaceWarnings } from '../lib/roomspace'
import type { BlockLot } from '../lib/xeno'
import type { LotLoss } from '../lib/hazard'
import { PracticeFields } from './XenoBank'
import { nextKnockDay, todayIso } from '../lib/xeno'
import { CART_BLOCKS, CART_LEVELS, CART_PER_LEVEL, parseCalc, total, type CalcSettings, type CalcState } from '../lib/spawncalc'
import type { PlanLine } from '../data/spawnsources'
import { sourceById } from '../data/spawnsources'
import { SpawnCalc } from './SpawnCalc'
import { useCargo } from '../store/useCargo'
import { runLines } from '../lib/stockplan'
import { lineRows, spawnNeed } from '../lib/spawnbuy'
import { bookRun } from '../lib/cargoActions'
import { fmtQty, nextRunRef } from '../lib/cargo'
import { bookedToday, runNote, runStock } from '../lib/runplanView'
import { usePractice } from '../store/usePractice'
import { ScheduleBox } from './ScheduleBox'

// Steam cart: 25 blocks a level x 6 levels = 150 (Joseph, 21 Nov 2026, real 10 lb bag size).
const CART_BAGS = CART_BLOCKS
const TIERS = CART_LEVELS // schematic only. Real rack spacing is not in the sources.
const SLOTS = CART_PER_LEVEL
const CALC_KEY = 'mycol.spawncalc.v1'
const STEAM_HOLD_H = 4 // confirmed by Joseph 5 Nov 2026

// One phosphor colour per screen, so species are told apart by fill pattern.
const PATTERNS = ['solid', 'hatch', 'dots', 'cross', 'rows', 'checker', 'diag', 'ring', 'frame', 'bars', 'zig', 'grid', 'sparse', 'half']

type Phase = 'idle' | 'allocate' | 'load' | 'seal' | 'steam' | 'done'
const PHASES: { id: Phase; label: string; ms: number }[] = [
  { id: 'allocate', label: 'ALLOCATE BAGS TO SPECIES', ms: 1400 },
  { id: 'load', label: 'LOAD CART', ms: 4200 },
  { id: 'seal', label: 'ROLL IN AND SEAL STEAM BOX', ms: 1500 },
  { id: 'steam', label: `STEAM HOLD ${STEAM_HOLD_H}:00 H (TIME COMPRESSED)`, ms: 3600 },
]

function Defs() {
  return (
    <defs>
      <pattern id="p-hatch" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4L4 0" stroke="currentColor" strokeWidth="1" /></pattern>
      <pattern id="p-dots" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="currentColor" /></pattern>
      <pattern id="p-cross" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0L4 4M4 0L0 4" stroke="currentColor" strokeWidth="0.8" /></pattern>
      <pattern id="p-rows" width="4" height="3" patternUnits="userSpaceOnUse"><path d="M0 1.5H4" stroke="currentColor" strokeWidth="1" /></pattern>
      <pattern id="p-checker" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="3" height="3" fill="currentColor" /><rect x="3" y="3" width="3" height="3" fill="currentColor" /></pattern>
      <pattern id="p-diag" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0L6 6" stroke="currentColor" strokeWidth="1.4" /></pattern>
      <pattern id="p-bars" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M1 0V4" stroke="currentColor" strokeWidth="1.2" /></pattern>
      <pattern id="p-zig" width="6" height="4" patternUnits="userSpaceOnUse"><path d="M0 3L3 1L6 3" stroke="currentColor" strokeWidth="0.9" fill="none" /></pattern>
      <pattern id="p-grid" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0H4M0 0V4" stroke="currentColor" strokeWidth="0.7" /></pattern>
      <pattern id="p-sparse" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="0.9" fill="currentColor" /></pattern>
    </defs>
  )
}

function fillFor(pat: string): { fill: string; stroke?: boolean } {
  if (pat === 'solid') return { fill: 'currentColor' }
  if (['ring', 'frame'].includes(pat)) return { fill: 'none', stroke: true }
  if (pat === 'half') return { fill: 'url(#p-rows)' }
  return { fill: `url(#p-${pat})` }
}

function Cart({ slots, loaded, sealed, steam }: { slots: { pat: string }[]; loaded: number; sealed: number; steam: number }) {
  const W = 330
  const H = 18 + TIERS * 32 + 22
  const gx = 2
  const x0 = 22
  const bw = (W - 20 - 2 * 12 - (SLOTS - 1) * gx) / SLOTS // bags always fit inside the box outline
  const bh = 24
  const y0 = 18
  return (
    <svg className="seq-cart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Steam box cart loading with bags">
      <Defs />
      {/* steam box outline: door end open until sealed */}
      <rect x="10" y="6" width={W - 20} height={H - 22} className="seq-box" fill="none" />
      <path d={`M10 ${H - 16}H${W - 10}`} className="seq-floor" />
      <circle cx="30" cy={H - 7} r="5" className="seq-wheel" fill="none" />
      <circle cx={W - 30} cy={H - 7} r="5" className="seq-wheel" fill="none" />
      {Array.from({ length: TIERS }).map((_, t) => (
        <g key={t}>
          <path d={`M${x0 - 6} ${y0 + (t + 1) * (bh + 8) - 4}H${W - 20}`} className="seq-shelf" />
          {Array.from({ length: SLOTS }).map((__, c) => {
            const idx = t * SLOTS + c
            const s = slots[idx]
            const on = idx < loaded && s
            const f = s ? fillFor(s.pat) : { fill: 'none' }
            return (
              <rect
                key={c}
                x={x0 + c * (bw + gx)}
                y={y0 + t * (bh + 8) + 4}
                width={bw}
                height={bh}
                rx="2"
                className={`seq-bag ${on ? 'on' : ''} ${idx === loaded - 1 && loaded < slots.length ? 'newest' : ''} ${s?.pat === 'ring' || s?.pat === 'frame' ? 'stroke' : ''}`}
                fill={on ? f.fill : 'none'}
              />
            )
          })}
        </g>
      ))}
      {/* sealing door sweeps in from the right */}
      <rect x={W - 20 - (sealed * 12)} y="6" width={sealed * 12} height={H - 22} className="seq-door" />
      {steam > 0 &&
        Array.from({ length: 6 }).map((_, i) => (
          <path key={i} d={`M${40 + i * 48} ${H - 20}q6 -10 0 -20t0 -20`} className="seq-steam" style={{ animationDelay: `${i * 0.35}s`, opacity: Math.min(1, steam * 1.5) }} />
        ))}
    </svg>
  )
}

function Bar({ label, p, state, keep }: { label: string; p: number; state: 'wait' | 'run' | 'ok'; keep?: boolean }) {
  const cells = 30
  const on = Math.round(p * cells)
  return (
    <div className={`seq-bar ${state} ${keep ? 'keep' : ''}`}>
      <span className="seq-bar-l">{label}</span>
      <span className="seq-bar-t" aria-hidden>
        {Array.from({ length: cells }).map((_, i) => <i key={i} className={i < on ? 'on' : ''} />)}
      </span>
      <span className="seq-bar-n">{state === 'wait' ? 'STANDBY' : state === 'ok' ? 'COMPLETE' : `${Math.round(p * 100)}%`}</span>
    </div>
  )
}

/** Will this week's blocks fit on the racks? Live blocks now, and the plan knocked every week, against the spaces. */
function RoomSpaceBox({ lines }: { lines: PlanLine[] }) {
  const practice = usePractice()
  const lots = useTable<BlockLot>('block_lots')
  const losses = useTable<LotLoss>('lot_losses')
  const lost = new Map<string, number>()
  for (const l of losses) lost.set(l.block_lot_id, (lost.get(l.block_lot_id) ?? 0) + Number(l.bag_count))
  const live = pipeline(lots, lost, todayIso())
  const rows = roomSpace({ incubation: practice.roomIncBlocks, fruiting: practice.roomFruitBlocks }, { incubation: live.incubating, fruiting: live.fruiting }, planLoad(bySpecies(lines.filter((l) => l.blocks > 0))))
  const warns = spaceWarnings(rows)
  return (
    <div className="cg-run" data-testid="room-space">
      <table className="pl-table">
        <thead><tr><th>ROOM</th><th>IN IT NOW</th><th>THIS PLAN EVERY WEEK</th><th>SPACES</th><th>FITS?</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.room}>
              <td>{r.label}</td>
              <td className={r.nowState === 'OVER' ? 'warn' : ''}>{r.now}</td>
              <td className={r.planState === 'OVER' ? 'warn' : ''}>{r.plan}</td>
              <td>{r.cap > 0 ? r.cap : 'NOT SET'}</td>
              <td className={r.planState === 'OVER' || r.nowState === 'OVER' ? 'warn' : ''}>{r.cap > 0 ? (r.planState === 'OVER' || r.nowState === 'OVER' ? 'TOO MANY' : r.planState === 'TIGHT' ? 'TIGHT' : 'YES') : 'NO CHECK'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {warns.map((w) => <div key={w} className="warn tiny">{w}</div>)}
      {rows.some((r) => r.cap === 0) && <div className="tiny dim">NO CHECK WHERE THE SPACES ARE NOT SET. COUNT THE BLOCK SPACES ON THE RACKS AND TYPE THE NUMBER BELOW.</div>}
      <div className="tiny dim">THIS PLAN EVERY WEEK = THE FULLEST MOMENT ONCE THIS RUN IS KNOCKED WEEK AFTER WEEK: WEEKS A BLOCK STAYS IN THE ROOM (ROUNDED UP) X BAGS A WEEK. DAYS IN INCUBATION = MIDDLE OF THE TEXTBOOK MOVE WINDOW. DAYS IN FRUITING = CATAWBA KNOCK TO LAST PICK, LESS THOSE DAYS. FRUITING SPACES START AT THE TEXTBOOK CEILING FOR A 40 FT CONTAINER (13 RACKS X 50 = 650).</div>
      <PracticeFields keys={['roomIncBlocks', 'roomFruitBlocks']} title="ROOM SPACES" />
    </div>
  )
}

export function Sequence({ onOpenCargo, onOpenCalendar, onOpenRamp }: { onOpenCargo: () => void; onOpenCalendar: () => void; onOpenRamp: () => void }) {
  const { sound } = useApp()
  const cargo = useCargo()
  const practice = usePractice()
  const [booked, setBooked] = useState<{ ref: string; n: number; missing: string[]; warn?: boolean } | null>(null)
  const plan = usePlan()
  const knockDay = nextKnockDay(todayIso())
  const [calc, setCalc] = useState<CalcState>(() => {
    try {
      return parseCalc(localStorage.getItem(CALC_KEY))
    } catch {
      return parseCalc(null)
    }
  })
  const lines: PlanLine[] = calc.draft ?? plan.lines
  const onCalc = (draft: PlanLine[] | null, settings?: CalcSettings) => {
    const next = { settings: settings ?? calc.settings, draft }
    setCalc(next)
    try {
      localStorage.setItem(CALC_KEY, JSON.stringify(next))
    } catch {
      /* private mode */
    }
  }
  const [phase, setPhase] = useState<Phase>('idle')
  const [p, setP] = useState(0)
  const raf = useRef(0)
  const soundOn = useRef(false)
  const stageRef = useRef<HTMLDivElement>(null)

  const bags = total(lines)
  const carts = Math.max(1, Math.ceil(bags / CART_BAGS))
  const lastCart = bags - (carts - 1) * CART_BAGS

  // block-by-block order for ONE cart, line by line. Cart 1 shown; further carts carry the rest.
  const perCart = Math.min(bags, CART_BAGS)
  const slots: { pat: string }[] = []
  lines.forEach((l, i) => {
    for (let k = 0; k < l.blocks && slots.length < CART_BAGS; k++) slots.push({ pat: PATTERNS[i % PATTERNS.length] })
  })
  while (slots.length < CART_BAGS) slots.push({ pat: '' })

  const stopSound = () => {
    if (soundOn.current) {
      sound.endData()
      soundOn.current = false
    }
  }
  useEffect(() => () => { cancelAnimationFrame(raf.current); stopSound() }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => {
    if (!lines.length || bags < 1 || phase === 'allocate' || phase === 'load' || phase === 'seal' || phase === 'steam') return
    cancelAnimationFrame(raf.current)
    let i = 0
    let t0 = performance.now()
    sound.whoosh()
    sound.beginData()
    soundOn.current = true
    setPhase(PHASES[0].id)
    setP(0)
    window.setTimeout(() => stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
    const tick = (now: number) => {
      const ph = PHASES[i]
      const f = Math.min(1, (now - t0) / ph.ms)
      setP(f)
      if (f >= 1) {
        i++
        if (i >= PHASES.length) {
          stopSound()
          setPhase('done')
          sound.granted()
          return
        }
        sound.chirp()
        setPhase(PHASES[i].id)
        t0 = now
        setP(0)
      }
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }
  const reset = () => {
    cancelAnimationFrame(raf.current)
    stopSound()
    setPhase('idle')
    setP(0)
  }

  const idx = PHASES.findIndex((x) => x.id === phase)
  const prog = (k: number) => (phase === 'done' || idx > k ? 1 : idx === k ? p : 0)
  const state = (k: number): 'wait' | 'run' | 'ok' => (phase === 'done' || idx > k ? 'ok' : idx === k ? 'run' : 'wait')
  const running = phase !== 'idle' && phase !== 'done'
  const loaded = phase === 'idle' ? 0 : phase === 'allocate' ? 0 : phase === 'load' ? Math.floor(p * perCart) : perCart
  const sealed = phase === 'seal' ? p : idx > 2 || phase === 'done' ? 1 : 0
  const steam = phase === 'steam' ? p : phase === 'done' ? 1 : 0

  const lock = running

  return (
    <div className="planner seq">
      <div className="section-title">PRODUCTION SEQUENCE</div>
      {phase !== 'idle' && (
        <div className={`seq-stage ${phase === 'done' ? 'finished' : ''}`} ref={stageRef}>
          <div className="seq-abort">{running && <button onClick={reset}>ABORT</button>}</div>
          <div className="section-title">STEAM BOX // CART 1 OF {carts} // {perCart} BAGS // ~{Math.round(perCart * 10 * 0.4536)} KG</div>
          <Cart slots={slots} loaded={loaded} sealed={sealed} steam={steam} />
          <div className="seq-bars">
            {PHASES.map((ph, k) => <Bar key={ph.id} label={ph.label} p={prog(k)} state={state(k)} />)}
            <Bar keep label="BAGS LOADED" p={perCart ? loaded / perCart : 0} state={phase === 'done' ? 'ok' : loaded ? 'run' : 'wait'} />
          </div>
          <div className="tiny dim">SCHEMATIC, NOT TO SCALE. TIER SPACING IS NOT IN THE SOURCES. CART {CART_BAGS} X 10 LB BAGS (STEAM BOX REV D).</div>
          {phase === 'done' && <TypeText group={3} lines={[`SEQUENCE COMPLETE. ${bags} BAGS IN ${carts} LOAD${carts > 1 ? 'S' : ''}. STEAM HOLD ${STEAM_HOLD_H} H.`, { text: 'ANIMATION ONLY. THIS DOES NOT CONTROL THE BOILER OR LOG A COOK.', cls: 'dim' }]} />}
        </div>
      )}
      <ScheduleBox today={todayIso()} onCalendar={onOpenCalendar} onRamp={onOpenRamp} />
      <div className="section-title" style={{ marginTop: 10 }}>THE USUAL SPLIT // CART LOAD AND SPECIES</div>
      <TypeText group={3} className="dim" lines={['SET THE USUAL CART LOAD AND SPECIES BELOW. WEEKS THE RAMP OR THE SCHEDULE SETS USE THEIR OWN NUMBERS. THE SPAWN ORDER, COST AND HARVEST FOLLOW. THEN INITIATE.']} />
      <SpawnCalc lines={lines} settings={calc.settings} plan={plan} knockDay={knockDay} lock={lock} onChange={onCalc} />
      <div className="tiny dim" style={{ marginTop: 6 }}>{carts > 1 ? `${carts} CART LOADS OF ${CART_BAGS} (LAST ${lastCart}). ` : ''}SPECIES IN THIS RUN: {lines.filter((l) => l.blocks > 0).map((l) => `${l.blocks} ${sourceById(l.source)?.label ?? lineSpecies(l)}`).join(', ') || 'NONE'}.</div>

      <div className="section-title" style={{ marginTop: 10 }}>ROOM SPACE // WILL {bags} BAGS A WEEK FIT?</div>
      <RoomSpaceBox lines={lines} />

      <div className="section-title" style={{ marginTop: 10 }}>STOCK USED // {bags} BAGS</div>
      {(() => {
        // Blocks on bought spawn book kilos of SPAWN; only blocks on spawn made here book grain and spawn bags.
        const need = spawnNeed(lineRows(lines), calc.settings)
        const use = runLines(bags, { form: cargo.prefs.form, soyShare: cargo.prefs.soyShare, split: need.own, spareMasters: practice.spareMasters, bought: { blocks: need.boughtBlocks, kg: need.boughtKg } })
        const today = new Date().toISOString().slice(0, 10)
        const already = bookedToday(cargo.moves, bags, today)
        const rowsFor = runStock(use, cargo.items, cargo.moves)
        const short = rowsFor.filter((r) => r.short)
        const note = runNote(bags, lines.map((l) => ({ label: sourceById(l.source)?.label ?? l.source, blocks: l.blocks })))
        const commit = async () => {
          const ref = nextRunRef(cargo.moves)
          try {
            const r = await bookRun(cargo.store, ref, use, cargo.items, note)
            sound.granted()
            setBooked({ ref, n: r.booked, missing: r.missing })
          } catch (e) {
            sound.chirp()
            setBooked({ ref, n: 0, missing: [], warn: true })
            window.alert(e instanceof Error ? e.message : String(e))
          }
        }
        return (
          <div className="cg-run">
            <table className="pl-table">
              <thead><tr><th>ITEM</th><th>USES</th><th>ON HAND</th><th>AFTER</th></tr></thead>
              <tbody>
                {rowsFor.map((r) => (
                  <tr key={r.code}>
                    <td>{r.item?.name ?? `${r.code} (MISSING)`}</td>
                    <td>{fmtQty(r.book)} {r.unit}</td>
                    <td>{r.hand === null ? '--' : fmtQty(r.hand)}</td>
                    <td className={r.short ? 'warn' : ''}>{r.after === null ? '--' : fmtQty(r.after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="tiny dim">WORKED OUT FROM 4 LB DRY PER 10 LB BAG, {cargo.prefs.form === 'combo' ? 'COMBO PELLETS' : `${Math.round((1 - cargo.prefs.soyShare) * 100)}:${Math.round(cargo.prefs.soyShare * 100)} SAWDUST : SOY HULLS`}, AND 0.3 LB OF G2 SPAWN PER BAG (1 X 6 LB PER 20). SEE CARGO FOR EACH SOURCE.</div>
            {short.length > 0 && <div className="warn tiny">{short.length} ITEM{short.length > 1 ? 'S' : ''} WOULD GO BELOW ZERO. COUNT YOUR STOCK IN CARGO FIRST FOR TRUE NUMBERS.</div>}
            {already && <div className="warn tiny">A RUN OF {bags} BAGS WAS ALREADY BOOKED TODAY. BOOKING AGAIN USES THE STOCK TWICE.</div>}
            <div className="seq-go">
              <button className="hz" disabled={!cargo.ready || bags < 1 || !use.length} onClick={() => void commit()}>
                {already ? 'BOOK AGAIN' : 'COMMIT RUN TO CARGO'}
              </button>
              <button onClick={onOpenCargo}>OPEN CARGO</button>
            </div>
            {booked && !booked.warn && (
              <div className="tiny">
                BOOKED {booked.n} MOVES AS {booked.ref}.{booked.missing.length ? ` NOT BOOKED, ITEM DELETED: ${booked.missing.join(', ')}.` : ''} UNDO IT UNDER RUNS BOOKED IN CARGO.
              </div>
            )}
          </div>
        )
      })()}

      <div className="seq-go">
        <button className="seq-init" disabled={running || !lines.length || bags < 1} onClick={start}>
          {phase === 'done' ? 'RE-INITIATE SEQUENCE' : running ? 'SEQUENCE RUNNING' : 'INITIATE PRODUCTION SEQUENCE'}
        </button>
        {phase !== 'idle' && <button onClick={reset}>{running ? 'ABORT' : 'CLEAR'}</button>}
      </div>

    </div>
  )
}

import { useMemo, useState } from 'react'
import { useStore } from '../../store/StoreContext'
import { useCargo } from '../../store/useCargo'
import { usePractice } from '../../store/usePractice'
import { useOrders } from '../../store/useOrders'
import { useTable } from '../../store/StoreContext'
import { DEFAULT_LINES, bySpecies, lineSpecies, setLines, setWeekLines, usePlan, weekIsCustom, weekLines } from '../../data/cropplan'
import { SOURCES, SUPPLIERS, sourceById, supplierById, type PlanLine } from '../../data/spawnsources'
import { SPECIES } from '../../data/species'
import { CART_BLOCKS, CART_LEVELS, CART_PER_LEVEL, PRESETS, addLine, calculate, changeSource, clampBpb, parseCalc, removeLine, rescale, sameSplit, setBlocks, snapLines, snapLoad, stepOf, total, type CalcSettings, type CalcState, type LineCalc } from '../../lib/spawncalc'
import { CALC_KEY, lineRows, spawnNeed } from '../../lib/spawnbuy'
import { runLines, speciesSpawnBags } from '../../lib/stockplan'
import { bookRun } from '../../lib/cargoActions'
import { fmtQty, nextRunRef } from '../../lib/cargo'
import { bookedToday, orderPull, runNote, runStock } from '../../lib/runplanView'
import { blocksForOrders } from '../../lib/orders'
import { pipeline } from '../../lib/overview'
import { planLoad, roomSpace, spaceWarnings } from '../../lib/roomspace'
import { savePractice } from '../../lib/bankActions'
import { addDays, type BlockLot } from '../../lib/xeno'
import { nextPlannedKnock } from '../../lib/schedule'
import { ScheduleTab } from './Schedule'
import type { LotLoss } from '../../lib/hazard'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { speciesLook } from '../species'
import { Attn, Btn, Card, FilterChips, Kpi, Overlay, PickField, SpeciesBadge, Stepper, Tabs, Toggle, crc, crcShort, dayShort, kgf, numOf, type PickOption } from '../ui/kit'
import { MiniTable } from '../ui/charts'
import { NumField, SheetForm, nv } from '../ui/form'
import { Page } from '../ui/page'
import { TwoTap } from '../ui/twotap'
import { plain } from '../plain'
import { useSave } from '../forms/frame'

// Run planner (Terminal 2.5 RUN PLANNER / SEQUENCE): the split for the next knock. Blocks per species and their spawn source,
// with the spawn order, the cart, the rooms, the supplies it uses and what standing orders pull, all from src/lib.
// The split is kept on this device (the same draft the Terminal edits) until it is saved as the weekly plan or for one knock.

const GROW = sectionById('grow')
type Tab = 'schedule' | 'split' | 'order' | 'rooms' | 'supplies'
const RED = 'var(--d-alarm)'
const AMBER = '#B4530A'

const lbPerBlock = (species: string) => SPECIES.find((s) => s.id === species)?.cat?.lb ?? null
const firstPick = (species: string) => SPECIES.find((s) => s.id === species)?.cat?.d ?? null
const name = (s: string) => plain(s).replace(/(\d)-(\d) C\b/g, '$1 to $2 °C')
const kg1 = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString('en-US')} kg`
/** Own spawn for a line: G2 bags and masters (0.3 lb of G2 a block, 6 lb G2 bags, one master line per species). */
const ownBags = (species: string, blocks: number) => {
  const b = speciesSpawnBags([{ key: species, bags: blocks }], 0)
  return `${b.g2} G2 bag${b.g2 === 1 ? '' : 's'} and ${b.g1} master${b.g1 === 1 ? '' : 's'}`
}
const supplierName = (id: string) => name(supplierById(id as never)?.name ?? id)

function readCalc(): CalcState {
  try {
    return parseCalc(localStorage.getItem(CALC_KEY))
  } catch {
    return parseCalc(null)
  }
}

export function RunPlanner({ f }: { f: Farm }) {
  const intent = useIntent()
  const nav = useNav()
  const plan = usePlan()
  const cargo = useCargo()
  const practice = usePractice()
  const orders = useOrders(null)
  // 'week:<Monday>' (a knock on the calendar) opens the Schedule on that week.
  const focusWeek = intent?.startsWith('week:') ? intent.slice(5) : null
  const [tab, setTab] = useState<Tab>(intent?.startsWith('tab:') ? (intent.slice(4) as Tab) : 'schedule')
  const [calc, setCalc] = useState<CalcState>(readCalc)
  const [said, setSaid] = useState('')
  const [lineId, setLineId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [oneKnock, setOneKnock] = useState(false)
  const lines: PlanLine[] = calc.draft ?? plan.lines
  const settings = calc.settings
  const keep = (draft: PlanLine[] | null, s?: CalcSettings) => {
    const next = { settings: s ?? settings, draft }
    setCalc(next)
    try {
      localStorage.setItem(CALC_KEY, JSON.stringify(next))
    } catch {
      /* private mode */
    }
  }
  const set = (ls: PlanLine[], msg = '') => (setSaid(msg), keep(ls))
  const setS = (p: Partial<CalcSettings>) => keep(lines, { ...settings, ...p })

  const c = calculate(lines, settings, lbPerBlock)
  const load = total(lines)
  const bpb = clampBpb(settings.blocksPerBag)
  const step = stepOf(settings)
  // The next knock the farm schedule plans (not "next Tuesday": any day, and nothing before the ramp starts).
  const knockDay = nextPlannedKnock(f.today, (d) => weekLines(d, plan))?.day ?? f.today
  const weeks = [0, 1, 2, 3, 4, 5].map((k) => addDays(knockDay, 7 * k))
  const saved = sameSplit(lines, plan.lines)
  const savedFor = weeks.find((d) => weekIsCustom(d, plan) && sameSplit(lines, weekLines(d, plan)))
  const split = bySpecies(lines.filter((l) => l.blocks > 0))

  // Rooms: live blocks now and the fullest moment once this split runs every week.
  const lots = useTable<BlockLot>('block_lots')
  const losses = useTable<LotLoss>('lot_losses')
  const rooms = useMemo(() => {
    const lost = new Map<string, number>()
    for (const l of losses) lost.set(l.block_lot_id, (lost.get(l.block_lot_id) ?? 0) + Number(l.bag_count))
    const live = pipeline(lots, lost, f.today)
    return roomSpace({ incubation: practice.roomIncBlocks, fruiting: practice.roomFruitBlocks }, { incubation: live.incubating, fruiting: live.fruiting }, planLoad(split))
  }, [lots, losses, f.today, practice.roomIncBlocks, practice.roomFruitBlocks, split])
  const roomWarns = spaceWarnings(rooms)

  // Supplies: blocks on bought spawn book kilos of spawn; only blocks on spawn made here book grain and spawn bags.
  const need = spawnNeed(lineRows(lines), settings)
  const use = runLines(load, { form: cargo.prefs.form, soyShare: cargo.prefs.soyShare, split: need.own, spareMasters: practice.spareMasters, bought: { blocks: need.boughtBlocks, kg: need.boughtKg } })
  const stock = runStock(use, cargo.items, cargo.moves)
  const shortStock = stock.filter((r) => r.short)

  // Pull: what the standing orders need each week, against this split.
  const pull = useMemo(() => orderPull(blocksForOrders(orders.lines, orders.recs, orders.practice.contamTargetPct, orders.practice.spareBlockPct, () => null), split), [orders.lines, orders.recs, orders.practice.contamTargetPct, orders.practice.spareBlockPct, split])
  const pullShort = pull.filter((p) => p.short > 0)

  const opened = c.lines.find((x) => x.line.id === lineId) ?? null
  const toLoad = (n: number) => {
    const target = settings.snap ? snapLoad(n, bpb) : Math.max(0, Math.floor(n))
    set(rescale(lines, target, bpb, settings.snap), target !== Math.floor(n) ? `${Math.floor(n)} is not a whole number of bags at ${bpb} blocks a bag, so the load is ${target}.` : '')
  }

  return (
    <Page title="Run planner" sub="Where knocks and steam cooks are planned: the schedule week by week, extra knocks on any day, and the split for each knock. The calendar, spawn order, cart, rooms and supplies follow.">
      {tab !== 'schedule' && (
        <>
      {!saved && !savedFor && <Attn kind="Not saved" what={`This split (${load} blocks) is a draft.`} detail={`The rest of the app still plans on the weekly plan of ${total(plan.lines)} blocks.`} action="Save as weekly plan" onAction={() => (setLines(lines), setSaid('Saved as the weekly plan.'))} />}
      {pullShort.length > 0 && <Attn kind="Orders want more" what={pullShort.map((p) => `${speciesLook(p.species).name}: orders need ${p.need} blocks a week, the split has ${p.inSplit}`).join('. ')} detail="Blocks needed count losses at the contamination target and the spare buffer. Raise those species, or offer less." action="See orders" onAction={() => nav.go('orders', 'tab:orders')} />}
      {c.cart.over && <Attn kind="Two steam runs" what={`${load - CART_BLOCKS} blocks will not fit on one cart.`} detail={`A cart holds ${CART_BLOCKS} (${CART_LEVELS} levels of ${CART_PER_LEVEL}). Cut the load, or plan a second cook.`} />}
      {roomWarns.length > 0 && <Attn kind="Room space" what={plain(roomWarns[0])} detail={roomWarns.length > 1 ? `And ${roomWarns.length - 1} more.` : undefined} action="See rooms" onAction={() => setTab('rooms')} />}
      {shortStock.length > 0 && <Attn kind="Supplies short" what={`${shortStock.length} ${shortStock.length === 1 ? 'supply' : 'supplies'} would run out: ${shortStock.map((r) => r.item?.name ?? r.code).join(', ')}.`} action="See supplies" onAction={() => setTab('supplies')} />}

      <div className="d-grid kpi">
        <Kpi label="Blocks" value={String(load)} color={c.cart.over ? AMBER : GROW.color} sentence={`${plain(c.cart.text)} on the cart. ${c.cart.over ? '' : `${CART_BLOCKS - load} places free.`}`} />
        <Kpi label="Spawn to buy" value={crc(c.cost)} color={GROW.color} sentence={`${c.costPerBlock !== null ? `${crc(c.costPerBlock)} a block. ` : ''}${c.ownBlocks ? `${c.ownBlocks} blocks on own spawn.` : 'All bought spawn.'}${c.missingPrice ? ' A source has no price.' : ''}`} />
        <Kpi label="Expected harvest" value={kgf(c.harvestKg, 0)} color={GROW.color} sentence={c.missingYield.length ? `No Catawba yield for ${c.missingYield.map(name).join(', ')}.` : "Catawba's kilos a block, before waste."} />
        <Kpi label="Expected sales" value={crcShort(c.sales)} color={GROW.color} sentence={`At ${crc(settings.salePerKg)} a kilo.`} />
      </div>

        </>
      )}
      <Tabs value={tab} onPick={setTab} options={[{ id: 'schedule', label: 'Schedule' }, { id: 'split', label: 'Split' }, { id: 'order', label: 'Spawn order' }, { id: 'rooms', label: 'Rooms' }, { id: 'supplies', label: 'Supplies' }]} />

      {tab === 'split' && (
        <div className="d-grid two">
          <div className="d-stack">
            <Card title={`Species in this run · ${load} blocks`} right={<Btn kind="primary" sm onClick={() => setAdding(true)} disabled={lines.length >= SOURCES.length}>Add species</Btn>}>
              {lines.length ? (
                <div className="d-list">
                  {c.lines.map((x) => (
                    <PlanRow key={x.line.id} x={x} load={load} step={step} onBlocks={(n) => set(setBlocks(lines, x.line.id, n))} onOpen={() => setLineId(x.line.id)} />
                  ))}
                </div>
              ) : (
                <p className="muted">No species yet. Add one.</p>
              )}
              {c.offBag.length > 0 && (
                <div className="d-actions" style={{ marginTop: 10, justifyContent: 'space-between' }}>
                  <span className="small muted">Not whole bags: {c.spareBlocks} blocks' spawn is left in last bags ({bpb} blocks a 500 g bag).</span>
                  <Btn kind="outline" sm onClick={() => set(snapLines(lines, bpb), 'Every species rounded to whole bags.')}>
                    Round to whole bags
                  </Btn>
                </div>
              )}
              {said && <p className="small" style={{ marginTop: 8 }}>{said}</p>}
            </Card>
            <SaveCard lines={lines} saved={saved} savedFor={savedFor ?? null} planBlocks={total(plan.lines)} load={load} onSaved={setSaid} onLoadPlan={() => (setSaid('Weekly plan loaded.'), keep(null))} onDecided={() => set(DEFAULT_LINES.map((x) => ({ ...x })), "The decided 130 split is loaded (26 white, 26 grey, 46 lion's mane, 16 golden, 16 pink). Save it to use it.")} onOneKnock={() => setOneKnock(true)} weeks={weeks} onLoadWeek={(d) => set(weekLines(d, plan).map((x) => ({ ...x })), `Knock ${dayShort(d)} loaded.`)} />
          </div>
          <div className="d-stack">
            <PullCard pull={pull} onOrders={() => nav.go('orders', 'tab:orders')} />
            <Card title="Cart load">
              <div className="d-stack">
                <Stepper label="blocks" value={load} step={step} onChange={toLoad} />
                <FilterChips label="Quick loads" value={String(load)} onPick={(v) => toLoad(Number(v))} options={PRESETS.map((p) => ({ id: String(p), label: p === 130 ? '130 · usual' : p === CART_BLOCKS ? `${p} · full cart` : String(p) }))} />
                <CartLevels blocks={load} />
                <p className="small muted">{plain(c.cart.text)}. A cart holds {CART_LEVELS} levels of {CART_PER_LEVEL}. Changing the load keeps each species' share.</p>
              </div>
            </Card>
            <Card title="Spawn and price">
              <div className="d-stack">
                <div className="d-field">
                  <span className="lab">Blocks per 500 g bag of spawn</span>
                  <Stepper label="blocks per bag" value={bpb} min={1} max={12} onChange={(n) => setS({ blocksPerBag: n })} />
                  <span className="hint">{Math.round(c.gPerBlock)} g of spawn a block, {c.pctOfBlock.toFixed(1)}% of a 10 lb block.</span>
                </div>
                <Toggle on={settings.snap} onChange={(v) => setS({ snap: v })} label="Whole bags only" sub="Keep every species a whole number of bags, so no spawn is left over." />
                <NumField label="Sale price for the forecast" money unit="a kilo" value={String(settings.salePerKg)} onChange={(v) => { const n = numOf(v); if (n !== null) setS({ salePerKg: Math.round(n) }) }} />
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === 'schedule' && <ScheduleTab today={f.today} focus={focusWeek} />}
      {tab === 'order' && <OrderTab c={c} settings={settings} />}
      {tab === 'rooms' && <RoomsTab rooms={rooms} warns={roomWarns} today={f.today} />}
      {tab === 'supplies' && <SuppliesTab stock={stock} load={load} lines={lines} prefs={cargo.prefs} ready={cargo.ready} />}

      {opened && <LineSheet x={opened} lines={lines} settings={settings} onClose={() => setLineId(null)} onLines={(ls, msg) => set(ls, msg)} onSettings={setS} />}
      {adding && <AddSheet lines={lines} step={step} onClose={() => setAdding(false)} onAdd={(src, n) => (set(addLine(lines, src, n), `${name(sourceById(src)?.label ?? src)} added. The load is now ${load + n}.`), setAdding(false))} />}
      {oneKnock && <OneKnockSheet weeks={weeks} onClose={() => setOneKnock(false)} onPick={(d) => (setWeekLines(d, lines), setSaid(`Saved for the knock on ${dayShort(d)} only.`), setOneKnock(false))} />}
    </Page>
  )
}

// ---------- split ----------

/** LEAN pull: what the standing orders need each week, species by species, against this split. */
function PullCard({ pull, onOrders }: { pull: ReturnType<typeof orderPull>; onOrders: () => void }) {
  if (!pull.length) return null
  const max = Math.max(1, ...pull.map((p) => Math.max(p.need ?? 0, p.inSplit)))
  return (
    <Card title="What standing orders pull" right={<Btn kind="quiet" sm onClick={onOrders}>Orders</Btn>}>
      <div className="d-stack">
        {pull.map((p) => (
          <div key={p.species} className="d-pull">
            <span className="nm">
              <SpeciesBadge species={p.species} /> {speciesLook(p.species).name}
            </span>
            <span className="bars" aria-hidden="true">
              <i className="have" style={{ width: `${(p.inSplit / max) * 100}%` }} />
              {p.need !== null && <em style={{ left: `${(p.need / max) * 100}%` }} />}
            </span>
            <span className="num small" style={{ color: p.short ? AMBER : undefined }}>
              {p.inSplit} / {p.need ?? '?'}
            </span>
          </div>
        ))}
        <p className="small muted">Blocks in this split / blocks a week this week's fresh orders need, counting losses at the contamination target and the spare buffer. The mark is the need. {pull.some((p) => p.need === null) ? '? = no kilos-a-block figure yet.' : ''}</p>
      </div>
    </Card>
  )
}

function PlanRow({ x, load, step, onBlocks, onOpen }: { x: LineCalc; load: number; step: number; onBlocks: (n: number) => void; onOpen: () => void }) {
  const fp = firstPick(x.species)
  const order = x.own ? `Own spawn: ${ownBags(x.species, x.line.blocks)}` : `${x.supplier === 'funguslab' ? `${x.bags} bag${x.bags === 1 ? '' : 's'}` : kg1(x.orderKg)} · ${x.cost === null ? 'no price' : crc(x.cost)}`
  const crop = [x.harvestKg === null ? 'no yield figure' : `≈ ${kg1(x.harvestKg)}`, x.sales === null ? null : `≈ ${crcShort(x.sales)}`, fp !== null ? `first pick day ${Math.round(fp)}` : null].filter(Boolean).join(' · ')
  return (
    <div className="d-row d-planrow">
      <SpeciesBadge species={x.species} />
      <span className="main">
        <b>
          {name(x.label)} <span className="muted" style={{ fontWeight: 400 }}>· {supplierName(x.supplier)}</span>
        </b>
        <small>
          {order}
          {x.spareBlocks > 0 && <span style={{ color: AMBER }}> · {x.spareBlocks} spare</span>}
        </small>
        <small>{crop}</small>
      </span>
      <span className="ctl">
        <Stepper label={`${name(x.label)} blocks`} value={x.line.blocks} step={step} onChange={onBlocks} />
        <span className="small muted num share">{load ? Math.round((x.line.blocks / load) * 100) : 0}%</span>
        <Btn kind="quiet" sm onClick={onOpen}>
          Change
        </Btn>
      </span>
    </div>
  )
}

/** Six levels of 25, filled bottom up. */
function CartLevels({ blocks }: { blocks: number }) {
  const n = Math.min(blocks, CART_BLOCKS)
  return (
    <div className="d-cart" role="img" aria-label={`${n} of ${CART_BLOCKS} cart places used`}>
      {Array.from({ length: CART_LEVELS }).map((_, lv) => {
        const inLevel = Math.max(0, Math.min(CART_PER_LEVEL, n - (CART_LEVELS - 1 - lv) * CART_PER_LEVEL))
        return (
          <div key={lv} className="lv">
            {Array.from({ length: CART_PER_LEVEL }).map((__, k) => <i key={k} className={k < inLevel ? 'on' : ''} />)}
          </div>
        )
      })}
    </div>
  )
}

function SaveCard({ lines, saved, savedFor, planBlocks, load, weeks, onSaved, onLoadPlan, onDecided, onOneKnock, onLoadWeek }: { lines: PlanLine[]; saved: boolean; savedFor: string | null; planBlocks: number; load: number; weeks: string[]; onSaved: (msg: string) => void; onLoadPlan: () => void; onDecided: () => void; onOneKnock: () => void; onLoadWeek: (d: string) => void }) {
  const plan = usePlan()
  return (
    <Card title="Weekly plan">
      <div className="d-stack">
        <p className="small" style={{ color: saved || savedFor ? undefined : AMBER }}>
          {saved ? 'This split is the weekly plan. Every page plans on it: species files, lab, lots, money and supplies.' : savedFor ? `This split is saved for the knock on ${dayShort(savedFor)} only.` : `Not saved. The rest of the app still plans on ${planBlocks} blocks a week.`}
        </p>
        <div className="d-actions">
          <Btn kind="primary" disabled={saved || !load} onClick={() => (setLines(lines), onSaved('Saved as the weekly plan.'))}>
            Save as weekly plan
          </Btn>
          <Btn kind="outline" disabled={!load} onClick={onOneKnock}>
            Save for one knock
          </Btn>
          <Btn kind="quiet" disabled={saved} onClick={onLoadPlan}>
            Back to the weekly plan
          </Btn>
          <Btn kind="quiet" onClick={onDecided}>
            Decided 130 split
          </Btn>
        </div>
        <div className="d-list">
          {weeks.map((d, k) => {
            const own = weekIsCustom(d, plan)
            const n = total(weekLines(d, plan))
            return (
              <div key={d} className="d-row">
                <span className="main">
                  <b>
                    Knock {dayShort(d)}
                    {k === 0 ? ' · next' : ''}
                  </b>
                  <small>{own ? `Own split for this knock, ${n} blocks` : `Weekly plan, ${n} blocks`}</small>
                </span>
                {own && (
                  <span className="end d-actions">
                    <Btn kind="quiet" sm onClick={() => onLoadWeek(d)}>
                      Load
                    </Btn>
                    <Btn kind="quiet" sm onClick={() => (setWeekLines(d, null), onSaved(`Knock ${dayShort(d)} is back on the weekly plan.`))}>
                      Clear
                    </Btn>
                  </span>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </Card>
  )
}

function OneKnockSheet({ weeks, onClose, onPick }: { weeks: string[]; onClose: () => void; onPick: (d: string) => void }) {
  return (
    <Overlay title="Save for one knock only" onClose={onClose} narrow>
      <div className="d-stack">
        <p className="small muted">That knock uses this split. Every other week stays on the weekly plan.</p>
        <div className="d-list">
          {weeks.map((d, k) => (
            <button key={d} type="button" className="d-row" onClick={() => onPick(d)}>
              <span className="main">
                <b>Knock {dayShort(d)}</b>
                <small>{k === 0 ? 'The next knock' : `In ${k} week${k === 1 ? '' : 's'}`}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
    </Overlay>
  )
}

function sourceOptions(lines: PlanLine[], keep: string | null, species: string | null): PickOption[] {
  const used = new Set(lines.map((l) => l.source))
  return SUPPLIERS.flatMap((sp) =>
    SOURCES.filter((s) => s.supplier === sp.id && (s.id === keep || !used.has(s.id)))
      .sort((a, b) => Number(b.species === species) - Number(a.species === species))
      .map((s) => ({ id: s.id, label: name(s.label), sub: `${name(sp.name)}${s.perKg !== null ? ` · ${crc(s.perKg)} a kilo${sp.delivered ? ' delivered' : ' + IVA'}` : sp.id === 'own' ? ' · made here' : ''}` })),
  )
}

function LineSheet({ x, lines, settings, onClose, onLines, onSettings }: { x: LineCalc; lines: PlanLine[]; settings: CalcSettings; onClose: () => void; onLines: (ls: PlanLine[], msg?: string) => void; onSettings: (p: Partial<CalcSettings>) => void }) {
  const src = sourceById(x.line.source)
  const sup = supplierById(x.supplier)
  const typedPrice = settings.prices[x.line.source]
  const [price, setPrice] = useState(String(x.perKg ?? ''))
  const listPrice = src?.perKg ?? null
  const commitPrice = () => {
    const n = numOf(price)
    if (n === null) return
    if (listPrice !== null && Math.round(n) === listPrice) {
      const p = { ...settings.prices }
      delete p[x.line.source]
      onSettings({ prices: p })
    } else onSettings({ prices: { ...settings.prices, [x.line.source]: Math.round(n) } })
  }
  return (
    <Overlay
      title={`${name(x.label)} · ${x.line.blocks} blocks`}
      onClose={onClose}
      narrow
      foot={
        <div className="d-actions" style={{ justifyContent: 'space-between', width: '100%' }}>
          <TwoTap onYes={() => (onLines(removeLine(lines, x.line.id), `${name(x.label)} taken out of the split.`), onClose())}>Take out of the split</TwoTap>
          <Btn kind="primary" onClick={() => (x.own ? null : commitPrice(), onClose())}>
            Done
          </Btn>
        </div>
      }
    >
      <div className="d-stack">
        <PickField label="Spawn from" title="Where the spawn comes from" value={x.line.source} options={sourceOptions(lines, x.line.source, x.species)} onPick={(id) => onLines(changeSource(lines, x.line.id, id), `${name(x.label)} now comes from ${supplierName(sourceById(id)?.supplier ?? '')}.`)} />
        {x.own ? (
          <p className="small muted">Spawn made here: {ownBags(x.species, x.line.blocks)}. Nothing to order. The grain and spawn bags come out of supplies when the run is booked.</p>
        ) : (
          <>
            <NumField label="Price a kilo" money unit={sup.delivered ? 'delivered' : '+ IVA'} value={price} onChange={setPrice} hint={listPrice !== null ? `List price ${crc(listPrice)} a kilo${typedPrice != null ? '. Type it again to go back to it' : ''}.` : 'No list price for this source. Type what it costs.'} />
            <MiniTable
              head={['Order', '']}
              rows={[
                ['Spawn', x.supplier === 'funguslab' ? `${x.bags} × 500 g bags (${kg1(x.orderKg)})` : kg1(x.orderKg)],
                ['Cost', x.cost === null ? 'No price' : `${crc(x.cost)}${sup.delivered ? '' : ' with IVA'}`],
                ['Spawn a block', `${Math.round(x.gPerBlock)} g`],
              ]}
            />
          </>
        )}
        <p className="small muted">{name(sup.cadence)}</p>
      </div>
    </Overlay>
  )
}

function AddSheet({ lines, step, onClose, onAdd }: { lines: PlanLine[]; step: number; onClose: () => void; onAdd: (source: string, blocks: number) => void }) {
  const opts = sourceOptions(lines, null, null)
  const [src, setSrc] = useState<string | null>(opts[0]?.id ?? null)
  const [n, setN] = useState(step * 5)
  return (
    <Overlay title="Add a species" onClose={onClose} narrow foot={<Btn kind="primary" big block disabled={!src || n < 1} onClick={() => src && onAdd(src, n)}>Add {n} blocks</Btn>}>
      <div className="d-stack">
        <PickField label="Species and spawn source" value={src} options={opts} onPick={setSrc} />
        <div className="d-field">
          <span className="lab">Blocks</span>
          <Stepper label="blocks to add" value={n} step={step} min={step} onChange={setN} />
          <span className="hint">The load grows by this many. Other species keep their blocks.</span>
        </div>
      </div>
    </Overlay>
  )
}

// ---------- spawn order ----------

function OrderTab({ c, settings }: { c: ReturnType<typeof calculate>; settings: CalcSettings }) {
  return (
    <>
      <div className="d-grid cards">
        {c.suppliers.map((s) => (
          <Card key={s.supplier} title={`${name(s.name)} · ${s.blocks} blocks`}>
            <div className="d-stack">
              {s.supplier === 'own' ? (
                <>
                  <MiniTable head={['Species', 'Make', 'Blocks']} rows={s.lines.map((x) => [name(x.label), ownBags(x.species, x.line.blocks), x.line.blocks])} />
                  <p className="small">
                    <b>{kg1(s.lines.reduce((n, x) => n + x.spawnG, 0) / 1000)}</b> of G2 spawn. Grain and spawn bags come out of supplies when the run is booked.
                  </p>
                </>
              ) : (
                <>
                  <MiniTable head={['Species', 'Order', 'Cost']} rows={s.lines.map((x) => [name(x.label), s.sells === 'bags' ? `${x.bags} × 500 g (${kg1(x.orderKg)})` : kg1(x.orderKg), x.cost === null ? 'No price' : crc(x.cost)])} />
                  <p className="small">
                    Total <b>{s.sells === 'bags' ? `${s.bags} bags, ` : ''}{kg1(s.orderKg)}</b> for <b>{crc(s.cost)}</b>
                    {s.missingPrice ? ' plus the unpriced line' : ''}
                    {s.supplier === 'funguslab' ? ', with 13% IVA, plus shipping.' : s.supplier === 'biosmatter' ? ', delivered (20 kg price; small orders may cost more).' : '.'}
                  </p>
                  {s.orderWeeks > 1 && (
                    <p className="small">
                      One order covers {s.orderWeeks} knocks of this split: <b>{kg1(s.perOrderKg)}</b>.
                    </p>
                  )}
                </>
              )}
              <p className="small muted">{name(s.cadence)}</p>
            </div>
          </Card>
        ))}
      </div>
      <Card title="The whole run">
        <MiniTable
          head={['', '']}
          rows={[
            ['Blocks', String(c.blocks)],
            ['Spawn needed / ordered', `${kg1(c.spawnKg)} / ${kg1(c.orderKg)}`],
            ['Spawn to buy', `${crc(c.cost)}${c.missingPrice ? ' + unpriced' : ''}${c.costPerBlock !== null ? ` (${crc(c.costPerBlock)} a block)` : ''}`],
            ['Blocks on own spawn', String(c.ownBlocks)],
            ['Cart', plain(c.cart.text)],
            ['Expected harvest', `≈ ${kg1(c.harvestKg)}`],
            ['Expected sales', `≈ ${crc(c.sales)}`],
          ]}
        />
        <p className="small muted" style={{ marginTop: 8 }}>
          Harvest uses Catawba's real pounds a block (oyster {lbPerBlock('blue-oyster')}, lion's mane {lbPerBlock('lions-mane')}, golden {lbPerBlock('golden-oyster')}, pink {lbPerBlock('pink-oyster')}) at {crc(settings.salePerKg)} a kilo, before waste. Spawn prices: FungusLab 2026 catalogue a kilo plus 13% IVA; Biosmatter {crc(4600)} a kilo delivered (last 20 kg order). Spawn keeps about 2 weeks at 1 to 2 °C.
        </p>
      </Card>
    </>
  )
}

// ---------- rooms ----------

function RoomsTab({ rooms, warns, today }: { rooms: ReturnType<typeof roomSpace>; warns: string[]; today: string }) {
  const practice = usePractice()
  const store = useStore()
  const [edit, setEdit] = useState(false)
  const fits = (r: (typeof rooms)[number]) => (r.cap <= 0 ? 'No check' : r.planState === 'OVER' || r.nowState === 'OVER' ? 'Too many' : r.planState === 'TIGHT' ? 'Tight' : 'Yes')
  return (
    <>
      <Card title="Will this split fit, week after week?" right={<Btn kind="outline" sm onClick={() => setEdit(true)}>Rack spaces</Btn>}>
        <div className="d-grid cards">
          {rooms.map((r) => {
            const pct = r.cap > 0 ? Math.min(100, (Math.max(r.plan, r.now) / r.cap) * 100) : 0
            const bad = r.planState === 'OVER' || r.nowState === 'OVER'
            const color = bad ? RED : r.planState === 'TIGHT' ? AMBER : GROW.color
            return (
              <div key={r.room} className="d-roomfit">
                <div className="hd">
                  <b>{plain(r.label)}</b>
                  <span className="d-chip" style={{ background: 'var(--d-sunken)', color }}>{fits(r)}</span>
                </div>
                <div className="bar" aria-hidden="true">
                  <i style={{ width: `${pct}%`, background: color }} />
                </div>
                <MiniTable head={['', 'Blocks']} rows={[['In it now', r.now], ['This split every week', r.plan], ['Spaces', r.cap > 0 ? r.cap : 'Not set']]} />
              </div>
            )
          })}
        </div>
        {warns.map((w) => (
          <p key={w} className="small" style={{ color: w.includes('TOO MANY') ? RED : AMBER, marginTop: 8 }}>
            {plain(w)}
          </p>
        ))}
        {rooms.some((r) => r.cap <= 0) && <p className="small muted" style={{ marginTop: 8 }}>No check where the spaces are not set. Count the block spaces on the racks and type them under Rack spaces.</p>}
        <p className="small muted" style={{ marginTop: 8 }}>
          This split every week = the fullest moment once it is knocked week after week: weeks a block stays in the room (rounded up) × blocks a week. Days in incubation = the middle of the textbook move window. Days in fruiting = Catawba's knock to last pick, less those days. Fruiting spaces start at the textbook ceiling for a 40 ft container (13 racks × 50 = 650).
        </p>
      </Card>
      {edit && (
        <SheetForm
          title="Rack spaces"
          section={GROW}
          today={today}
          onClose={() => setEdit(false)}
          initial={{ inc: String(practice.roomIncBlocks), fruit: String(practice.roomFruitBlocks) }}
          fields={[
            { kind: 'number', key: 'inc', label: 'Incubation room: block spaces', decimal: false, hint: 'Count the spaces on the incubation racks. 0 = no check.' },
            { kind: 'number', key: 'fruit', label: 'Fruiting room: block spaces', decimal: false, hint: 'Textbook ceiling for a 40 ft container: 650. 0 = no check.' },
          ]}
          label={() => 'ROOM SPACES'}
          save={(v) => savePractice(store, practice, { roomIncBlocks: Math.round(nv(v, 'inc') ?? 0), roomFruitBlocks: Math.round(nv(v, 'fruit') ?? 0) })}
          done={() => 'Rack spaces saved.'}
        />
      )}
    </>
  )
}

// ---------- supplies ----------

function SuppliesTab({ stock, load, lines, prefs, ready }: { stock: ReturnType<typeof runStock>; load: number; lines: PlanLine[]; prefs: { form: string; soyShare: number }; ready: boolean }) {
  const store = useStore()
  const cargo = useCargo()
  const s = useSave()
  const nav = useNav()
  const day = new Date().toISOString().slice(0, 10)
  const already = bookedToday(cargo.moves, load, day)
  const short = stock.filter((r) => r.short)
  const book = () => {
    const ref = nextRunRef(cargo.moves)
    const note = runNote(load, lines.map((l) => ({ label: sourceById(l.source)?.label ?? lineSpecies(l), blocks: l.blocks })))
    const use = stock.map((r) => ({ code: r.code, qty: r.book, book: r.book, unit: r.unit, basis: '' }))
    void s.run(`RUN ${ref} BOOKED`, () => bookRun(store, ref, use, cargo.items, note), (r) => {
      return `Booked ${r.booked} supplies as ${ref}.${r.missing.length ? ` Not booked, item deleted: ${r.missing.join(', ')}.` : ''} Undo here, or later under Supplies.`
    })
  }
  return (
    <Card title={`What ${load} blocks take from the shelf`}>
      <div className="d-stack">
        <MiniTable head={['Supply', 'Uses', 'On hand', 'After']} rows={stock.map((r) => [r.item?.name ?? `${r.code} (deleted)`, `${fmtQty(r.book)} ${r.unit}`, r.hand === null ? '-' : fmtQty(r.hand), r.after === null ? '-' : `${fmtQty(r.after)}${r.short ? ' · short' : ''}`])} />
        <p className="small muted">
          Worked out from 4 lb dry a 10 lb bag, {prefs.form === 'combo' ? 'combo pellets' : `${Math.round((1 - prefs.soyShare) * 100)}:${Math.round(prefs.soyShare * 100)} sawdust to soy hulls`}, and 0.3 lb of G2 spawn a block on own spawn.
        </p>
        {short.length > 0 && <p className="small" style={{ color: AMBER }}>{short.length} {short.length === 1 ? 'supply goes' : 'supplies go'} below zero. Count the shelf under Supplies first for true numbers.</p>}
        {already && <p className="small" style={{ color: AMBER }}>A run of {load} blocks was already booked today. Booking again takes the stock twice.</p>}
        <div className="d-actions">
          {already ? (
            <TwoTap kind="outline" sm={false} disabled={!ready || !load || s.busy} onYes={book}>
              Book again
            </TwoTap>
          ) : (
            <Btn kind="primary" disabled={!ready || !load || !stock.length || s.busy} onClick={book}>
              Take these out of stock
            </Btn>
          )}
          <Btn kind="quiet" onClick={() => nav.go('manifest')}>
            Supplies
          </Btn>
        </div>
        {s.err && <p className="small" style={{ color: RED }}>{s.err}</p>}
      </div>
    </Card>
  )
}

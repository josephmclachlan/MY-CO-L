import { useMemo, useState, type ReactNode } from 'react'
import { useTable } from '../../store/StoreContext'
import { useOrders } from '../../store/useOrders'
import { planBagsFor, weekSplit } from '../../data/cropplan'
import { blocksForOrders } from '../../lib/orders'
import { blockLosses, freshFate, freshSold, leadTimes, ordersNeed, planBlocks, startsByWeek, startsToDate, waiting } from '../../lib/flow'
import { hazardName } from '../../lib/hazard'
import { weekOf } from '../../lib/ledger'
import type { GrainRun } from '../../lib/xeno'
import type { Farm } from '../data'
import { useNav } from '../nav/route'
import { sectionById, type SectionId } from '../nav/dailyMap'
import { Attn, Btn, Card, Kpi, dayShort, kgf, secStyle } from '../ui/kit'
import { BarChart, ChartTools, MiniTable, PartBar } from '../ui/charts'
import { csvDownload } from '../ui/csv'
import { Icon } from '../ui/icons'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { speciesLook, bySpeciesOrder } from '../species'
import { plain } from '../plain'
import { ImproveForm, type ImproveSeed } from './Improve'

// Flow (Daily only, LEAN): the farm as one line of work from spawn to buyer. Where blocks and kilos are now and
// what is waiting, how long each step takes, whether the blocks started match the plan and the orders, where the
// picked kilos went, and the waste worth an improvement. Every figure comes from src/lib/flow.ts and the libs it
// names; this page only lays them out.

const LATE = '#B4530A'
const WINDOW = 91 // 13 weeks: lead times and blocks lost
const FATE_DAYS = 30
const days = (n: number | null, d = 0) => (n === null ? '-' : `${n.toFixed(d)} d`)
const pct = (n: number | null) => (n === null ? '-' : `${n.toFixed(1)}%`)

export function Flow({ f }: { f: Farm }) {
  const nav = useNav()
  const o = useOrders(null)
  const grain = useTable<GrainRun>('grain_runs')
  const [seed, setSeed] = useState<ImproveSeed | null>(null)
  const p = f.rec.practice
  const n = useMemo(() => {
    const lots = f.rec.lots
    const shelf = f.rt.shelfDays
    const need = ordersNeed(blocksForOrders(o.lines, o.recs, p.contamTargetPct, p.spareBlockPct, (sp) => planBagsFor(sp, f.crop)))
    const mon = weekOf(f.today)
    const short = o.plan.filter((r) => r.status === 'SHORT')
    const orderedKg = o.plan.reduce((t, r) => t + r.ordersKg, 0)
    let spawnGrowing = 0
    let spawnReady = 0
    for (const g of grain) {
      const alive = Math.max(0, (Number(g.bag_count) || 0) - (Number(g.bags_lost) || 0))
      if (g.status === 'incubating') spawnGrowing += alive
      else if (g.status === 'ready' || g.status === 'cold_storage') spawnReady += alive
    }
    return {
      need,
      planThis: planBlocks(weekSplit(f.today, f.crop)),
      std: startsToDate(lots, f.today),
      lead: leadTimes(lots, f.rec.harvests, f.today, WINDOW),
      fate: freshFate(f.rec.harvests, lots, f.money.sales, f.money.waste, f.today, shelf, FATE_DAYS),
      loss: blockLosses(lots, f.rec.losses, f.today, WINDOW),
      wait: waiting(f.rows, f.today),
      soldWeek: freshSold(f.money.sales, mon, f.today),
      orderedKg,
      short,
      spawnGrowing,
      spawnReady,
      lotsIn: { inc: f.rows.filter((r) => r.lot.status === 'incubating').length, fruit: f.rows.filter((r) => r.lot.status === 'fruiting').length, picking: f.rows.filter((r) => r.harvestFlag === 'PICKING').length },
    }
  }, [f, o.lines, o.recs, o.plan, p.contamTargetPct, p.spareBlockPct, grain])
  const target = p.contamTargetPct
  const lossOver = n.loss.pct !== null && n.loss.pct > target
  const totalLead = n.lead.firstDays !== null && n.fate.waitDays !== null ? n.lead.firstDays + n.fate.waitDays : null
  return (
    <Page
      title="Flow"
      sub="The farm as one line of work, from spawn to buyer: where the work is now, what is waiting, how long each step takes and what is lost on the way."
      actions={
        <Btn kind="primary" onClick={() => setSeed({})}>
          <Icon name="plus" size={18} /> Start an improvement
        </Btn>
      }
    >
      {n.short.map((r) => (
        <Attn
          key={r.species}
          kind="Short this week"
          what={`${speciesLook(r.species).name}: ${kgf(r.shortKg)} short of this week's orders.`}
          detail={`Picked so far plus what the lots should still give: ${kgf(r.supplyKg)}. Ordered: ${kgf(r.ordersKg)}.`}
          action="Open orders"
          onAction={() => nav.go('orders')}
        />
      ))}
      {n.need.blocks > n.planThis && n.planThis > 0 && (
        <Attn
          kind="Plan below orders"
          what={`The orders pull about ${n.need.blocks} blocks a week; this week's plan starts ${n.planThis}.`}
          detail="Counted with losses at your contamination target and the spare blocks on top."
          action="Open the run planner"
          onAction={() => nav.go('runplan')}
        />
      )}
      <div className="d-grid kpi">
        <Kpi
          label="Blocks started this week"
          value={String(n.std.now)}
          color={sectionById('grow').color}
          sentence={`So far, ${n.std.days === 7 ? 'all week' : `${n.std.days} day${n.std.days === 1 ? '' : 's'} in`}. Plan ${n.planThis}${n.need.blocks ? `, orders pull about ${n.need.blocks}` : ''}.`}
          change={`${n.std.before} on the same ${n.std.days === 1 ? 'day' : `${n.std.days} days`} last week`}
          onClick={() => nav.go('lots')}
        />
        <Kpi
          label="Knock to first pick"
          value={days(n.lead.firstDays)}
          color={sectionById('grow').color}
          sentence={n.lead.firstN ? `The middle of ${n.lead.firstN} lot${n.lead.firstN === 1 ? '' : 's'} first picked in 13 weeks.` : 'No first pick in 13 weeks.'}
          change={n.lead.firstDays !== null && n.lead.expFirst !== null ? `${n.lead.firstDays - n.lead.expFirst > 0 ? '+' : ''}${(n.lead.firstDays - n.lead.expFirst).toFixed(0)} d on Catawba (${n.lead.expFirst} d)` : undefined}
          up={n.lead.firstDays !== null && n.lead.expFirst !== null ? n.lead.firstDays <= n.lead.expFirst : null}
          onClick={() => nav.go('yield')}
        />
        <Kpi
          label="Picked to sold"
          value={days(n.fate.waitDays, 1)}
          color={sectionById('stock').color}
          sentence={n.fate.soldKg ? `Average wait of ${kgf(n.fate.soldKg, 0)} sold fresh in 30 days.` : 'Nothing sold fresh in 30 days.'}
          change={`Shelf life ${f.rt.shelfDays} d`}
          onClick={() => nav.go('cold')}
        />
        <Kpi
          label="Blocks lost"
          value={pct(n.loss.pct)}
          color={lossOver ? 'var(--d-alarm)' : sectionById('grow').color}
          sentence={n.loss.started ? `${n.loss.lost.toLocaleString('en-US')} of ${n.loss.started.toLocaleString('en-US')} knocked in 13 weeks.` : 'Nothing knocked in 13 weeks.'}
          change={`Target ${target}%`}
          up={n.loss.pct === null ? null : !lossOver}
          onClick={() => nav.go('hazard')}
        />
      </div>

      <Card title="Where the work is now" right={<span className="small muted">Tap a step to open it</span>}>
        <div className="d-vsm" role="list">
          <Stage sec="lab" name="Own spawn" value={n.spawnGrowing + n.spawnReady} unit="bags" sub={n.spawnGrowing + n.spawnReady ? `${n.spawnGrowing} growing, ${n.spawnReady} ready` : 'None running. Bought spawn is not counted here.'} flag={null} onOpen={() => nav.go('stock')} />
          <Arrow time={null} cap="knock" />
          <Stage
            sec="grow"
            name="Incubation"
            value={f.pipe.incubating}
            unit="blocks"
            sub={`in ${n.lotsIn.inc} lot${n.lotsIn.inc === 1 ? '' : 's'}${n.lead.expMoveOpen !== null ? `, moved on day ${n.lead.expMoveOpen} to ${n.lead.expMoveLate}` : ''}`}
            flag={n.wait.move.lots ? { tone: 'wait', text: `${n.wait.move.lots} lot${n.wait.move.lots === 1 ? '' : 's'} late to move, up to ${n.wait.move.worst} d` } : { tone: 'ok', text: 'Nothing late to move' }}
            onOpen={() => nav.go('lots')}
          />
          <Arrow time={n.lead.incDays} cap="knock to fruiting" />
          <Stage
            sec="grow"
            name="Fruiting"
            value={f.pipe.fruiting}
            unit="blocks"
            sub={`in ${n.lotsIn.fruit} lot${n.lotsIn.fruit === 1 ? '' : 's'}, ${n.lotsIn.picking} picking`}
            flag={n.wait.pick.lots ? { tone: 'wait', text: `${n.wait.pick.lots} lot${n.wait.pick.lots === 1 ? '' : 's'} past the first pick day` } : { tone: 'ok', text: 'First picks on time' }}
            onOpen={() => nav.go('lots')}
          />
          <Arrow time={n.lead.fruitDays} cap="fruiting to first pick" />
          <Stage
            sec="stock"
            name="Cold store"
            value={Math.round(f.cold.onHand * 10) / 10}
            unit="kg"
            sub={f.cold.oldest === null ? 'Nothing on hand' : `Oldest picked ${f.cold.oldest} d ago, shelf life ${f.rt.shelfDays} d`}
            flag={n.fate.wentOff > 0.005 ? { tone: 'loss', text: `${kgf(n.fate.wentOff)} of 30 days' picks went off` } : { tone: 'ok', text: 'Nothing went off in 30 days' }}
            onOpen={() => nav.go('cold')}
          />
          <Arrow time={n.fate.waitDays} cap="picked to sold" dp={1} />
          <Stage
            sec="sell"
            name="Buyers"
            value={Math.round(n.soldWeek * 10) / 10}
            unit="kg"
            sub={`sold fresh this week so far${n.orderedKg ? `, ${kgf(n.orderedKg)} ordered` : ''}`}
            flag={n.short.length ? { tone: 'wait', text: `${n.short.length} species short of orders` } : n.orderedKg ? { tone: 'ok', text: 'Orders covered' } : null}
            onOpen={() => nav.go('orders')}
          />
        </div>
        <p className="small muted" style={{ marginTop: 12 }}>
          {totalLead !== null
            ? `Knock to sale takes about ${Math.round(totalLead)} days for the middle lot: ${n.lead.firstDays} days to the first pick, then ${n.fate.waitDays!.toFixed(1)} in the cold store. Times between steps are the middle of the last 13 weeks.`
            : 'Times between steps show once lots have moved, been picked and sold. They are the middle of the last 13 weeks.'}
        </p>
      </Card>

      <div className="d-grid two">
        <StartsCard f={f} />
        <FateCard f={f} fate={n.fate} />
      </div>
      <StepTimes f={f} />
      <WasteCard f={f} n={n} onImprove={setSeed} />
      {seed && <ImproveForm f={f} rec={null} seed={seed} onClose={() => setSeed(null)} />}
    </Page>
  )
}

type Tone = 'ok' | 'wait' | 'loss'
function Stage({ sec, name, value, unit, sub, flag, onOpen }: { sec: SectionId; name: string; value: number; unit: string; sub: string; flag: { tone: Tone; text: string } | null; onOpen: () => void }) {
  const s = sectionById(sec)
  return (
    <button type="button" role="listitem" className="stage" style={secStyle(s)} onClick={onOpen}>
      <span className="nm">{name}</span>
      <span className="big">
        <b className="num">{value.toLocaleString('en-US')}</b> <small>{unit}</small>
      </span>
      <span className="sub small muted">{sub}</span>
      {flag && (
        <span className={`flag ${flag.tone}`}>
          <Icon name={flag.tone === 'ok' ? 'check' : 'warn'} size={14} stroke={flag.tone === 'ok' ? 3 : 2} />
          {flag.text}
        </span>
      )}
    </button>
  )
}

function Arrow({ time, cap, dp = 0 }: { time: number | null; cap: string; dp?: number }) {
  return (
    <div className="arrow" aria-label={time === null ? cap : `${cap}: ${time.toFixed(dp)} days`}>
      <span className="lt num">{time === null ? '' : `${time.toFixed(dp)} d`}</span>
      <Icon name="next" size={18} />
      <span className="cap">{cap}</span>
    </div>
  )
}

function StartsCard({ f }: { f: Farm }) {
  const [table, setTable] = useState(false)
  const weeks = useMemo(() => startsByWeek(f.rec.lots, f.today, 13).map((w) => ({ ...w, plan: planBlocks(weekSplit(w.week, f.crop)) })), [f.rec.lots, f.today, f.crop])
  const thisWeek = weekOf(f.today)
  const grow = sectionById('grow').color
  const rows = weeks.map((w) => [dayShort(w.week) + (w.week === thisWeek ? ' (so far)' : ''), w.blocks, w.lots, w.plan])
  return (
    <Card title="Blocks started vs plan" right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'blocks-started-by-week', rows: [['Week of', 'Blocks knocked', 'Lots', 'Plan'], ...weeks.map((w) => [w.week, w.blocks, w.lots, w.plan])] }} />}>
      {table ? (
        <MiniTable head={['Week of', 'Blocks', 'Lots', 'Plan']} rows={rows} />
      ) : (
        <>
          <BarChart
            color={grow}
            label="Blocks knocked each week, with the plan as a tick"
            bars={weeks.map((w) => ({ key: w.week, label: dayShort(w.week), value: w.blocks, mark: w.plan || null, read: `Week of ${dayShort(w.week)}${w.week === thisWeek ? ' (so far)' : ''}: ${w.blocks} blocks in ${w.lots} lot${w.lots === 1 ? '' : 's'}. Plan ${w.plan}.` }))}
          />
          <div className="d-legend">
            <span>
              <i style={{ background: grow }} />
              Blocks knocked
            </span>
            <span>
              <i className="tick" />
              Plan for the week
            </span>
          </div>
        </>
      )}
    </Card>
  )
}

const FATE_PARTS = [
  { key: 'sold', name: 'Sold fresh', color: '#1D63D8' },
  { key: 'dried', name: 'Dried', color: '#8A3D00' },
  { key: 'sample', name: 'Samples to win buyers', color: '#8DB0EE' },
  { key: 'donated', name: 'Given away', color: '#7C8A83' },
  { key: 'lost', name: 'Thrown out or composted', color: '#B42318' },
  { key: 'off', name: 'Went off, not logged', color: '#E8988F' },
  { key: 'hand', name: 'Still in the cold store', color: '#D5DAD4' },
] as const

function FateCard({ f, fate }: { f: Farm; fate: ReturnType<typeof freshFate> }) {
  const val: Record<(typeof FATE_PARTS)[number]['key'], number> = {
    sold: fate.sold,
    dried: fate.byRoute.dried,
    sample: fate.byRoute.sample,
    donated: fate.byRoute.donated,
    lost: fate.byRoute.unsold + fate.byRoute.compost,
    off: fate.wentOff,
    hand: fate.onHand,
  }
  const share = (v: number) => (fate.picked > 0 ? `${Math.round((v / fate.picked) * 100)}%` : '-')
  const lost = val.lost + val.off
  const csv = () => csvDownload('where-the-kilos-went', [['Part', 'Kilos', 'Share'], ...FATE_PARTS.map((p) => [p.name, Math.round(val[p.key] * 100) / 100, share(val[p.key])])])
  return (
    <Card
      title="Where the picked kilos went"
      right={
        <Btn sm kind="quiet" onClick={csv}>
          <Icon name="export" size={16} />
          CSV
        </Btn>
      }
    >
      <p className="d-readout" style={{ marginBottom: 8 }}>
        {fate.picked > 0 ? `${kgf(fate.picked, 0)} picked in the last 30 days. ${share(lost)} thrown out or went off.` : 'Nothing picked in the last 30 days.'}
      </p>
      <PartBar label="Where the kilos picked in the last 30 days went" parts={FATE_PARTS.map((p) => ({ key: p.key, name: p.name, color: p.color, value: val[p.key] }))} />
      <MiniTable head={['', 'Kilos', 'Share']} rows={FATE_PARTS.filter((p) => val[p.key] > 0.005 || p.key === 'sold').map((p) => [p.name, kgf(val[p.key]), share(val[p.key])])} />
      <p className="small muted">First in, first out, the same way the cold store counts. Shelf life {f.rt.shelfDays} days.</p>
    </Card>
  )
}

function StepTimes({ f }: { f: Farm }) {
  const rows = useMemo(() => {
    const species = [...new Set(f.rec.lots.map((l) => l.species_key))].sort(bySpeciesOrder)
    return species
      .map((sp) => ({ sp, t: leadTimes(f.rec.lots, f.rec.harvests, f.today, WINDOW, sp), w: freshFate(f.rec.harvests, f.rec.lots, f.money.sales, f.money.waste, f.today, f.rt.shelfDays, FATE_DAYS, sp) }))
      .filter((r) => r.t.incN || r.t.firstN || r.w.soldKg)
  }, [f])
  const vs = (v: number | null, exp: number | null) => (v === null ? '-' : exp === null ? days(v) : `${days(v)} (Catawba ${exp} d)`)
  const win = (v: number | null, a: number | null, b: number | null) => (v === null ? '-' : a === null ? days(v) : `${days(v)} (Catawba ${a} to ${b} d)`)
  return (
    <Card title="How long does each step take?">
      <p className="small muted" style={{ marginBottom: 10 }}>
        The middle lot of the last 13 weeks, by species, beside Catawba's real picks. A step counts when it finishes, so a lot still waiting shows as late on the board above, not here.
      </p>
      <RecordTable
        rows={rows}
        rowKey={(r) => r.sp}
        title={(r) => speciesLook(r.sp).name}
        noun="species"
        csv="step-times-by-species"
        empty={<p className="small muted">No lot has moved or been picked in the last 13 weeks.</p>}
        cols={[
          { key: 'sp', card: false, label: 'Species', cell: (r) => <b style={{ fontWeight: 600 }}>{speciesLook(r.sp).name}</b>, val: (r) => speciesLook(r.sp).name },
          { key: 'inc', label: 'Knock to fruiting', cell: (r) => win(r.t.incDays, r.t.expMoveOpen, r.t.expMoveLate), val: (r) => r.t.incDays, right: true },
          { key: 'fr', label: 'Fruiting to first pick', cell: (r) => days(r.t.fruitDays), val: (r) => r.t.fruitDays, right: true },
          { key: 'first', label: 'Knock to first pick', cell: (r) => vs(r.t.firstDays, r.t.expFirst), val: (r) => r.t.firstDays, right: true },
          { key: 'sold', label: 'Picked to sold', cell: (r) => days(r.w.waitDays, 1), val: (r) => (r.w.waitDays === null ? null : Math.round(r.w.waitDays * 10) / 10), right: true },
        ]}
      />
    </Card>
  )
}

interface WasteLine {
  key: string
  name: string
  value: string
  zero: boolean
  sub: ReactNode
  page: string
  seed: ImproveSeed
}

function WasteCard({ f, n, onImprove }: { f: Farm; n: { loss: ReturnType<typeof blockLosses>; fate: ReturnType<typeof freshFate>; wait: ReturnType<typeof waiting> }; onImprove: (s: ImproveSeed) => void }) {
  const nav = useNav()
  const over = n.fate.byRoute.unsold + n.fate.byRoute.compost + n.fate.byRoute.donated
  const overPct = n.fate.picked > 0 ? (over / n.fate.picked) * 100 : null
  const top = n.loss.top
  const lines: WasteLine[] = [
    {
      key: 'defects',
      name: 'Blocks lost',
      value: n.loss.lost ? `${n.loss.lost.toLocaleString('en-US')} blocks, ${pct(n.loss.pct)}` : 'None',
      zero: !n.loss.lost,
      sub: n.loss.lost ? `Of ${n.loss.started.toLocaleString('en-US')} knocked in 13 weeks.${top ? ` Most to ${top.key ? plain(hazardName(top.key)) : 'a cause not named'} (${top.bags}).` : ''}` : 'Nothing lost from lots knocked in 13 weeks.',
      page: 'hazard',
      seed: { title: top?.key ? `Lose fewer blocks to ${plain(hazardName(top.key)).toLowerCase()}` : 'Lose fewer blocks', area: 'incubation', waste: 'defects', measure: `Blocks lost, last 13 weeks: ${pct(n.loss.pct)} (${n.loss.lost} of ${n.loss.started})` },
    },
    {
      key: 'over',
      name: 'Made more than sold',
      value: over > 0.005 ? `${kgf(over)}, ${pct(overPct)}` : 'None',
      zero: over <= 0.005,
      sub: over > 0.005 ? 'Thrown out, composted or given away from the last 30 days of picks.' : 'Nothing thrown out, composted or given away in 30 days.',
      page: 'waste',
      seed: { title: 'Sell or dry more of what we pick', area: 'selling', waste: 'overproduction', measure: `Kilos thrown out, composted or given away, last 30 days: ${kgf(over)} (${pct(overPct)} of picks)` },
    },
    {
      key: 'stock',
      name: 'Went off in the cold store',
      value: n.fate.wentOff > 0.005 ? kgf(n.fate.wentOff) : 'None',
      zero: n.fate.wentOff <= 0.005,
      sub: n.fate.wentOff > 0.005 ? `Past the ${f.rt.shelfDays}-day shelf life with no sale or waste entry, from the last 30 days of picks.` : 'Every kilo picked in 30 days was sold, logged or is still fresh.',
      page: 'cold',
      seed: { title: 'Fewer kilos going off in the cold store', area: 'cold', waste: 'inventory', measure: `Kilos that went off without a record, last 30 days: ${kgf(n.fate.wentOff)}` },
    },
    {
      key: 'move',
      name: 'Waiting to move',
      value: n.wait.move.lots ? `${n.wait.move.lots} lot${n.wait.move.lots === 1 ? '' : 's'}, ${n.wait.move.lotDays} lot-days` : 'None',
      zero: !n.wait.move.lots,
      sub: n.wait.move.lots ? `${n.wait.move.blocks.toLocaleString('en-US')} blocks past their move window now, the worst ${n.wait.move.worst} days.` : 'Every lot is inside its move window.',
      page: 'lots',
      seed: { title: 'Move lots to fruiting on time', area: 'incubation', waste: 'waiting', measure: `Lots late to move: ${n.wait.move.lots} (${n.wait.move.lotDays} lot-days)` },
    },
    {
      key: 'pick',
      name: 'Waiting for a first pick',
      value: n.wait.pick.lots ? `${n.wait.pick.lots} lot${n.wait.pick.lots === 1 ? '' : 's'}, ${n.wait.pick.lotDays} lot-days` : 'None',
      zero: !n.wait.pick.lots,
      sub: n.wait.pick.lots ? `${n.wait.pick.blocks.toLocaleString('en-US')} blocks in fruiting past Catawba's first pick day with nothing picked, the worst ${n.wait.pick.worst} days.` : 'No lot in fruiting is past its first pick day.',
      page: 'lots',
      seed: { title: 'First picks on time', area: 'fruiting', waste: 'waiting', measure: `Lots past their first pick day: ${n.wait.pick.lots} (${n.wait.pick.lotDays} lot-days)` },
    },
  ]
  return (
    <Card title="Waste worth working on">
      <p className="small muted" style={{ marginBottom: 6 }}>
        Measured from the records, not guessed. Pick the biggest one, then start one improvement for it.
      </p>
      <div className="d-wastelist">
        {lines.map((l) => (
          <div key={l.key} className={`row${l.zero ? ' zero' : ''}`}>
            <span className="ic" aria-hidden style={{ color: l.zero ? 'var(--d-good)' : l.key === 'defects' || l.key === 'stock' || l.key === 'over' ? 'var(--d-alarm)' : LATE }}>
              <Icon name={l.zero ? 'check' : 'warn'} size={18} />
            </span>
            <span className="body">
              <span className="nm">
                <b>{l.name}</b>
                <span className="v num">{l.value}</span>
              </span>
              <span className="small muted">{l.sub}</span>
            </span>
            <span className="acts">
              <Btn sm kind="quiet" onClick={() => nav.go(l.page)}>
                Open
              </Btn>
              {!l.zero && (
                <Btn sm onClick={() => onImprove(l.seed)}>
                  Improve
                </Btn>
              )}
            </span>
          </div>
        ))}
      </div>
    </Card>
  )
}

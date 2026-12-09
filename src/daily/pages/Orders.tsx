import { useMemo, useState, type CSSProperties } from 'react'
import { useMoneySettings } from '../../store/useMoney'
import { useOrders, type OrdersData } from '../../store/useOrders'
import { useFx } from '../../store/useFx'
import { CHANNELS, FRESH_SPECIES, SALE_SPECIES, type Channel } from '../../data/ledger'
import { planBagsFor } from '../../data/cropplan'
import { STATION } from '../../data/farm'
import { salePrice } from '../../lib/rates'
import { addDays } from '../../lib/xeno'
import { holdFor, owed } from '../../lib/money'
import type { Sale } from '../../lib/trade'
import {
  DAY_NAMES,
  DEFAULT_DELIVERY_DAY,
  EPS,
  PAYMENT_RULE,
  blocksForOrders,
  capReachable,
  checkOrder,
  deliveredFor,
  fillRate,
  forecastGrid,
  forecastWeeks,
  lineToPay,
  linesByDay,
  mondayOf,
  offers,
  orderLines,
  orderState,
  pickSheetText,
  weekToCollect,
  weekValue,
  whatsappText,
  type OrderForm,
  type OrderLine,
  type SpeciesWeek,
  type StandingOrder,
} from '../../lib/orders'
import { changeTerms, createOrder, deleteOrder, deliverAll, deliverLine, endOrder, restartOrder, setNote, setWeekKg } from '../../lib/ordersActions'
import type { Farm } from '../data'
import { useIntent } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { Btn, Card, Empty, Kpi, Overlay, Segmented, SpeciesBadge, Tabs, crc, dayShort, kgf, numOf, usd, usePhone } from '../ui/kit'
import { MiniTable } from '../ui/charts'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { SheetForm, nv, sv, type FieldSpec, type Values } from '../ui/form'
import { useSave } from '../forms/frame'
import { TwoTap } from '../ui/twotap'
import { copyText } from '../ui/copy'
import { speciesLook } from '../species'
import { plain } from '../plain'

// Weekly orders (Terminal 5.4 STANDING ORDERS): the pull signal. Orders say what to grow and what to pick;
// everything else on this page is checked against them. Same records and actions as the Terminal.

const SELL = sectionById('sell')
const RED = '#B42318'
const spName = (s: string) => speciesLook(s).name
const product = (o: Pick<StandingOrder, 'species_key' | 'form'>) => `${spName(o.species_key)}${o.form === 'dried' ? ', dried' : ''}`
const DAY_OPTS = DAY_NAMES.map((d, i) => ({ id: String(i + 1), label: plain(d).slice(0, 3) }))
const CHANNEL_OPTS = CHANNELS.map((c) => ({ id: c.id as string, label: plain(c.label) }))
const dayName = (n: number) => plain(DAY_NAMES[n - 1])

const STATUS: Record<SpeciesWeek['status'], { word: string; style: CSSProperties }> = {
  SHORT: { word: 'Short', style: { background: '#FEF3F2', color: RED } },
  SPARE: { word: 'Uses spare', style: { background: '#FFF4DB', color: '#7A4300' } },
  OK: { word: 'Covered', style: { background: '#E3F2E9', color: '#14603B' } },
  'NO ORDERS': { word: 'No orders', style: { background: 'var(--d-sunken)', color: 'var(--d-ink-2)' } },
}
const Chip = ({ s }: { s: SpeciesWeek['status'] }) => (
  <span className="d-chip" style={STATUS[s].style}>
    {STATUS[s].word}
  </span>
)
const stateWord = (o: StandingOrder, today: string) => {
  const st = orderState(o, today)
  return st.text.replace(/(\d{4}-\d\d-\d\d)/, (d) => dayShort(d)).replace(/^\w+/, (w) => w.charAt(0) + w.slice(1).toLowerCase())
}

function WeekBar({ d, setWeek }: { d: OrdersData; setWeek: (w: string | null) => void }) {
  const tag = d.week === d.thisWeek ? 'This week' : d.week < d.thisWeek ? 'Past week' : d.week === d.nextWeek ? 'Next week' : 'Later'
  return (
    <div className="d-weekbar" role="group" aria-label="Week">
      <Btn sm kind="outline" label="Earlier week" onClick={() => setWeek(addDays(d.week, -7))}>
        ‹
      </Btn>
      <span className="wk">
        <b>Week of {dayShort(d.week)}</b>
        <small>{tag}</small>
      </span>
      <Btn sm kind="outline" label="Later week" onClick={() => setWeek(addDays(d.week, 7))}>
        ›
      </Btn>
      {d.week !== d.thisWeek && (
        <Btn sm kind="quiet" onClick={() => setWeek(null)}>
          Back to this week
        </Btn>
      )}
    </div>
  )
}

type Tab = 'week' | 'orders' | 'forecast'

export function Orders({ f }: { f: Farm }) {
  const intent = useIntent()
  // 'week:<Monday>' (from the calendar) opens This week on that week.
  const [week, setWeek] = useState<string | null>(intent?.startsWith('week:') ? intent.slice(5) : null)
  const [tab, setTab] = useState<Tab>(intent?.startsWith('tab:') ? (intent.slice(4) as Tab) : intent === 'add' ? 'orders' : 'week')
  const [adding, setAdding] = useState(intent === 'add')
  const d = useOrders(week)
  return (
    <Page
      title="Weekly orders"
      sub={`Buyers who take the same every week. Orders are what the farm grows and picks for. ${plain(PAYMENT_RULE)}`}
      actions={
        <Btn kind="primary" onClick={() => setAdding(true)}>
          New order
        </Btn>
      }
    >
      <Tabs
        value={tab}
        onPick={setTab}
        options={[
          { id: 'week', label: 'This week' },
          { id: 'orders', label: 'Standing orders' },
          { id: 'forecast', label: 'Forecast' },
        ]}
      />
      {tab !== 'forecast' && <WeekBar d={d} setWeek={setWeek} />}
      {tab === 'week' && <WeekTab d={d} />}
      {tab === 'orders' && <OrdersTab d={d} f={f} />}
      {tab === 'forecast' && <ForecastTab d={d} />}
      {adding && <NewOrder d={d} f={f} onClose={() => setAdding(false)} />}
    </Page>
  )
}

// ---------- this week: orders against supply, then pack and deliver ----------

function WeekTab({ d }: { d: OrdersData }) {
  const ivaPct = useMoneySettings().ivaPct
  const [msg, setMsg] = useState('')
  const live = d.lines.filter((l) => l.kg > 0 || deliveredFor(l, d.sales).length > 0)
  const fill = fillRate(live, d.sales)
  const days = useMemo(() => linesByDay(live), [live])
  const rows = d.plan.filter((p) => p.ordersKg > 0 || p.supplyKg > 0)
  const short = rows.filter((p) => p.status === 'SHORT')
  const dried = live.filter((l) => l.order.form === 'dried')
  const value = weekValue(live)
  const collect = weekToCollect(live, ivaPct)
  const over = d.dep.rows.filter((r) => r.level === 'over')
  const copy = async () => setMsg((await copyText(pickSheetText(d.week, d.plan, d.lines, spName, ivaPct))) ? 'Pick sheet copied.' : 'Could not copy. Select the text by hand.')
  return (
    <>
      <div className="d-grid kpi">
        <Kpi label="Ordered" value={kgf(fill.orderedKg)} color={SELL.color} sentence={`${fill.lines} line${fill.lines === 1 ? '' : 's'}, ${crc(value)} before IVA${collect !== value ? `, ${crc(collect)} to collect` : ''}.`} />
        <Kpi label="Delivered" value={`${fill.done} of ${fill.lines}`} color={SELL.color} sentence={`${kgf(fill.deliveredKg)} of ${kgf(fill.orderedKg)}.`} />
        <Kpi label="Species short" value={short.length} color={short.length ? RED : SELL.color} up={short.length ? false : null} sentence={short.length ? short.map((p) => `${spName(p.species)} ${kgf(p.shortKg)}`).join(', ') : 'The rooms cover every order.'} />
        <Kpi label="Biggest buyer" value={d.dep.rows[0] ? `${d.dep.rows[0].sharePct.toFixed(0)}%` : '-'} color={over.length ? RED : SELL.color} sentence={d.dep.rows[0] ? `${d.dep.rows[0].buyer}, of this week's orders. The cap is ${d.practice.buyerCapPct}%.` : 'No orders this week.'} />
      </div>
      {short.length > 0 && (
        <div className="d-attn alarm" role="alert">
          <span className="body">
            <span className="what">Short: {short.map((p) => `${spName(p.species)} ${kgf(p.shortKg)}${p.blocksShort ? ` (${p.blocksShort} blocks)` : ''}`).join(', ')}.</span>
            <span className="small">Cut a buyer a little, use what is in the cold store, or tell the buyer now.</span>
          </span>
        </div>
      )}
      <Card title="Orders against what the rooms will give">
        {rows.length ? (
          <RecordTable
            rows={rows}
            rowKey={(p) => p.species}
            title={(p) => spName(p.species)}
            lead={(p) => <SpeciesBadge species={p.species} />}
            cols={[
              { key: 'sp', card: false, label: 'Species', cell: (p) => spName(p.species) },
              { key: 'ord', label: 'Ordered', right: true, cell: (p) => <>{kgf(p.ordersKg)}{p.unconfirmedKg > EPS && <small className="muted"> ({kgf(p.unconfirmedKg)} not confirmed)</small>}</> },
              { key: 'sup', label: 'Supply', right: true, cell: (p) => kgf(p.supplyKg) },
              { key: 'free', label: 'Free to sell', right: true, cell: (p) => (p.status === 'SHORT' ? <span style={{ color: RED }}>-{kgf(p.shortKg)}</span> : kgf(p.surplusKg)) },
              { key: 'st', label: 'State', cell: (p) => <Chip s={p.status} /> },
              { key: 'from', label: 'Pick from', cell: (p) => (p.lots.length ? p.lots.slice(0, 4).map((l) => `${l.lot_code} (${kgf(l.kg)})`).join(', ') : '-') },
            ]}
          />
        ) : (
          <p className="muted">No orders and nothing forecast for this week.</p>
        )}
        <p className="small muted" style={{ marginTop: 8 }}>
          Supply = picked this week plus what the lots should still give. {d.practice.spareBlockPct}% is kept back as spare and never promised. Fresh orders only.
        </p>
      </Card>
      <Card
        title="Pack and deliver"
        right={
          <Btn sm kind="quiet" onClick={() => void copy()}>
            Copy pick sheet
          </Btn>
        }
      >
        {msg && (
          <p className="small muted" role="status">
            {msg}
          </p>
        )}
        {days.length === 0 && <p className="muted">Nothing to pack this week.</p>}
        {days.map(([day, ls]) => (
          <DayBlock key={day} day={day} ls={ls} d={d} ivaPct={ivaPct} />
        ))}
        {dried.length > 0 && <p className="small muted">Dried orders ({kgf(dried.reduce((n, l) => n + l.kg, 0))}) come from the dryer, not the fresh forecast. Check the dried stock before you promise them.</p>}
        <p className="small muted">Delivered logs a sale at the order price, paid on the spot. Businesses pay the price plus {ivaPct}% IVA; everyone else pays the price with IVA inside. Undo reverses it.</p>
      </Card>
    </>
  )
}

function DayBlock({ day, ls, d, ivaPct }: { day: string; ls: OrderLine[]; d: OrdersData; ivaPct: number }) {
  const s = useSave()
  const allDone = ls.every((l) => deliveredFor(l, d.sales).length > 0)
  const v = weekValue(ls)
  const c = weekToCollect(ls, ivaPct)
  return (
    <section className="d-dayblock">
      <div className="d-dayhead">
        <b>
          {dayName(ls[0].order.day_of_week)} {dayShort(day)}
        </b>
        <span className="small muted">
          {crc(v)}
          {c !== v ? ` · collect ${crc(c)} with IVA` : ''}
        </span>
        <Btn sm kind="outline" disabled={allDone || s.busy} onClick={() => void s.run(`${plain(DAY_NAMES[ls[0].order.day_of_week - 1]).toUpperCase()} ${day}: ALL DELIVERED`, () => deliverAll(s.store, ls, d.sales), (n) => `${n} deliver${n === 1 ? 'y' : 'ies'} logged as paid sales.`)}>
          {allDone ? 'All delivered' : 'Deliver all'}
        </Btn>
      </div>
      <div className="d-list">
        {ls.map((l) => (
          <PackLine key={l.order.id} l={l} d={d} ivaPct={ivaPct} />
        ))}
      </div>
    </section>
  )
}

function PackLine({ l, d, ivaPct }: { l: OrderLine; d: OrdersData; ivaPct: number }) {
  const s = useSave()
  const [kg, setKg] = useState(String(Math.round(l.kg * 100) / 100))
  const done = deliveredFor(l, d.sales)
  const o = l.order
  const pay = lineToPay(l, ivaPct)
  if (done.length) {
    const k = done.reduce((n, x) => n + Number(x.kg), 0)
    return (
      <div className="d-row" style={{ opacity: 0.75 }}>
        <span className="main">
          <b>{o.buyer}</b>
          <small>
            {product(o)} · delivered {kgf(k, 2)}
            {Math.abs(k - l.kg) > EPS ? ` (ordered ${kgf(l.kg, 2)})` : ''} · {crc(done.reduce((n, x) => n + Number(x.amount_crc), 0))}
          </small>
        </span>
        <span className="end">
          <span className="d-chip" style={STATUS.OK.style}>
            Delivered
          </span>
        </span>
      </div>
    )
  }
  const hold = holdFor(owed(d.sales as Sale[], d.now), o.buyer)
  const k = numOf(kg)
  return (
    <div className="d-row d-packline">
      <span className="main">
        <b>
          {o.buyer}
          {!o.confirmed && <span className="d-chip" style={{ marginLeft: 6, ...STATUS.SPARE.style }}>Not confirmed</span>}
          {l.deliveryOn < d.now && <span className="d-chip" style={{ marginLeft: 6, ...STATUS.SHORT.style }}>Overdue</span>}
          {hold && <span className="d-chip" style={{ marginLeft: 6, ...STATUS.SHORT.style }}>Owes {crc(hold.crc)}</span>}
        </b>
        <small>
          {product(o)} · {kgf(l.kg, 2)} at {crc(Number(o.price_crc_per_kg))} · {pay.total > l.crc ? `${crc(l.crc)} + IVA ${crc(pay.iva)} = ${crc(pay.total)}` : `${crc(l.crc)}${pay.iva > 0 ? ' (IVA inside)' : ''}`}
          {hold ? ' · cash on delivery: collect what is owed first' : ''}
        </small>
      </span>
      <span className="end" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input className="d-input num" style={{ width: 84, minHeight: 40, textAlign: 'right' }} inputMode="decimal" aria-label={`Kilos delivered to ${o.buyer}`} value={kg} onChange={(e) => setKg(e.target.value)} />
        <Btn sm kind="primary" disabled={k === null || k <= 0 || s.busy} onClick={() => void s.run(`${o.buyer.toUpperCase()}: DELIVERED ${kg} KG`, () => deliverLine(s.store, l, d.sales, k ?? NaN), () => `${kgf(k ?? 0, 2)} delivered to ${o.buyer}, logged as a paid sale.`)}>
          Delivered
        </Btn>
      </span>
      {s.err && (
        <p className="small" role="alert" style={{ color: RED, width: '100%' }}>
          {s.err}
        </p>
      )}
    </div>
  )
}

// ---------- standing orders: share, list, blocks to knock ----------

function OrdersTab({ d, f }: { d: OrdersData; f: Farm }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [show, setShow] = useState<'running' | 'all'>('running')
  const cap = d.practice.buyerCapPct
  const plan = useMemo(() => blocksForOrders(d.lines, d.recs, d.practice.contamTargetPct, d.practice.spareBlockPct, planBagsFor), [d.lines, d.recs, d.practice.contamTargetPct, d.practice.spareBlockPct])
  const list = useMemo(() => [...d.orders].filter((o) => show === 'all' || orderState(o, f.today).running || o.start_on > f.today).sort((a, b) => a.buyer.localeCompare(b.buyer) || b.start_on.localeCompare(a.start_on)), [d.orders, show, f.today])
  const opened = d.orders.find((o) => o.id === openId) ?? null
  const lineOf = (o: StandingOrder) => d.lines.find((l) => l.order.id === o.id) ?? null
  return (
    <>
      <Card title={`Share of this week's orders, by buyer (cap ${cap}%)`}>
        {d.dep.rows.length ? (
          <div className="d-list" style={{ gap: 6 }}>
            {d.dep.rows.map((r) => (
              <div key={r.buyer} className="d-sharerow">
                <span className="nm">{r.buyer}</span>
                <span className="bar" aria-hidden="true">
                  <i style={{ width: `${Math.min(100, r.sharePct)}%`, background: r.level === 'over' ? RED : r.level === 'near' ? '#B4530A' : SELL.color }} />
                  <em style={{ left: `${Math.min(100, cap)}%` }} />
                </span>
                <b className="num">{r.sharePct.toFixed(0)}%</b>
                <span className="small muted num">{crc(r.crc)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">No orders this week.</p>
        )}
        {d.dep.rows.some((r) => r.level === 'over') && <p className="small" style={{ color: RED, marginTop: 8 }}>{d.dep.rows.filter((r) => r.level === 'over').map((r) => r.buyer).join(', ')}: more than {cap}% of the week. If they stop, a big part of the crop has no buyer. Find another buyer before taking more from them.</p>}
        {d.dep.buyers > 0 && !capReachable(d.dep.buyers, cap) && <p className="small muted" style={{ marginTop: 6 }}>With {d.dep.buyers} buyer{d.dep.buyers > 1 ? 's' : ''}, every share is above {cap}% by simple arithmetic. It clears once there are at least {Math.ceil(100 / cap)}.</p>}
        {d.dep.totalCrc > 0 && d.dep.unconfirmedPct > 0 && <p className="small muted">{d.dep.unconfirmedPct.toFixed(0)}% of the week's order value is not yet confirmed.</p>}
      </Card>
      <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
        <Segmented label="Show" value={show} onPick={setShow} options={[{ id: 'running', label: 'Running and coming' }, { id: 'all', label: `All ever (${d.orders.length})` }]} />
      </div>
      <RecordTable
        rows={list}
        rowKey={(o) => o.id}
        noun="orders"
        find={(o) => `${o.buyer} ${product(o)}`}
        onRow={(o) => setOpenId(o.id)}
        title={(o) => `${o.buyer} · ${kgf(Number(o.kg))} a week`}
        lead={(o) => <SpeciesBadge species={o.species_key} />}
        empty={<Empty text="No standing orders yet." />}
        cols={[
          { key: 'b', card: false, label: 'Buyer', cell: (o) => <b style={{ fontWeight: 600 }}>{o.buyer}</b>, val: (o) => o.buyer },
          { key: 'p', label: 'Product', cell: (o) => product(o), val: (o) => product(o) },
          { key: 'kg', card: false, label: 'Kilos a week', right: true, cell: (o) => kgf(Number(o.kg)), val: (o) => Number(o.kg) },
          { key: 'pr', label: '₡ a kilo', right: true, cell: (o) => crc(Number(o.price_crc_per_kg)), val: (o) => Number(o.price_crc_per_kg) },
          { key: 'day', label: 'Day', cell: (o) => `${dayName(o.day_of_week).slice(0, 3)}${o.confirmed ? '' : ' (not confirmed)'}`, val: (o) => o.day_of_week },
          { key: 'wk', card: false, label: 'This week', right: true, cell: (o) => { const l = lineOf(o); return l ? (l.skipped ? 'Skipped' : `${kgf(l.kg)}${l.changed ? ' (changed)' : ''}`) : '-' } },
          { key: 'st', label: 'State', cell: (o) => stateWord(o, f.today), val: (o) => o.start_on },
        ]}
      />
      {plan.length > 0 && (
        <Card title="Blocks to knock each week for these orders">
          <MiniTable
            head={['Species', 'Ordered', 'Kilos a block', 'Blocks needed', 'In the crop plan']}
            rows={plan.map((r) => [spName(r.species), kgf(r.kg), r.fig.kgPerBlock === null ? '-' : `${r.fig.kgPerBlock.toFixed(2)} (${r.fig.src === 'OWN' ? 'your runs' : 'Catawba'})`, r.need ? r.need.total : '-', r.plan === null ? 'Not in plan' : `${r.plan}${r.short ? ' - too few' : ''}`])}
          />
          <p className="small muted" style={{ marginTop: 8 }}>
            Blocks needed = kilos / kilos a block, raised for losses at your {d.practice.contamTargetPct}% contamination target, plus the {d.practice.spareBlockPct}% spare. Kilos a block are Catawba's until you have 5 finished runs of a species.
          </p>
        </Card>
      )}
      {opened && <OrderSheet key={opened.id} o={opened} d={d} f={f} onClose={() => setOpenId(null)} />}
    </>
  )
}

type Act = 'week' | 'terms' | 'end' | 'restart' | 'note'

function OrderSheet({ o, d, f, onClose }: { o: StandingOrder; d: OrdersData; f: Farm; onClose: () => void }) {
  const s = useSave()
  const fx = useFx()
  const [act, setAct] = useState<Act | null>(null)
  const line = d.lines.find((l) => l.order.id === o.id) ?? null
  const st = orderState(o, f.today)
  const ended = st.text.startsWith('ENDED')
  const prev = o.prev_id ? d.orders.find((x) => x.id === o.prev_id) : null
  const rate = fx.today.rate
  const close = () => setAct(null)
  return (
    <Overlay title={`${o.buyer}: ${product(o).toLowerCase()}`} onClose={onClose} narrow>
      <div className="d-facts" style={{ marginBottom: 14 }}>
        <div>
          <b>{kgf(Number(o.kg))}</b>
          <span>every {dayName(o.day_of_week)}</span>
        </div>
        <div>
          <b>{crc(Number(o.price_crc_per_kg))}</b>
          <span>a kilo {rate ? `(${usd(Number(o.price_crc_per_kg) / rate)})` : ''}</span>
        </div>
        <div>
          <b>{stateWord(o, f.today)}</b>
          <span>{o.confirmed ? 'Confirmed' : 'Not confirmed'} · from {dayShort(o.start_on)}</span>
        </div>
      </div>
      {prev && <p className="small muted">Changed from an earlier order: {kgf(Number(prev.kg))} at {crc(Number(prev.price_crc_per_kg))}.</p>}
      {o.notes && <p className="small">Note: {o.notes}</p>}
      {line && (
        <p className="small" style={{ margin: '8px 0' }}>
          Week of {dayShort(line.week)}: <b>{line.skipped ? 'skipped' : kgf(line.kg)}</b>
          {line.changed && !line.skipped ? ` (standing ${kgf(line.standardKg)})` : ''}
          {line.note ? ` · ${line.note}` : ''}
        </p>
      )}
      <div className="d-list">
        {line && (
          <button type="button" className="d-row" onClick={() => setAct('week')}>
            <span className="main">
              <b>Change this week only</b>
              <small>Different kilos, or skip the week of {dayShort(line.week)}</small>
            </span>
          </button>
        )}
        {ended ? (
          <button type="button" className="d-row" onClick={() => setAct('restart')}>
            <span className="main">
              <b>Restart the order</b>
              <small>Same terms, from a Monday you pick</small>
            </span>
          </button>
        ) : (
          <>
            <button type="button" className="d-row" onClick={() => setAct('terms')}>
              <span className="main">
                <b>Change kilos, price or day</b>
                <small>From a Monday on. Earlier weeks keep the old terms.</small>
              </span>
            </button>
            <button type="button" className="d-row" onClick={() => setAct('end')}>
              <span className="main">
                <b>Stop the order</b>
                <small>Pick the last delivery day</small>
              </span>
            </button>
          </>
        )}
        <button type="button" className="d-row" onClick={() => setAct('note')}>
          <span className="main">
            <b>{o.notes ? 'Change the note' : 'Add a note'}</b>
            <small>Pack size, gate code, who to ask for</small>
          </span>
        </button>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
        <TwoTap kind="outline" onYes={() => void s.run(`${o.buyer.toUpperCase()}: ORDER DELETED`, () => deleteOrder(s.store, o, d.weeks).then(() => true), () => `The order from ${o.buyer} was deleted. Its deliveries stay as sales.`).then((r) => r && onClose())}>
          Delete order
        </TwoTap>
      </div>
      {s.err && (
        <p className="small" role="alert" style={{ color: RED }}>
          {s.err}
        </p>
      )}
      {act === 'week' && line && (
        <SheetForm
          title={`Week of ${dayShort(line.week)} only`}
          section={SELL}
          today={f.today}
          fields={[
            { key: 'kg', label: 'Kilos this week', kind: 'number', unit: 'kg', step: 0.5, hint: '0 skips the week.' },
            { key: 'note', label: 'Note', kind: 'text', optional: true, placeholder: 'Closed for a holiday' },
          ]}
          initial={{ kg: String(line.kg), note: line.note ?? '' }}
          label={() => `${o.buyer.toUpperCase()}: WEEK ${line.week} SET`}
          save={(v) => setWeekKg(s.store, o, line.week, nv(v, 'kg'), sv(v, 'note'), d.weeks)}
          done={(v) => (nv(v, 'kg') === 0 ? `${o.buyer} skips the week of ${dayShort(line.week)}.` : `${o.buyer} takes ${kgf(nv(v, 'kg') ?? 0)} in the week of ${dayShort(line.week)}.`)}
          extra={line.changed || line.skipped ? { label: `Back to ${kgf(Number(o.kg))}`, run: () => setWeekKg(s.store, o, line.week, null, null, d.weeks), done: `${o.buyer} is back to the standing ${kgf(Number(o.kg))}.`, undoLabel: `${o.buyer.toUpperCase()}: WEEK ${line.week} BACK TO STANDING` } : undefined}
          onClose={close}
        />
      )}
      {act === 'terms' && (
        <SheetForm
          title="Change the order"
          section={SELL}
          today={f.today}
          fields={[
            { key: 'kg', label: 'Kilos a week', kind: 'number', unit: 'kg', step: 0.5 },
            { key: 'price', label: '₡ a kilo', kind: 'number', money: true, decimal: false, step: 500 },
            { key: 'dow', label: 'Delivery day', kind: 'seg', options: DAY_OPTS },
            { key: 'from', label: 'From the week of', kind: 'day', future: true, hint: 'Starts on that Monday.' },
            { key: 'conf', label: 'The buyer has confirmed', kind: 'toggle' },
          ]}
          initial={{ kg: String(o.kg), price: String(o.price_crc_per_kg), dow: String(o.day_of_week), from: addDays(d.thisWeek, 7), conf: o.confirmed }}
          label={(v) => `${o.buyer.toUpperCase()}: NEW TERMS FROM ${mondayOf(sv(v, 'from'))}`}
          save={(v) => changeTerms(s.store, o, { kg: nv(v, 'kg'), price: nv(v, 'price'), day_of_week: Number(sv(v, 'dow')), confirmed: !!v.conf }, mondayOf(sv(v, 'from')), d.weeks)}
          done={(v) => `${o.buyer}: ${kgf(nv(v, 'kg') ?? 0)} at ${crc(nv(v, 'price'))} from ${dayShort(mondayOf(sv(v, 'from')))}.`}
          onClose={close}
        />
      )}
      {act === 'end' && (
        <SheetForm
          title="Stop the order"
          section={SELL}
          today={f.today}
          fields={[{ key: 'last', label: 'Last delivery on', kind: 'day', future: true }]}
          initial={{ last: o.end_on ?? f.today }}
          label={(v) => `${o.buyer.toUpperCase()}: ENDS ${sv(v, 'last')}`}
          save={(v) => endOrder(s.store, o, sv(v, 'last'))}
          done={(v) => `The order from ${o.buyer} ends after ${dayShort(sv(v, 'last'))}.`}
          saveWord={() => 'Stop the order'}
          onClose={close}
        />
      )}
      {act === 'restart' && (
        <SheetForm
          title="Restart the order"
          section={SELL}
          today={f.today}
          fields={[{ key: 'from', label: 'From the week of', kind: 'day', future: true, hint: 'Starts on that Monday.' }]}
          initial={{ from: addDays(d.thisWeek, 7) }}
          label={(v) => `${o.buyer.toUpperCase()}: RESTARTED FROM ${mondayOf(sv(v, 'from'))}`}
          save={(v) => restartOrder(s.store, o, mondayOf(sv(v, 'from')))}
          done={(v) => `${o.buyer} restarts from ${dayShort(mondayOf(sv(v, 'from')))}.`}
          onClose={close}
        />
      )}
      {act === 'note' && (
        <SheetForm
          title="Note on the order"
          section={SELL}
          today={f.today}
          fields={[{ key: 'notes', label: 'Note', kind: 'note', optional: true }]}
          initial={{ notes: o.notes ?? '' }}
          label={() => 'NOTE SAVED'}
          save={(v) => setNote(s.store, o, sv(v, 'notes'))}
          done={() => 'Note saved.'}
          onClose={close}
        />
      )}
    </Overlay>
  )
}

// ---------- new order ----------

function NewOrder({ d, f, onClose }: { d: OrdersData; f: Farm; onClose: () => void }) {
  const s = useSave()
  const names = useMemo(() => [...new Set(d.orders.map((o) => o.buyer))].sort(), [d.orders])
  const priceOf = (v: Values) => nv(v, 'price') ?? salePrice(sv(v, 'species'), sv(v, 'form') as OrderForm, f.rt).price
  const firstWeek = addDays(d.thisWeek, d.now > addDays(d.thisWeek, DEFAULT_DELIVERY_DAY - 1) ? 7 : 0)
  const input = (v: Values) => ({ buyer: sv(v, 'buyer'), species_key: sv(v, 'species'), form: sv(v, 'form') as OrderForm, kg: nv(v, 'kg'), price: priceOf(v), day_of_week: Number(sv(v, 'dow')), start_on: mondayOf(sv(v, 'from')) })
  const fields: FieldSpec[] = [
    { key: 'buyer', label: 'Buyer', kind: 'pick', addNew: true, options: names.map((n) => ({ id: n, label: n })), placeholder: 'Choose or type a new name' },
    { key: 'channel', label: 'Type', kind: 'pick', options: CHANNEL_OPTS },
    { key: 'species', label: 'Species', kind: 'pick', options: SALE_SPECIES.map((k) => ({ id: k, label: spName(k) })) },
    { key: 'form', label: 'Fresh or dried', kind: 'seg', options: [{ id: 'fresh', label: 'Fresh' }, { id: 'dried', label: 'Dried' }] },
    { key: 'kg', label: 'Kilos a week', kind: 'number', unit: 'kg', step: 0.5, quick: [1, 2, 5] },
    { key: 'price', label: '₡ a kilo', kind: 'number', money: true, decimal: false, step: 500, optional: true, hint: 'Leave empty for the list price. Fixed for the order.' },
    { key: 'dow', label: 'Delivery day', kind: 'seg', options: DAY_OPTS },
    { key: 'from', label: 'First week', kind: 'day', future: true, hint: 'Starts on that Monday.' },
    { key: 'conf', label: 'The buyer has confirmed', kind: 'toggle' },
    { key: 'notes', label: 'Note', kind: 'note', optional: true },
    {
      key: 'sum',
      label: 'What it is worth',
      kind: 'info',
      text: (v) => {
        const k = nv(v, 'kg')
        const p = priceOf(v)
        if (!k || !p) return p ? `List price ${crc(p)} a kilo.` : 'No list price for this product: type one.'
        return `${crc(k * p)} a week, about ${crc(k * p * 52)} a year at this price.`
      },
    },
  ]
  return (
    <SheetForm
      title="New weekly order"
      section={SELL}
      today={f.today}
      fields={fields}
      initial={{ buyer: null, channel: 'restaurant', species: FRESH_SPECIES[0], form: 'fresh', kg: '', price: '', dow: String(DEFAULT_DELIVERY_DAY), from: firstWeek, conf: false, notes: '' }}
      check={(v) => checkOrder(input(v))}
      label={(v) => `STANDING ORDER: ${sv(v, 'buyer').trim().toUpperCase()} ${sv(v, 'kg')} KG ${spName(sv(v, 'species')).toUpperCase()}`}
      save={(v) => createOrder(s.store, { ...input(v), channel: sv(v, 'channel') as Channel, confirmed: !!v.conf, notes: sv(v, 'notes') })}
      done={(v) => `${sv(v, 'buyer').trim()} takes ${kgf(nv(v, 'kg') ?? 0)} of ${spName(sv(v, 'species')).toLowerCase()} every ${dayName(Number(sv(v, 'dow')))} from ${dayShort(mondayOf(sv(v, 'from')))}.`}
      saveWord={() => 'Save order'}
      onClose={onClose}
    />
  )
}

// ---------- forecast ----------

function ForecastTab({ d }: { d: OrdersData }) {
  const phone = usePhone()
  const [n, setN] = useState<1 | 2 | 3>(3)
  const [all, setAll] = useState(false)
  const weeks = useMemo(() => forecastWeeks(d.forecasts, d.now, n), [d.forecasts, d.now, n])
  const orderWeeks = useMemo(() => weeks.map((w) => orderLines(d.orders, d.weeks, w.week)), [weeks, d.orders, d.weeks])
  const picked = useMemo(() => new Map(d.plan.map((p) => [p.species, p.pickedKg])), [d.plan])
  const grid = useMemo(() => forecastGrid(weeks, orderWeeks, picked), [weeks, orderWeeks, picked])
  const rows = [...grid.rows].sort((a, b) => speciesLook(a.species).name.localeCompare(speciesLook(b.species).name))
  const late = d.forecasts.filter((x) => x.flag === 'LATE')
  const noFig = d.forecasts.filter((x) => x.flag === 'NO FIGURE')
  const lots = all ? d.forecasts : d.forecasts.filter((x) => x.remainingKg > 0 || x.flag === 'NO FIGURE')
  return (
    <>
      <div style={{ display: 'flex' }}>
        <Segmented label="Weeks" value={n} onPick={setN} options={[{ id: 1, label: '1 week' }, { id: 2, label: '2 weeks' }, { id: 3, label: '3 weeks' }]} />
      </div>
      <Card title="Kilos coming against kilos ordered">
        {rows.length ? (
          <div className="d-table-wrap">
            <table className="d-table">
              <thead>
                <tr>
                  <th>Species</th>
                  {weeks.map((w, i) => (
                    <th key={w.week} className="r">
                      {i === 0 ? 'This week' : `Week of ${dayShort(w.week)}`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.species}>
                    <td>
                      <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                        <SpeciesBadge species={r.species} />
                        {!phone && speciesLook(r.species).name}
                      </span>
                    </td>
                    {r.cells.map((c) => (
                      <td key={c.week} className="r num" style={c.short ? { background: '#FEF3F2', color: RED } : undefined}>
                        <b>{kgf(c.supplyKg)}</b>
                        <small className="muted" style={{ display: 'block' }}>
                          {c.orderedKg > 0 ? `${kgf(c.orderedKg)} ordered${c.short ? ', short' : ''}` : 'no orders'}
                        </small>
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td>
                    <b>Total</b>
                  </td>
                  {grid.totals.map((t, i) => (
                    <td key={i} className="r num">
                      <b>{kgf(t)}</b>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">No lots are due to give mushrooms in the next {n} week{n > 1 ? 's' : ''}.</p>
        )}
        <p className="small muted" style={{ marginTop: 8 }}>
          Each cell: kilos expected (picked so far this week plus still to come) and kilos ordered. A red cell means the orders are more than the rooms will give.
        </p>
      </Card>
      {(late.length > 0 || noFig.length > 0) && (
        <div className="d-attn" role="note">
          <span className="body">
            {late.length > 0 && <span className="what">{late.length} lot{late.length > 1 ? 's are' : ' is'} past the expected window with nothing picked ({late.slice(0, 6).map((x) => x.lot.lot_code).join(', ')}). They are counted as starting now. Check them.</span>}
            {noFig.length > 0 && <span className="small">{noFig.length} lot{noFig.length > 1 ? 's' : ''} of a species with no yield figure are left out ({[...new Set(noFig.map((x) => spName(x.species)))].join(', ')}).</span>}
          </span>
        </div>
      )}
      <RecordTable
        rows={lots}
        rowKey={(x) => x.lot.id}
        noun="lots"
        find={(x) => `${x.lot.lot_code} ${spName(x.species)}`}
        title={(x) => `${x.lot.lot_code} · ${kgf(x.remainingKg)} to come`}
        lead={(x) => <SpeciesBadge species={x.species} />}
        empty={<Empty text="No live lots." />}
        cols={[
          { key: 'lot', card: false, label: 'Lot', cell: (x) => <b style={{ fontWeight: 600 }}>{x.lot.lot_code}</b>, val: (x) => x.lot.lot_code },
          { key: 'bl', label: 'Blocks', right: true, cell: (x) => x.blocks, val: (x) => x.blocks },
          { key: 'pk', label: 'Picked', right: true, cell: (x) => kgf(x.pickedKg), val: (x) => x.pickedKg },
          { key: 'tc', card: false, label: 'To come', right: true, cell: (x) => kgf(x.remainingKg), val: (x) => x.remainingKg },
          { key: 'win', label: 'Window', cell: (x) => (x.from ? `${dayShort(x.from)} to ${dayShort(x.to)}` : '-'), val: (x) => x.from ?? '' },
          { key: 'st', label: 'State', cell: (x) => <span style={x.flag === 'LATE' ? { color: RED, fontWeight: 600 } : undefined}>{plain(x.flag)}</span>, val: (x) => x.flag },
        ]}
      />
      {d.forecasts.length > lots.length || all ? (
        <div>
          <Btn sm kind="quiet" onClick={() => setAll(!all)}>
            {all ? 'Only lots with kilos to come' : `Show all ${d.forecasts.length} lots`}
          </Btn>
        </div>
      ) : null}
      <p className="small muted">Kilos to come = the lot's expected kilos less what was picked, spread over its picking days. Expected kilos use Catawba's figures until you have 5 finished runs of a species, then your own.</p>
    </>
  )
}

// ---------- price list (station pricelist) ----------

export function PriceList({ f }: { f: Farm }) {
  const [week, setWeek] = useState<string | null>(null)
  const d = useOrders(week)
  const ivaPct = useMoneySettings().ivaPct
  const offs = useMemo(() => offers(d.plan, (s) => salePrice(s, 'fresh', f.rt).price, spName), [d.plan, f.rt])
  const text = useMemo(() => whatsappText({ lang: 'EN', week: d.week, offers: offs, farm: STATION.company, ivaPct }), [d.week, offs, ivaPct])
  const [edited, setEdited] = useState<{ key: string; text: string } | null>(null)
  const key = `${d.week}|${text}`
  const shown = edited && edited.key === key ? edited.text : text
  const [msg, setMsg] = useState('')
  const copy = async () => setMsg((await copyText(shown)) ? 'Copied. Paste it into WhatsApp.' : 'Could not copy. Select the text by hand.')
  return (
    <Page title="Price list" sub="What is free to sell this week, as a WhatsApp message for businesses. Free = what the lots will give, less the spare, less weekly orders, down to the half kilo.">
      <WeekBar d={d} setWeek={setWeek} />
      <div className="d-grid two">
        <Card title="Free to sell">
          {offs.length ? (
            <MiniTable head={['Species', 'Free', '₡ a kilo', `With ${ivaPct}% IVA`]} rows={offs.map((o) => [o.name, kgf(o.kg), o.price ? crc(o.price) : 'No price', o.price ? crc(o.price * (1 + ivaPct / 100)) : '-'])} />
          ) : (
            <p className="muted">Nothing is free this week: everything coming is ordered or kept as spare.</p>
          )}
          <p className="small muted" style={{ marginTop: 8 }}>
            Prices come from the price book. Under 1 kg is not offered.
          </p>
        </Card>
        <Card title="Message">
          <textarea className="d-input" style={{ width: '100%', minHeight: 260, fontFamily: 'inherit', padding: 12 }} aria-label="WhatsApp message" value={shown} onChange={(e) => setEdited({ key, text: e.target.value })} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <Btn kind="primary" onClick={() => void copy()}>
              Copy message
            </Btn>
            <a className="d-btn outline" href={`https://wa.me/?text=${encodeURIComponent(shown)}`} target="_blank" rel="noopener noreferrer">
              Open WhatsApp
            </a>
            {edited && edited.key === key && (
              <Btn kind="quiet" onClick={() => setEdited(null)}>
                Reset text
              </Btn>
            )}
          </div>
          {msg && (
            <p className="small muted" role="status" style={{ marginTop: 8 }}>
              {msg}
            </p>
          )}
        </Card>
      </div>
    </Page>
  )
}


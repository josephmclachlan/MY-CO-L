import { weekToDate } from '../../lib/overview'
import { useMemo, useState } from 'react'
import { addDays, weekOf } from '../../lib/ledger'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useNav } from '../nav/route'
import { Attn, Btn, Card, Kpi, Segmented, crc, crcShort, dayLong, dayShort, kgf, usePhone, Empty } from '../ui/kit'
import { BarChart, StackChart, Spark, ChartTools, MiniTable } from '../ui/charts'
import { Icon } from '../ui/icons'
import { Page } from '../ui/page'
import { speciesLook, bySpeciesOrder } from '../species'
import { ColdBar, JobRow, RoomsNow, splitText } from './parts'
import type { Reminder } from '../../lib/facility'
import { reminderHome } from '../data'

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

interface WeekItem {
  key: string
  day: string
  text: string
  color: string
  page: string
}

function weekItems(f: Farm): WeekItem[] {
  const start = weekOf(f.today)
  const end = addDays(start, 6)
  const grow = sectionById('grow').color
  const out: WeekItem[] = []
  for (const r of f.rows) {
    if (r.move !== 'DONE' && r.moveOn >= start && r.moveOn <= end) out.push({ key: `m${r.lot.id}`, day: r.moveOn, text: `Move ${r.lot.lot_code}`, color: grow, page: 'lots' })
    if (r.harvestOn && r.harvestFlag !== 'PICKING' && r.harvestOn >= start && r.harvestOn <= end) out.push({ key: `h${r.lot.id}`, day: r.harvestOn, text: `Pick ${r.lot.lot_code}`, color: grow, page: 'lots' })
  }
  for (const r of [...f.due.today, ...f.due.week]) {
    if (!r.due || r.due < start || r.due > end || r.kind === 'MOVE' || r.kind === 'HARVEST') continue
    const h = reminderHome(r)
    out.push({ key: r.key, day: r.due, text: splitText(r.text).title, color: sectionById(h.section).color, page: h.page })
  }
  return out
}

/** Late and alarm items, worst first. Shown once: the work list below leaves out the ones shown here. */
function needsYou(f: Farm) {
  return [...f.due.overdue.filter((r) => r.warn), ...f.due.overdue.filter((r) => !r.warn)]
}

function NeedsYou({ f, max }: { f: Farm; max: number }) {
  const nav = useNav()
  const urgent = needsYou(f)
  if (!urgent.length) return null
  const show = urgent.slice(0, max)
  return (
    <section aria-label="Needs you" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2 style={{ fontSize: 18 }}>Needs you</h2>
      <div className="d-grid cards">
        {show.map((r) => {
          const { title, detail } = splitText(r.text)
          const alarm = r.kind === 'CLIMATE' || r.kind === 'POWER'
          const h = reminderHome(r)
          return <Attn key={r.key} alarm={alarm} kind={alarm ? 'Alarm' : r.warn ? 'Late' : 'Due'} what={title} detail={detail} action={alarm ? 'See the room' : 'Open'} onAction={() => nav.go(h.page)} />
        })}
      </div>
      {urgent.length > max && (
        <Btn kind="quiet" sm onClick={() => nav.go('reminders')}>
          and {urgent.length - max} more
        </Btn>
      )}
    </section>
  )
}

function useNumbers(f: Farm) {
  return useMemo(() => {
    const w = weekToDate(f.rec.harvests, f.money.sales, f.today)
    const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null)
    // Same days of last week, so the change is fair on any day. Sparks show finished weeks only.
    const upTo = w.days === 7 ? 'last week' : w.days === 1 ? 'last Monday' : `the same ${w.days} days last week`
    return { thisKg: w.kg, thisCrc: w.crc, kgChg: pct(w.kg, w.kgBefore), crcChg: pct(w.crc, w.crcBefore), upTo }
  }, [f.rec.harvests, f.money.sales, f.today])
}

function Kpis({ f }: { f: Farm }) {
  const nav = useNav()
  const n = useNumbers(f)
  const grow = sectionById('grow').color
  const sell = sectionById('sell').color
  const stock = sectionById('stock').color
  const money = sectionById('money').color
  const chg = (p: number | null, what: string) => (p === null ? undefined : `${p >= 0 ? '+' : ''}${p}% on ${n.upTo}${what}`)
  return (
    <div className="d-grid kpi">
      <Kpi label="Picked this week so far" value={kgf(n.thisKg)} color={grow} sentence={f.plan ? `Plan about ${kgf(f.plan, 0)} a week.` : 'No crop plan set.'} change={chg(n.kgChg, '')} up={n.kgChg === null ? null : n.kgChg >= 0} spark={<Spark values={f.kgWeeks.slice(-9, -1).map((w) => w.kg)} color={grow} label="Kilos picked, last 8 full weeks" />} onClick={() => nav.go('harvest')} delay={0} />
      <Kpi label="In the cold store" value={kgf(f.cold.onHand)} color={stock} sentence={f.cold.oldest === null ? 'Nothing on hand.' : `Oldest picked ${f.cold.oldest} day${f.cold.oldest === 1 ? '' : 's'} ago.`} change={f.cold.stale > 0 ? `${kgf(f.cold.stale)} went past its shelf life` : undefined} up={f.cold.stale > 0 ? false : null} onClick={() => nav.go('cold')} delay={60} />
      <Kpi label="Sold this week so far" value={crcShort(n.thisCrc)} color={sell} sentence="Before IVA." change={chg(n.crcChg, '')} up={n.crcChg === null ? null : n.crcChg >= 0} spark={<Spark values={f.salesWeeks.slice(-9, -1).map((w) => w.crc)} color={sell} label="Sales, last 8 full weeks" />} onClick={() => nav.go('saleslog')} delay={120} />
      <Kpi label="Owed to you" value={crcShort(f.money.owed.total)} color={money} sentence={f.money.owed.buyers.length ? `${f.money.owed.buyers.length} buyer${f.money.owed.buyers.length === 1 ? '' : 's'}, oldest ${Math.max(...f.money.owed.buyers.map((b) => b.days))} days.` : 'Nobody owes anything.'} onClick={() => nav.go('owed')} delay={180} />
    </div>
  )
}

function PickedSold({ f }: { f: Farm }) {
  const [measure, setMeasure] = useState<'kg' | 'crc'>('kg')
  const [range, setRange] = useState<8 | 12 | 26>(8)
  const [bySp, setBySp] = useState(false)
  const [table, setTable] = useState(false)
  const kg = f.kgWeeks.slice(-range)
  const sales = f.salesWeeks.slice(-range)
  const lab = (w: string) => dayShort(w)
  const stacks = useMemo(() => {
    if (!bySp) return []
    const lotSp = new Map(f.rec.lots.map((l) => [l.id, l.species_key]))
    return kg.map((w) => {
      const end = addDays(w.week, 6)
      const m = new Map<string, number>()
      for (const h of f.rec.harvests) if (h.harvested_on >= w.week && h.harvested_on <= end) m.set(lotSp.get(h.block_lot_id) ?? 'other', (m.get(lotSp.get(h.block_lot_id) ?? 'other') ?? 0) + Number(h.kg))
      const parts = [...m.entries()].sort((a, b) => bySpeciesOrder(a[0], b[0])).map(([k, v]) => ({ key: k, value: Math.round(v * 10) / 10, color: speciesLook(k).color, name: speciesLook(k).name }))
      return { key: w.week, label: lab(w.week), parts, read: `Week of ${dayShort(w.week)}: ${parts.map((p) => `${p.name} ${p.value} kg`).join(', ') || 'nothing picked'}` }
    })
  }, [bySp, kg, f.rec.lots, f.rec.harvests])
  const rows = measure === 'kg' ? kg.map((w) => [dayShort(w.week), Math.round(w.kg * 10) / 10]) : sales.map((w) => [dayShort(w.week), Math.round(w.crc)])
  return (
    <Card title="Picked and sold" right={<ChartTools asTable={table} onTable={setTable} csv={{ name: measure === 'kg' ? 'kilos-picked-by-week' : 'sales-by-week', rows: [['Week of', measure === 'kg' ? 'Kilos' : 'Sales before IVA (CRC)'], ...rows] }} />}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <Segmented label="Measure" value={measure} options={[{ id: 'kg', label: 'Kilos picked' }, { id: 'crc', label: 'Sales ₡' }]} onPick={setMeasure} />
        <Segmented label="Range" value={range} options={[{ id: 8, label: '8 wk' }, { id: 12, label: '12 wk' }, { id: 26, label: '6 mo' }]} onPick={setRange} />
        {measure === 'kg' && <Segmented label="Split" value={bySp ? 'sp' : 'all'} options={[{ id: 'all', label: 'Total' }, { id: 'sp', label: 'By species' }]} onPick={(v) => setBySp(v === 'sp')} />}
      </div>
      {table ? (
        <MiniTable head={['Week of', measure === 'kg' ? 'Kilos' : 'Sales ₡']} rows={rows.map((r) => [r[0], measure === 'kg' ? kgf(r[1] as number) : crc(r[1] as number)])} />
      ) : measure === 'kg' ? (
        bySp ? (
          <StackChart stacks={stacks} label="Kilos picked by week and species" fmt={(v) => `${v}`} />
        ) : (
          <BarChart color={sectionById('grow').color} label="Kilos picked by week, with the plan as a tick" bars={kg.map((w) => ({ key: w.week, label: lab(w.week), value: Math.round(w.kg * 10) / 10, mark: f.plan, read: `Week of ${dayShort(w.week)}: ${kgf(w.kg)} picked${f.plan ? `, plan ${kgf(f.plan, 0)}` : ''}` }))} />
        )
      ) : (
        <BarChart color={sectionById('sell').color} label="Sales by week, before IVA" fmt={crcShort} bars={sales.map((w) => ({ key: w.week, label: lab(w.week), value: Math.round(w.crc), read: `Week of ${dayShort(w.week)}: ${crc(w.crc)} before IVA` }))} />
      )}
    </Card>
  )
}

function WeekStrip({ f }: { f: Farm }) {
  const nav = useNav()
  const items = useMemo(() => weekItems(f), [f])
  const start = weekOf(f.today)
  return (
    <div className="d-week" role="list" aria-label="This week">
      {DOW.map((d, i) => {
        const day = addDays(start, i)
        const mine = items.filter((x) => x.day === day)
        return (
          <div key={day} role="listitem" className={`d-day${day === f.today ? ' now' : ''}`}>
            <span className="dn">
              {d} {Number(day.slice(8))}
            </span>
            {mine.map((x) => (
              <button key={x.key} type="button" className="it" style={{ background: x.color, color: '#fff', border: 0, textAlign: 'left' }} onClick={() => nav.go(x.page)} title={x.text}>
                {x.text}
              </button>
            ))}
          </div>
        )
      })}
    </div>
  )
}

function Jobs({ f, list }: { f: Farm; list: Reminder[] }) {
  const nav = useNav()
  if (!list.length) return <Empty text="Nothing due today. New jobs show here as lots, cultures and dates come due." action="Log something" onAction={() => nav.open('harvest')} />
  return (
    <div>
      {list.map((r) => (
        <JobRow key={r.key} r={r} when={r.due ? (r.due < f.today ? `was due ${dayShort(r.due)}` : r.due === f.today ? 'today' : dayShort(r.due)) : 'now'} />
      ))}
    </div>
  )
}

function DesktopToday({ f }: { f: Farm }) {
  const nav = useNav()
  const jobs = [...f.due.overdue, ...f.due.today]
  const shown = new Set(needsYou(f).slice(0, 3).map((r) => r.key))
  const rest = jobs.filter((r) => !shown.has(r.key))
  return (
    <Page title="Today" eyebrow={dayLong(f.today)} sub={`${jobs.length} job${jobs.length === 1 ? '' : 's'} today, ${f.due.week.length} more this week.`}>
      <NeedsYou f={f} max={3} />
      <Kpis f={f} />
      <div className="d-grid two">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
          <Card title="Today's work" right={<Btn sm kind="quiet" onClick={() => nav.go('reminders')}>All reminders</Btn>}>
            <Jobs f={f} list={rest} />
          </Card>
          <Card title="This week">
            <WeekStrip f={f} />
          </Card>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
          <PickedSold f={f} />
          <Card title="Cold store, oldest first" right={<Btn sm kind="quiet" onClick={() => nav.go('cold')}>Open</Btn>}>
            {f.cold.onHand > 0 ? <ColdBar cold={f.cold} /> : <p className="muted small">Nothing fresh on hand.</p>}
          </Card>
          <Card title="Rooms right now">
            <RoomsNow board={f.sens.board} />
          </Card>
        </div>
      </div>
    </Page>
  )
}

function PhoneToday({ f }: { f: Farm }) {
  const nav = useNav()
  const [when, setWhen] = useState<'today' | 'week'>('today')
  const grow = sectionById('grow')
  const alarm = f.rem.reminders.find((r) => r.kind === 'CLIMATE' || r.kind === 'POWER')
  const jobs = when === 'today' ? [...f.due.overdue, ...f.due.today] : f.due.week
  const tiles = [
    { label: 'Log harvest', color: grow.color, run: () => nav.open('harvest') },
    { label: 'New sale', color: sectionById('sell').color, run: () => nav.open('sale') },
    { label: 'New block lot', color: grow.deep, run: () => nav.open('newlot') },
    { label: 'Spending', color: sectionById('money').color, run: () => nav.open('spend') },
  ]
  const pick = f.rows.filter((r) => r.harvestFlag === 'DUE' || r.harvestFlag === 'LATE' || r.harvestFlag === 'PICKING').length
  return (
    <div className="d-page">
      <div className="d-phead">
        <div className="grow">
          <span className="eyebrow">{dayLong(f.today)}</span>
          <h1 style={{ fontSize: 30 }}>Today</h1>
        </div>
        <Btn kind="outline" sm onClick={() => nav.toTerminal('today')}>
          <Icon name="terminal" size={16} /> Terminal
        </Btn>
      </div>
      <div className="d-tiles">
        {tiles.map((t, i) => (
          <button key={t.label} type="button" className="d-tile" style={{ background: t.color, animationDelay: `${i * 50}ms` }} onClick={t.run}>
            <Icon name="plus" size={24} />
            {t.label}
          </button>
        ))}
      </div>
      {alarm && <Attn alarm kind="Alarm" what={splitText(alarm.text).title} detail={splitText(alarm.text).detail} action="View" onAction={() => nav.go(reminderHome(alarm).page)} />}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <h2 style={{ fontSize: 18, flex: 1 }}>Needs you</h2>
        <Segmented label="When" value={when} options={[{ id: 'today', label: 'Today' }, { id: 'week', label: 'This week' }]} onPick={setWhen} />
      </div>
      <Card flush>
        <div style={{ padding: '4px 10px' }}>
          <Jobs f={f} list={jobs} />
        </div>
      </Card>
      <h2 style={{ fontSize: 18 }}>At a glance</h2>
      <div className="d-grid kpi">
        <Kpi label="To pick" value={String(pick)} sentence={pick === 1 ? 'lot ready or picking' : 'lots ready or picking'} color={grow.color} onClick={() => nav.go('lots')} />
        <Kpi label="Cold store" value={kgf(f.cold.onHand)} sentence={f.cold.oldest === null ? 'Nothing on hand' : `Oldest ${f.cold.oldest} days`} color={sectionById('stock').color} onClick={() => nav.go('cold')} />
        <Kpi label="Owed" value={crcShort(f.money.owed.total)} sentence={`${f.money.owed.buyers.length} buyers`} color={sectionById('money').color} onClick={() => nav.go('owed')} />
      </div>
    </div>
  )
}

export function Today({ f }: { f: Farm }) {
  return usePhone() ? <PhoneToday f={f} /> : <DesktopToday f={f} />
}

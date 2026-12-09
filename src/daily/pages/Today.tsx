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
import { useSchedule } from '../../store/useSchedule'
import type { CalEvent } from '../../lib/calendar'
import { Chip, DayList, EventSheet } from '../ui/schedule'
import { WeekBagsButton } from './Schedule'
import { plain } from '../plain'

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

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
      <Kpi label="Picked this week so far" value={kgf(n.thisKg)} color={grow} sentence={(() => {
        const p = f.planKg(weekOf(f.today))
        return p ? `The ramp plans about ${kgf(p, 0)} this week.` : 'No picks planned yet this week (the ramp has not reached its first harvest).'
      })()} change={chg(n.kgChg, '')} up={n.kgChg === null ? null : n.kgChg >= 0} spark={<Spark values={f.kgWeeks.slice(-9, -1).map((w) => w.kg)} color={grow} label="Kilos picked, last 8 full weeks" />} onClick={() => nav.go('harvest')} delay={0} />
      <Kpi label="In the cold store" value={kgf(f.cold.onHand)} color={stock} sentence={f.cold.oldest === null ? 'Nothing on hand.' : `Oldest picked ${f.cold.oldest} day${f.cold.oldest === 1 ? '' : 's'} ago.`} change={f.cold.stale > 0 ? `${kgf(f.cold.stale)} went off in 30 days, not logged` : undefined} up={f.cold.stale > 0 ? false : null} onClick={() => nav.go('cold')} delay={60} />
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
          <BarChart color={sectionById('grow').color} label="Kilos picked by week, with the plan as a tick" bars={kg.map((w) => {
              const p = f.planKg(w.week) || null
              return { key: w.week, label: lab(w.week), value: Math.round(w.kg * 10) / 10, mark: p ?? undefined, read: `Week of ${dayShort(w.week)}: ${kgf(w.kg)} picked${p ? `, plan ${kgf(p, 0)}` : ''}` }
            })} />
        )
      ) : (
        <BarChart color={sectionById('sell').color} label="Sales by week, before IVA" fmt={crcShort} bars={sales.map((w) => ({ key: w.week, label: lab(w.week), value: Math.round(w.crc), read: `Week of ${dayShort(w.week)}: ${crc(w.crc)} before IVA` }))} />
      )}
    </Card>
  )
}

const speciesNameOf = (k: string) => speciesLook(k).name

/** The week on the farm calendar (the one schedule): every job Monday to Sunday, in the calendar's colours. */
function useWeek(f: Farm) {
  const start = weekOf(f.today)
  return { start, ...useSchedule(start, addDays(start, 6), speciesNameOf, plain) }
}

function WeekStrip({ f }: { f: Farm }) {
  const nav = useNav()
  const { start, events } = useWeek(f)
  const [open, setOpen] = useState<CalEvent | null>(null)
  const MAX = 4
  return (
    <>
      <div className="d-week" role="list" aria-label="This week">
        {DOW.map((d, i) => {
          const day = addDays(start, i)
          // Routine cleaning repeats every day; the strip shows it only when it is late (the calendar has it all).
          const mine = events.filter((x) => x.day === day && !(x.kind === 'clean' && x.state === 'planned'))
          return (
            <div key={day} role="listitem" className={`d-day${day === f.today ? ' now' : ''}${day < f.today ? ' past' : ''}`}>
              <button type="button" className="dn" onClick={() => nav.go('calendar', `day:${day}`)} aria-label={`${dayLong(day)} on the calendar`}>
                {d} {Number(day.slice(8))}
              </button>
              {mine.slice(0, MAX).map((x) => (
                <Chip key={x.id} e={x} onEvent={setOpen} />
              ))}
              {mine.length > MAX && (
                <button type="button" className="d-cal-plus" onClick={() => nav.go('calendar', `day:${day}`)}>
                  +{mine.length - MAX} more
                </button>
              )}
            </div>
          )
        })}
      </div>
      {open && <EventSheet e={open} today={f.today} onClose={() => setOpen(null)} onCalendar />}
    </>
  )
}

/** The phone's week: the calendar's jobs day by day. */
function WeekList({ f }: { f: Farm }) {
  const { start, events } = useWeek(f)
  const [open, setOpen] = useState<CalEvent | null>(null)
  const days = DOW.map((_, i) => addDays(start, i)).filter((d) => d >= f.today && events.some((e) => e.day === d))
  if (!days.length) return <Empty text="Nothing planned for the rest of this week." />
  return (
    <div className="d-stack" style={{ padding: '8px 0' }}>
      {days.map((d) => (
        <section key={d}>
          <h3 style={{ fontSize: 14, margin: '4px 0 6px' }}>{d === f.today ? 'Today' : dayLong(d)}</h3>
          <DayList list={events.filter((e) => e.day === d)} onEvent={setOpen} />
        </section>
      ))}
      {open && <EventSheet e={open} today={f.today} onClose={() => setOpen(null)} onCalendar />}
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
          <Card
            title="This week"
            right={
              <div className="d-actions">
                <WeekBagsButton week={f.today} label="Bags" />
                <Btn sm kind="quiet" onClick={() => nav.go('calendar')}>Open calendar</Btn>
              </div>
            }
          >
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
  const jobs = [...f.due.overdue, ...f.due.today]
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
        <div style={{ padding: '4px 10px' }}>{when === 'today' ? <Jobs f={f} list={jobs} /> : <WeekList f={f} />}</div>
      </Card>
      {when === 'week' && (
        <div className="d-actions">
          <WeekBagsButton week={f.today} label="Bags this week" />
          <Btn onClick={() => nav.go('calendar')}>Open the calendar</Btn>
        </div>
      )}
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

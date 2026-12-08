import { useEffect, useMemo, useState } from 'react'
import { useLedger, type LedgerData } from '../../store/useLedger'
import { useRatesEditor } from '../../store/useRates'
import { useCargoPrefs, useTable } from '../../store/StoreContext'
import { usePractice } from '../../store/usePractice'
import { useFx } from '../../store/useFx'
import { usePlan, weekLines } from '../../data/cropplan'
import { PART_KEYS, addDays, totalOf, type Basis, type Cost, type EnergyBill, type LabourEntry, type PartKey, type WeekCost } from '../../lib/ledger'
import { NOT_IN_SHEET, afterLosses, blockSheet } from '../../lib/blockcost'
import { estimateMid, iceBill, salePrice } from '../../lib/rates'
import { monthEnd } from '../../lib/fx'
import { nextKnockDay } from '../../lib/xeno'
import { OUTPUT_UNIT, TASKS, TASK_LABEL, taskOf, taskReport, timerHours, type TaskId, type TaskTimer } from '../../lib/tasks'
import { deleteBill, deleteHours, loadTimer, logHours, saveBill, saveTimer } from '../../lib/ledgerActions'
import type { Sale } from '../../lib/trade'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { speciesLook } from '../species'
import { Attn, Btn, Card, Empty, Kpi, Overlay, Segmented, crc, crcShort, dayShort, kgf, monthLong, monthShort } from '../ui/kit'
import { BarChart, BarList, ChartTools, MiniTable, PartBar } from '../ui/charts'
import { SheetForm, nv, sv } from '../ui/form'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { TwoTap } from '../ui/twotap'
import { useSave } from '../forms/frame'
import { plain } from '../plain'

// Cost per kilo, Electricity and Labour hours (Terminal LEDGER: OVERVIEW, BILLS, TASK HOURS). Costs come from
// buildLedger (src/lib/ledger.ts) and blockSheet (src/lib/blockcost.ts); writes from src/lib/ledgerActions.ts.

const MONEY = sectionById('money')
const PART: Record<PartKey, { name: string; color: string }> = {
  consumables: { name: 'Supplies', color: '#B0286E' },
  cook: { name: 'Steam energy', color: '#D97706' },
  room: { name: 'Room energy', color: '#2563EB' },
  labour: { name: 'Hours', color: '#0F766E' },
  wear: { name: 'Equipment wear', color: '#7A847F' },
}
const est = (b: Basis) => (b === 'ACTUAL' ? '' : b === 'NONE' ? ' (no data)' : b === 'MIXED' ? ' (part estimate)' : ' (estimate)')
const weekWord = (w: string) => `${dayShort(w)} to ${dayShort(addDays(w, 6))}`
const parts = (c: Pick<Cost, 'parts'>) => PART_KEYS.map((k) => ({ key: k, value: c.parts[k].crc, color: PART[k].color, name: `${PART[k].name} ${crcShort(c.parts[k].crc)}${est(c.parts[k].basis)}` }))

// ---------- Cost per kilo ----------

export function CostPerKilo({ f }: { f: Farm }) {
  const nav = useNav()
  const d = useLedger()
  const [week, setWeek] = useState<WeekCost | null>(null)
  const [table, setTable] = useState(false)
  const all = useMemo(() => totalOf(d.ledger.species), [d.ledger.species])
  const weeks = [...d.ledger.weeks].reverse().slice(-16)
  const noPrices = d.plan.all.parts.consumables.basis === 'NONE'
  return (
    <Page title="Cost per kilo" sub="What a block and a kilo cost to grow: supplies, steam and room energy, hours and wear. Each figure says when it is an estimate.">
      {noPrices && <Attn kind="Missing prices" what="Supplies have no prices yet, so they cost ₡0 here." detail="Add the price of sawdust, soy hulls, grain and bags." action="Price book" onAction={() => nav.go('pricebook')} />}
      <div className="d-grid kpi">
        <Kpi label="A kilo, all lots" value={all.perKg === null ? '-' : crc(all.perKg)} color={MONEY.color} sentence={`${kgf(all.kg)} from ${all.blocks} blocks logged.`} />
        <Kpi label="A block, all lots" value={all.perBlock === null ? '-' : crc(all.perBlock)} color={MONEY.color} sentence={`${crcShort(all.total)} in all.`} />
        <Kpi label="A kilo, plan week" value={d.plan.all.perKg === null ? '-' : crc(d.plan.all.perKg)} color={MONEY.color} sentence={`${d.plan.all.blocks} blocks, all estimates (Catawba yields).`} />
        <Kpi label="A block, plan week" value={d.plan.all.perBlock === null ? '-' : crc(d.plan.all.perBlock)} color={MONEY.color} sentence="Supplies at their latest price, the power estimate." />
      </div>
      <Card
        title="Cost a kilo, by knock week"
        right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'cost-per-kilo-by-week', rows: [['Knock week', 'Blocks', 'Kg', 'Total (CRC)', 'CRC a block', 'CRC a kg'], ...weeks.map((w) => [w.week, w.all.blocks, Math.round(w.all.kg * 10) / 10, Math.round(w.all.total), w.all.perBlock === null ? '' : Math.round(w.all.perBlock), w.all.perKg === null ? '' : Math.round(w.all.perKg)])] }} />}
      >
        {!weeks.length ? (
          <Empty text="No lots logged yet. Each knock week shows here once its lots are picked." />
        ) : table ? (
          <MiniTable head={['Knock week', 'Blocks', 'Kilos', 'A block', 'A kilo']} rows={weeks.map((w) => [weekWord(w.week), w.all.blocks, kgf(w.all.kg), w.all.perBlock === null ? '-' : crc(w.all.perBlock), w.all.perKg === null ? '-' : crc(w.all.perKg)])} />
        ) : (
          <BarChart
            bars={weeks.map((w) => ({ key: w.week, label: dayShort(w.week), value: w.all.perKg ?? 0, mark: d.plan.all.perKg, read: `Knocked ${weekWord(w.week)}: ${w.all.perKg === null ? 'no kilos yet' : `${crc(w.all.perKg)} a kilo`}, ${w.all.blocks} blocks, ${kgf(w.all.kg)}${est(w.all.kgBasis)}` }))}
            color={MONEY.color}
            fmt={crcShort}
            label="Cost a kilo by knock week, with the plan week as a tick"
            onPick={(b) => setWeek(d.ledger.weeks.find((w) => w.week === b.key) ?? null)}
          />
        )}
        <p className="small muted">The tick is the plan week. A week still being picked costs more a kilo until its last flush. Tap a week for its lots.</p>
      </Card>
      <div className="d-grid halves">
        <Card title="Where the money goes, all lots">
          <PartBar parts={parts(all)} label="Cost of all lots by part" />
          <MiniTable head={['Species', 'Blocks', 'Kilos', 'A block', 'A kilo']} rows={d.ledger.species.map((c) => [speciesLook(c.key).name, c.blocks, kgf(c.kg), c.perBlock === null ? '-' : crc(c.perBlock), c.perKg === null ? '-' : crc(c.perKg)])} />
        </Card>
        <Card title="Plan week, by species">
          <PartBar parts={parts(d.plan.all)} label="Cost of the plan week by part" />
          <MiniTable head={['Species', 'Blocks', 'Kilos', 'A block', 'A kilo']} rows={d.plan.species.map((c) => [speciesLook(c.key).name, c.blocks, kgf(c.kg), c.perBlock === null ? '-' : crc(c.perBlock), c.perKg === null ? '-' : crc(c.perKg)])} />
        </Card>
      </div>
      <BlockSheetCard d={d} f={f} />
      <Card title="Room energy by month">
        {d.ledger.months.length ? (
          <MiniTable head={['Month', 'Bill', 'Steam', 'Rooms', '₡ a bag a day']} rows={d.ledger.months.map((m) => [`${monthLong(m.month)}${m.billBasis === 'ACTUAL' ? '' : ' (estimate)'}`, crc(m.bill), crc(m.cook), crc(m.room), m.perBagDay.toFixed(1)])} />
        ) : (
          <Empty text={`No lots or bills yet. A month with no bill uses ${crc(estimateMid())}, the middle of the estimate.`} action="Electricity" onAction={() => nav.go('bills')} />
        )}
        {(d.ledger.unallocated.consumables > 0 || d.ledger.unallocated.cook > 0 || d.ledger.unallocated.labourHours > 0) && (
          <p className="small muted">
            Not on any lot (a week with no knock): supplies {crc(d.ledger.unallocated.consumables)}, steam energy {crc(d.ledger.unallocated.cook)}, {d.ledger.unallocated.labourHours.toFixed(2)} hours.
          </p>
        )}
      </Card>
      {week && <WeekSheet w={week} onClose={() => setWeek(null)} />}
    </Page>
  )
}

function WeekSheet({ w, onClose }: { w: WeekCost; onClose: () => void }) {
  return (
    <Overlay title={`Knocked ${weekWord(w.week)}`} onClose={onClose}>
      <div className="d-stack">
        <PartBar parts={parts(w.all)} label="This week's cost by part" />
        <MiniTable head={['Species', 'Blocks', 'Kilos', 'A block', 'A kilo']} rows={w.species.map((c) => [speciesLook(c.key).name, `${c.alive}/${c.blocks}`, kgf(c.kg), c.perBlock === null ? '-' : crc(c.perBlock), c.perKg === null ? '-' : crc(c.perKg)])} />
        <MiniTable head={['Lot', 'Blocks', 'Kilos', 'Total', 'A kilo']} rows={w.lots.map((l) => [`${l.lot.lot_code}${l.partial ? ' (picking)' : ''}`, `${l.alive}/${l.blocks}`, kgf(l.kg), crc(l.total), l.perKg === null ? '-' : crc(l.perKg)])} />
        <p className="small muted">Blocks shows alive of knocked. A lot still picking costs more a kilo until it is done.</p>
      </div>
    </Overlay>
  )
}

function BlockSheetCard({ d, f }: { d: LedgerData; f: Farm }) {
  const nav = useNav()
  const crop = usePlan()
  const [prefs] = useCargoPrefs()
  const practice = usePractice()
  const sale = salePrice('blue-oyster', 'fresh', f.rt).price ?? 0
  const sh = blockSheet({ lines: weekLines(nextKnockDay(f.today), crop), items: d.items, prices: d.prices, plan: d.plan, form: prefs.form, soyShare: prefs.soyShare, spareMasters: practice.spareMasters, salePerKg: sale })
  const al = afterLosses(sh, practice.contamTargetPct, f.money.settings.wasteLinePct)
  const q = (qty: number | null, unit: string) => (qty === null ? '' : `${qty < 10 ? qty.toFixed(3) : qty.toFixed(1)} ${unit.toLowerCase()}`)
  return (
    <Card title={`One block of the plan week (${sh.blocks} blocks)`}>
      <MiniTable
        head={['Line', 'In one block', 'Price', 'A block']}
        rows={[
          ...sh.lines.map((l) => [plain(l.label), q(l.qty, l.unit), l.price === null ? (l.qty === null ? '' : '-') : `${crc(l.price)} a ${l.unit.toLowerCase()}`, l.crc === null ? (l.key === 'labour' || l.key === 'wear' ? 'Not counted' : 'No price') : crc(l.crc)]),
          ['Cost of one block', '', '', crc(sh.total)],
        ]}
      />
      <div className="d-facts wide" style={{ marginTop: 12 }}>
        <div>
          <b>{sh.kgPerBlock.toFixed(2)} kg</b>
          <span>picked from one block (Catawba), worth {crc(sh.salePerBlock)} at {crc(sh.salePerKg)} a kilo</span>
        </div>
        <div>
          <b>{crc(sh.netPerBlock)}</b>
          <span>left a block if every kilo sells{sh.costPerKg === null ? '' : `; the block costs ${crc(sh.costPerKg)} a kilo picked`}</span>
        </div>
        <div>
          <b style={{ color: al.netPerBlock < 0 ? 'var(--d-alarm)' : undefined }}>{crc(al.netPerBlock)}</b>
          <span>
            left a block knocked after {al.lostPct.toFixed(0)}% of blocks lost and {al.unsoldPct.toFixed(0)}% unsold ({al.kgSoldPerBlock.toFixed(2)} kg sold{al.costPerKgSold === null ? '' : `, ${crc(al.costPerKgSold)} a kilo sold`}). Both shares are guesses until your own logs replace them.
          </span>
        </div>
      </div>
      {sh.unpriced.length > 0 && <Attn kind="No price" what={`No price for: ${sh.unpriced.map((x) => plain(x)).join(', ')}.`} detail="The total leaves them out." action="Price book" onAction={() => nav.go('pricebook')} />}
      <details className="d-more">
        <summary>Not in this sheet</summary>
        <ul className="d-bullets">
          {NOT_IN_SHEET.map((t) => (
            <li key={t}>{plain(t)}</li>
          ))}
        </ul>
      </details>
    </Card>
  )
}

// ---------- Electricity ----------

export function Electricity({ f }: { f: Farm }) {
  const intent = useIntent()
  const nav = useNav()
  const d = useLedger()
  const fx = useFx()
  const s = useSave()
  const [add, setAdd] = useState(intent === 'add')
  const [open, setOpen] = useState<EnergyBill | null>(null)
  const [table, setTable] = useState(false)
  const bills = [...d.bills].sort((a, b) => a.month.localeCompare(b.month))
  const last = bills[bills.length - 1]
  const mid = estimateMid(f.rt)
  const checkOf = (b: EnergyBill) => iceBill(Number(b.kwh), b.billed_kw === null ? null : Number(b.billed_kw), f.rt)
  const off = bills.filter((b) => Math.abs(Number(b.total_crc) / checkOf(b) - 1) > 0.1)
  const months = Array.from({ length: 13 }, (_, i) => {
    const dt = new Date(`${f.today.slice(0, 7)}-15T12:00:00Z`)
    dt.setUTCMonth(dt.getUTCMonth() - i)
    return dt.toISOString().slice(0, 7)
  })
  return (
    <Page title="Electricity" sub="ICE bills, checked against the tariff. A month with no bill uses the estimate." actions={<Btn kind="primary" onClick={() => setAdd(true)}>Add a bill</Btn>}>
      {off.slice(-1).map((b) => (
        <Attn key={b.id} kind="Check this bill" what={`${monthLong(b.month.slice(0, 7))}: ${crc(Number(b.total_crc))}, ${Math.round((Number(b.total_crc) / checkOf(b) - 1) * 100)}% off the tariff`} detail="Check the figures, or ask ICE which tariff you are on." action="Open" onAction={() => setOpen(b)} />
      ))}
      <div className="d-grid kpi">
        <Kpi label="Last bill" value={last ? crcShort(Number(last.total_crc)) : '-'} color={MONEY.color} sentence={last ? `${monthLong(last.month.slice(0, 7))}, ${Number(last.kwh).toLocaleString('en-US')} kWh.` : 'No bills typed yet.'} />
        <Kpi label="Estimate a month" value={crcShort(mid)} color={MONEY.color} sentence={`The middle of ${crcShort(f.rt.ice.estimateLow)} to ${crcShort(f.rt.ice.estimateHigh)}, set on the price book.`} onClick={() => nav.go('pricebook')} />
        <Kpi label="Average bill" value={bills.length ? crcShort(bills.reduce((n, b) => n + Number(b.total_crc), 0) / bills.length) : '-'} color={MONEY.color} sentence={bills.length ? `Over ${bills.length} ${bills.length === 1 ? 'bill' : 'bills'}.` : 'Shows once a bill is typed.'} />
      </div>
      <Card
        title="Bills by month"
        right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'ice-bills', rows: [['Month', 'kWh', 'Billed kW', 'Total (CRC)', 'Tariff says (CRC)'], ...bills.map((b) => [b.month.slice(0, 7), Number(b.kwh), b.billed_kw ?? '', Number(b.total_crc), Math.round(checkOf(b))])] }} />}
      >
        {!bills.length ? (
          <Empty text={`No bills yet. Until then every month uses the estimate, ${crc(mid)}.`} action="Add a bill" onAction={() => setAdd(true)} />
        ) : table ? (
          <MiniTable head={['Month', 'kWh', 'Total', 'Tariff says']} rows={bills.map((b) => [monthLong(b.month.slice(0, 7)), Number(b.kwh).toLocaleString('en-US'), crc(Number(b.total_crc)), crc(checkOf(b))])} />
        ) : (
          <BarChart bars={bills.slice(-13).map((b) => ({ key: b.id, label: monthShort(b.month.slice(0, 7)), value: Number(b.total_crc), mark: mid, read: `${monthLong(b.month.slice(0, 7))}: ${crc(Number(b.total_crc))}, ${Number(b.kwh).toLocaleString('en-US')} kWh` }))} color={MONEY.color} fmt={crcShort} label="ICE bill by month, with the estimate as a tick" onPick={(b) => setOpen(bills.find((x) => x.id === b.key) ?? null)} />
        )}
        <p className="small muted">The tick is the monthly estimate. Tap a bar to open the bill.</p>
      </Card>
      <RecordTable
        rows={[...bills].reverse()}
        rowKey={(b) => b.id}
        title={(b) => monthLong(b.month.slice(0, 7))}
        noun="bills"
        onRow={setOpen}
        cols={[
          { key: 'm', label: 'Month', card: false, cell: (b) => monthLong(b.month.slice(0, 7)), val: (b) => b.month },
          { key: 'k', label: 'kWh', right: true, cell: (b) => Number(b.kwh).toLocaleString('en-US'), val: (b) => Number(b.kwh) },
          { key: 't', label: 'Total', right: true, cell: (b) => crc(Number(b.total_crc)), val: (b) => Number(b.total_crc) },
          { key: 'u', label: 'US$', right: true, cell: (b) => `$${Math.round(Number(b.total_crc) / fx.rate(monthEnd(b.month))).toLocaleString('en-US')}`, val: (b) => Number(b.total_crc) / fx.rate(monthEnd(b.month)) },
          { key: 'c', label: 'Against tariff', right: true, cell: (b) => `${Number(b.total_crc) >= checkOf(b) ? '+' : ''}${Math.round((Number(b.total_crc) / checkOf(b) - 1) * 100)}%`, val: (b) => Number(b.total_crc) / checkOf(b) },
        ]}
      />
      {add && (
        <SheetForm
          title="Add an ICE bill"
          section={MONEY}
          today={f.today}
          fields={[
            { key: 'month', label: 'Month billed', kind: 'pick', options: months.map((m) => ({ id: m, label: monthLong(m) })) },
            { key: 'kwh', label: 'kWh', kind: 'number', unit: 'kWh', decimal: false, step: 100 },
            { key: 'kw', label: 'Billed kW (demand)', kind: 'number', unit: 'kW', step: 1, optional: true },
            { key: 'crc', label: 'Total on the bill', kind: 'number', money: true, decimal: false, step: 1000 },
            {
              key: 'chk',
              label: '',
              kind: 'info',
              text: (v) => {
                const k = nv(v, 'kwh')
                if (k === null) return 'The tariff check shows once the kWh is typed.'
                const t = iceBill(k, nv(v, 'kw'), f.rt)
                const c = nv(v, 'crc')
                const pct = c === null ? null : Math.round((c / t - 1) * 100)
                return `The tariff says ${crc(t)} for ${k.toLocaleString('en-US')} kWh at ${Math.max(nv(v, 'kw') ?? f.rt.ice.demandMinKw, f.rt.ice.demandMinKw)} kW.${pct === null ? '' : ` The bill is ${pct >= 0 ? '+' : ''}${pct}%.${Math.abs(pct) > 10 ? ' More than 10% off: check the figures.' : ''}`}`
              },
            },
          ]}
          initial={{ month: months[1], kwh: '', kw: '', crc: '' }}
          label={(v) => `ICE BILL ${sv(v, 'month')}`}
          save={(v) => saveBill(s.store, { month: sv(v, 'month'), kwh: nv(v, 'kwh'), kw: nv(v, 'kw'), crc: nv(v, 'crc') })}
          done={(v) => `ICE bill for ${monthLong(sv(v, 'month'))} saved: ${crc(nv(v, 'crc') ?? 0)}.`}
          onClose={() => setAdd(false)}
        />
      )}
      {open && (
        <Overlay
          title={`ICE bill, ${monthLong(open.month.slice(0, 7))}`}
          onClose={() => setOpen(null)}
          narrow
          foot={<TwoTap kind="outline" sm={false} onYes={async () => ((await s.run('ICE BILL DELETED', () => deleteBill(s.store, open.id).then(() => true), () => 'Bill deleted.')) ? setOpen(null) : undefined)}>Delete this bill</TwoTap>}
        >
          <div className="d-facts wide">
            <div><b>{crc(Number(open.total_crc))}</b><span>on the bill, about US${Math.round(Number(open.total_crc) / fx.rate(monthEnd(open.month))).toLocaleString('en-US')}</span></div>
            <div><b>{Number(open.kwh).toLocaleString('en-US')} kWh</b><span>{open.billed_kw === null ? 'no billed kW typed' : `${open.billed_kw} kW billed`}</span></div>
            <div><b>{crc(checkOf(open))}</b><span>what the tariff says</span></div>
          </div>
          <p className="small muted" style={{ marginTop: 12 }}>To change it, add the bill again for the same month: it replaces this one.</p>
        </Overlay>
      )}
    </Page>
  )
}

// ---------- Labour hours ----------

const clock = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60000))
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}
const hoursNum = (h: number) => (Math.round(h * 100) / 100).toString()
const hoursWord = (h: number) => `${hoursNum(h)} h`

export function Labour({ f }: { f: Farm }) {
  const intent = useIntent()
  const d = useLedger()
  const s = useSave()
  const nav = useNav()
  const [rt] = useRatesEditor()
  const sales = useTable<Sale>('sales')
  const [add, setAdd] = useState<null | { task: TaskId | '' }>(intent === 'add' ? { task: '' } : null)
  const [startOpen, setStartOpen] = useState(false)
  const [timer, setTimer] = useState<TaskTimer | null>(loadTimer)
  const [now, setNow] = useState(Date.now())
  const [weeks, setWeeks] = useState(8)
  const [open, setOpen] = useState<LabourEntry | null>(null)
  useEffect(() => {
    if (!timer) return
    const h = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(h)
  }, [timer])
  const people = [...new Set(d.labour.map((e) => e.person))]
  const lots = [...d.lots].sort((a, b) => b.knock_date.localeCompare(a.knock_date)).slice(0, 30)
  const report = useMemo(() => taskReport(d.labour, { lots: d.lots, harvests: d.harvests, sales }, f.today, weeks), [d.labour, d.lots, d.harvests, sales, f.today, weeks])
  const list = [...d.labour].sort((a, b) => b.worked_on.localeCompare(a.worked_on) || String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
  const lotCode = (id: string | null) => d.lots.find((l) => l.id === id)?.lot_code ?? ''
  const stop = async () => {
    if (!timer) return
    const h = timerHours(timer.since, Date.now())
    const r = await s.run('HOURS LOGGED', () => logHours(s.store, { day: f.today, person: timer.person, hours: h, task: timer.task, lot: timer.lot, notes: 'TIMED' }), (row) => `${hoursWord(row.hours)} of ${plain(TASK_LABEL[timer.task])} logged for ${row.person}.`)
    if (r) {
      saveTimer(null)
      setTimer(null)
    }
  }
  const taskOpts = TASKS.map((t) => ({ id: t.id, label: plain(t.label) }))
  const lotOpts = [{ id: '', label: 'Share over the lots in the rooms' }, ...lots.map((l) => ({ id: l.id, label: `${l.lot_code} · ${speciesLook(l.species_key).name} · ${l.bag_count} blocks` }))]
  const personOpts = people.map((p) => ({ id: p, label: p }))
  return (
    <Page title="Labour hours" sub="Hours worked by task, in quarter hours. They show where the week goes and how fast each job runs." actions={<Btn kind="primary" onClick={() => setAdd({ task: '' })}>Log hours</Btn>}>
      <Card title={timer ? 'Timing now' : 'Time a task'}>
        {timer ? (
          <div className="d-timer">
            <span className="big num">{clock(now - timer.since)}</span>
            <span>
              <b>{plain(TASK_LABEL[timer.task])}</b>
              <small className="muted">
                {timer.person}
                {timer.lot ? ` · ${lotCode(timer.lot)}` : ''} · started {new Date(timer.since).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </small>
            </span>
            <span className="d-timer-btns">
              <TwoTap onYes={() => (saveTimer(null), setTimer(null))}>Cancel</TwoTap>
              <Btn kind="primary" disabled={s.busy} onClick={() => void stop()}>
                Stop and save
              </Btn>
            </span>
          </div>
        ) : (
          <div className="d-timer">
            <span className="muted">Start a timer when you begin a job. It keeps running if you leave the page or close the app on this device, and rounds to the nearest quarter hour.</span>
            <Btn kind="outline" onClick={() => setStartOpen(true)}>
              Start a timer
            </Btn>
          </div>
        )}
        {s.err && <p className="small" role="alert" style={{ color: 'var(--d-alarm)' }}>{s.err}</p>}
      </Card>
      <div className="d-grid kpi">
        <Kpi label={`Hours in ${weeks} weeks`} value={hoursNum(report.total)} color={MONEY.color} sentence={`${hoursNum(report.total / weeks)} hours a week.`} />
        <Kpi label="Biggest job" value={report.rows[0] ? plain(TASK_LABEL[report.rows[0].task]) : '-'} color={MONEY.color} sentence={report.rows[0] ? `${report.rows[0].sharePct.toFixed(0)}% of the hours.` : 'Log hours to see it.'} />
        <Kpi label="Hourly rate" value={rt.labourRate ? crc(rt.labourRate) : 'Not set'} color={MONEY.color} sentence={rt.labourOn ? 'Hours count in the cost of a block.' : 'Hours are tracked, not costed.'} onClick={() => nav.go('pricebook')} />
      </div>
      <Card title="Hours by task" right={<Segmented value={weeks} onPick={setWeeks} label="Weeks" options={[4, 8, 13, 26].map((k) => ({ id: k, label: `${k} wk` }))} />}>
        {report.rows.length ? (
          <>
            <BarList
              rows={report.rows.map((r) => {
                const out = TASKS.find((t) => t.id === r.task)!.out
                return {
                  key: r.task,
                  label: plain(TASK_LABEL[r.task]),
                  value: Math.round(r.hours * 100) / 100,
                  color: MONEY.color,
                  note: `${hoursNum(r.avgPerWeek)} h a week${r.perHour !== null && r.perHour > 0 && out ? ` · ${r.perHour.toFixed(1)} ${OUTPUT_UNIT[out].toLowerCase().replace('/h', ' an hour')}` : ''}${r.people.length ? ` · ${r.people.map(plain).join(', ')}` : ''}`,
                }
              })}
              fmt={hoursWord}
            />
            <p className="small muted">
              Rate: knock is blocks knocked that day; mix and steam are blocks knocked that week; harvest is kilos picked that day; pack and deliver are kilos sold that day. A guess at how to measure it.
            </p>
          </>
        ) : (
          <Empty text="No hours in these weeks. Start a timer or log the hours." action="Log hours" onAction={() => setAdd({ task: '' })} />
        )}
      </Card>
      <RecordTable
        rows={list}
        rowKey={(e) => e.id}
        title={(e) => `${plain(TASK_LABEL[taskOf(e.task)])} · ${hoursWord(Number(e.hours))}`}
        noun="entries"
        find={(e) => `${e.person} ${e.task ?? ''} ${lotCode(e.block_lot_id)}`}
        csv="labour-hours"
        onRow={setOpen}
        cols={[
          { key: 'd', label: 'Day', cell: (e) => dayShort(e.worked_on), val: (e) => e.worked_on },
          { key: 'w', label: 'Who', cell: (e) => e.person, val: (e) => e.person },
          { key: 't', label: 'Task', card: false, cell: (e) => plain(e.task ?? ''), val: (e) => e.task ?? '' },
          { key: 'h', label: 'Hours', right: true, card: false, cell: (e) => hoursWord(Number(e.hours)), val: (e) => Number(e.hours) },
          { key: 'l', label: 'Lot', cell: (e) => lotCode(e.block_lot_id) || '-', val: (e) => lotCode(e.block_lot_id) },
          { key: 'c', label: 'Cost', right: true, cell: (e) => (rt.labourRate ? crc(Number(e.hours) * rt.labourRate) : '-'), val: (e) => Number(e.hours) * (rt.labourRate ?? 0) },
        ]}
      />
      {add && (
        <SheetForm
          title="Log hours"
          section={MONEY}
          today={f.today}
          fields={[
            { key: 'task', label: 'Task', kind: 'pick', options: taskOpts },
            { key: 'person', label: 'Who', kind: 'pick', options: personOpts, addNew: true },
            { key: 'day', label: 'Day', kind: 'day' },
            { key: 'hours', label: 'Hours', kind: 'number', unit: 'h', step: 0.25, quick: [0.25, 0.5, 1, 2, 4, 8], hint: 'Kept in quarter hours.' },
            { key: 'lot', label: 'Lot', kind: 'pick', options: lotOpts, optional: true },
            { key: 'detail', label: 'Detail', kind: 'text', optional: true, placeholder: 'For example: row 3, new buyer' },
          ]}
          initial={{ task: add.task, person: people[0] ?? '', day: f.today, hours: '', lot: '', detail: '' }}
          label={() => 'HOURS LOGGED'}
          save={(v) => logHours(s.store, { day: sv(v, 'day') || f.today, person: sv(v, 'person'), hours: nv(v, 'hours'), task: sv(v, 'task') as TaskId, detail: sv(v, 'detail'), lot: sv(v, 'lot') || null })}
          done={(v) => `${hoursWord(Math.max(0.25, Math.round((nv(v, 'hours') ?? 0) * 4) / 4))} of ${plain(TASK_LABEL[sv(v, 'task') as TaskId] ?? 'work')} logged for ${sv(v, 'person')}.`}
          onClose={() => setAdd(null)}
        />
      )}
      {startOpen && (
        <SheetForm
          title="Start a timer"
          section={MONEY}
          today={f.today}
          fields={[
            { key: 'task', label: 'Task', kind: 'pick', options: taskOpts },
            { key: 'person', label: 'Who', kind: 'pick', options: personOpts, addNew: true },
            { key: 'lot', label: 'Lot', kind: 'pick', options: lotOpts, optional: true },
          ]}
          initial={{ task: '', person: people[0] ?? '', lot: '' }}
          label={() => 'TIMER STARTED'}
          saveWord={() => 'Start'}
          save={async (v) => {
            const t: TaskTimer = { task: sv(v, 'task') as TaskId, person: sv(v, 'person').trim(), lot: sv(v, 'lot') || null, since: Date.now() }
            saveTimer(t)
            setTimer(t)
            setNow(Date.now())
          }}
          done={(v) => `Timing ${plain(TASK_LABEL[sv(v, 'task') as TaskId])} for ${sv(v, 'person')}.`}
          onClose={() => setStartOpen(false)}
        />
      )}
      {open && (
        <Overlay
          title={`${plain(TASK_LABEL[taskOf(open.task)])}, ${hoursWord(Number(open.hours))}`}
          onClose={() => setOpen(null)}
          narrow
          foot={<TwoTap kind="outline" sm={false} onYes={async () => ((await s.run('HOURS DELETED', () => deleteHours(s.store, open.id).then(() => true), () => 'Hours deleted.')) ? setOpen(null) : undefined)}>Delete</TwoTap>}
        >
          <p>
            {open.person} on {dayShort(open.worked_on)}
            {open.block_lot_id ? `, lot ${lotCode(open.block_lot_id)}` : ''}. {plain(open.task ?? '')}
            {open.notes === 'TIMED' ? ' Timed.' : ''}
          </p>
          {rt.labourRate ? <p className="muted">{crc(Number(open.hours) * rt.labourRate)} at {crc(rt.labourRate)} an hour.</p> : null}
          <p className="small muted">To change it, delete it and log it again.</p>
        </Overlay>
      )}
    </Page>
  )
}


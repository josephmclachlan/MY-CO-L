import { SourceFilter } from './Sources'
import { useMemo, useState } from 'react'
import { useMoneyEditor } from '../../store/useMoney'
import { useTable } from '../../store/StoreContext'
import { addMonths, cashFlow, lineLabel, LINES, monthOf, type CashMove } from '../../lib/money'
import { deleteMoves } from '../../lib/moneyActions'
import { photoCounts, type Photo } from '../../lib/photos'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { Btn, Card, Empty, Kpi, Overlay, Segmented, Tabs, crc, crcShort, dayShort, monthLong, monthShort } from '../ui/kit'
import { BarList, ChartTools, MiniTable, PairChart } from '../ui/charts'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { SheetForm, nv, sv } from '../ui/form'
import { TwoTap } from '../ui/twotap'
import { Photos } from '../ui/photos'
import { useSave } from '../forms/frame'
import { SpendingForm } from '../forms/Spending'
import { moneyLine } from '../plain'

// Cash flow (Terminal 6.2 CASH + SPENDING): the cash book by month, every typed entry with its receipt photo,
// and the cash flow settings. Same lib sums and actions as the Terminal.

const MONEY = sectionById('money')
const RED = '#B42318'
const kindOf = (line: string) => LINES.find((l) => l.id === line)?.kind ?? 'out'
const lineWord = (line: string) => moneyLine(line, lineLabel(line))

type Tab = 'cash' | 'entries' | 'settings'

export function Cash({ f }: { f: Farm }) {
  const nav = useNav()
  const intent = useIntent()
  const [tab, setTab] = useState<Tab>(intent === 'tab:entries' ? 'entries' : intent === 'tab:settings' ? 'settings' : 'cash')
  return (
    <Page
      title="Cash flow"
      sub="Cash in and out each month. Months to come use the budget. Sales count in the month they were paid."
      actions={
        <Btn kind="primary" onClick={() => nav.open('spend')}>
          Spending or money in
        </Btn>
      }
    >
      <Tabs
        value={tab}
        onPick={setTab}
        options={[
          { id: 'cash', label: 'By month' },
          { id: 'entries', label: 'Every entry' },
          { id: 'settings', label: 'Settings' },
        ]}
      />
      {tab === 'cash' && <SourceFilter f={f} />}
      {tab === 'cash' && <ByMonth f={f} />}
      {tab === 'entries' && <Entries f={f} />}
      {tab === 'settings' && <CashSettings f={f} />}
    </Page>
  )
}

function ByMonth({ f }: { f: Farm }) {
  const m = f.money.view
  const now = monthOf(f.today)
  const [table, setTable] = useState(false)
  const cf = useMemo(() => cashFlow(m.cash, m.bud, m.settings.startMonth ?? now, f.today, m.settings.openingCash, m.settings.floorMonths), [m.cash, m.bud, m.settings, now, f.today])
  const [pick, setPick] = useState<string>(now)
  const nowM = cf.months.find((x) => x.basis === 'NOW')
  const sel = cf.months.find((x) => x.month === pick) ?? nowM ?? cf.months[cf.months.length - 1]
  const lowMonths = cf.months.filter((x) => x.end < cf.floor)
  return (
    <>
      <div className="d-grid kpi">
        <Kpi label="Cash now" value={crcShort(nowM?.end ?? cf.opening)} color={MONEY.color} sentence="End of this month so far." up={(nowM?.end ?? cf.opening) < cf.floor ? false : null} />
        <Kpi label="Lowest point ahead" value={cf.low ? crcShort(cf.low.end) : '-'} color={cf.low && cf.low.end < cf.floor ? RED : MONEY.color} sentence={cf.low ? monthLong(cf.low.month) : 'No months ahead.'} />
        <Kpi label="Cash floor" value={crcShort(cf.floor)} color={MONEY.color} sentence={`${m.settings.floorMonths} months of running costs. Below it, cut spending or find money first.`} />
      </div>
      {lowMonths.length > 0 && (
        <div className="d-attn alarm" role="alert">
          <span className="body">
            <span className="what">Cash falls below the floor in {lowMonths.map((x) => monthLong(x.month)).join(', ')}.</span>
            <span className="small">Look at the budget for those months, or line up money before then.</span>
          </span>
        </div>
      )}
      <Card title="Money in and out by month" right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'cash-flow', rows: [['Month', 'Basis', 'In (CRC)', 'Out (CRC)', 'Cash at month end (CRC)'], ...cf.months.map((x) => [x.month, x.basis, Math.round(x.cashIn), Math.round(x.cashOut), Math.round(x.end)])] }} />}>
        {table ? (
          <MiniTable head={['Month', 'In', 'Out', 'Cash at end']} rows={cf.months.map((x) => [`${monthLong(x.month)}${x.basis === 'PLAN' ? ' (plan)' : x.basis === 'NOW' ? ' (so far)' : ''}`, crc(x.cashIn), crc(x.cashOut), crc(x.end)])} />
        ) : (
          <PairChart labels={cf.months.map((x) => `${monthShort(x.month)}${x.basis === 'PLAN' ? '*' : ''}`)} a={cf.months.map((x) => x.cashIn)} b={cf.months.map((x) => x.cashOut)} aName="Money in" bName="Money out" color={MONEY.color} fmt={crcShort} label="Money in and out by month, with cash at the end of each month" line={cf.months.map((x) => x.end)} lineName="Cash at month end" mark={Math.max(0, cf.months.findIndex((x) => x.month === f.today.slice(0, 7)))} onPick={(i) => setPick(cf.months[i].month)} />
        )}
        <p className="small muted" style={{ marginTop: 8 }}>
          * from the budget. Tap a month to see its lines.
          {!m.bud.size && ' No budget yet, so months ahead show nothing coming in or going out. Set one under Budget.'}
          {!m.settings.startMonth && ' The count starts this month with no opening cash. Set both under Settings.'}
        </p>
      </Card>
      {sel && (
        <Card title={`${monthLong(sel.month)}${sel.basis === 'PLAN' ? ', planned' : sel.basis === 'NOW' ? ', so far' : ''}`} right={<b className="num">{crc(sel.net)}</b>}>
          {sel.inLines.size + sel.outLines.size === 0 ? (
            <p className="muted">Nothing in this month.</p>
          ) : (
            <div className="d-grid halves">
              <div>
                <h3 className="small muted" style={{ marginBottom: 6 }}>
                  In: {crc(sel.cashIn)}
                </h3>
                <BarList rows={[...sel.inLines].sort((a, b) => b[1] - a[1]).map(([l, v]) => ({ key: l, label: lineWord(l), value: Math.round(v), color: MONEY.color }))} fmt={crcShort} />
              </div>
              <div>
                <h3 className="small muted" style={{ marginBottom: 6 }}>
                  Out: {crc(sel.cashOut)}
                </h3>
                <BarList rows={[...sel.outLines].sort((a, b) => b[1] - a[1]).map(([l, v]) => ({ key: l, label: lineWord(l), value: Math.round(v), color: '#56606A' }))} fmt={crcShort} />
              </div>
            </div>
          )}
        </Card>
      )}
    </>
  )
}

type Range = 'month' | '3' | '12' | 'all'

function Entries({ f }: { f: Farm }) {
  const nav = useNav()
  const photos = useTable<Photo>('photos')
  const counts = useMemo(() => photoCounts(photos, 'cash_moves'), [photos])
  const [range, setRange] = useState<Range>('3')
  const [kind, setKind] = useState<'all' | 'out' | 'in'>('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const now = monthOf(f.today)
  const fromMonth = range === 'month' ? now : range === 'all' ? '0000-00' : addMonths(now, -(Number(range) - 1))
  const list = useMemo(
    () => [...f.money.moves].filter((x) => monthOf(x.day) >= fromMonth && (kind === 'all' || kindOf(x.line) === kind)).sort((a, b) => b.day.localeCompare(a.day) || (b.created_at ?? '').localeCompare(a.created_at ?? '')),
    [f.money.moves, fromMonth, kind],
  )
  const out = list.filter((x) => kindOf(x.line) === 'out').reduce((n, x) => n + Number(x.amount_crc), 0)
  const inn = list.filter((x) => kindOf(x.line) === 'in').reduce((n, x) => n + Number(x.amount_crc), 0)
  const noPhoto = list.filter((x) => kindOf(x.line) === 'out' && !counts.get(x.id)).length
  const opened = f.money.moves.find((x) => x.id === openId) ?? null
  return (
    <>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <Segmented label="Range" value={range} onPick={setRange} options={[{ id: 'month', label: 'This month' }, { id: '3', label: '3 months' }, { id: '12', label: '12 months' }, { id: 'all', label: 'All' }]} />
        <Segmented label="Kind" value={kind} onPick={setKind} options={[{ id: 'all', label: 'All' }, { id: 'out', label: 'Out' }, { id: 'in', label: 'In' }]} />
      </div>
      <div className="d-grid kpi">
        <Kpi label="Money out" value={crcShort(out)} color={MONEY.color} sentence={`${list.filter((x) => kindOf(x.line) === 'out').length} entries typed here. Power bills, hours and sales come from their own pages.`} />
        <Kpi label="Money in" value={crcShort(inn)} color={MONEY.color} sentence="Loans, savings put in, tours. Not sales." />
        <Kpi label="No receipt photo" value={noPhoto} color={noPhoto ? '#B4530A' : MONEY.color} sentence="A photo of the paper or screen. The e-invoice files still have to be kept 5 years." />
      </div>
      <RecordTable
        rows={list}
        rowKey={(x) => x.id}
        csv="spending-and-money-in"
        noun="entries"
        find={(x) => `${lineWord(x.line)} ${x.who ?? ''} ${x.notes ?? ''} ${x.invoice_no ?? ''}`}
        onRow={(x) => setOpenId(x.id)}
        title={(x) => `${lineWord(x.line)} · ${crc(Number(x.amount_crc))}`}
        empty={<Empty text="Nothing typed in this range." action="Spending or money in" onAction={() => nav.open('spend')} />}
        cols={[
          { key: 'd', label: 'Day', cell: (x) => dayShort(x.day), val: (x) => x.day },
          { key: 'l', card: false, label: 'What for', cell: (x) => `${kindOf(x.line) === 'in' ? 'In: ' : ''}${lineWord(x.line)}`, val: (x) => lineWord(x.line) },
          { key: 'w', label: 'Who', cell: (x) => x.who ?? '-', val: (x) => x.who ?? '' },
          { key: 'a', card: false, label: 'Amount', right: true, cell: (x) => <span style={{ color: kindOf(x.line) === 'in' ? 'var(--d-good)' : undefined }}>{crc(Number(x.amount_crc))}</span>, val: (x) => Number(x.amount_crc) },
          { key: 'i', label: 'IVA', right: true, cell: (x) => (x.iva_crc ? crc(Number(x.iva_crc)) : '-'), val: (x) => Number(x.iva_crc ?? 0) },
          { key: 'p', label: 'Receipt', cell: (x) => (counts.get(x.id) ? `${counts.get(x.id)} photo${counts.get(x.id) === 1 ? '' : 's'}` : kindOf(x.line) === 'out' ? <span className="muted">None</span> : '-') },
        ]}
      />
      {opened && <MoveSheet m={opened} f={f} onClose={() => setOpenId(null)} />}
    </>
  )
}

function MoveSheet({ m, f, onClose }: { m: CashMove; f: Farm; onClose: () => void }) {
  const s = useSave()
  const [edit, setEdit] = useState(false)
  if (edit) return <SpendingForm f={f} move={m} onClose={() => setEdit(false)} />
  return (
    <Overlay title={`${lineWord(m.line)}: ${crc(Number(m.amount_crc))}`} onClose={onClose} narrow>
      <p className="small muted">
        {dayShort(m.day)}
        {m.who ? ` · ${m.who}` : ''}
        {m.iva_crc ? ` · IVA ${crc(Number(m.iva_crc))} inside` : ''}
        {m.invoice_no ? ` · e-invoice ${m.invoice_no}` : ''}
      </p>
      {m.notes && <p className="small">{m.notes}</p>}
      <div style={{ margin: '14px 0' }}>
        <Photos table="cash_moves" id={m.id} title="Receipt photos" add="Add receipt photo" />
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <Btn kind="outline" onClick={() => setEdit(true)}>
          Change it
        </Btn>
        <TwoTap sm={false} kind="outline" onYes={() => void s.run('ENTRY DELETED', () => deleteMoves(s.store, [m.id]).then(() => true), () => 'Entry deleted. Undo brings it back.').then((r) => r && onClose())}>
          Delete entry
        </TwoTap>
      </div>
      {s.err && (
        <p className="small" role="alert" style={{ color: RED }}>
          {s.err}
        </p>
      )}
    </Overlay>
  )
}

function CashSettings({ f }: { f: Farm }) {
  const [ms, save] = useMoneyEditor()
  const [open, setOpen] = useState(false)
  const now = monthOf(f.today)
  const start = ms.startMonth ?? now
  const months = Array.from({ length: 24 }, (_, i) => addMonths(now, -i))
  const toggle = (k: 'cargoAsSpend' | 'hoursAsSpend', on: string, off: string) => void save({ [k]: !ms[k] }, ms[k] ? off : on)
  return (
    <>
      <Card title="Where the cash flow starts" right={<Btn sm kind="outline" onClick={() => setOpen(true)}>Change</Btn>}>
        <div className="d-facts wide">
          <div>
            <b>{crc(ms.openingCash)}</b>
            <span>cash at the start of {monthLong(start)}</span>
          </div>
          <div>
            <b>{ms.floorMonths} months</b>
            <span>of running costs kept as the floor</span>
          </div>
        </div>
      </Card>
      <Card title="What counts as spent">
        <div className="d-list">
          <div className="d-row">
            <span className="main">
              <b>Supply deliveries count as spent: {ms.cargoAsSpend ? 'on' : 'off'}</b>
              <small>Off by default: supplier bills are typed as spending, where the IVA and the invoice number go. Turn it on only if you do not type those bills, or they count twice.</small>
            </span>
            <Btn sm kind="outline" onClick={() => toggle('cargoAsSpend', 'SUPPLY DELIVERIES COUNT AS SPENT', 'SUPPLY DELIVERIES NO LONGER COUNT AS SPENT')}>
              Turn {ms.cargoAsSpend ? 'off' : 'on'}
            </Btn>
          </div>
          <div className="d-row">
            <span className="main">
              <b>Hours worked count as wages: {ms.hoursAsSpend ? 'on' : 'off'}</b>
              <small>Logged hours times the hourly rate. Do not also type wages as spending.</small>
            </span>
            <Btn sm kind="outline" onClick={() => toggle('hoursAsSpend', 'LABOUR HOURS COUNT AS WAGES', 'LABOUR HOURS NO LONGER COUNT AS WAGES')}>
              Turn {ms.hoursAsSpend ? 'off' : 'on'}
            </Btn>
          </div>
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>
          Saved for the whole farm. Undo works.
        </p>
      </Card>
      {open && (
        <SheetForm
          title="Where the cash flow starts"
          section={MONEY}
          today={f.today}
          fields={[
            { key: 'start', label: 'First month', kind: 'pick', options: months.map((x) => ({ id: x, label: monthLong(x) })) },
            { key: 'opening', label: 'Cash at the start of that month', kind: 'number', money: true, decimal: false, step: 10000 },
            { key: 'floor', label: 'Floor: months of running costs to keep', kind: 'seg', options: ['0', '1', '2', '3', '4', '6'].map((x) => ({ id: x, label: x })) },
          ]}
          initial={{ start, opening: String(ms.openingCash), floor: String(ms.floorMonths) }}
          label={() => 'CASH FLOW SETTINGS'}
          save={(v) => save({ startMonth: sv(v, 'start'), openingCash: nv(v, 'opening') ?? 0, floorMonths: Number(sv(v, 'floor')) }, 'CASH FLOW SETTINGS')}
          done={(v) => `Cash flow starts ${monthLong(sv(v, 'start'))} with ${crc(nv(v, 'opening') ?? 0)}.`}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

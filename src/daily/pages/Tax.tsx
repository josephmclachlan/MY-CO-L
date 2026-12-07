import { useMemo, useState } from 'react'
import { useMoneyEditor } from '../../store/useMoney'
import { useStore, useTable } from '../../store/StoreContext'
import { LEAD_DAYS, REGIME_START, SUGGESTED, TO_CONFIRM, calendar, completeItem, type CalendarRow, type ComplianceItem, type Filing } from '../../lib/compliance'
import { ivaPeriod } from '../../lib/iva'
import { addDate, doneDate, fileDue, ivaPeriodOn, periodFigures, removeDate, unfile } from '../../lib/taxActions'
import type { Farm } from '../data'
import { useIntent } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { Btn, Card, DayField, Empty, Kpi, Overlay, Tabs, TextField, Toggle, crc, crcShort, dayShort, monthLong } from '../ui/kit'
import { NumField, SheetForm, nv, sv } from '../ui/form'
import { Page } from '../ui/page'
import { TwoTap } from '../ui/twotap'
import { useSave } from '../forms/frame'
import { plain } from '../plain'

// Tax calendar (Terminal 6.10 TAX CALENDAR): what is due and when, marking a return filed (and its payment
// logged as spending), your own dates, and the IVA held for Hacienda. Sums and writes are src/lib/taxActions.ts.

const MONEY = sectionById('money')
type Tab = 'due' | 'dates' | 'done' | 'how'

const when = (r: CalendarRow) =>
  r.state === 'FILED' ? `Done ${dayShort(r.filing?.filed_on)}` : r.state === 'OVERDUE' ? `${-r.left} ${r.left === -1 ? 'day' : 'days'} late` : r.state === 'TODAY' ? 'Due today' : `In ${r.left} ${r.left === 1 ? 'day' : 'days'}`
const tone = (r: CalendarRow) => (r.state === 'OVERDUE' && !r.habit ? 'var(--d-alarm)' : r.state === 'OVERDUE' || r.state === 'TODAY' || r.state === 'SOON' ? 'var(--d-soon)' : r.state === 'FILED' ? 'var(--d-good)' : 'var(--d-muted)')
const nameOf = (r: CalendarRow) => plain(r.name)
const labelOf = (r: CalendarRow) => {
  if (r.item) return r.item.repeat_months ? (r.item.repeat_months === 12 ? 'Every year' : `Every ${r.item.repeat_months} months`) : 'Once'
  if (r.from && r.to && r.from.slice(0, 7) !== r.to.slice(0, 7)) {
    const a = monthLong(r.from.slice(0, 7))
    const b = monthLong(r.to.slice(0, 7))
    return `${a.slice(-4) === b.slice(-4) ? a.slice(0, -5) : a} to ${b}`
  }
  return plain(r.label)
}

export function Tax({ f }: { f: Farm }) {
  const intent = useIntent()
  const filings = useTable<Filing>('tax_filings')
  const items = useTable<ComplianceItem>('compliance_items')
  const rows = useMemo(() => calendar({ today: f.today, filings, items }), [f.today, filings, items])
  const [tab, setTab] = useState<Tab>(intent === 'tab:dates' ? 'dates' : 'due')
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState<{ name: string; authority: string; repeat: string; notes: string } | null>(intent === 'add' ? { name: '', authority: '', repeat: '12', notes: '' } : null)
  // Month-end habits only once they are close: a year of them would bury the returns.
  const todo = rows.filter((r) => r.state !== 'FILED' && !r.item && (!r.habit || r.left <= LEAD_DAYS))
  const own = rows.filter((r) => r.item)
  const done = rows.filter((r) => r.state === 'FILED')
  const late = todo.filter((r) => r.state === 'OVERDUE' && !r.habit)
  const soon = [...todo, ...own].filter((r) => r.state === 'TODAY' || r.state === 'SOON' || (r.state === 'OVERDUE' && (r.habit || r.item)))
  const next = todo.find((r) => !r.habit && r.left >= 0)
  const sel = rows.find((r) => r.key === open) ?? null
  return (
    <Page
      title="Tax calendar"
      sub="Returns, permits and renewals. Filing late costs a fine even with nothing to pay. A due day on a weekend or holiday moves to the next working day."
      actions={
        <Btn kind="primary" onClick={() => setAdding({ name: '', authority: '', repeat: '12', notes: '' })}>
          Add a date
        </Btn>
      }
    >
      {late.map((r) => (
        <div key={r.key} className="d-attn alarm" role="alert">
          <span className="body">
            <span className="kind">Late return</span>
            <span className="what">{nameOf(r)}, {labelOf(r)}</span>
            <span className="small">Was due {dayShort(r.due)}. {r.late ? plain(r.late) : ''}</span>
          </span>
          <Btn sm kind="outline" onClick={() => setOpen(r.key)}>
            Mark filed
          </Btn>
        </div>
      ))}
      <div className="d-grid kpi">
        <Kpi label="Next return" value={next ? dayShort(next.due) : '-'} color={MONEY.color} sentence={next ? `${nameOf(next)}, in ${next.left} ${next.left === 1 ? 'day' : 'days'}.` : 'Nothing ahead.'} onClick={next ? () => setOpen(next.key) : undefined} />
        <Kpi label={`Due in the next ${LEAD_DAYS} days`} value={String(soon.length)} color={soon.length ? 'var(--d-soon)' : MONEY.color} sentence={soon.length ? soon.slice(0, 2).map(nameOf).join(', ') + (soon.length > 2 ? ` and ${soon.length - 2} more` : '') : 'Nothing close.'} />
        <IvaKpi f={f} />
      </div>
      <Tabs
        value={tab}
        onPick={setTab}
        options={[
          { id: 'due', label: `Returns (${todo.length})` },
          { id: 'dates', label: `Your dates (${own.length})` },
          { id: 'done', label: `Done (${done.length})` },
          { id: 'how', label: 'How it works' },
        ]}
      />
      {tab === 'due' && <DueList rows={todo} onOpen={setOpen} empty="No returns due. Nothing to file." />}
      {tab === 'dates' &&
        (own.length ? (
          <DueList rows={own} onOpen={setOpen} empty="" />
        ) : (
          <Empty text="No dates of your own yet. Add permits, licences, the vehicle marchamo and anything else with a due day." action="Add a date" onAction={() => setAdding({ name: '', authority: '', repeat: '12', notes: '' })} />
        ))}
      {tab === 'dates' && <Suggestions items={items} onPick={(s) => setAdding({ name: s.name, authority: s.authority, repeat: s.repeat === null ? '0' : String(s.repeat), notes: s.notes })} />}
      {tab === 'done' && <DueList rows={done} onOpen={setOpen} empty="Nothing marked done in the last four months." />}
      {tab === 'how' && <How f={f} />}
      {sel && <DueSheet r={sel} f={f} onClose={() => setOpen(null)} />}
      {adding && <AddDate f={f} start={adding} onClose={() => setAdding(null)} />}
    </Page>
  )
}

function IvaKpi({ f }: { f: Farm }) {
  const ip = ivaPeriodOn(f.today)
  const v = ivaPeriod(f.money.sales, f.money.moves, ip.from, ip.to)
  return (
    <Kpi
      label="IVA held for Hacienda"
      value={crcShort(Math.max(0, v.due))}
      color={MONEY.color}
      sentence={`${monthLong(ip.firstMonth)} to ${monthLong(ip.lastMonth)}. Charged ${crcShort(v.charged)}, paid on purchases ${crcShort(v.paid)}. Return due ${dayShort(ip.dueOn)}.${v.salesNoIva ? ` ${v.salesNoIva} sales carry no IVA: check them.` : ''}`}
    />
  )
}

function DueList({ rows, onOpen, empty }: { rows: CalendarRow[]; onOpen: (k: string) => void; empty: string }) {
  if (!rows.length) return empty ? <Empty text={empty} /> : null
  return (
    <Card flush>
      <div className="d-list">
        {rows.map((r) => (
          <button key={r.key} type="button" className="d-row" style={{ padding: '10px 16px' }} onClick={() => onOpen(r.key)}>
            <span className="main">
              <b>{nameOf(r)}</b>
              <small>
                {labelOf(r)} · due {dayShort(r.due)} · {plain(r.authority)}
                {r.sure === 'CHECK' ? ' · check with your accountant' : ''}
              </small>
            </span>
            <span className="d-chip" style={{ color: tone(r), background: 'var(--d-surface-2)' }}>
              {when(r)}
            </span>
          </button>
        ))}
      </div>
    </Card>
  )
}

function Figures({ r, f }: { r: CalendarRow; f: Farm }) {
  const p = periodFigures(r, f.money)
  if (!p) return null
  const span = p.months.length === 1 ? monthLong(p.months[0]) : `${monthLong(p.months[0])} to ${monthLong(p.months[p.months.length - 1])}`
  return (
    <div className="d-facts wide">
      <div>
        <b>{crc(p.sales)}</b>
        <span>sales before IVA, {span}{p.soFar ? ' so far' : ''}</span>
      </div>
      <div>
        <b>{crc(p.costs)}</b>
        <span>costs</span>
      </div>
      <div>
        <b style={{ color: p.profit < 0 ? 'var(--d-alarm)' : undefined }}>{crc(p.profit)}</b>
        <span>profit</span>
      </div>
      {p.incomeTax !== null && (
        <div>
          <b>{crc(p.incomeTax)}</b>
          <span>income tax on that profit, about (before your own CCSS comes off)</span>
        </div>
      )}
      {p.iva && (
        <div>
          <b>{crc(Math.abs(p.iva.due))}</b>
          <span>
            IVA {p.iva.due >= 0 ? 'to pay' : 'in your favour'}: charged {crc(p.iva.charged)}, paid on purchases {crc(p.iva.paid)}
            {p.iva.salesNoIva ? `. ${p.iva.salesNoIva} sales carry no IVA: check them` : ''}
          </span>
        </div>
      )}
    </div>
  )
}

function DueSheet({ r, f, onClose }: { r: CalendarRow; f: Farm; onClose: () => void }) {
  const s = useSave()
  const [day, setDay] = useState(f.today)
  const [amt, setAmt] = useState('')
  const [ref, setRef] = useState('')
  const [notes, setNotes] = useState('')
  const [asCash, setAsCash] = useState(true)
  const title = `${nameOf(r)}${r.item ? '' : `, ${labelOf(r)}`}`
  const file = async () => {
    const amount = amt.trim() ? Number(amt.replace(/[₡,\s]/g, '')) : null
    const ok = await s.run(`${r.name} ${r.label} MARKED DONE`, () => fileDue(s.store, r, { day, amount, reference: ref, notes, asCash }, f.today), () => `${nameOf(r)} marked ${r.habit ? 'done' : 'filed'}${amount && asCash ? `, and ${crc(amount)} logged as taxes paid` : ''}.`)
    if (ok) onClose()
  }
  const next = r.item ? completeItem(r.item, f.today) : null
  let foot
  if (r.filing) {
    foot = (
      <TwoTap kind="outline" sm={false} onYes={async () => ((await s.run(`${r.name} ${r.label} REOPENED`, () => unfile(s.store, r.filing!.id).then(() => true), () => `${nameOf(r)} is open again.`)) ? onClose() : undefined)}>
        Not done after all
      </TwoTap>
    )
  } else if (r.item) {
    foot = (
      <>
        <TwoTap onYes={async () => ((await s.run(`${r.name} REMOVED`, () => removeDate(s.store, r.item!.id).then(() => true), () => `${nameOf(r)} removed.`)) ? onClose() : undefined)}>Remove this date</TwoTap>
        <Btn kind="primary" big disabled={s.busy} onClick={async () => ((await s.run(`${r.name} DONE`, () => doneDate(s.store, r.item!, f.today).then(() => true), () => (next?.due_on ? `Done. Next one is ${dayShort(next.due_on)}.` : `${nameOf(r)} done.`))) ? onClose() : undefined)}>
          {next?.due_on ? `Done, next on ${dayShort(next.due_on)}` : 'Done'}
        </Btn>
      </>
    )
  } else {
    foot = (
      <Btn kind="primary" big disabled={s.busy} onClick={file}>
        {r.habit ? 'Mark done' : 'Mark filed'}
      </Btn>
    )
  }
  return (
    <Overlay title={title} onClose={onClose} foot={<>{s.err && <p className="small" role="alert" style={{ color: 'var(--d-alarm)', width: '100%' }}>{s.err}</p>}{foot}</>}>
      <div className="d-stack">
        <p>
          <span className="d-chip" style={{ color: tone(r), background: 'var(--d-surface-2)' }}>{when(r)}</span> Due {dayShort(r.due)}, to {plain(r.authority)}.
          {r.moved && ` The rule gives ${dayShort(r.moved)}; that is not a working day, so it moves.`}
        </p>
        {r.es && <p className="small muted">{plain(r.es)}</p>}
        {r.prepare && (
          <p>
            <b>Have ready:</b> {plain(r.prepare)}
          </p>
        )}
        {r.check && <p className="d-note-soon">Confirm with your accountant: {plain(r.check)}</p>}
        {r.late && r.state !== 'FILED' && <p className="small muted">{plain(r.late)}</p>}
        <Figures r={r} f={f} />
        {r.filing ? (
          <p>
            Done {dayShort(r.filing.filed_on)}
            {r.filing.amount_crc !== null ? `, paid ${crc(Number(r.filing.amount_crc))}` : ''}
            {r.filing.reference ? `, reference ${r.filing.reference}` : ''}
            {r.filing.notes ? `. ${r.filing.notes}` : '.'}
          </p>
        ) : (
          !r.item && (
            <>
              <DayField label={r.habit ? 'Day done' : 'Day filed'} value={day} onChange={setDay} today={f.today} max={f.today} />
              {!r.habit && <NumField label="Paid (0 if nothing)" value={amt} onChange={setAmt} money decimal={false} step={1000} />}
              {!r.habit && <TextField label="Receipt or reference number" value={ref} onChange={setRef} placeholder="Optional" />}
              <TextField label="Notes" value={notes} onChange={setNotes} placeholder="Optional" />
              {!r.habit && <Toggle on={asCash} onChange={setAsCash} label="Also log the payment as spending" sub="On the taxes line, paid to Hacienda. Leave off if you already typed it." />}
            </>
          )
        )}
        {r.item?.notes && <p className="small muted">{plain(r.item.notes)}</p>}
      </div>
    </Overlay>
  )
}

function AddDate({ f, start, onClose }: { f: Farm; start: { name: string; authority: string; repeat: string; notes: string }; onClose: () => void }) {
  const store = useStore()
  return (
    <SheetForm
      title="Add a date"
      section={MONEY}
      today={f.today}
      fields={[
        { key: 'name', label: 'What is due', kind: 'text', placeholder: 'For example: health permit' },
        { key: 'authority', label: 'Who to', kind: 'text', optional: true, placeholder: 'Optional' },
        { key: 'due', label: 'Next due day', kind: 'day', future: true },
        { key: 'repeat', label: 'Repeats', kind: 'seg', options: [{ id: '0', label: 'Once' }, { id: '1', label: 'Monthly' }, { id: '3', label: '3 months' }, { id: '4', label: '4 months' }, { id: '12', label: 'Yearly' }, { id: '24', label: '2 years' }] },
        { key: 'notes', label: 'Notes', kind: 'note', optional: true },
      ]}
      initial={{ name: plain(start.name), authority: plain(start.authority), due: f.today, repeat: ['0', '1', '3', '4', '12', '24'].includes(start.repeat) ? start.repeat : '12', notes: plain(start.notes) }}
      label={(v) => `${sv(v, 'name').toUpperCase()} ADDED`}
      save={(v) => addDate(store, { name: sv(v, 'name'), authority: sv(v, 'authority'), due: sv(v, 'due'), repeat: (nv(v, 'repeat') ?? 0) || null, notes: sv(v, 'notes') })}
      done={(v) => `${sv(v, 'name')} added, due ${dayShort(sv(v, 'due'))}.`}
      onClose={onClose}
    />
  )
}

function Suggestions({ items, onPick }: { items: ComplianceItem[]; onPick: (s: (typeof SUGGESTED)[number]) => void }) {
  const have = new Set(items.map((i) => i.name.toUpperCase()))
  const left = SUGGESTED.filter((s) => !have.has(s.name))
  if (!left.length) return null
  return (
    <Card title="Common ones for a Costa Rican farm business">
      <p className="small muted">Tap one to fill the form, then type your real due day. None is assumed to apply.</p>
      <div className="d-chips-wrap">
        {left.map((s) => (
          <Btn key={s.name} sm kind="outline" onClick={() => onPick(s)}>
            {plain(s.name)}
          </Btn>
        ))}
      </div>
    </Card>
  )
}

function How({ f }: { f: Farm }) {
  const [ms, save] = useMoneyEditor()
  const [rate, setRate] = useState(false)
  return (
    <>
      <Card title="How the business is registered">
        <ul className="d-bullets">
          <li>One person with a business activity (persona física con actividad lucrativa), registered on TribuCR.</li>
          <li>Income tax: general regime, one return a year (form D-101), January to December.</li>
          <li>IVA: special farm regime (REA), one return every four months (form 151). Mushrooms carry {ms.ivaPct}%.</li>
          <li>MAG small producer register (PYMPA): listed farm inputs at 1% IVA. Add its expiry day under Your dates.</li>
          <li>Electronic invoices for every sale since {dayShort(REGIME_START)}.</li>
          <li>No employees: no payroll returns and no work-risk policy. Your own CCSS only. Add them here the day you hire.</li>
        </ul>
        <p className="small muted">Your ID number and address are not kept in the app.</p>
      </Card>
      <Card title="IVA" right={<Btn sm kind="outline" onClick={() => setRate(true)}>Change rate</Btn>}>
        <p>
          IVA on mushroom sales: <b>{ms.ivaPct}%</b>. 0 switches IVA off on new sales.
        </p>
        <p className="small muted">
          This money is not yours: keep it in its own account from the day of each sale. Restaurants, hotels and shops are quoted the price plus IVA; the feria and private buyers pay one final price with the IVA inside. Profit and loss leaves IVA out;
          cash flow shows the whole amount, and the payment to Hacienda goes out on the taxes line. IVA paid only counts for purchases typed as spending with their IVA and an e-invoice in your name. The ICE bill and supply deliveries are not in it:
          your accountant adds them from the invoices.
        </p>
      </Card>
      <Card title="Ask your accountant">
        <ul className="d-bullets">
          {TO_CONFIRM.map((t) => (
            <li key={t}>{plain(t)}</li>
          ))}
        </ul>
      </Card>
      {rate && (
        <SheetForm
          title="IVA on mushroom sales"
          section={MONEY}
          today={f.today}
          fields={[{ key: 'pct', label: 'Percent', kind: 'number', unit: '%', decimal: true, step: 1, quick: [0, 1, 13] }]}
          initial={{ pct: String(ms.ivaPct) }}
          check={(v) => ((nv(v, 'pct') ?? -1) < 0 || (nv(v, 'pct') ?? 0) > 100 ? 'Type a percent from 0 to 100.' : null)}
          label={() => 'IVA RATE SAVED'}
          save={(v) => save({ ivaPct: nv(v, 'pct') ?? 13 }, 'IVA RATE SAVED')}
          done={(v) => `IVA on new sales is ${sv(v, 'pct')}%.`}
          onClose={() => setRate(false)}
        />
      )}
    </>
  )
}

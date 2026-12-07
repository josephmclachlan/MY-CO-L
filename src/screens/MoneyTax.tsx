import { useMemo, useState } from 'react'
import { useApp } from '../settings/AppContext'
import { useStore, useTable } from '../store/StoreContext'
import type { SettingsRow } from '../store/useRates'
import { saveRates, useRates } from '../store/useRates'
import { useMoneyEditor, type MoneyData } from '../store/useMoney'
import { useGoalBase } from '../store/useGoalBase'
import { Select } from '../components/Select'
import { PickInput } from '../components/PickInput'
import { HistoryButton } from './History'
import { Confirm, Guess } from './CookParts'
import { fmtCrc as crcBase } from '../lib/cargo'
import { incomeTax } from '../lib/crtax'
import { addMonths, bookMonth, monthLabel, monthOf } from '../lib/money'
import { addMove } from '../lib/moneyActions'
import { uuid } from '../lib/store'
import { ivaPeriod } from '../lib/iva'
import {
  LEAD_DAYS,
  REGIME_START,
  SUGGESTED,
  TO_CONFIRM,
  calendar,
  checkItem,
  completeItem,
  type CalendarRow,
  type ComplianceItem,
  type Filing,
} from '../lib/compliance'
import { RESERVE_ID, assetPerMonth, mergeReserve, newAsset, reserveTotals, type Asset, type Reserve } from '../lib/reserve'
import { PURPOSES, checkTrip, purposeLabel, tripStats, type Trip, type TripPurpose } from '../lib/trips'

// TAX CALENDAR, TRIP LOG and REPLACEMENT FUND (BURSAR). Logic in src/lib/compliance.ts, trips.ts and reserve.ts.
// No tax ID, address or personal figure is kept in the code: everything personal is typed in the app.

type Say = (t: string, warn?: boolean) => void
const fmtCrc = (v: number) => (Math.round(v) < 0 ? `-${crcBase(-v)}` : crcBase(v))
const num = (s: string): number | null => {
  const v = Number(s.replace(/[₡,\s]/g, ''))
  return s.trim() && Number.isFinite(v) ? v : null
}
const clean = (s: string, max = 140) => s.trim().replace(/\s+/g, ' ').slice(0, max) || null
const nowIso = () => new Date().toISOString()

function useRun(say: Say) {
  const { sound } = useApp()
  const store = useStore()
  return async (label: string, fn: () => Promise<unknown>) => {
    try {
      await store.action(label, fn)
      sound.confirm()
      say(label)
      return true
    } catch (e) {
      say(e instanceof Error ? e.message : String(e), true)
      return false
    }
  }
}

/** A field that saves when you leave it. */
function Cell({ value, label, wide, text, onSave }: { value: string; label: string; wide?: boolean; text?: boolean; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value)
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    setDraft(value)
  }
  return (
    <input
      className="mn-cell"
      style={wide ? { width: '100%', minWidth: '14em' } : { width: '7em' }}
      aria-label={label}
      inputMode={text ? 'text' : 'decimal'}
      value={draft}
      placeholder={text ? '' : '0'}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== value && onSave(draft.trim())}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

// ---------- tax calendar ----------

const STATE_TEXT = (r: CalendarRow) =>
  r.state === 'FILED' ? `DONE ${r.filing?.filed_on ?? ''}` : r.state === 'OVERDUE' ? `${-r.left} ${r.left === -1 ? 'DAY' : 'DAYS'} OVERDUE` : r.state === 'TODAY' ? 'DUE TODAY' : `IN ${r.left} ${r.left === 1 ? 'DAY' : 'DAYS'}`

/** Months yyyy-mm from one day to another, inclusive. */
function monthsOf(from: string, to: string): string[] {
  const out: string[] = []
  for (let m = monthOf(from); m <= monthOf(to) && out.length < 36; m = addMonths(m, 1)) out.push(m)
  return out
}

function PeriodFigures({ r, d }: { r: CalendarRow; d: MoneyData }) {
  if (!r.from || !r.to) return null
  // The general regime began part-way through 2026, so earlier months are left out of the first periods.
  const from = r.from < REGIME_START && r.to >= REGIME_START ? REGIME_START : r.from
  const months = monthsOf(from, r.to)
  const sales = months.reduce((t, m) => t + bookMonth(d.pnl, m, 'in', true), 0)
  const costs = months.reduce((t, m) => t + bookMonth(d.pnl, m, 'out', true), 0)
  const profit = sales - costs
  const year = Number(r.to.slice(0, 4))
  const span = months.length === 1 ? monthLabel(months[0]) : `${monthLabel(months[0])} TO ${monthLabel(months[months.length - 1])}`
  return (
    <div className="tiny">
      FROM THE BOOKS, {span}{r.to > d.today ? ' SO FAR' : ''}: INCOME <b>{fmtCrc(sales)}</b> // COSTS <b>{fmtCrc(costs)}</b> // PROFIT <b className={profit < 0 ? 'lg-warn-text' : ''}>{fmtCrc(profit)}</b>
      {r.obligation === 'renta' && <> // INCOME TAX ON THAT PROFIT, ABOUT <b>{fmtCrc(incomeTax(Math.max(0, profit), year))}</b> (BEFORE YOUR CCSS COMES OFF; AN ESTIMATE)</>}
      {r.obligation === 'iva-rea' && (() => {
        const v = ivaPeriod(d.sales, d.moves, from, r.to)
        return <> // IVA CHARGED ON SALES <b>{fmtCrc(v.charged)}</b> // IVA PAID ON PURCHASES LOGGED WITH IVA <b>{fmtCrc(v.paid)}</b> // ABOUT <b className={v.due > 0 ? 'lg-warn-text' : ''}>{fmtCrc(Math.abs(v.due))}</b> {v.due >= 0 ? 'TO PAY' : 'IN YOUR FAVOUR'}{v.salesNoIva > 0 ? ` // ${v.salesNoIva} SALE${v.salesNoIva > 1 ? 'S' : ''} WITH NO IVA: CHECK THEM` : ''}</>
      })()}
    </div>
  )
}

function DueRow({ r, d, open, onToggle, say }: { r: CalendarRow; d: MoneyData; open: boolean; onToggle: () => void; say: Say }) {
  const run = useRun(say)
  const store = useStore()
  const [day, setDay] = useState(d.today)
  const [amt, setAmt] = useState('')
  const [ref, setRef] = useState('')
  const [notes, setNotes] = useState('')
  const [asCash, setAsCash] = useState(true)
  const bad = r.state === 'OVERDUE' && !r.habit
  const markFiled = () =>
    void run(`${r.name} ${r.label} MARKED DONE`, async () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('PICK THE DAY IT WAS FILED.')
      if (day > d.today) throw new Error('THE DAY CANNOT BE IN THE FUTURE.')
      const amount = num(amt)
      if (amt.trim() && (amount === null || amount < 0)) throw new Error('THE AMOUNT MUST BE A NUMBER, 0 OR MORE.')
      const now = nowIso()
      const row: Filing = { id: uuid(), obligation: r.obligation, period: r.period, due_on: r.due, filed_on: day, amount_crc: amount, reference: clean(ref, 80), notes: clean(notes), who: null, created_at: now, updated_at: now }
      await store.put('tax_filings', row)
      if (asCash && amount && amount > 0) await addMove(store, { day, line: 'taxes', amount, who: 'HACIENDA', notes: `${r.name} ${r.label}` })
    })
  const doneItem = () =>
    void run(`${r.name} DONE`, async () => {
      if (!r.item) return
      await store.put('compliance_items', { ...r.item, ...completeItem(r.item, d.today), updated_at: nowIso() })
    })
  return (
    <>
      <tr className={open ? 'sel' : ''} onClick={onToggle} style={{ cursor: 'pointer' }}>
        <td>{r.due}</td>
        <td className="lg-wrap">
          <button type="button" className="ck-link" aria-expanded={open} onClick={(e) => (e.stopPropagation(), onToggle())}>{r.name}</button>
          {!r.item && <small className="dim"> {r.label}</small>}
          {r.sure === 'CHECK' && <> <Guess /></>}
        </td>
        <td className="hide-sm">{r.authority}</td>
        <td className={bad ? 'lg-warn-text' : r.state === 'FILED' ? 'dim' : ''}>{STATE_TEXT(r)}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={4}>
            <div className="lg-stack" style={{ padding: '6px 0 10px' }}>
              {r.es && <div className="tiny dim">{r.es}</div>}
              {r.moved && <div className="tiny">THE RULE GIVES {r.moved}; THAT IS NOT A WORKING DAY, SO IT MOVES TO {r.due}.</div>}
              {r.prepare && <div className="tiny">HAVE READY: {r.prepare}</div>}
              {r.check && <div className="tiny lg-warn-text">CONFIRM WITH YOUR ACCOUNTANT: {r.check}</div>}
              {r.late && r.state !== 'FILED' && <div className="tiny dim">{r.late}</div>}
              <PeriodFigures r={r} d={d} />
              {r.filing ? (
                <div className="tiny">
                  DONE ON {r.filing.filed_on}{r.filing.amount_crc !== null ? ` // PAID ${fmtCrc(Number(r.filing.amount_crc))}` : ''}{r.filing.reference ? ` // REF ${r.filing.reference}` : ''}{r.filing.notes ? ` // ${r.filing.notes}` : ''}{' '}
                  <HistoryButton table="tax_filings" id={r.filing.id} />{' '}
                  <Confirm label="NOT DONE AFTER ALL" onYes={() => void run(`${r.name} ${r.label} REOPENED`, async () => { await store.del('tax_filings', [r.filing!.id]) })} />
                </div>
              ) : r.item ? (
                <div className="ck-fields ck-quick">
                  <button type="button" className="btn on" onClick={doneItem}>{r.item.repeat_months ? `DONE: MOVE TO THE NEXT ONE (${completeItem(r.item, d.today).due_on})` : 'DONE'}</button>
                  <HistoryButton table="compliance_items" id={r.item.id} />
                  <Confirm label="REMOVE THIS DATE" onYes={() => void run(`${r.name} REMOVED`, async () => { await store.del('compliance_items', [r.item!.id]) })} />
                </div>
              ) : (
                <>
                  <div className="ck-fields">
                    <label className="ck-field"><span>DAY FILED</span><PickInput type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
                    {!r.habit && <label className="ck-field"><span>₡ PAID (0 IF NOTHING)</span><input inputMode="decimal" value={amt} placeholder="0" onChange={(e) => setAmt(e.target.value)} /></label>}
                    {!r.habit && <label className="ck-field"><span>RECEIPT OR REFERENCE NO.</span><input value={ref} placeholder="OPTIONAL" onChange={(e) => setRef(e.target.value)} /></label>}
                    <label className="ck-field"><span>NOTES</span><input value={notes} placeholder="OPTIONAL" onChange={(e) => setNotes(e.target.value)} /></label>
                  </div>
                  {!r.habit && <label className="ck-check"><input type="checkbox" checked={asCash} onChange={(e) => setAsCash(e.target.checked)} /> ALSO LOG THE PAYMENT IN SPENDING (LINE: TAXES PAID TO HACIENDA)</label>}
                  <button type="button" className="btn on lg-save" onClick={markFiled}>{r.habit ? 'MARK DONE' : 'MARK FILED'}</button>
                </>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

/** IVA held for Hacienda in the four-month period that is running now, and the rate. */
function IvaBox({ d, say }: { d: MoneyData; say: Say }) {
  const [settings, saveSettings] = useMoneyEditor()
  const y = Number(d.today.slice(0, 4))
  const mth = Number(d.today.slice(5, 7))
  const first = mth <= 4 ? 1 : mth <= 8 ? 5 : 9
  const pad = (v: number) => String(v).padStart(2, '0')
  const start = `${y}-${pad(first)}-01`
  const from = start < REGIME_START ? REGIME_START : start
  const to = `${y}-${pad(first + 3)}-31`
  const v = ivaPeriod(d.sales, d.moves, from, to)
  const dueDay = first === 9 ? `15 JANUARY ${y + 1}` : first === 1 ? `15 MAY ${y}` : `15 SEPTEMBER ${y}`
  return (
    <div className="ck-box">
      <div className="section-title">IVA YOU ARE HOLDING FOR HACIENDA // {monthLabel(`${y}-${pad(first)}`)} TO {monthLabel(`${y}-${pad(first + 3)}`)}</div>
      <div className="lg-big">
        <div><span>IVA CHARGED ON SALES</span><b>{fmtCrc(v.charged)}</b></div>
        <div><span>IVA PAID ON PURCHASES</span><b>{fmtCrc(v.paid)}</b></div>
        <div><span>{v.due >= 0 ? 'SET ASIDE FOR THE RETURN' : 'BALANCE IN YOUR FAVOUR'}</span><b className={v.due > 0 ? 'lg-warn-text' : ''}>{fmtCrc(Math.abs(v.due))}</b></div>
        <div><span>RETURN DUE ABOUT</span><b>{dueDay}</b></div>
      </div>
      {v.salesNoIva > 0 && <div className="lg-warn">{v.salesNoIva} SALE{v.salesNoIva > 1 ? 'S' : ''} IN THIS PERIOD CARRY NO IVA. IF THEY WERE INVOICED WITH IVA, DELETE AND TYPE THEM AGAIN SO THE FIGURE IS RIGHT.</div>}
      <div className="ck-fields ck-quick">
        <label className="ck-field">
          <span>IVA ON MUSHROOM SALES, %</span>
          <Cell value={String(settings.ivaPct)} label="IVA percent on sales" onSave={(x) => void saveSettings({ ivaPct: num(x) ?? 13 }, 'IVA RATE SAVED').catch((e: unknown) => say(e instanceof Error ? e.message : String(e), true))} />
          <em>13% (YOUR ANSWER, 6 DEC 2026). 0 SWITCHES IVA OFF ON NEW SALES.</em>
        </label>
      </div>
      <div className="dim tiny">
        THIS MONEY IS NOT YOURS: KEEP IT IN ITS OWN ACCOUNT FROM THE DAY OF EACH SALE. RESTAURANTS, HOTELS AND SHOPS ARE QUOTED THE PRICE PLUS IVA; THE FERIA AND PRIVATE BUYERS PAY ONE FINAL PRICE WITH THE IVA INSIDE. PROFIT AND LOSS LEAVES IVA OUT; CASH FLOW SHOWS THE WHOLE AMOUNT, AND THE PAYMENT TO HACIENDA GOES OUT ON THE TAXES LINE.
        IVA PAID ONLY COUNTS FOR PURCHASES TYPED ON SPENDING WITH THEIR IVA AND AN E-INVOICE IN YOUR NAME. THE ICE BILL AND CARGO DELIVERIES ARE NOT IN THIS FIGURE: YOUR ACCOUNTANT ADDS THEM FROM THE INVOICES.
      </div>
    </div>
  )
}

export function TaxTab({ d, say }: { d: MoneyData; say: Say }) {
  const run = useRun(say)
  const store = useStore()
  const filings = useTable<Filing>('tax_filings')
  const items = useTable<ComplianceItem>('compliance_items')
  const [open, setOpen] = useState<string | null>(null)
  const [showDone, setShowDone] = useState(false)
  const [name, setName] = useState('')
  const [auth, setAuth] = useState('')
  const [due, setDue] = useState('')
  const [rep, setRep] = useState('12')
  const [notes, setNotes] = useState('')
  const rows = useMemo(() => calendar({ today: d.today, filings, items }), [d.today, filings, items])
  const todo = rows.filter((r) => r.state !== 'FILED')
  const done = rows.filter((r) => r.state === 'FILED')
  const late = todo.filter((r) => r.state === 'OVERDUE' && !r.habit)
  const soon = todo.filter((r) => (r.state === 'SOON' || r.state === 'TODAY') && !r.habit)
  const next = todo.find((r) => !r.habit && r.left >= 0)
  const have = new Set(items.map((i) => i.name.toUpperCase()))
  const suggest = SUGGESTED.filter((s) => !have.has(s.name))
  const repeat = rep.trim() === '' || rep.trim() === '0' ? null : Number(rep)
  const addItem = () =>
    void run(`${name.trim().toUpperCase()} ADDED`, async () => {
      const badItem = checkItem(name, due, repeat)
      if (badItem) throw new Error(badItem)
      const now = nowIso()
      const row: ComplianceItem = { id: uuid(), name: clean(name, 80)!.toUpperCase(), authority: clean(auth, 60)?.toUpperCase() ?? null, due_on: due, repeat_months: repeat, notes: clean(notes), active: true, created_at: now, updated_at: now }
      await store.put('compliance_items', row)
    }).then((ok) => {
      if (ok) {
        setName('')
        setAuth('')
        setDue('')
        setNotes('')
      }
    })
  const table = (list: CalendarRow[]) => (
    <div className="rc-wrap">
      <table className="lg-table rc-table">
        <thead><tr><th>DUE</th><th>WHAT</th><th className="hide-sm">WHO TO</th><th>STATUS</th></tr></thead>
        <tbody>{list.map((r) => <DueRow key={r.key} r={r} d={d} open={open === r.key} onToggle={() => setOpen(open === r.key ? null : r.key)} say={say} />)}</tbody>
      </table>
    </div>
  )
  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">TAX AND COMPLIANCE CALENDAR // WHAT IS DUE AND WHEN</div>
        <div className={late.length ? 'lg-warn-text' : ''}>
          {late.length ? `${late.length} OVERDUE. ` : ''}
          {soon.length ? `${soon.length} DUE IN THE NEXT ${LEAD_DAYS} DAYS. ` : ''}
          {!late.length && !soon.length && (next ? `NOTHING DUE IN THE NEXT ${LEAD_DAYS} DAYS. NEXT: ${next.name} ${next.label}, ${next.due} (${next.left} ${next.left === 1 ? 'DAY' : 'DAYS'}).` : 'NOTHING DUE.')}
        </div>
        <div className="dim tiny">
          TAP A LINE TO SEE WHAT TO HAVE READY AND TO MARK IT FILED. ANYTHING OVERDUE OR DUE WITHIN {LEAD_DAYS} DAYS ALSO SHOWS ON THE BRIDGE REMINDERS AND THE BURSAR DECK. A DUE DAY ON A WEEKEND OR HOLIDAY MOVES TO THE NEXT WORKING DAY. <Guess /> = CONFIRM WITH YOUR ACCOUNTANT.
        </div>
        {todo.length === 0 ? <div className="dim">NOTHING TO DO.</div> : table(todo)}
        {done.length > 0 && <button type="button" className="btn" onClick={() => setShowDone(!showDone)}>{showDone ? 'HIDE DONE' : `SHOW DONE (${done.length})`}</button>}
        {showDone && table(done)}
      </div>

      <IvaBox d={d} say={say} />

      <div className="ck-box">
        <div className="section-title">HOW THE BUSINESS IS REGISTERED</div>
        <ul className="ck-guesses">
          <li>ONE PERSON WITH A BUSINESS ACTIVITY (PERSONA FISICA CON ACTIVIDAD LUCRATIVA), REGISTERED ON TRIBU-CR.</li>
          <li>INCOME TAX: GENERAL REGIME, ONE RETURN A YEAR (FORM 101), TAX YEAR JANUARY TO DECEMBER.</li>
          <li>IVA: SPECIAL FARM REGIME (REGIMEN ESPECIAL AGROPECUARIO), ONE RETURN EVERY FOUR MONTHS (FORM 151). MUSHROOMS CARRY 13%.</li>
          <li>MAG SMALL PRODUCER REGISTER (PYMPA): LISTED FARM INPUTS CAN BE BOUGHT AT 1% IVA. ADD ITS EXPIRY DAY UNDER YOUR OWN DATES.</li>
          <li>ELECTRONIC INVOICES FOR EVERY SALE, SINCE {REGIME_START}.</li>
          <li>NO EMPLOYEES: NO PAYROLL RETURNS AND NO WORK-RISK POLICY. YOUR OWN CCSS ONLY. ADD THEM HERE THE DAY YOU HIRE.</li>
        </ul>
        <div className="dim tiny">YOUR ID NUMBER AND ADDRESS ARE NOT KEPT IN THE APP.</div>
      </div>

      <div className="ck-box">
        <div className="section-title">YOUR OWN DATES // PERMITS, LICENCES, RENEWALS</div>
        <div className="dim tiny">ADD ANYTHING WITH A DUE DAY. A REPEATING DATE MOVES ON BY ITSELF WHEN YOU MARK IT DONE.</div>
        <div className="ck-fields">
          <label className="ck-field"><span>WHAT IS DUE</span><input value={name} placeholder="E.G. HEALTH PERMIT" onChange={(e) => setName(e.target.value)} /></label>
          <label className="ck-field"><span>WHO TO</span><input value={auth} placeholder="OPTIONAL" onChange={(e) => setAuth(e.target.value)} /></label>
          <label className="ck-field"><span>NEXT DUE DAY</span><PickInput type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
          <label className="ck-field"><span>REPEATS EVERY (MONTHS)</span><input inputMode="numeric" value={rep} placeholder="0 = ONCE" onChange={(e) => setRep(e.target.value)} /><em>{repeat === null ? 'ONCE ONLY' : repeat === 12 ? 'EVERY YEAR' : `EVERY ${rep} MONTHS`}</em></label>
        </div>
        <label className="ck-field"><span>NOTES</span><input value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <button type="button" className="btn on lg-save" onClick={addItem}>ADD DATE</button>
        {suggest.length > 0 && (
          <>
            <div className="dim tiny">COMMON ONES FOR A COSTA RICAN FARM BUSINESS. TAP ONE TO FILL THE FORM, THEN TYPE YOUR REAL DUE DAY. NONE IS ASSUMED TO APPLY.</div>
            <div className="lg-btns">
              {suggest.map((s) => (
                <button key={s.name} type="button" className="btn" data-tip={s.notes} onClick={() => (setName(s.name), setAuth(s.authority), setRep(s.repeat === null ? '0' : String(s.repeat)), setNotes(s.notes))}>{s.name}</button>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="ck-box">
        <div className="section-title">ASK YOUR ACCOUNTANT // NOT SETTLED YET <Guess /></div>
        <ul className="ck-guesses">{TO_CONFIRM.map((t) => <li key={t}>{t}</li>)}</ul>
        <div className="dim tiny">THE CALENDAR IS A REMINDER, NOT TAX ADVICE. THE DATES COME FROM HACIENDA'S PUBLISHED RULES AS OF DECEMBER 2026; YOUR ACCOUNTANT FILES THE REAL FIGURES.</div>
      </div>
    </div>
  )
}

// ---------- trip log ----------

export function TripsTab({ d, say }: { d: MoneyData; say: Say }) {
  const run = useRun(say)
  const store = useStore()
  const trips = useTable<Trip>('trips')
  const [settings, saveSettings] = useMoneyEditor()
  const [day, setDay] = useState(d.today)
  const [km, setKm] = useState('')
  const [purpose, setPurpose] = useState<TripPurpose>('delivery')
  const [route, setRoute] = useState('')
  const [notes, setNotes] = useState('')
  const [all, setAll] = useState(false)
  const list = useMemo(() => [...trips].sort((a, b) => b.day.localeCompare(a.day) || (b.created_at ?? '').localeCompare(a.created_at ?? '')), [trips])
  const months = [0, -1, -2].map((n) => addMonths(monthOf(d.today), n))
  const stats = months.map((m) => {
    const from = `${m}-01`
    const to = `${m}-31`
    const kg = d.sales.filter((s) => s.sold_on >= from && s.sold_on <= to).reduce((t, s) => t + Number(s.kg), 0)
    return { m, kg, s: tripStats(trips, from, to, settings.crcPerKm, kg) }
  })
  const save = () =>
    void run(`TRIP ${km.trim()} KM // ${purposeLabel(purpose)}`, async () => {
      const bad = checkTrip({ day, km: num(km), purpose }, d.today)
      if (bad) throw new Error(bad)
      const now = nowIso()
      const row: Trip = { id: uuid(), day, km: Math.round((num(km) as number) * 10) / 10, purpose, route: clean(route, 80), notes: clean(notes), who: null, created_at: now, updated_at: now }
      await store.put('trips', row)
    }).then((ok) => {
      if (ok) {
        setKm('')
        setNotes('')
      }
    })
  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">LOG A FARM TRIP</div>
        <div className="dim tiny">ONE LINE PER TRIP, THERE AND BACK. READ THE KILOMETRES OFF THE ODOMETER OR THE MAP. IT SHOWS WHAT DELIVERY COSTS PER KILO SOLD, AND IT IS THE RECORD BEHIND YOUR FUEL INVOICES.</div>
        <div className="ck-fields">
          <label className="ck-field"><span>DAY</span><PickInput type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
          <label className="ck-field"><span>KILOMETRES, THERE AND BACK</span><input inputMode="decimal" value={km} placeholder="0" onChange={(e) => setKm(e.target.value)} /></label>
          <label className="ck-field">
            <span>WHAT FOR</span>
            <Select aria-label="What the trip was for" value={purpose} onChange={(e) => setPurpose(e.target.value as TripPurpose)}>
              {PURPOSES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </Select>
          </label>
          <label className="ck-field"><span>WHERE TO</span><input value={route} placeholder="E.G. PUERTO VIEJO, 4 STOPS" onChange={(e) => setRoute(e.target.value)} /></label>
        </div>
        <label className="ck-field"><span>NOTES</span><input value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <button type="button" className="btn on lg-save" onClick={save}>SAVE TRIP</button>
      </div>

      <div className="ck-box">
        <div className="section-title">WHAT DRIVING COSTS</div>
        <div className="ck-fields ck-quick">
          <label className="ck-field">
            <span>₡ PER KILOMETRE <Guess /></span>
            <Cell value={settings.crcPerKm ? String(settings.crcPerKm) : ''} label="Colones per kilometre" onSave={(v) => void saveSettings({ crcPerKm: num(v) && (num(v) as number) > 0 ? num(v) : null }, '₡ PER KM SAVED').catch((e: unknown) => say(e instanceof Error ? e.message : String(e), true))} />
            <em>{settings.crcPerKm ? 'YOUR FIGURE' : 'NOT SET. FUEL ALONE: PRICE PER LITRE ÷ KM PER LITRE. ADD ABOUT HALF AGAIN FOR TYRES, SERVICE AND WEAR.'}</em>
          </label>
        </div>
        <div className="rc-wrap">
          <table className="lg-table rc-table">
            <thead><tr><th>MONTH</th><th>TRIPS</th><th>KM</th><th>SELLING KM</th><th>COST</th><th>KG SOLD</th><th>DELIVERY ₡ PER KG SOLD</th></tr></thead>
            <tbody>
              {stats.map(({ m, kg, s }) => (
                <tr key={m}>
                  <td>{monthLabel(m)}</td><td>{s.trips}</td><td>{Math.round(s.km)}</td><td>{Math.round(s.sellKm)}</td>
                  <td>{s.cost === null ? 'SET ₡ PER KM' : fmtCrc(s.cost)}</td><td>{(Math.round(kg * 10) / 10).toFixed(1)}</td><td>{s.perKgSold === null ? '--' : fmtCrc(s.perKgSold)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="dim tiny">SELLING KM = DELIVERIES AND MARKETS. THIS IS A MEASURE ONLY: THE BOOKS COUNT THE REAL FUEL AND REPAIR INVOICES YOU TYPE IN SPENDING, SO NOTHING IS COUNTED TWICE.</div>
      </div>

      <div className="ck-box">
        <div className="section-title">TRIPS // {list.length}</div>
        {list.length === 0 ? <div className="dim">NO TRIPS YET.</div> : (
          <div className="rc-wrap">
            <table className="lg-table rc-table">
              <thead><tr><th>DAY</th><th>KM</th><th>WHAT FOR</th><th className="hide-sm">WHERE TO</th><th className="hide-sm">NOTES</th><th /></tr></thead>
              <tbody>
                {(all ? list.slice(0, 1000) : list.slice(0, 40)).map((t) => (
                  <tr key={t.id}>
                    <td>{t.day}</td><td>{Number(t.km)}</td><td>{purposeLabel(t.purpose)}</td><td className="hide-sm">{t.route ?? '--'}</td><td className="hide-sm">{t.notes ?? '--'}</td>
                    <td className="mn-act"><HistoryButton table="trips" id={t.id} /><Confirm label="DELETE" onYes={() => void run('TRIP DELETED', async () => { await store.del('trips', [t.id]) })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.length > 40 && <button type="button" className="btn" onClick={() => setAll(!all)}>{all ? 'SHOW THE NEWEST 40' : `SHOW MORE (${Math.min(1000, list.length)})`}</button>}
      </div>
    </div>
  )
}

// ---------- replacement fund ----------

export function useReserve(): Reserve {
  const rows = useTable<SettingsRow>('app_settings')
  const row = rows.find((r) => r.id === RESERVE_ID)
  return useMemo(() => mergeReserve(row?.value), [row])
}

export function ReserveTab({ say }: { say: Say }) {
  const run = useRun(say)
  const store = useStore()
  const r = useReserve()
  const rt = useRates()
  const base = useGoalBase()
  const [add, setAdd] = useState('')
  const blocksPerMonth = (base.planBags * 52) / 12
  const t = reserveTotals(r, blocksPerMonth)
  const save = (next: Reserve, label: string) => void run(label, async () => { await store.put('app_settings', { id: RESERVE_ID, value: mergeReserve(next), updated_at: nowIso() }) })
  const setAsset = (id: string, patch: Partial<Asset>, label: string) => save({ ...r, assets: r.assets.map((a) => (a.id === id ? { ...a, ...patch } : a)) }, label)
  const addLine = () => {
    if (!add.trim()) return
    save({ ...r, assets: [...r.assets, newAsset(add)] }, 'ITEM ADDED')
    setAdd('')
  }
  const perBlock = t.perBlock === null ? null : Math.round(t.perBlock)
  const inUse = rt.wearOn && rt.wearPerBlock !== null && perBlock !== null && Math.round(rt.wearPerBlock) === perBlock
  const months = t.perMonth > 0 ? r.saved / t.perMonth : null
  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">REPLACEMENT FUND // SAVE NOW TO REPLACE EQUIPMENT WHEN IT WEARS OUT</div>
        <div className="dim tiny">
          TYPE WHAT EACH ITEM WOULD COST TO REPLACE TODAY AND HOW MANY YEARS IT SHOULD LAST. THE COST IS SPREAD EVENLY OVER ITS LIFE. THIS IS A SAVINGS PLAN, NOT TAX DEPRECIATION: IT NEEDS NO INVOICES. THE YEARS ARE GUESSES TO START FROM; SALT AIR SHORTENS THEM. <Guess />
        </div>
        <div className="rc-wrap">
          <table className="lg-table rc-table">
            <thead><tr><th>ITEM</th><th>₡ TO REPLACE</th><th>YEARS IT LASTS</th><th>SET ASIDE A MONTH</th><th /></tr></thead>
            <tbody>
              {r.assets.map((a) => (
                <tr key={a.id}>
                  <td><Cell text wide value={a.label} label="Item name" onSave={(v) => v && setAsset(a.id, { label: v }, 'ITEM RENAMED')} /></td>
                  <td><Cell value={a.cost ? String(a.cost) : ''} label={`${a.label} cost to replace`} onSave={(v) => setAsset(a.id, { cost: Math.max(0, num(v) ?? 0) }, `${a.label} SAVED`)} /></td>
                  <td><Cell value={String(a.years)} label={`${a.label} years`} onSave={(v) => (num(v) ?? 0) > 0 && setAsset(a.id, { years: num(v) as number }, `${a.label} SAVED`)} /></td>
                  <td>{a.cost > 0 ? fmtCrc(assetPerMonth(a)) : <span className="dim">TYPE THE COST</span>}</td>
                  <td><Confirm label="REMOVE" onYes={() => save({ ...r, assets: r.assets.filter((x) => x.id !== a.id) }, `${a.label} REMOVED`)} /></td>
                </tr>
              ))}
              <tr className="pl-total"><td>ALL OF IT</td><td>{fmtCrc(t.replace)}</td><td /><td>{fmtCrc(t.perMonth)}</td><td /></tr>
            </tbody>
          </table>
        </div>
        <div className="ck-fields ck-quick">
          <label className="ck-field"><span>ADD AN ITEM</span><input value={add} placeholder="E.G. DEHYDRATOR" onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addLine()} /></label>
          <button type="button" className="btn" disabled={!add.trim()} onClick={addLine}>ADD</button>
        </div>
        {t.unpriced > 0 && <div className="tiny lg-warn-text">{t.unpriced} ITEM{t.unpriced > 1 ? 'S HAVE' : ' HAS'} NO COST YET, SO THE TOTAL IS TOO LOW.</div>}
        <div className="dim tiny">THE FX RATE FOR A US$ PRICE IS IN PRICE BOOK: TODAY ₡{rt.fx} TO US$1.</div>
      </div>

      <div className="ck-box">
        <div className="section-title">WHAT TO SET ASIDE</div>
        <div className="rc-wrap">
          <table className="lg-table rc-table">
            <tbody>
              <tr><td>A MONTH</td><td><b>{fmtCrc(t.perMonth)}</b></td></tr>
              <tr><td>A YEAR</td><td>{fmtCrc(t.perYear)}</td></tr>
              <tr><td>A BLOCK, AT THE PLAN'S {base.planBags} BAGS A WEEK</td><td><b>{perBlock === null ? '--' : fmtCrc(perBlock)}</b></td></tr>
              <tr><td>WEAR IN THE COST OF A BLOCK NOW (PRICE BOOK)</td><td>{!rt.wearOn ? 'SWITCHED OFF' : rt.wearPerBlock === null ? 'NOT SET' : fmtCrc(rt.wearPerBlock)}</td></tr>
            </tbody>
          </table>
        </div>
        <button type="button" className="btn on" disabled={perBlock === null || perBlock <= 0 || inUse} onClick={() => void run(`WEAR SET TO ${fmtCrc(perBlock ?? 0)} A BLOCK`, async () => { await saveRates(store, rt, { wearOn: true, wearPerBlock: perBlock }) })}>
          {inUse ? 'THE COST OF A BLOCK ALREADY USES THIS FIGURE' : 'USE THIS AS WEAR IN THE COST OF A BLOCK'}
        </button>
        <div className="dim tiny">THAT PUTS THE FUND INTO COST OF GOODS, THE BLOCK COST SHEET, WHAT-IF AND THE HOUSEHOLD BUDGET, SO EVERY BLOCK CARRIES ITS SHARE. IF BAGS A WEEK CHANGE A LOT, COME BACK AND PRESS IT AGAIN.</div>
        <div className="ck-fields ck-quick">
          <label className="ck-field">
            <span>₡ ALREADY SAVED IN THE FUND</span>
            <Cell value={r.saved ? String(r.saved) : ''} label="Colones already saved" onSave={(v) => save({ ...r, saved: Math.max(0, num(v) ?? 0) }, 'SAVED AMOUNT UPDATED')} />
            <em>{months === null ? 'TYPE THE COSTS ABOVE FIRST' : `THAT IS ${months.toFixed(1)} MONTHS OF SAVING, ${t.replace > 0 ? Math.round((r.saved / t.replace) * 100) : 0}% OF REPLACING EVERYTHING`}</em>
          </label>
        </div>
        <div className="dim tiny">KEEP IT IN ITS OWN ACCOUNT AND MOVE THE MONTH'S AMOUNT IN AFTER EACH MONTH-END. WHEN SOMETHING IS REPLACED, PAY FROM THE FUND, LOWER THE SAVED FIGURE, AND UPDATE THE ITEM'S COST.</div>
      </div>
    </div>
  )
}

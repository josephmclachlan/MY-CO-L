import { useState } from 'react'
import { useApp } from '../settings/AppContext'
import { useStore, useTable } from '../store/StoreContext'
import { useGoalBase } from '../store/useGoalBase'
import { useHousehold } from '../store/useHousehold'
import { saveHousehold } from '../lib/moneyActions'
import { incomeGoals } from '../lib/goals'
import { fmtCrc as crcBase } from '../lib/cargo'
import { bandsFor, ccssMonth, inHandFrom } from '../lib/crtax'
import { HOUSE_CHECKS, drawPerMonth, newLine, perMonth, type Household, type HouseLine } from '../lib/household'
import { WEEKS_PER_MONTH, whatIf } from '../lib/money'
import { CART_BLOCKS } from '../lib/spawncalc'
import { todayIso } from '../lib/xeno'
import { Confirm } from './CookParts'

// HOUSEHOLD BUDGET (BURSAR): what the household needs each month, in three scenarios, and the bags a week that
// pay for it after CCSS and income tax. Logic in src/lib/household.ts, src/lib/crtax.ts and bagsForProfit.

type Say = (t: string, warn?: boolean) => void
const fmtCrc = (v: number) => (Math.round(v) < 0 ? `-${crcBase(-v)}` : crcBase(v))
const num = (s: string): number | null => {
  const v = Number(s.replace(/[₡,\s]/g, ''))
  return s.trim() && Number.isFinite(v) ? v : null
}

export { useHousehold }

/** A table cell that saves when you leave it. */
function Cell({ value, label, wide, text, onSave }: { value: string; label: string; wide?: boolean; text?: boolean; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value)
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    setDraft(value)
  }
  const commit = () => draft !== value && onSave(draft.trim())
  return (
    <input
      className="mn-cell"
      style={wide ? { width: '100%', minWidth: '14em' } : { width: '7em' }}
      aria-label={label}
      inputMode={text ? 'text' : 'decimal'}
      value={draft}
      placeholder={text ? '' : '0'}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

export function HouseholdTab({ say, onOpenWhatIf }: { say: Say; onOpenWhatIf: () => void }) {
  const { sound } = useApp()
  const store = useStore()
  const h = useHousehold()
  const base = useGoalBase()
  const [add, setAdd] = useState('')
  const year = Number(todayIso().slice(0, 4))
  const bands = bandsFor(year)

  const save = (next: Household, label: string) =>
    void store
      .action(label, () => saveHousehold(store, next))
      .then(() => sound.confirm())
      .catch((e: unknown) => say(e instanceof Error ? e.message : String(e), true))
  const setLine = (id: string, patch: Partial<HouseLine>, label: string) => save({ ...h, lines: h.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) }, label)

  const input = { ...base.input, fixedPerMonth: h.farmFixed }
  const planOut = whatIf(input)
  const planInHand = inHandFrom(planOut.profitMonth, year, h.ccssPct)
  const cols = incomeGoals(h, input, year).map((g) => ({ k: g.k, t: { home: g.home, farm: g.farm }, tax: g.tax, need: g.need }))
  const anyFarm = cols.some((c) => c.t.farm > 0)
  const cashMoves = useTable<{ id: string; day: string; line: string; amount_crc: number }>('cash_moves')
  const draw = drawPerMonth(cashMoves, todayIso())

  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">HOUSEHOLD BUDGET // WHAT YOU NEED IN HAND EACH MONTH</div>
        <div className="dim tiny">
          THREE SCENARIOS SIDE BY SIDE. TYPE WHAT EACH LINE COSTS; A CELL SAVES WHEN YOU LEAVE IT. THE RESULT BELOW ADDS YOUR CCSS AND INCOME TAX AND WORKS BACK TO THE BAGS A WEEK THAT PAY FOR IT.
        </div>
        <div className="rc-wrap">
          <table className="lg-table rc-table">
            <thead>
              <tr>
                <th>LINE</th>
                <th>PAID</th>
                <th>COUNTS AS</th>
                {h.names.map((n, k) => (
                  <th key={k}><Cell text value={n} label={`Name of scenario ${k + 1}`} onSave={(v) => save({ ...h, names: h.names.map((x, j) => (j === k ? v : x)) }, 'SCENARIO RENAMED')} /></th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {h.lines.map((l) => (
                <tr key={l.id} className={l.kind === 'farm' ? 'dim' : ''}>
                  <td><Cell text wide value={l.label} label="Line name" onSave={(v) => v && setLine(l.id, { label: v }, 'LINE RENAMED')} /></td>
                  <td><button type="button" className="btn" data-tip="A month, or once a year (spread over 12 months)." onClick={() => setLine(l.id, { per: l.per === 'year' ? 'month' : 'year' }, 'SAVED')}>{l.per === 'year' ? 'A YEAR' : 'A MONTH'}</button></td>
                  <td><button type="button" className="btn" data-tip="HOME is added to what you must take home. FARM is already a cost of the farm, so it is shown but not added again." onClick={() => setLine(l.id, { kind: l.kind === 'farm' ? 'home' : 'farm' }, 'SAVED')}>{l.kind === 'farm' ? 'FARM' : 'HOME'}</button></td>
                  {l.amounts.map((a, k) => (
                    <td key={k}><Cell value={a ? String(a) : ''} label={`${l.label} ${h.names[k]}`} onSave={(v) => setLine(l.id, { amounts: l.amounts.map((x, j) => (j === k ? Math.max(0, num(v) ?? 0) : x)) }, `${l.label} SAVED`)} /></td>
                  ))}
                  <td><Confirm label="REMOVE" onYes={() => save({ ...h, lines: h.lines.filter((x) => x.id !== l.id) }, `${l.label} REMOVED`)} /></td>
                </tr>
              ))}
              <tr className="pl-total">
                <td>HOME TOTAL A MONTH</td><td /><td />
                {cols.map((c) => <td key={c.k}>{fmtCrc(c.t.home)}</td>)}
                <td />
              </tr>
              {anyFarm && (
                <tr className="dim">
                  <td>FARM LINES (NOT ADDED: ALREADY FARM COSTS)</td><td /><td />
                  {cols.map((c) => <td key={c.k}>{fmtCrc(c.t.farm)}</td>)}
                  <td />
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="ck-fields ck-quick">
          <label className="ck-field"><span>ADD A LINE</span><input value={add} placeholder="E.G. RENT" onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add.trim() && (save({ ...h, lines: [...h.lines, newLine(add)] }, 'LINE ADDED'), setAdd(''))} /></label>
          <button type="button" className="btn" disabled={!add.trim()} onClick={() => (save({ ...h, lines: [...h.lines, newLine(add)] }, 'LINE ADDED'), setAdd(''))}>ADD</button>
        </div>
        <div className="dim tiny">YEARLY LINES SHOW THE FIGURE FOR THE YEAR; THE TOTAL COUNTS ONE TWELFTH. {h.lines.filter((l) => l.per === 'year' && l.amounts.some((a) => a > 0)).map((l) => `${l.label} ${fmtCrc(perMonth(l, 0))}/MONTH`).join(' // ')}</div>
      </div>

      <div className="ck-box">
        <div className="section-title">WHAT THE FARM MUST DO // BAGS A WEEK FOR EACH SCENARIO</div>
        <div className="ck-fields ck-quick">
          <label className="ck-field">
            <span>YOUR CCSS % (ONLY IF CCSS SET YOU ONE)</span>
            <Cell value={h.ccssPct ? String(h.ccssPct) : ''} label="CCSS percent" onSave={(v) => save({ ...h, ccssPct: num(v) }, 'CCSS % SAVED')} />
            <em>{h.ccssPct ? 'YOUR FIGURE' : `BLANK = THE CCSS SCALE: ${ccssMonth(planOut.profitMonth, year, null).pct}% AT TODAY'S PLAN`}</em>
          </label>
          <label className="ck-field">
            <span>FARM OVERHEADS ₡ A MONTH</span>
            <Cell value={h.farmFixed ? String(h.farmFixed) : ''} label="Farm overheads a month" onSave={(v) => save({ ...h, farmFixed: Math.max(0, num(v) ?? 0) }, 'OVERHEADS SAVED')} />
            <em>ACCOUNTANT, PERMITS, INSURANCE, PAID HELP, PHONE AND INTERNET FOR THE FARM</em>
          </label>
        </div>
        <div className="rc-wrap">
          <table className="lg-table rc-table">
            <thead><tr><th /><th>{h.names[0]}</th><th>{h.names[1]}</th><th>{h.names[2]}</th></tr></thead>
            <tbody>
              <tr><td>IN HAND A MONTH (HOME TOTAL)</td>{cols.map((c) => <td key={c.k}>{fmtCrc(c.t.home)}</td>)}</tr>
              <tr><td>INCOME TAX A YEAR</td>{cols.map((c) => <td key={c.k}>{c.tax ? fmtCrc(c.tax.incomeTaxYear) : '--'}</td>)}</tr>
              <tr><td>YOUR CCSS A YEAR</td>{cols.map((c) => <td key={c.k}>{!c.tax ? '--' : `${fmtCrc(c.tax.ccssYear)} (${c.tax.ccssPct}%)`}</td>)}</tr>
              <tr><td>THE FARM MUST CLEAR A MONTH</td>{cols.map((c) => <td key={c.k}>{c.tax ? `${fmtCrc(c.tax.beforeAllYear / 12)} (${c.tax.effectivePct.toFixed(0)}% TO TAX + CCSS)` : '--'}</td>)}</tr>
              <tr><td>PLUS FIXED A MONTH: ICE BILL PART THAT STAYS, REPLACEMENT FUND, OVERHEADS</td>{cols.map((c) => <td key={c.k}>{c.tax ? `${fmtCrc(planOut.powerFixedMonth)} + ${fmtCrc(planOut.fundWeek * WEEKS_PER_MONTH)} + ${fmtCrc(h.farmFixed)}` : '--'}</td>)}</tr>
              <tr><td>EACH BAG LEAVES AFTER SUPPLIES AND ITS POWER</td>{cols.map((c) => <td key={c.k}>{c.need ? fmtCrc(c.need.out.marginPerBag) : '--'}</td>)}</tr>
              <tr className="pl-total"><td>BAGS A WEEK</td>{cols.map((c) => <td key={c.k} className={c.tax && !c.need ? 'lg-warn-text' : ''}>{!c.tax ? 'TYPE THE LINES ABOVE' : c.need ? c.need.bags : 'NEVER AT THESE NUMBERS'}</td>)}</tr>
              <tr><td>KILOS TO SELL A WEEK</td>{cols.map((c) => <td key={c.k}>{c.need ? (Math.round(c.need.out.soldKgWeek * 10) / 10).toFixed(1) : '--'}</td>)}</tr>
              <tr><td>STEAM CARTS A WEEK ({CART_BLOCKS} BAGS EACH)</td>{cols.map((c) => <td key={c.k}>{c.need ? c.need.carts : '--'}</td>)}</tr>
            </tbody>
          </table>
        </div>
        <div className="tiny">
          TODAY'S PLAN, {base.planBags} BAGS A WEEK, CLEARS {fmtCrc(planOut.profitMonth)} A MONTH BEFORE CCSS AND TAX: ABOUT <b>{fmtCrc(planInHand)}</b> IN HAND.
        </div>
        <div className="tiny">
          {draw
            ? <>TAKEN OUT AS OWNER'S PAY: <b>{fmtCrc(draw.avg)}</b> A MONTH OVER THE LAST {draw.months} FULL MONTH{draw.months > 1 ? 'S' : ''}{cols[0].t.home > 0 ? `, AGAINST ${fmtCrc(cols[0].t.home)} NEEDED IN THE FIRST COLUMN` : ''}.</>
            : <span className="dim">EACH TIME YOU TAKE MONEY OUT FOR THE HOUSE, LOG IT ON SPENDING (6.2) AS OWNER'S PAY. AFTER ONE FULL MONTH THIS LINE SHOWS WHAT THE FARM REALLY PAID YOU AGAINST WHAT YOU NEED.</span>}
        </div>
        <div className="dim tiny">
          WORKED AT THE CROP PLAN'S MIX AND PRICES, {input.lostPct}% OF BLOCKS LOST, {input.sellPct}% OF THE CROP SOLD, {fmtCrc(base.planPerBlock)} OF SUPPLIES A BLOCK{base.noCargoPrices ? ' (CARGO HAS NO PRICES YET, SO THIS IS TOO LOW: ADD PRICES IN CARGO)' : ''}, THE WHOLE ICE BILL ESTIMATE ({fmtCrc(base.input.powerAtPlan)} AT {base.planBags} BAGS), THE REPLACEMENT FUND ({fmtCrc(base.costs.fundMonth)} A MONTH) AND THE OVERHEADS ABOVE. THE STRONGEST LEVERS ARE SELLING MORE OF WHAT IS PICKED AND LOSING FEWER BLOCKS.{' '}
          <button type="button" className="ck-link" onClick={onOpenWhatIf}>TRY OTHER NUMBERS IN WHAT-IF</button>
        </div>
        <div className="dim tiny">
          INCOME TAX: PERSONA FISICA BANDS FOR {bands.year}{bands.exact ? '' : ` (NO TABLE FOR ${year} YET: THE NEWEST IS USED)`}, ON A FULL YEAR OF PROFIT; YOUR OWN CCSS COMES OFF FIRST (THE CCSS SCALE FOR INDEPENDENT WORKERS, 7.05% TO 19.11% BY INCOME, UNLESS YOU TYPED A FIGURE). A PLAN, NOT TAX ADVICE: YOUR ACCOUNTANT FILES THE REAL FIGURES.
        </div>
      </div>

      <div className="ck-box">
        <div className="section-title">CHECK THE LIST</div>
        <ul className="ck-guesses">{HOUSE_CHECKS.map((t) => <li key={t}>{t}</li>)}</ul>
      </div>
    </div>
  )
}

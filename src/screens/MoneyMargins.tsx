// MARGINS (Joseph, 8 Dec 2026): every cost of a bag gathered in one table, the margin per bag and per kilo, by
// species and by sales channel, and the levers that move profit most. Change a number at the top to test it: nothing
// here is saved. Logic in src/lib/margins.ts (the same sum as WHAT-IF's EVERY COST COUNTED).

import { useState } from 'react'
import { fmtCrc as crcBase } from '../lib/cargo'
import { applyTry, margins } from '../lib/margins'
import { useMarginBase } from '../store/useMarginBase'
import { speciesName } from '../store/useLedger'
import { Guess } from './CookParts'

const fmtCrc = (v: number) => (Math.round(v) < 0 ? `-${crcBase(-v)}` : crcBase(v))
const opt = (v: number | null, f: (x: number) => string = fmtCrc) => (v === null ? '--' : f(v))
const pct = (v: number | null) => (v === null ? '--' : `${v.toFixed(0)}%`)
const num = (s: string): number | null => {
  const v = Number(s.replace(/[₡,\s%]/g, ''))
  return s.trim() && Number.isFinite(v) ? v : null
}

export function MarginsTab() {
  const mb = useMarginBase()
  const [bags, setBags] = useState('')
  const [priceAdd, setPriceAdd] = useState('')
  const [sold, setSold] = useState('')
  const [lost, setLost] = useState('')
  const [yieldPct, setYieldPct] = useState('')
  const [suppliesPct, setSuppliesPct] = useState('')
  const typed = { bags: num(bags), priceAdd: num(priceAdd), sold: num(sold), lost: num(lost), yieldPct: num(yieldPct), suppliesPct: num(suppliesPct) }
  const changed = Object.values(typed).some((v) => v !== null)
  const now = margins(mb.m)
  const r = changed ? margins(applyTry(mb.m, typed)) : now
  const maxLever = Math.max(1, ...r.levers.map((l) => Math.abs(l.profitChange)))
  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">MARGINS // TRY A CHANGE, SEE WHAT IT DOES</div>
        <div className="ck-fields ck-quick">
          <label className="ck-field"><span>BAGS A WEEK</span><input inputMode="numeric" value={bags} placeholder={String(mb.m.base.bagsPerWeek)} onChange={(e) => setBags(e.target.value)} /><em>THE PLAN: {mb.planBags}</em></label>
          <label className="ck-field"><span>PRICE ₡ A KG, UP OR DOWN</span><input inputMode="decimal" value={priceAdd} placeholder="0" onChange={(e) => setPriceAdd(e.target.value)} /><em>ADDED TO EVERY SPECIES (E.G. 1000 OR -500)</em></label>
          <label className="ck-field"><span>% OF CROP SOLD <Guess /></span><input inputMode="decimal" value={sold} placeholder={String(mb.m.base.sellPct)} onChange={(e) => setSold(e.target.value)} /><em>NOW {mb.m.base.sellPct}%</em></label>
          <label className="ck-field"><span>BLOCKS LOST %</span><input inputMode="decimal" value={lost} placeholder={String(mb.m.base.lostPct ?? 0)} onChange={(e) => setLost(e.target.value)} /><em>NOW {mb.m.base.lostPct ?? 0}%</em></label>
          <label className="ck-field"><span>YIELD CHANGE %</span><input inputMode="decimal" value={yieldPct} placeholder="0" onChange={(e) => setYieldPct(e.target.value)} /><em>KILOS A BLOCK, E.G. 10 OR -10</em></label>
          <label className="ck-field"><span>SUPPLY PRICES CHANGE %</span><input inputMode="decimal" value={suppliesPct} placeholder="0" onChange={(e) => setSuppliesPct(e.target.value)} /><em>EVERY SUPPLY LINE, E.G. -10</em></label>
        </div>
        {changed && (
          <div className="tiny">
            PROFIT A MONTH <b>{fmtCrc(now.out.profitMonth)}</b> NOW, <b className={r.out.profitMonth < now.out.profitMonth ? 'lg-warn-text' : ''}>{fmtCrc(r.out.profitMonth)}</b> WITH THE CHANGE ({r.out.profitMonth >= now.out.profitMonth ? '+' : ''}{fmtCrc(r.out.profitMonth - now.out.profitMonth)}). MARGIN A BAG {fmtCrc(now.marginPerBag)} TO {fmtCrc(r.marginPerBag)}.{' '}
            <button type="button" className="ck-link" onClick={() => { setBags(''); setPriceAdd(''); setSold(''); setLost(''); setYieldPct(''); setSuppliesPct('') }}>BACK TO THE PLAN</button>
          </div>
        )}
        <div className="lg-big">
          <div><span>COST / BAG</span><b>{fmtCrc(r.costPerBag)}</b></div>
          <div><span>SALE / BAG</span><b>{fmtCrc(r.salePerBag)}</b></div>
          <div><span>MARGIN / BAG</span><b className={r.marginPerBag < 0 ? 'lg-warn-text' : ''}>{fmtCrc(r.marginPerBag)}</b></div>
          <div><span>COST / KG SOLD</span><b>{opt(r.costPerKg)}</b></div>
          <div><span>MARGIN / KG SOLD</span><b>{opt(r.marginPerKg)}</b></div>
          <div><span>MARGIN %</span><b>{pct(r.marginPct)}</b></div>
          <div><span>PROFIT / MONTH</span><b className={r.out.profitMonth < 0 ? 'lg-warn-text' : ''}>{fmtCrc(r.out.profitMonth)}</b></div>
          <div><span>BREAK-EVEN</span><b>{r.out.breakEvenBags === null ? 'NEVER' : `${Math.ceil(r.out.breakEvenBags)} BAGS/WK`}</b></div>
        </div>
      </div>

      <div className="ck-box">
        <div className="section-title">COST OF GOODS // EVERY COST OF A BAG, LINE BY LINE, AT {r.out.bags} BAGS A WEEK</div>
        <div className="rc-wrap">
          <table className="lg-table rc-table mn-margins">
            <thead><tr><th>COST</th><th>GROWS WITH BAGS?</th><th>₡ A BAG</th><th>₡ A KG SOLD</th><th>SHARE</th></tr></thead>
            <tbody>
              {r.rows.map((x) => (
                <tr key={x.key}>
                  <td>{x.label}</td>
                  <td>{x.kind === 'variable' ? 'YES' : 'NO: SHARED OVER THE BAGS'}</td>
                  <td>{fmtCrc(x.perBag)}</td>
                  <td>{opt(x.perKg)}</td>
                  <td><span className="mn-share" style={{ display: 'inline-block', width: `${Math.max(1, x.pct) * 0.8}px`, height: '0.7em', background: 'currentColor', marginRight: 6, opacity: 0.7 }} />{x.pct.toFixed(0)}%</td>
                </tr>
              ))}
              <tr className="pl-total"><td>ALL COSTS</td><td /><td>{fmtCrc(r.costPerBag)}</td><td>{opt(r.costPerKg)}</td><td>100%</td></tr>
              <tr><td>SALE (AFTER LOST BLOCKS AND UNSOLD KILOS, {r.soldKgPerBag.toFixed(2)} KG SOLD A BAG)</td><td /><td>{fmtCrc(r.salePerBag)}</td><td>{opt(r.salePerKg)}</td><td /></tr>
              <tr className="pl-total"><td>MARGIN</td><td /><td className={r.marginPerBag < 0 ? 'lg-warn-text' : ''}>{fmtCrc(r.marginPerBag)}</td><td>{opt(r.marginPerKg)}</td><td>{pct(r.marginPct)}</td></tr>
            </tbody>
          </table>
        </div>
        {r.unpriced.length > 0 && <div className="tiny lg-warn-text">NO PRICE IN CARGO FOR: {r.unpriced.join(', ')}. THE COST IS TOO LOW UNTIL ONE IS TYPED.</div>}
        <div className="dim tiny">SUPPLIES FROM THE BLOCK COST SHEET (CARGO PRICES), THE ICE BILL FROM PRICE BOOK, THE FUND FROM REPLACEMENT FUND, OVERHEADS FROM HOUSEHOLD BUDGET. FIXED COSTS ARE SHARED OVER THE WEEK'S BAGS, SO A BAG COSTS LESS AS BAGS GO UP. ₡ A KG IS PER KILO REALLY SOLD.</div>
      </div>

      <div className="ck-box">
        <div className="section-title">BY SPECIES // SAME COST A BAG, DIFFERENT KILOS AND PRICES</div>
        <div className="rc-wrap">
          <table className="lg-table rc-table">
            <thead><tr><th>SPECIES</th><th>KG/BLOCK</th><th>₡/KG</th><th>KG SOLD/BAG</th><th>SALE/BAG</th><th>COST/BAG</th><th>MARGIN/BAG</th><th>COST/KG</th><th>MARGIN/KG</th><th>MARGIN %</th></tr></thead>
            <tbody>
              {[...r.species].sort((a, b) => b.marginPerBag - a.marginPerBag).map((s) => (
                <tr key={s.key}>
                  <td>{speciesName(s.key)}</td>
                  <td>{s.kgPerBlock === null ? 'NONE' : s.kgPerBlock.toFixed(2)}</td>
                  <td>{opt(s.pricePerKg)}</td>
                  <td>{s.soldKgPerBag.toFixed(2)}</td>
                  <td>{fmtCrc(s.salePerBag)}</td>
                  <td>{fmtCrc(s.costPerBag)}</td>
                  <td className={s.marginPerBag < 0 ? 'lg-warn-text' : ''}>{fmtCrc(s.marginPerBag)}</td>
                  <td>{opt(s.costPerKg)}</td>
                  <td>{opt(s.marginPerKg)}</td>
                  <td>{pct(s.marginPct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="dim tiny">A SPECIES THAT GIVES FEWER KILOS A BLOCK CARRIES THE SAME BAG COST ON FEWER KILOS, SO IT NEEDS A HIGHER PRICE TO EARN THE SAME. KILOS ARE YOUR OWN AVERAGE AFTER 5 RUNS, CATAWBA BEFORE THAT.</div>
      </div>

      <div className="ck-box">
        <div className="section-title">BY CHANNEL // WHAT EACH KIND OF BUYER PAID A KG, LAST {mb.channelDays} DAYS</div>
        {r.channels.length === 0 ? <div className="dim tiny">NO FRESH SALES IN THE LAST {mb.channelDays} DAYS YET. EACH CHANNEL SHOWS HERE ONCE IT HAS SALES.</div> : (
          <div className="rc-wrap">
            <table className="lg-table rc-table">
              <thead><tr><th>CHANNEL</th><th>KG SOLD</th><th>₡/KG KEPT (NO IVA)</th><th>COST/KG</th><th>MARGIN/KG</th><th>MARGIN %</th></tr></thead>
              <tbody>
                {r.channels.map((c) => (
                  <tr key={c.id}>
                    <td>{c.label}</td>
                    <td>{c.kg.toFixed(1)}</td>
                    <td>{fmtCrc(c.netPerKg)}</td>
                    <td>{opt(c.costPerKg)}</td>
                    <td className={(c.marginPerKg ?? 0) < 0 ? 'lg-warn-text' : ''}>{opt(c.marginPerKg)}</td>
                    <td>{pct(c.marginPct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="dim tiny">₡/KG KEPT IS THE SALE LESS ITS IVA. THE COST A KG IS THE AVERAGE AT THE BAGS ABOVE.</div>
      </div>

      <div className="ck-box">
        <div className="section-title">WHAT MOVES THE MARGIN MOST // ONE CHANGE AT A TIME, PROFIT A MONTH</div>
        <div className="rc-wrap">
          <table className="lg-table rc-table">
            <thead><tr><th>LEVER</th><th>CHANGE</th><th>PROFIT A MONTH</th><th /></tr></thead>
            <tbody>
              {r.levers.map((l) => (
                <tr key={l.key}>
                  <td>{l.label}</td>
                  <td>{l.step}</td>
                  <td className={l.profitChange < 0 ? 'lg-warn-text' : ''}>{l.profitChange >= 0 ? '+' : ''}{fmtCrc(l.profitChange)}</td>
                  <td style={{ width: '30%' }}><span style={{ display: 'block', width: `${(Math.abs(l.profitChange) / maxLever) * 100}%`, height: '0.7em', background: 'currentColor', opacity: 0.7 }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="dim tiny">EACH ROW CHANGES ONE THING FROM THE NUMBERS ABOVE AND LEAVES THE REST. TRY THE BIGGEST ONES IN THE BOXES AT THE TOP.</div>
      </div>
    </div>
  )
}

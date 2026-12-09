// RAMP PLAN in the Terminal (Joseph 8 Dec 2026: both faces). The production ramp from 30 bags a week to the full
// cart, as Daily's Plan > Ramp plan shows it: the steps (live from the farm schedule, changed in the run planner's
// KNOCK SCHEDULE), the go/no-go checks, week by week against the records, what each step clears a month with every
// cost counted, and when the farm pays for home. The first knock is a farm setting (Practice.rampStart).

import { useMemo, useState } from 'react'
import { fmtCrc as crcBase } from '../lib/cargo'
import { incomeGoals } from '../lib/goals'
import { whatIf } from '../lib/money'
import { CHECK_LINES, RAMP_START, checkDay, checkNeeds, rampChecks, rampNow, rampSteps, rampWeeks, weekKnock, weeksLate } from '../lib/ramp'
import { DOW_LONG } from '../lib/schedule'
import { addDays, todayIso } from '../lib/xeno'
import { useFarmSchedule } from '../store/useFarmSchedule'
import { useGoalBase } from '../store/useGoalBase'
import { useHousehold } from '../store/useHousehold'
import { usePracticeEditor } from '../store/usePractice'
import { useRecords } from '../store/useRecords'
import { useApp } from '../settings/AppContext'
import { tday } from './ScheduleBox'

const fmtCrc = (v: number) => (Math.round(v) < 0 ? `-${crcBase(-v)}` : crcBase(v))
const kg = (v: number) => `${v.toFixed(1)} KG`

export function RampPlan({ onSchedule, onCalendar, onGo }: { onSchedule: () => void; onCalendar: () => void; onGo: (station: string) => void }) {
  const { sound } = useApp()
  const today = todayIso()
  const r = useRecords()
  const sched = useFarmSchedule()
  const [practice, savePractice] = usePracticeEditor()
  const start = practice.rampStart
  const base = useGoalBase()
  const h = useHousehold()
  const [moveTo, setMoveTo] = useState<string | null>(null)
  const steps = useMemo(() => rampSteps(sched.steps), [sched])
  const weeks = useMemo(() => rampWeeks(start, r.lots, r.harvests, today), [start, r.lots, r.harvests, today, sched]) // eslint-disable-line react-hooks/exhaustive-deps
  const now = useMemo(() => rampNow(start, weeks, today), [start, weeks, today])
  const checks = rampChecks(steps)
  const input = { ...base.input, fixedPerMonth: h.farmFixed }
  const clears = steps.map((s) => whatIf({ ...input, bagsPerWeek: s.bags }).profitMonth)
  const goal = incomeGoals(h, input, Number(today.slice(0, 4)))[0]
  const need = goal.need?.bags ?? null
  const meets = need === null ? null : steps.find((s) => s.bags >= need) ?? null
  const late = weeksLate(start)
  const days = sched.knockDays.map((d) => DOW_LONG[d - 1].toUpperCase()).join(' + ')
  const pick = moveTo ?? start
  const options = Array.from({ length: 17 }, (_, k) => addDays(RAMP_START, (k - 4) * 7))
  const status =
    now.phase === 'before'
      ? `THE FIRST KNOCK IS ${tday(weekKnock(start, 1))}, IN ${now.daysToStart} DAYS.`
      : now.phase === 'after'
        ? 'THE RAMP IS DONE. THE FARM IS ON THE FULL CART.'
        : `WEEK ${now.week?.week ?? '-'} OF ${weeks.length}: STEP ${now.step.n}, ${now.step.name.toUpperCase()}.`
  return (
    <div className="lg-stack cook">
      <div className="ck-box">
        <div className="section-title">RAMP PLAN // 30 BAGS A WEEK TO THE FULL CART, ONE CHECKED STEP AT A TIME</div>
        <div className="lg-big">
          <div><span>STEP NOW</span><b>{now.step.bags} BAGS</b></div>
          <div><span>THIS WEEK</span><b>{now.week ? `${now.week.knocked ?? 0} OF ${now.week.bags}` : now.phase === 'before' ? `${weeks[0].bags} PLANNED` : 'FULL CART'}</b></div>
          <div><span>NEXT CHECK</span><b>{now.next ? `${now.next.check.id} ${tday(now.next.day)}` : 'NONE LEFT'}</b></div>
          <div><span>FULL CART FROM</span><b>{tday(now.fullCart)}</b></div>
        </div>
        <div className="tiny">{status}{late ? ` ${Math.abs(late)} WEEK${Math.abs(late) === 1 ? '' : 'S'} ${late > 0 ? 'AFTER' : 'BEFORE'} THE GUIDE'S DATES.` : ''} KNOCK {days}, STEAM {sched.steamLead === 0 ? 'THE SAME DAY' : sched.steamLead === 1 ? 'THE DAY BEFORE' : `${sched.steamLead} DAYS BEFORE`}.</div>
        {now.behind.weeks > 0 && now.behind.knocked < now.behind.plan * 0.9 && (
          <div className="tiny lg-warn-text">BEHIND THE PLAN: {now.behind.knocked} BLOCKS KNOCKED IN {now.behind.weeks} WEEKS, THE PLAN HAD {now.behind.plan}. A FAILED CHECK HOLDS THE STEP. MOVE THE START IF THE WHOLE PLAN SLIPPED.</div>
        )}
        <div className="seq-go">
          <button type="button" className="btn" onClick={onSchedule}>CHANGE STEPS OR A WEEK (KNOCK SCHEDULE)</button>
          <button type="button" className="btn" onClick={onCalendar}>FARM CALENDAR</button>
          <button type="button" className="btn" onClick={() => onGo('margins')}>MARGINS</button>
          <button type="button" className="btn" onClick={() => onGo('household')}>HOUSEHOLD BUDGET</button>
        </div>
      </div>

      <div className="ck-box">
        <div className="section-title">THE STEPS // SALES AT ₡13,000/KG BEFORE IVA, PROFIT WITH EVERY COST COUNTED</div>
        <div className="rc-wrap">
          <table className="lg-table rc-table">
            <thead><tr><th>STEP</th><th>KNOCKS</th><th>BAGS/WK</th><th>SPLIT W/G/LM/GO/P</th><th>PICKED/WK</th><th>SOLD 75%</th><th>SALES/WK</th><th>CLEARS/MONTH</th></tr></thead>
            <tbody>
              {steps.map((s, i) => (
                <tr key={s.n}>
                  <td>{s.n}. {s.name.toUpperCase()}</td>
                  <td>{s.to === null ? `FROM ${tday(weekKnock(start, s.from))}` : `${tday(weekKnock(start, s.from))} TO ${tday(weekKnock(start, s.to))}`}</td>
                  <td>{s.bags}</td>
                  <td>{s.split.join(' / ')}</td>
                  <td>{kg(s.harvestKg)}</td>
                  <td>{kg(s.soldKg)}</td>
                  <td>{fmtCrc(s.salesCrc)}</td>
                  <td className={clears[i] < 0 ? 'lg-warn-text' : ''}>{fmtCrc(clears[i])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="tiny">
          {need === null
            ? 'TYPE WHAT HOME NEEDS IN HOUSEHOLD BUDGET AND THIS SAYS WHICH STEP PAYS FOR IT.'
            : meets
              ? `${goal.name.toUpperCase()} NEEDS ${need} BAGS A WEEK AFTER CCSS AND INCOME TAX: STEP ${meets.n} (${meets.bags} BAGS) FROM ${tday(weekKnock(start, meets.from))} IF EVERY CHECK PASSES.`
              : `${goal.name.toUpperCase()} NEEDS ${need} BAGS A WEEK, MORE THAN THE LAST STEP (${steps[steps.length - 1].bags}). RAISE PRICES, CUT A COST (MARGINS) OR ADD A STEP.`}
        </div>
        <div className="tiny dim">CLEARS A MONTH = THE WHAT-IF SUM: SUPPLIES AT CARGO PRICES, THE ICE BILL, THE REPLACEMENT FUND AND FARM OVERHEADS FROM HOUSEHOLD BUDGET. YIELDS ARE CATAWBA'S, SO EARLY WEEKS WILL LIKELY COME IN LOWER.</div>
      </div>

      <div className="ck-box">
        <div className="section-title">CHECKS // GO UP ONLY IF EVERY LINE PASSES</div>
        <div className="rc-wrap">
          <table className="lg-table rc-table">
            <thead><tr><th>CHECK</th><th>DAY</th><th>GO UP TO</th><th>ORDERS NEEDED</th><th>RACK PLACES</th><th>COLD ROOM</th></tr></thead>
            <tbody>
              {checks.map((c) => {
                const n = checkNeeds(c, steps)
                const d = checkDay(start, c)
                return (
                  <tr key={c.id} className={now.next?.check.id === c.id ? 'pl-total' : undefined}>
                    <td>{c.id}</td>
                    <td className={d < today ? 'dim' : ''}>{tday(d)}</td>
                    <td>{c.to} BAGS</td>
                    <td>{n.ordersKg} KG/WK</td>
                    <td>{n.incPlaces}</td>
                    <td>{n.coldKg} KG</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="tiny dim">EVERY CHECK ALSO NEEDS: {CHECK_LINES.map((l) => l.line.toUpperCase()).join(' // ')}. A FAILED LINE HOLDS THE STEP; CHECK AGAIN THE NEXT WEEK.</div>
      </div>

      <div className="ck-box">
        <div className="section-title">WEEK BY WEEK // PLAN AGAINST THE RECORDS</div>
        <div className="rc-wrap">
          <table className="lg-table rc-table">
            <thead><tr><th>WEEK</th><th>KNOCK</th><th>BAGS</th><th>KNOCKED</th><th>PICKED: PLAN</th><th>PICKED: REAL</th><th>SPAWN</th></tr></thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.week} className={w.when === 'now' ? 'pl-total' : undefined}>
                  <td>{w.week}{w.check ? ` (AFTER CHECK ${w.check.id})` : ''}</td>
                  <td>{tday(w.knock)}</td>
                  <td>{w.bags}</td>
                  <td className={w.when === 'done' && (w.knocked ?? 0) < w.bags ? 'lg-warn-text' : ''}>{w.knocked === null ? '--' : w.knocked}</td>
                  <td>{kg(w.kgPlanPicked)}</td>
                  <td>{w.picked === null ? '--' : kg(w.picked)}</td>
                  <td className="dim">{w.spawn.toUpperCase()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="ck-box">
        <div className="section-title">MOVE THE FIRST KNOCK // EVERY STEP, CHECK AND SPAWN DATE MOVES WITH IT</div>
        <div className="seg" role="group" aria-label="First knock week">
          <span className="seg-lbl">FIRST KNOCK WEEK</span>
          {options.map((d) => (
            <button key={d} type="button" className={`btn ${pick === d ? 'on' : ''}`} aria-pressed={pick === d} onClick={() => setMoveTo(d)}>
              {tday(d)}
            </button>
          ))}
        </div>
        <div className="tiny">THE GUIDE'S FIRST KNOCK IS {tday(RAMP_START)}. {weeksLate(pick) === 0 ? "THE GUIDE'S DATES." : `${Math.abs(weeksLate(pick))} WEEK(S) ${weeksLate(pick) > 0 ? 'LATER' : 'EARLIER'}.`}</div>
        <div className="seq-go">
          <button type="button" className="btn hz" disabled={pick === start} onClick={() => void savePractice({ rampStart: pick }, 'RAMP START MOVED').then(() => (setMoveTo(null), sound.granted()))}>
            START THE RAMP THE WEEK OF {tday(pick)}
          </button>
        </div>
      </div>
    </div>
  )
}

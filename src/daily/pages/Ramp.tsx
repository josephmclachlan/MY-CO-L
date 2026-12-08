import { useMemo, useState } from 'react'
import { useOrders } from '../../store/useOrders'
import { usePracticeEditor } from '../../store/usePractice'
import { setLines, setWeekLines, usePlan, weekIsCustom } from '../../data/cropplan'
import { blockLosses, freshFate } from '../../lib/flow'
import {
  CHECK_LINES, CHECK_NEEDS, OWN_SPAWN, OWN_SPAWN_LIMIT, RAMP_CASH, RAMP_CHECKS, RAMP_LABOUR, RAMP_LIMITS, RAMP_OPEN, RAMP_RULES, RAMP_START, RAMP_STEPS, SPLIT_NAMES,
  checkDay, fullCartLines, knockOf, rampLines, rampNow, rampWeeks, weeksLate, type RampCheck, type RampStep, type RampWeek,
} from '../../lib/ramp'
import { addDays } from '../../lib/xeno'
import type { Farm } from '../data'
import { useNav } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { Attn, Btn, Card, FilterChips, Kpi, Overlay, Segmented, Tabs, crc, dayLong, dayShort, kgf } from '../ui/kit'
import { BarChart } from '../ui/charts'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { useToast } from '../ui/toast'

// Ramp plan (Daily only): the production ramp-up guide of 7 Dec 2026 as a working page. From 30 bags a week in
// January to a full cart of 150, in steps of 30 with a go/no-go check before each. The plan, its dates and the
// sums beside the records live in src/lib/ramp.ts; this page lays them out. The first knock is a farm setting
// (Practice.rampStart), so both phones see the same dates.

const GROW = sectionById('grow')
const LATE = '#B4530A'
type Tab = 'plan' | 'weeks' | 'checks' | 'spawn' | 'limits' | 'why'
const splitText = (s: RampStep['split']) => s.join(' / ')
/** "5 to 19 Jan" in one month, "26 Jan to 16 Feb" across two. */
const span = (a: string, b: string) => (a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))} to ${dayShort(b)}` : `${dayShort(a)} to ${dayShort(b)}`)
const pct = (v: number | null) => (v === null ? '-' : `${v.toFixed(1)}%`)

export function Ramp({ f }: { f: Farm }) {
  const nav = useNav()
  const toast = useToast()
  const o = useOrders(null)
  const plan = usePlan()
  const [practice, savePractice] = usePracticeEditor()
  const start = practice.rampStart
  const [tab, setTab] = useState<Tab>('plan')
  const [moving, setMoving] = useState(false)
  const [loading, setLoading] = useState(false)
  const weeks = useMemo(() => rampWeeks(start, f.rec.lots, f.rec.harvests, f.today), [start, f.rec.lots, f.rec.harvests, f.today])
  const now = useMemo(() => rampNow(start, weeks, f.today), [start, weeks, f.today])
  const [pick, setPick] = useState<RampCheck['id']>(now.next?.check.id ?? 'D')
  const late = weeksLate(start)
  const short = now.behind.weeks > 0 && now.behind.knocked < now.behind.plan * 0.9
  const loaded = weeks.every((w) => weekIsCustom(w.knock, plan))

  const live = useMemo(() => {
    const loss = blockLosses(f.rec.lots, f.rec.losses, f.today, 28)
    const fate = freshFate(f.rec.harvests, f.rec.lots, f.money.sales, f.money.waste, f.today, f.rt.shelfDays, 30)
    return {
      lossPct: loss.pct,
      lossN: loss.started,
      soldPct: fate.picked > 0 ? (fate.sold / fate.picked) * 100 : null,
      ordersKg: o.plan.reduce((t, r) => t + r.ordersKg, 0),
    }
  }, [f, o.plan])

  const loadPlanner = () => {
    for (const w of weeks) setWeekLines(w.knock, rampLines(w.week))
    setLines(fullCartLines())
    setLoading(false)
    toast.note(`The run planner now follows the ramp: ${weeks.length} weeks from ${dayShort(start)}, then 150 a week.`)
  }

  const statusLine =
    now.phase === 'before'
      ? `The first knock is ${dayLong(knockOf(start, 1))}, in ${now.daysToStart} days.`
      : now.phase === 'after'
        ? 'The ramp is done. The farm is on the full cart.'
        : `Week ${now.week?.week ?? '-'} of ${weeks.length}: step ${now.step.n}, ${now.step.name.toLowerCase()}.`

  return (
    <Page
      title="Ramp plan"
      sub="From 30 bags a week in January to a full cart of 150, in steps of 30. Each step runs at least 4 knocks, and goes up only when its check passes."
      actions={<Btn onClick={() => setMoving(true)}>Move the start</Btn>}
    >
      {now.next && now.next.days <= 3 && (
        <Attn
          kind={now.next.days === 0 ? 'Check today' : 'Check soon'}
          what={`Check ${now.next.check.id}, ${dayLong(now.next.day)}: go up to ${now.next.check.to} bags a week only if every line passes.`}
          action="Open the check"
          onAction={() => (setPick(now.next!.check.id), setTab('checks'))}
        />
      )}
      {short && (
        <Attn
          kind="Behind the plan"
          what={`${now.behind.knocked} blocks knocked in the ${now.behind.weeks} week${now.behind.weeks === 1 ? '' : 's'} so far; the plan had ${now.behind.plan}.`}
          detail="A step that fails a check is held, not skipped. Move the start if the whole plan slipped."
          action="Week by week"
          onAction={() => setTab('weeks')}
        />
      )}
      <div className="d-grid kpi">
        <Kpi
          label="Step now"
          value={`${now.step.bags} bags`}
          color={GROW.color}
          sentence={statusLine}
          change={late ? `${Math.abs(late)} week${Math.abs(late) === 1 ? '' : 's'} ${late > 0 ? 'after' : 'before'} the guide's dates` : undefined}
          up={late ? late <= 0 : null}
        />
        <Kpi
          label="This week's knock"
          value={now.week ? `${now.week.knocked ?? 0} of ${now.week.bags}` : now.phase === 'before' ? `${weeks[0].bags} planned` : '150 a week'}
          color={GROW.color}
          sentence={now.week ? `Knock day ${dayShort(now.week.knock)}. Blocks logged this week against the plan.` : now.phase === 'before' ? `The first knock, ${dayShort(weeks[0].knock)}.` : 'The full cart every week.'}
          onClick={() => nav.go('lots')}
        />
        <Kpi
          label="Next check"
          value={now.next ? dayShort(now.next.day) : 'None left'}
          color={GROW.color}
          sentence={now.next ? `Check ${now.next.check.id}, ${now.next.days === 0 ? 'today' : `in ${now.next.days} days`}. Passing it goes up to ${now.next.check.to} bags a week.` : 'Every check is behind you.'}
          onClick={() => setTab('checks')}
        />
        <Kpi
          label="Full cart from"
          value={dayShort(now.fullCart)}
          color={GROW.color}
          sentence={`The earliest first 150-bag knock if every check passes. The first full 150-bag pick week follows about 4 weeks later.`}
        />
      </div>
      <Tabs
        value={tab}
        onPick={setTab}
        options={[
          { id: 'plan', label: 'The plan' },
          { id: 'weeks', label: 'Week by week' },
          { id: 'checks', label: 'Checks' },
          { id: 'spawn', label: 'Own spawn' },
          { id: 'limits', label: 'Rooms and cash' },
          { id: 'why', label: 'Why this pace' },
        ]}
      />
      {tab === 'plan' && <PlanTab weeks={weeks} start={start} loaded={loaded} onLoad={() => setLoading(true)} />}
      {tab === 'weeks' && <WeeksTab weeks={weeks} />}
      {tab === 'checks' && <ChecksTab start={start} pick={pick} onPick={setPick} live={live} incPlaces={practice.roomIncBlocks} onRacks={() => nav.go('runplan')} />}
      {tab === 'spawn' && <SpawnTab start={start} today={f.today} onPlanner={() => nav.go('spawnplan')} />}
      {tab === 'limits' && <LimitsTab />}
      {tab === 'why' && <WhyTab />}
      {moving && (
        <MoveStart
          start={start}
          onClose={() => setMoving(false)}
          onSave={(d) =>
            void savePractice({ rampStart: d }, 'RAMP START MOVED').then(() => {
              setMoving(false)
              toast.saved(`The ramp now starts ${dayLong(d)}. Every date moved with it.`)
            })
          }
        />
      )}
      {loading && (
        <Overlay
          title="Put the ramp in the run planner"
          onClose={() => setLoading(false)}
          narrow
          foot={
            <Btn kind="primary" big block onClick={loadPlanner}>
              Put the ramp in the run planner
            </Btn>
          }
        >
          <div className="d-stack">
            <p>
              Each of the {weeks.length} ramp weeks gets its own split in the run planner, from {dayShort(weeks[0].knock)} to {dayShort(weeks[weeks.length - 1].knock)}. After that the usual split becomes the full cart, 150 a week.
            </p>
            <p className="small muted">
              Week 1 is all white oyster (no grey yet). Weeks 5 to 7 put 6 white oyster blocks on your own spawn, the test lot. Later own-spawn takeovers wait for their check, so they stay bought: change those lines in the run planner when a check passes.
            </p>
            <p className="small muted">The run planner is kept on this device. Do this on each phone that plans knocks.</p>
          </div>
        </Overlay>
      )}
    </Page>
  )
}

function PlanTab({ weeks, start, loaded, onLoad }: { weeks: RampWeek[]; start: string; loaded: boolean; onLoad: () => void }) {
  const nav = useNav()
  const bars = weeks.map((w) => ({
    key: String(w.week),
    label: dayShort(w.knock),
    value: w.when === 'next' ? w.bags : w.knocked ?? 0,
    mark: w.bags,
    color: w.when === 'next' ? GROW.tint : w.when === 'done' && (w.knocked ?? 0) < w.bags ? LATE : GROW.color,
    read: w.when === 'next' ? `Week ${w.week}, ${dayShort(w.knock)}: ${w.bags} bags planned` : `Week ${w.week}, ${dayShort(w.knock)}: ${w.knocked ?? 0} knocked of ${w.bags} planned`,
  }))
  return (
    <>
      <Card title="The five steps" right={<span className="small muted">Sales at ₡13,000/kg, before IVA</span>}>
        <RecordTable
          rows={RAMP_STEPS}
          rowKey={(s) => String(s.n)}
          title={(s) => `${s.n}. ${s.name}`}
          noun="steps"
          cols={[
            { key: 'name', label: 'Step', card: false, cell: (s) => `${s.n}. ${s.name}`, val: (s) => s.n },
            { key: 'knocks', label: 'Knocks', cell: (s) => (s.to === null ? `from ${dayShort(knockOf(start, s.from))}` : span(knockOf(start, s.from), knockOf(start, s.to))) },
            { key: 'bags', label: 'Bags a week', right: true, cell: (s) => s.bags, val: (s) => s.bags },
            { key: 'split', label: `Split (${SPLIT_NAMES.map((n) => n.split(' ')[0].toLowerCase()).join(' / ')})`, cell: (s) => splitText(s.split) },
            { key: 'kg', label: 'Picked a week', right: true, cell: (s) => kgf(s.harvestKg), val: (s) => s.harvestKg },
            { key: 'sold', label: 'Sold at 75%', right: true, cell: (s) => kgf(s.soldKg), val: (s) => s.soldKg },
            { key: 'crc', label: 'Sales a week', right: true, cell: (s) => crc(s.salesCrc), val: (s) => s.salesCrc },
          ]}
        />
        <p className="small muted">
          Dates are the earliest. A step that fails a check is held, not skipped. Yields are Catawba's per block (blue 2.03 lb, lion's mane 1.63, golden 1.28, pink 1.44), from air-conditioned rooms and an experienced crew, so the first weeks will likely come in lower.
        </p>
      </Card>
      <Card title="Bags a week: plan and knocked">
        <BarChart bars={bars} color={GROW.color} label="Blocks a week, plan and knocked" />
        <p className="small muted">Pale bars are weeks to come. The tick on each bar is the plan.</p>
      </Card>
      <div className="d-grid two">
        <Card title="Using the app for the ramp">
          <ul className="d-steps">
            <li>
              <span className="tick">1</span>
              <span>Run planner: the split for each knock. Put the whole ramp in it at once, or set each step's cart load by hand.</span>
              <Btn sm kind={loaded ? 'outline' : 'primary'} onClick={onLoad}>
                {loaded ? 'Put it in again' : 'Put the ramp in'}
              </Btn>
            </li>
            <li>
              <span className="tick">2</span>
              <span>Lot codes on every block, so contamination and yield are counted per lot for each check.</span>
              <Btn sm onClick={() => nav.go('lots')}>Lots</Btn>
            </li>
            <li>
              <span className="tick">3</span>
              <span>Run trends: cook, contamination, yield and sales per run. Switches from Catawba to your own figures after 5 finished runs of a species.</span>
              <Btn sm onClick={() => nav.go('runs')}>Run trends</Btn>
            </li>
            <li>
              <span className="tick">4</span>
              <span>Buyers and weekly orders: standing orders and the 30% one-buyer mark, for the sales lines of each check.</span>
              <Btn sm onClick={() => nav.go('orders')}>Weekly orders</Btn>
            </li>
            <li>
              <span className="tick">5</span>
              <span>Labour hours: the hours line of each check.</span>
              <Btn sm onClick={() => nav.go('labour')}>Labour hours</Btn>
            </li>
          </ul>
        </Card>
        <Card title="Still open">
          <ul className="d-bullets">
            {RAMP_OPEN.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
          <p className="small muted">If the steam box or boiler is not running by late December, move the start: every date moves by the same number of weeks.</p>
        </Card>
      </div>
    </>
  )
}

function WeeksTab({ weeks }: { weeks: RampWeek[] }) {
  return (
    <Card title="Week by week" right={<span className="small muted">Monday steam, Tuesday knock</span>}>
      <RecordTable
        rows={weeks}
        rowKey={(w) => String(w.week)}
        title={(w) => `Week ${w.week} · ${dayShort(w.knock)}${w.when === 'now' ? ' · this week' : ''}${w.check ? ` · after check ${w.check.id}` : ''}`}
        noun="weeks"
        csv="ramp-weeks"
        cols={[
          {
            key: 'wk',
            label: 'Week',
            card: false,
            cell: (w) => (
              <>
                {w.week} · {dayShort(w.knock)}
                {(w.check || w.when === 'now') && <span className="small muted" style={{ display: 'block' }}>{w.when === 'now' ? 'This week' : `After check ${w.check!.id}`}</span>}
              </>
            ),
            val: (w) => w.week,
          },
          { key: 'bags', label: 'Bags', right: true, cell: (w) => w.bags, val: (w) => w.bags },
          {
            key: 'knocked',
            label: 'Knocked',
            right: true,
            cell: (w) => (w.knocked === null ? <span className="muted">Not yet</span> : <span style={w.when === 'done' && w.knocked < w.bags ? { color: LATE, fontWeight: 600 } : undefined}>{w.knocked}</span>),
            val: (w) => w.knocked,
          },
          { key: 'spawn', label: 'Spawn', cell: (w) => w.spawn },
          { key: 'first', label: 'First pick: pink / oyster / golden', cell: (w) => `${dayShort(w.firstPick.pink)} / ${dayShort(w.firstPick.oyster)} / ${dayShort(w.firstPick.golden)}` },
          { key: 'kg', label: 'This knock gives', right: true, cell: (w) => kgf(w.kgKnock), val: (w) => w.kgKnock },
          { key: 'pp', label: 'Picked: plan', right: true, cell: (w) => kgf(w.kgPlanPicked), val: (w) => w.kgPlanPicked },
          { key: 'pa', label: 'Picked: real', right: true, cell: (w) => (w.picked === null ? '' : kgf(w.picked)), val: (w) => w.picked },
        ]}
      />
      <p className="small muted">
        First picks use Catawba's knock-to-pick days: pink 18, oyster 23, lion's mane a day after oyster, golden 27. Picked kilos come from earlier knocks, so they trail the bags by 3 to 4 weeks. Bought spawn at 170 g a block, 3 blocks per 500 g bag: about 5 kg a week at 30 bags (₡39,000 with IVA) up to 25 kg at 150 (₡192,000). FungusLab delivers Wednesday and Friday: order for Friday, hold at 1 to 2 °C until Tuesday.
      </p>
    </Card>
  )
}

function ChecksTab({ start, pick, onPick, live, incPlaces, onRacks }: { start: string; pick: RampCheck['id']; onPick: (id: RampCheck['id']) => void; live: { lossPct: number | null; lossN: number; soldPct: number | null; ordersKg: number }; incPlaces: number; onRacks: () => void }) {
  const i = RAMP_CHECKS.findIndex((c) => c.id === pick)
  const c = RAMP_CHECKS[i]
  const need = CHECK_NEEDS[c.id]
  const nowOf = (line: string): { text: string; ok: boolean | null } | null => {
    if (line.startsWith('Blocks contaminated')) return live.lossN ? { text: `${pct(live.lossPct)} of ${live.lossN} blocks in 4 weeks`, ok: (live.lossPct ?? 0) < 5 } : { text: 'No blocks knocked in 4 weeks', ok: null }
    if (line.startsWith('Sold at')) return live.soldPct === null ? { text: 'Nothing picked in 30 days', ok: null } : { text: `${live.soldPct.toFixed(0)}% of 30 days' picks sold`, ok: c.id === 'A' ? null : live.soldPct >= 75 }
    if (line.startsWith('Standing orders')) return { text: `${kgf(live.ordersKg)} a week on order now`, ok: live.ordersKg >= need.ordersKg }
    if (line.startsWith('Empty incubation')) return incPlaces ? { text: `${incPlaces} places on the racks in all`, ok: incPlaces >= need.incPlaces } : { text: 'Rack places not counted yet', ok: null }
    return null
  }
  return (
    <Card
      title={`Check ${c.id}: ${dayLong(checkDay(start, c))}`}
      right={<Segmented label="Which check" value={pick} onPick={onPick} options={RAMP_CHECKS.map((x) => ({ id: x.id, label: x.id }))} />}
    >
      <p>
        Go up to {c.to} bags a week only if every line passes. If one fails, keep knocking the same number of bags, fix one thing, and check again the next Friday. If any stage is above 5% contamination over 4 weeks, drop back one step until it is fixed.
      </p>
      <RecordTable
        rows={CHECK_LINES}
        rowKey={(l) => l.line}
        title={(l) => l.line}
        noun="lines"
        cols={[
          { key: 'line', label: 'Line', card: false, cell: (l) => l.line },
          { key: 'need', label: `Needs at check ${c.id}`, cell: (l) => l.at[i] },
          {
            key: 'now',
            label: 'Now',
            cell: (l) => {
              const v = nowOf(l.line)
              if (!v) return <span className="muted">Check by hand</span>
              return <span style={v.ok === false ? { color: LATE, fontWeight: 600 } : v.ok ? { color: 'var(--d-good)', fontWeight: 600 } : undefined}>{v.text}</span>
            },
          },
        ]}
      />
      <p className="small muted">
        Why these lines: sell before you scale (t22), below 5% at every stage (t16), an empty rack waiting before adding production (t13), and the 25% waste line (t22). Contamination is counted by lot code on the day it is found (t16). The readings are today's, so look again on the check day.
      </p>
      {!incPlaces && (
        <div className="d-actions">
          <Btn sm onClick={onRacks}>Type your rack places in the run planner</Btn>
        </div>
      )}
    </Card>
  )
}

function SpawnTab({ start, today, onPlanner }: { start: string; today: string; onPlanner: () => void }) {
  return (
    <div className="d-grid two">
      <Card title="Own spawn, one species at a time" right={<Btn sm onClick={onPlanner}>Spawn planner</Btn>}>
        <p className="small muted">Your own grain spawn starts in week 1 but carries production only after it passes its checks. Bought spawn is the safety net the whole way.</p>
        <ol className="d-steps">
          {OWN_SPAWN.map((s, k) => {
            const day = s.days === null ? null : addDays(start, s.days)
            return (
              <li key={k} className={day && day < today ? 'done' : ''}>
                <span className="tick">{k + 1}</span>
                <span>
                  <b>{day ? dayLong(day) : s.when}.</b> {s.what}
                </span>
              </li>
            )
          })}
        </ol>
      </Card>
      <Card title="What the 75X holds">
        <p>{OWN_SPAWN_LIMIT}</p>
      </Card>
    </div>
  )
}

function LimitsTab() {
  return (
    <>
      <Card title="Rooms, cold store and spawn">
        <RecordTable
          rows={RAMP_LIMITS}
          rowKey={(l) => l.what}
          title={(l) => l.what}
          noun="limits"
          cols={[
            { key: 'what', label: 'Limit', card: false, cell: (l) => l.what },
            { key: 'a', label: 'At 30 bags', cell: (l) => l.at30 },
            { key: 'b', label: 'At 150 bags', cell: (l) => l.at150 },
            { key: 'n', label: 'Where from', cell: (l) => l.note },
          ]}
        />
      </Card>
      <div className="d-grid two">
        <Card title="Cash">
          <p>{RAMP_CASH}</p>
        </Card>
        <Card title="Labour">
          <p>{RAMP_LABOUR}</p>
        </Card>
      </div>
    </>
  )
}

function WhyTab() {
  return (
    <Card title="Where the pace comes from">
      <p className="small muted">None of your sources gives a ramp schedule in weeks, so the pace is a proposal built from these rules. Every rule is from your own files. Your own rules also apply: one-buyer cap 30%, cash on delivery, Catawba figures for timing and yield until you have 5 runs of your own.</p>
      <RecordTable
        rows={RAMP_RULES}
        rowKey={(r) => r.rule}
        title={(r) => r.rule}
        noun="rules"
        cols={[
          { key: 'rule', label: 'Rule', card: false, cell: (r) => r.rule },
          { key: 'who', label: 'Who said it', cell: (r) => r.who },
          { key: 'where', label: 'Where', cell: (r) => r.where },
          { key: 'use', label: 'How the plan uses it', cell: (r) => r.use },
        ]}
      />
    </Card>
  )
}

/** Pick the first knock. Only Tuesdays: the week stays Monday steam, Tuesday knock. */
function MoveStart({ start, onClose, onSave }: { start: string; onClose: () => void; onSave: (d: string) => void }) {
  const [d, setD] = useState(start)
  const options = useMemo(() => {
    const out: { id: string; label: string }[] = []
    for (let k = -4; k <= 12; k++) out.push({ id: addDays(RAMP_START, k * 7), label: dayShort(addDays(RAMP_START, k * 7)) })
    return out
  }, [])
  const late = weeksLate(d)
  return (
    <Overlay
      title="Move the first knock"
      onClose={onClose}
      narrow
      foot={
        <Btn kind="primary" big block disabled={d === start} onClick={() => onSave(d)}>
          Start the ramp {dayShort(d)}
        </Btn>
      }
    >
      <div className="d-stack">
        <p className="small muted">Every step, check and own-spawn date moves by the same number of weeks. The guide's first knock is {dayLong(RAMP_START)}.</p>
        <FilterChips label="First knock" value={d} options={options} onPick={setD} />
        <p>{late === 0 ? "The guide's dates." : `${Math.abs(late)} week${Math.abs(late) === 1 ? '' : 's'} ${late > 0 ? 'later' : 'earlier'} than the guide. Full cart from ${dayShort(addDays(d, 15 * 7))}.`}</p>
      </div>
    </Overlay>
  )
}

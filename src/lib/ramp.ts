// The production ramp: January 2027 to 150 bags a week, a full cart (Joseph, 7 Dec 2026).
// The plan itself is the ramp-up guide written 7 Dec 2026 ("Production ramp-up plan: January to 150 bags a
// week"). Decided by Joseph 7 Dec 2026: steps of +30 bags, at least 4 knocks a step, 150 from 20 Apr 2027.
// Every date here is counted from the first knock (Practice.rampStart), so moving the start moves the whole
// plan by the same number of weeks, as the guide says to when the steam box is late.
//
// This file holds the plan and the sums that set it beside the farm's own records (knocked blocks, picked
// kilos). Daily's Ramp plan page only lays them out.

import type { Harvest } from './ledger'
import { addDays } from './days'
import type { BlockLot } from './xeno'
import type { PlanLine } from '../data/spawnsources'
import { firstKnockDayOf, liveSchedule, mondayOfDay, type StepDef } from './schedule'

/** The guide's first knock: Tuesday 5 January 2027. */
export const RAMP_START = '2027-01-05'
/** Weeks the guide lays out (week 20 is the fifth 150-bag knock, when picks reach full size). */
export const RAMP_WEEKS = 20

/** Catawba knock-to-first-pick days the guide uses (pink 18, oyster 23, golden 26.5 rounded up). */
export const FIRST_PICK_DAYS = { pink: 18, oyster: 23, golden: 27 } as const

export interface RampStep {
  n: number
  name: string
  bags: number
  /** White oyster, grey oyster, lion's mane, golden, pink. */
  split: [number, number, number, number, number]
  /** Plan weeks (1-based) this step knocks, first and last (last = null: carries on). */
  from: number
  to: number | null
  /** Kilos a week once the step is running, at Catawba yields. */
  harvestKg: number
  /** Kilos sold at the 75% line (t22 "The 25% waste line"). */
  soldKg: number
  /** What the farm keeps from business buyers at ₡13,000/kg, before IVA. */
  salesCrc: number
}

export const RAMP_STEPS: RampStep[] = [
  { n: 1, name: 'Test', bags: 30, split: [6, 6, 12, 3, 3], from: 1, to: 3, harvestKg: 23.6, soldKg: 17.7, salesCrc: 230000 },
  { n: 2, name: 'Double', bags: 60, split: [12, 12, 24, 6, 6], from: 4, to: 7, harvestKg: 47.2, soldKg: 35.4, salesCrc: 461000 },
  { n: 3, name: 'Three-fifths', bags: 90, split: [18, 18, 30, 12, 12], from: 8, to: 11, harvestKg: 70.1, soldKg: 52.6, salesCrc: 684000 },
  { n: 4, name: 'Four-fifths', bags: 120, split: [24, 24, 42, 15, 15], from: 12, to: 15, harvestKg: 93.8, soldKg: 70.3, salesCrc: 914000 },
  { n: 5, name: 'Full cart', bags: 150, split: [30, 30, 54, 18, 18], from: 16, to: null, harvestKg: 117.4, soldKg: 88.0, salesCrc: 1144000 },
]

export const SPLIT_NAMES = ['White oyster', 'Grey oyster', "Lion's mane", 'Golden oyster', 'Pink oyster'] as const

/** The step a plan week (1-based) belongs to. */
/**
 * The ramp as the farm schedule holds it now (Joseph 8 Dec 2026: the steps are changed in the app, Run planner >
 * Schedule). With the guide's steps this is exactly RAMP_STEPS; changed steps get the same columns worked out at
 * the guide's kilos a bag and the 75% line at ₡13,000/kg.
 */
export function rampSteps(defs: StepDef[] = liveSchedule().steps): RampStep[] {
  const out: RampStep[] = []
  let from = 1
  defs.forEach((d, i) => {
    const last = i === defs.length - 1
    const same = RAMP_STEPS[i] && RAMP_STEPS[i].bags === d.bags && RAMP_STEPS[i].split.every((n, k) => n === d.split[k])
    const g = RAMP_STEPS[i]
    const harvestKg = same ? g.harvestKg : Math.round(d.bags * KG_PER_BAG * 10) / 10
    const soldKg = same ? g.soldKg : Math.round(harvestKg * 0.75 * 10) / 10
    out.push({ n: i + 1, name: same ? g.name : last ? 'Full cart' : `Step ${i + 1}`, bags: d.bags, split: [...d.split] as RampStep['split'], from, to: last ? null : from + d.knocks - 1, harvestKg, soldKg, salesCrc: same ? g.salesCrc : Math.round((soldKg * 13000) / 1000) * 1000 })
    from += d.knocks
  })
  return out
}
/** Kilos a bag at Catawba yields, from the guide's full cart (117.4 kg from 150 bags). */
const KG_PER_BAG = 117.4 / 150
/** Weeks the plan table runs: through the last step's knocks. */
export const rampWeekCount = (steps: RampStep[] = rampSteps(), defs: StepDef[] = liveSchedule().steps) => steps[steps.length - 1].from + Math.max(1, defs[defs.length - 1]?.knocks ?? 5) - 1
export const stepOfWeek = (week: number, steps: RampStep[] = rampSteps()): RampStep => steps.find((s) => week >= s.from && (s.to === null || week <= s.to)) ?? steps[0]
const CHECK_IDS = 'ABCDEFGHIJKL'
/** A go/no-go check before every step after the first. */
export const rampChecks = (steps: RampStep[] = rampSteps()): RampCheck[] => steps.slice(1).map((s, i) => ({ id: CHECK_IDS[i], to: s.bags, week: s.from }))
/** What a check needs: the guide's figures, or at a changed step the same rules (75% of its kilos ordered, 3 weeks of places, a week's harvest cold). */
export function checkNeeds(c: RampCheck, steps: RampStep[] = rampSteps()): { ordersKg: number; incPlaces: number; coldKg: number } {
  const g = CHECK_NEEDS[c.id]
  const def = RAMP_CHECKS.find((x) => x.id === c.id)
  if (g && def && def.to === c.to && def.week === c.week) return g
  const st = steps.find((s) => s.from === c.week)
  const kg = st ? st.harvestKg : c.to * KG_PER_BAG
  return { ordersKg: Math.round(kg * 0.75), incPlaces: c.to * 3, coldKg: Math.ceil(kg / 5) * 5 }
}
/** Kilos picked each plan week: the guide's column, or with changed steps the same lag scaled to the bags knocked 3 weeks before. */
function pickedKg(w: number, steps: RampStep[]): number {
  const g = PICKED_KG[w - 1] ?? PICKED_KG[PICKED_KG.length - 1]
  const back = Math.max(1, w - 3)
  const def = stepOfWeek(Math.min(back, RAMP_WEEKS), RAMP_STEPS).bags
  const now = stepOfWeek(back, steps).bags
  return def ? Math.round(g * (now / def) * 10) / 10 : 0
}

/** Spawn for each knock (the guide's week-by-week table). */
const SPAWN: string[] = [
  'FungusLab 10 bags. No grey yet, so all 12 oyster blocks are white.',
  'FungusLab 8 bags and Biosmatter 1 kg grey.',
  'FungusLab 8 bags and Biosmatter 1 kg grey.',
  'FungusLab 16 bags and Biosmatter 2 kg grey.',
  'Bought, except 6 white oyster blocks on your own grain spawn (the test lot).',
  'Same as week 5.',
  'Same as week 5.',
  'Your own spawn for all 18 white oyster blocks if the test lots passed. The rest bought.',
  'Same as week 8.',
  'Same as week 8.',
  'Same as week 8.',
  "Own spawn for white oyster, and lion's mane if it passed. Grey, golden and pink bought.",
  'Same as week 12.',
  'Same as week 12.',
  'Same as week 12.',
  'Same as week 12. All own spawn would need a third grain run a week.',
  'Same as week 16.',
  'Same as week 16.',
  'Same as week 16.',
  'Same as week 16.',
]

/** Kilos picked each plan week from earlier knocks (the guide's last column, Catawba timing and yields). */
const PICKED_KG = [0, 0, 2.0, 21.9, 23.6, 25.6, 45.5, 47.2, 47.2, 51.2, 66.7, 70.1, 70.1, 72.1, 92.0, 93.8, 93.8, 95.7, 115.6, 117.4]

export interface RampCheck {
  /** A, B, C, D in the guide; more letters when more steps are added. */
  id: string
  /** The step it lets you go up to. */
  to: number
  /** First plan week of that step; the check is the Friday before it. */
  week: number
}
export const RAMP_CHECKS: RampCheck[] = [
  { id: 'A', to: 60, week: 4 },
  { id: 'B', to: 90, week: 8 },
  { id: 'C', to: 120, week: 12 },
  { id: 'D', to: 150, week: 16 },
]

/** Each line of a go/no-go check, with what it needs at A, B, C and D. */
export const CHECK_LINES: { line: string; at: [string, string, string, string] }[] = [
  { line: 'Steam log: the coldest core reached 93 °C and held 4 hours on every run; cart pulled hot to cool under the lab HEPA', at: ['All 3 runs', 'Last 4 runs', 'Last 4 runs', 'Last 4 runs, and a 120-bag run finished inside the Monday'] },
  { line: 'Blocks contaminated, per lot (below 5%)', at: ['First two lots: 1 block or fewer each', '4-week total below 5%; first 60-bag lot clean', '4-week total below 5%; first 90-bag lot clean', '4-week total below 5%; first 120-bag lot clean'] },
  { line: 'Grain masters and second-generation spawn (own spawn) below 5%', at: ['First masters clean', 'Own oyster spawn below 5%', "Own lion's mane spawn below 5%", 'Both below 5%'] },
  { line: 'Colonizing on time', at: ['Oysters full in about 2 weeks', 'Same, every species', 'Same', 'Same'] },
  { line: 'Yield per block against Catawba', at: ['No harvest yet', 'First lots at 75% of Catawba or better; if lower, find out why first', 'Same, 4 weeks of picks', 'Same, 8 weeks of picks'] },
  { line: 'Sold at ₡13,000/kg, no dumping', at: ['Samples out; buyers named', '75% or more of picks so far sold', '75% or more sold', '75% or more sold'] },
  { line: "Standing orders and feria for the next step's 75%", at: ['35 kg a week', '53 kg a week', '70 kg a week', '88 kg a week'] },
  { line: 'No buyer above 30%', at: ['-', 'Yes', 'Yes', 'Yes'] },
  { line: 'Empty incubation places (3 weeks of the next step)', at: ['180', '270', '360', '450'] },
  { line: "Fridge, wax boxes and coolers for a week's harvest", at: ['50 kg', '70 kg', '95 kg', '120 kg'] },
  { line: 'Hours per task logged; the week still works for two people', at: ['Yes', 'Yes', 'Yes', 'Yes'] },
  { line: 'Cash: 3 months of running costs in hand', at: ['Yes', 'Yes', 'Yes', 'Yes'] },
]
/** Figures a check needs, for the live readings beside it. */
export const CHECK_NEEDS: Record<string, { ordersKg: number; incPlaces: number; coldKg: number }> = {
  A: { ordersKg: 35, incPlaces: 180, coldKg: 50 },
  B: { ordersKg: 53, incPlaces: 270, coldKg: 70 },
  C: { ordersKg: 70, incPlaces: 360, coldKg: 95 },
  D: { ordersKg: 88, incPlaces: 450, coldKg: 120 },
}

/** Own spawn, one species at a time. `days` counts from the first knock; null = no fixed day. */
export const OWN_SPAWN: { days: number | null; when?: string; what: string }[] = [
  { days: null, when: 'Late December', what: 'Pour agar for blue oyster and lion\'s mane from your Cap n Stem cultures.' },
  { days: 1, what: 'First grain run in the 75X. Inoculate the first oyster master the next day. Count how many bags fit in one load (6 for now).' },
  { days: 16, what: 'That master goes to second-generation spawn bags (about 10 to 12 days to grow through, Avery).' },
  { days: 28, what: 'First own-spawn knock: 6 white oyster blocks beside bought white. Only the spawn changes (Erik: one thing at a time). Repeat the next two weeks.' },
  { days: 45, what: "Check B: if the own-spawn lots are below 5% and grow as fast as bought, own spawn takes all white oyster from the next knock. Start lion's mane masters the same way and test them for 4 weeks." },
  { days: 73, what: "Check C: lion's mane on own spawn from the next knock if it passed." },
  { days: null, when: 'All along', what: 'Grey, golden and pink stay bought until you know what the 75X really holds.' },
]
export const OWN_SPAWN_LIMIT =
  "Two grain runs a week hold about 12 bags. Own spawn for white oyster and lion's mane at 150 bags (84 blocks) needs about 6 spawn bags and 2 masters, which fits. All five lines on own spawn needs about 10 spawn bags and 4 or 5 masters: a third run every week, a bigger sterilizer, or keep buying some lines. Cap n Stem found All Americans don't scale (specialization 0:56:51). A choice for later, not for January."

/** Room, cold store, labour and spawn at the first and last step. */
export const RAMP_LIMITS: { what: string; at30: string; at150: string; note: string }[] = [
  { what: 'Incubation places (3 weeks of knocks)', at30: '90', at150: '450', note: 'Textbook t13. Your real rack count is still open.' },
  { what: 'Fruiting places', at30: 'about 70', at150: 'about 350', note: "A guess: oysters about 2 weeks on the fruiting rack, lion's mane about 3. Count your real places before Check A." },
  { what: 'Wax boxes a week (6 per 150 qt cooler)', at30: 'about 8 to 10', at150: 'about 40 to 45', note: 'Cold transport plan, 7 Dec.' },
  { what: 'Cooler loads a week', at30: '2', at150: '7 to 8', note: 'Spread over the Friday and Saturday sales days.' },
  { what: 'Steam runs', at30: '1 a week', at150: '1 a week', note: 'About 5.7 h to heat 150 bags, then the 4 h hold. Power is about the same with 30 bags, so early bags cost more each.' },
  { what: 'Spawn bought', at30: 'about ₡39,000 a week', at150: 'about ₡192,000 a week', note: 'FungusLab and Biosmatter prices, with IVA, before shipping. Own spawn lowers it.' },
]
export const RAMP_CASH =
  'Nothing is sold until about 23 January and the first full week of sales is mid-February. Electricity alone is about ₡362,000 to ₡422,000 a month. The textbook says keep at least 3 months of running cash and expect no profit early (t22). Cash is lowest around the end of February, before the 90-bag step pays.'
export const RAMP_LABOUR =
  'It is the two of you. Log hours per task from week 1, so each check can see whether the week still fits before adding bags. Each step should add bags, not hours (t03, Scaling up).'

/** Where the pace comes from: every rule is from Joseph's own files. */
export const RAMP_RULES: { rule: string; who: string; where: string; use: string }[] = [
  { rule: "Start small. Cap n Stem's own first stage was about 30 bags of 10 lb a batch.", who: 'Cap n Stem', where: 'Textbook t03 (F01-0136)', use: 'Step 1 is 30 bags' },
  { rule: "Don't assume quality holds when you scale 1x to 5x; beware beginner's luck.", who: 'Podcast growers', where: 'Textbook t22 (F19-0024)', use: '30 to 150 is 5x, so five steps with checks' },
  { rule: "Sell before you scale. 90% of Cap n Stem's consult questions are \"how are you going to sell these?\"", who: 'Cap n Stem', where: 'Textbook t22 (F19-8012)', use: 'Every step needs buyers for its kilos first' },
  { rule: 'Plan on selling 75% of the crop until you have measured your own waste.', who: 'Massachusetts farm', where: 'Textbook t22, the 25% waste line', use: 'Sales use 75%' },
  { rule: 'Grow slowly; one farm overbuilt on purpose so it would not jump from 100 to 600 lb a week overnight.', who: 'Washington grower', where: 'Textbook t22 (F19-8033)', use: 'Steps of 30 bags, no jumps' },
  { rule: 'Catawba grew from about 330 to about 575 blocks a week over one year.', who: 'Catawba records', where: 'Catawba analysis', use: '5x in 15 weeks is already faster; go no faster' },
  { rule: 'Below 5% contamination at every stage; a steady 5% is a whole profit margin.', who: 'Textbook, your farm note', where: 'Textbook t16', use: 'A check at every step' },
  { rule: 'Change one thing at a time and keep records before blaming spawn.', who: 'Erik (Cap n Stem)', where: 'Textbook t16, t24; podcast 28 2:35:45', use: 'Own spawn comes in one species at a time' },
  { rule: 'Learn every step (agar, spawn, steaming blocks) before you scale.', who: 'Textbook', where: 't22 (F19-8023)', use: 'Own spawn starts in week 1 but takes over only after checks' },
  { rule: 'Keep grain sterilizing and substrate steaming on different days.', who: 'Erik', where: 'Consult 0:05:37', use: 'Monday steam, Wednesday grain, at every step' },
  { rule: 'Give incubation 3 weeks of rack places; an empty rack must wait before you add production.', who: 'Textbook', where: 't13 (F11-0014)', use: 'Rack check at every step' },
  { rule: "Ask chefs for standing orders; chefs forgive one missed delivery, not two.", who: 'Podcast growers', where: 'Textbook t22 (F19-8071, F19-8077)', use: 'Checks ask for standing orders, not one-off sales' },
  { rule: "All Americans don't scale.", who: 'Cap n Stem', where: 'Specialization 0:56:51', use: 'The 75X limits own spawn near 130 to 150 bags' },
]

export const RAMP_OPEN = [
  'When will the steam box and boiler be delivered? The plan needs one test run with probes before the first knock.',
  'How many block places do the incubation and fruiting racks really hold?',
  'Can Biosmatter deliver grey for the first knock, or is week 1 all white oyster?',
  'The feria final price, which changes what the feria share earns.',
]

// ---------- dates ----------

/** A saved start that is not a date falls back to the guide's. The plan keeps its weekday (Tuesday). */
export const cleanStart = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : RAMP_START)

/** The knock day of a plan week (1-based). */
export const knockOf = (start: string, week: number) => addDays(start, (week - 1) * 7)
/** A check day: `checkLead` days before its step's first knock (the farm schedule; 4 = the Friday before a Tuesday knock). */
export const checkDay = (start: string, c: RampCheck, lead: number = liveSchedule().checkLead) => addDays(weekKnock(start, c.week), -lead)
/** The plan week's first knock on the schedule's own knock weekday (Tuesday by default). */
export const weekKnock = (start: string, week: number) => firstKnockDayOf(mondayOfDay(knockOf(start, week)), liveSchedule())
/** Whole weeks the start sits after the guide's (negative = earlier). */
export const weeksLate = (start: string) => Math.round((Date.parse(`${start}T12:00:00Z`) - Date.parse(`${RAMP_START}T12:00:00Z`)) / (7 * 86400000))

export interface RampWeek {
  week: number
  knock: string
  /** Monday to Sunday holding the knock. */
  mon: string
  sun: string
  step: RampStep
  bags: number
  spawn: string
  firstPick: { pink: string; oyster: string; golden: string }
  /** Kilos this knock should give, at Catawba yields. */
  kgKnock: number
  /** Kilos the plan expects picked that week from earlier knocks. */
  kgPlanPicked: number
  /** From the records: blocks knocked that week, and kilos picked. Null for a week still to come. */
  knocked: number | null
  picked: number | null
  /** 'done' = the week is over, 'now' = holds today, 'next' = still to come. */
  when: 'done' | 'now' | 'next'
  /** The check that falls in the days before this knock. */
  check: RampCheck | null
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0)
const round1 = (v: number) => Math.round(v * 10) / 10

/** The plan week by week, with what the records say for every week that has started. */
export function rampWeeks(start: string, lots: BlockLot[], harvests: Harvest[], today: string): RampWeek[] {
  const out: RampWeek[] = []
  const steps = rampSteps()
  const checks = rampChecks(steps)
  const n = rampWeekCount(steps)
  for (let w = 1; w <= n; w++) {
    const mon = mondayOfDay(knockOf(start, w))
    const knock = weekKnock(start, w)
    const sun = addDays(mon, 6)
    const step = stepOfWeek(w, steps)
    const when = today > sun ? 'done' : today >= mon ? 'now' : 'next'
    let knocked: number | null = null
    let picked: number | null = null
    if (when !== 'next') {
      knocked = 0
      for (const l of lots) if (!l.parent_lot_id && l.knock_date >= mon && l.knock_date <= sun && l.knock_date <= today) knocked += num(l.bag_count)
      picked = 0
      for (const h of harvests) if (h.harvested_on >= mon && h.harvested_on <= sun && h.harvested_on <= today) picked += num(h.kg)
      picked = round1(picked)
    }
    out.push({
      week: w,
      knock,
      mon,
      sun,
      step,
      bags: step.bags,
      spawn: SPAWN[w - 1] ?? SPAWN[SPAWN.length - 1],
      firstPick: { pink: addDays(knock, FIRST_PICK_DAYS.pink), oyster: addDays(knock, FIRST_PICK_DAYS.oyster), golden: addDays(knock, FIRST_PICK_DAYS.golden) },
      kgKnock: step.harvestKg,
      kgPlanPicked: pickedKg(w, steps),
      knocked,
      picked,
      when,
      check: checks.find((c) => c.week === w) ?? null,
    })
  }
  return out
}

export interface RampNow {
  phase: 'before' | 'running' | 'after'
  /** The plan week holding today (running only). */
  week: RampWeek | null
  /** The step today is in; before the start, the first step. */
  step: RampStep
  /** The next check from today (or today), and days to it. */
  next: { check: RampCheck; day: string; days: number } | null
  /** Days to the first knock (before only). */
  daysToStart: number
  fullCart: string
  /** Blocks the plan knocked so far against what the records show, over the weeks that are over. */
  behind: { weeks: number; plan: number; knocked: number }
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000)

export function rampNow(start: string, weeks: RampWeek[], today: string): RampNow {
  const first = weeks[0]
  const last = weeks[weeks.length - 1]
  const phase = today < first.mon ? 'before' : today > last.sun ? 'after' : 'running'
  const week = weeks.find((w) => w.when === 'now') ?? null
  const steps = rampSteps()
  const step = phase === 'after' ? steps[steps.length - 1] : week ? week.step : steps[0]
  let next: RampNow['next'] = null
  for (const c of rampChecks(steps)) {
    const day = checkDay(start, c)
    if (day >= today) {
      next = { check: c, day, days: dayDiff(today, day) }
      break
    }
  }
  const done = weeks.filter((w) => w.when === 'done')
  const behind = { weeks: done.length, plan: done.reduce((t, w) => t + w.bags, 0), knocked: done.reduce((t, w) => t + (w.knocked ?? 0), 0) }
  return { phase, week, step, next, daysToStart: Math.max(0, dayDiff(today, first.knock)), fullCart: weekKnock(start, steps[steps.length - 1].from), behind }
}

// ---------- run planner ----------

const LINE = (id: string, source: string, blocks: number): PlanLine => ({ id, source, blocks, weight: blocks })

/**
 * The spawn lines for one plan week, as the run planner keeps them. Week 1 has no grey (all oyster white);
 * weeks 5 to 7 put 6 white oyster blocks on own spawn, the test lot. Later own-spawn takeovers wait for their
 * check, so they stay bought here; change the line in the run planner once a check passes.
 */
export function rampLines(week: number): PlanLine[] {
  const s = stepOfWeek(week)
  let [white, grey] = s.split
  const [, , lm, golden, pink] = s.split
  if (week === 1) {
    white += grey
    grey = 0
  }
  const own = week >= 5 && week <= 7 ? 6 : 0
  const out = [LINE('white', 'fl-white', white - own)]
  if (own) out.push(LINE('own-white', 'own-blue-oyster', own))
  if (grey) out.push(LINE('grey', 'bm-grey', grey))
  out.push(LINE('lm', 'fl-lm', lm), LINE('golden', 'fl-golden', golden), LINE('pink', 'fl-pink', pink))
  return out
}

/** The usual split once the ramp is done: the full cart. */
export const fullCartLines = (): PlanLine[] => rampLines(rampSteps().slice(-1)[0].from + 1)

// ---------- own spawn, as the guide phases it in ----------

export interface RampLine {
  species: string
  blocks: number
  own: boolean
  /** The check that has to pass before this own-spawn line is used (null = part of the plan as it stands). */
  ifCheck: 'B' | 'C' | null
  /** Grey oyster is its own line (Biosmatter), always bought. */
  grey?: true
}

/** Blocks in the white oyster test lot, weeks 5 to 7 (guide). */
export const WHITE_TEST_BLOCKS = 6

/**
 * The plan for one ramp week with own spawn phased in as the guide sets it out (assuming each check passes):
 * weeks 5-7 a 6-block white oyster test lot on own spawn; from week 8 (check B) all white oyster on own spawn;
 * lion's mane masters start after check B and are tested as spawn for 4 weeks, so from week 12 (check C) all
 * lion's mane is on own spawn. Grey, golden and pink stay bought. Weeks past the ramp run as the full cart.
 */
export function rampPlan(week: number): RampLine[] {
  const w = Math.max(1, Math.round(week))
  const s = stepOfWeek(w)
  let [white, grey] = s.split
  const [, , lm, golden, pink] = s.split
  if (w === 1) {
    white += grey
    grey = 0
  }
  const out: RampLine[] = []
  const BO = 'blue-oyster'
  const LM = 'lions-mane'
  if (w >= 8) out.push({ species: BO, blocks: white, own: true, ifCheck: 'B' })
  else if (w >= 5) out.push({ species: BO, blocks: white - WHITE_TEST_BLOCKS, own: false, ifCheck: null }, { species: BO, blocks: WHITE_TEST_BLOCKS, own: true, ifCheck: null })
  else out.push({ species: BO, blocks: white, own: false, ifCheck: null })
  if (grey) out.push({ species: BO, blocks: grey, own: false, ifCheck: null, grey: true })
  if (w >= 12) out.push({ species: LM, blocks: lm, own: true, ifCheck: 'C' })
  else out.push({ species: LM, blocks: lm, own: false, ifCheck: null })
  out.push({ species: 'golden-oyster', blocks: golden, own: false, ifCheck: null }, { species: 'pink-oyster', blocks: pink, own: false, ifCheck: null })
  return out.filter((l) => l.blocks > 0)
}

/** The ramp week (1-based) a knock day falls in, counted from the first knock; 0 = before the ramp. */
export const rampWeekOf = (start: string, knock: string): number => {
  const d = Math.round((Date.parse(`${knock}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86400000)
  return d < 0 ? 0 : Math.floor(d / 7) + 1
}

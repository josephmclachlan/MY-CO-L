// The farm calendar (Daily > Plan > Calendar, Joseph 8 Dec 2026): every dated job on one timeline.
// Done jobs come from the records (cultures, grain runs, cooks, lots, picks, cleaning, upkeep, water, sales).
// Planned jobs come from the plans and rules the other pages already use: the run planner's weeks (Monday steam
// and cooling, Tuesday knock), the spawn chain worked back from each knock on own spawn (planChain), the lots'
// expected move and first-pick days (board), the culture bank's due days (bankAge), the cleaning, upkeep and
// water schedules, the tax calendar, the ramp checks and improvement check days.
// Nothing here makes up a date of its own: each comes from the function named beside it.

import { ROOM_LABEL, WATER_LABEL, type CleanDue, type CleanEntry, type MaintLog, type MaintStatus, type WaterDue, type WaterTest } from './facility'
import { dayOf, type Harvest } from './ledger'
import { addDays, daysBetween, planChain, type BlockLot, type Culture, type GrainRun, type Strain } from './xeno'
import type { BoardRow } from './mission'
import type { CookRun } from './cook'
import type { Sale } from './trade'
import { checkDay, weekKnock, rampChecks, rampSteps } from './ramp'

export type CalTopic = 'lab' | 'grow' | 'farm' | 'sell' | 'money' | 'plan'
export type CalState = 'done' | 'planned' | 'late'

export interface CalKindDef {
  id: string
  topic: CalTopic
  /** Short name for the filter chips. */
  label: string
}

/** Every kind of job, in the order the chips show them. */
export const CAL_KINDS = [
  { id: 'bank', topic: 'lab', label: 'Storage slants and tubes' },
  { id: 'plate', topic: 'lab', label: 'Slant to plate, plate to plate' },
  { id: 'g1', topic: 'lab', label: 'Plate to master (G1)' },
  { id: 'g2', topic: 'lab', label: 'Master to G2' },
  { id: 'labcook', topic: 'lab', label: 'Grain and agar cooks' },
  { id: 'steam', topic: 'grow', label: 'Steam cooks' },
  { id: 'cool', topic: 'grow', label: 'Cooling' },
  { id: 'knock', topic: 'grow', label: 'Knocks (G2 to substrate)' },
  { id: 'move', topic: 'grow', label: 'Moves to fruiting' },
  { id: 'pick', topic: 'grow', label: 'Picks' },
  { id: 'clean', topic: 'farm', label: 'Cleaning' },
  { id: 'upkeep', topic: 'farm', label: 'Upkeep' },
  { id: 'water', topic: 'farm', label: 'Water tests' },
  { id: 'deliver', topic: 'sell', label: 'Deliveries (weekly orders)' },
  { id: 'sale', topic: 'sell', label: 'Sales' },
  { id: 'tax', topic: 'money', label: 'Tax and permits' },
  { id: 'ramp', topic: 'plan', label: 'Ramp checks and steps' },
  { id: 'improve', topic: 'plan', label: 'Improvement checks' },
] as const satisfies readonly CalKindDef[]
export type CalKind = (typeof CAL_KINDS)[number]['id']
export const kindDef = (k: CalKind): CalKindDef => CAL_KINDS.find((x) => x.id === k)!
export const CAL_TOPICS: { id: CalTopic; label: string }[] = [
  { id: 'lab', label: 'Lab' },
  { id: 'grow', label: 'Grow' },
  { id: 'farm', label: 'Farm' },
  { id: 'sell', label: 'Sell' },
  { id: 'money', label: 'Money' },
  { id: 'plan', label: 'Plan' },
]

export interface KnockLine {
  species: string
  blocks: number
  own: boolean
  /** The ramp check an own-spawn line waits on. */
  ifCheck?: string | null
  grey?: boolean
}
export interface CalKnock {
  id: string
  day: string
  /** The steam cook for these blocks (null = cooked with another run). */
  steam: string | null
  lines: KnockLine[]
  /** A one-off run added in the run planner. */
  extra: boolean
  note?: string
}

export interface CalEvent {
  id: string
  day: string
  kind: CalKind
  topic: CalTopic
  state: CalState
  title: string
  /** A shorter title for the narrow ribbon and month cells (the full title shows on tap). */
  short?: string
  detail?: string
  /** The Daily page that does or records this job, and what to open there. */
  go: { page: string; intent?: string }
}

/** A lot on the racks, for the ribbon: incubation from knock to move, then fruiting to its last pick. */
export interface CalSpan {
  id: string
  code: string
  species: string
  blocks: number
  stage: 'incubation' | 'fruiting'
  from: string
  to: string
  /** The end is a guess (the expected move or pick day), not a record. */
  expected: boolean
}

export interface CalInput {
  today: string
  from: string
  to: string
  speciesName: (key: string) => string
  strains: Strain[]
  cultures: Culture[]
  grain: GrainRun[]
  cooks: CookRun[]
  lots: BlockLot[]
  rows: BoardRow[]
  harvests: Harvest[]
  sales: Sale[]
  cleanLog: CleanEntry[]
  cleanDue: CleanDue[]
  maintLog: MaintLog[]
  maintNames: Map<string, string>
  maintDue: MaintStatus[]
  water: WaterTest[]
  waterDue: WaterDue[]
  waterEvery: Record<string, number>
  /** Tax calendar rows still to file (compliance.calendar), and their due day. */
  tax: { key: string; day: string; text: string }[]
  /** Bank tubes and their due day (bank.bankAge). */
  bank: { culture: Culture; due: string | null }[]
  /** The spawn lines for a week's knock: species, blocks, own spawn or bought, and the ramp check an own line waits on. */
  weekPlan: (knockDay: string) => KnockLine[]
  /**
   * Every planned knock, from the farm schedule (src/lib/schedule.ts knocksBetween): any weekday, more than one a
   * week, one-off runs, each with its own steam day. When absent the calendar plans one Tuesday knock a week with
   * a Monday steam cook from weekPlan (the old rule, kept for tests).
   */
  knocks?: CalKnock[]
  /** No knock is planned before this day (the ramp's first knock). */
  firstKnock: string
  /** The spawn route for small lines (practice.smallLineRoute). */
  route: 'weekly' | 'fortnight' | 'direct'
  rampStart: string
  improve: { id: string; day: string; title: string }[]
  /** Standing-order deliveries in the range (orders.orderLines per week); skipped weeks are left out by the caller or carry kg 0. */
  deliveries?: { id: string; day: string; buyer: string; kg: number; species: string }[]
}

const inRange = (day: string, i: Pick<CalInput, 'from' | 'to'>) => day >= i.from && day <= i.to
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0)
const plural = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`
const kg1 = (v: number) => `${(Math.round(v * 10) / 10).toFixed(1)} kg`
/** The Monday of the week holding a day. */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`)
  return addDays(day, -((d.getUTCDay() + 6) % 7))
}

function ev(e: Omit<CalEvent, 'topic'>): CalEvent {
  return { ...e, topic: kindDef(e.kind).topic }
}

/** Jobs already done, from the records. */
export function doneEvents(i: CalInput): CalEvent[] {
  const out: CalEvent[] = []
  const code = new Map(i.strains.map((s) => [s.id, s.code]))
  const byId = new Map(i.cultures.map((c) => [c.id, c]))
  // Cultures made, grouped by day, job and strain.
  const groups = new Map<string, { day: string; kind: CalKind; title: string; n: number; strain: string }>()
  for (const c of i.cultures) {
    if (!inRange(c.made_on, i) || c.made_on > i.today) continue
    const strain = code.get(c.strain_id) ?? '?'
    let kind: CalKind
    let title: string
    if (c.kind === 'slant' || c.kind === 'water') {
      kind = 'bank'
      title = c.kind === 'slant' ? (c.bank_batch ? 'New storage slants' : 'New slants') : 'New water tubes'
    } else if (c.kind === 'plate') {
      kind = 'plate'
      const parent = c.parent_culture_id ? byId.get(c.parent_culture_id) : null
      const p = c.p_level ?? null
      title = parent?.kind === 'plate' ? `Plate to plate${p !== null ? ` (P${p})` : ''}` : parent ? `${parent.kind === 'water' ? 'Water tube' : 'Slant'} to plate${p !== null ? ` (P${p})` : ''}` : `New plate${p !== null ? ` (P${p})` : ''}`
    } else continue
    const k = `${c.made_on}|${title}|${strain}`
    const g = groups.get(k) ?? { day: c.made_on, kind, title, n: 0, strain }
    g.n++
    groups.set(k, g)
  }
  for (const [k, g] of groups) out.push(ev({ id: `c:${k}`, day: g.day, kind: g.kind, state: 'done', title: `${g.title}: ${g.strain} × ${g.n}`, go: { page: g.kind === 'bank' ? 'bank' : 'stock' } }))
  for (const r of i.grain) {
    if (!inRange(r.inoculated_on, i) || r.inoculated_on > i.today) continue
    const strain = code.get(r.strain_id) ?? '?'
    const g1 = r.generation === 'G1'
    out.push(ev({ id: `g:${r.id}`, day: r.inoculated_on, kind: g1 ? 'g1' : 'g2', state: 'done', title: `${g1 ? 'Plate to master (G1)' : 'Master to G2'}: ${strain}, ${plural(n(r.bag_count), 'bag')}`, go: { page: 'stock' } }))
  }
  for (const c of i.cooks) {
    const day = c.started_at ? dayOf(c.started_at) : null
    if (!day || !inRange(day, i) || day > i.today) continue
    const bags = c.bag_count ? `, ${plural(n(c.bag_count), 'bag')}` : ''
    if (c.purpose === 'substrate' || (c.purpose === null && c.kind === 'steam_box')) {
      out.push(ev({ id: `k:${c.id}`, day, kind: 'steam', state: 'done', title: `Steam cook${bags}`, short: `Steam${c.bag_count ? ` · ${n(c.bag_count)}` : ''}`, go: { page: 'cooks' } }))
      const end = c.ended_at ? dayOf(c.ended_at) : day
      if (inRange(end, i)) out.push(ev({ id: `kc:${c.id}`, day: end, kind: 'cool', state: 'done', title: 'Cooling under the lab HEPA', short: 'Cooling', go: { page: 'cooks' } }))
    } else {
      out.push(ev({ id: `k:${c.id}`, day, kind: 'labcook', state: 'done', title: `${c.purpose === 'agar' ? 'Agar cook' : c.purpose === 'grain' ? 'Grain cook' : 'Cook'}${bags}`, go: { page: 'cooks' } }))
    }
  }
  for (const l of i.lots) {
    if (l.parent_lot_id) continue
    if (inRange(l.knock_date, i) && l.knock_date <= i.today)
      out.push(ev({ id: `l:${l.id}`, day: l.knock_date, kind: 'knock', state: 'done', title: `Knock: ${l.lot_code}, ${plural(n(l.bag_count), 'block')}`, short: `Knock ${l.lot_code} · ${n(l.bag_count)}`, detail: i.speciesName(l.species_key), go: { page: 'lots' } }))
    if (l.to_fruiting_on && inRange(l.to_fruiting_on, i) && l.to_fruiting_on <= i.today)
      out.push(ev({ id: `m:${l.id}`, day: l.to_fruiting_on, kind: 'move', state: 'done', title: `Moved to fruiting: ${l.lot_code}`, short: `Moved ${l.lot_code}`, go: { page: 'lots' } }))
  }
  const picks = new Map<string, { kg: number; n: number }>()
  for (const h of i.harvests) {
    if (!inRange(h.harvested_on, i) || h.harvested_on > i.today) continue
    const p = picks.get(h.harvested_on) ?? { kg: 0, n: 0 }
    p.kg += n(h.kg)
    p.n++
    picks.set(h.harvested_on, p)
  }
  for (const [day, p] of picks) out.push(ev({ id: `h:${day}`, day, kind: 'pick', state: 'done', title: `Picked ${kg1(p.kg)}`, short: `Picked ${kg1(p.kg)}`, detail: plural(p.n, 'pick'), go: { page: 'harvest' } }))
  const sold = new Map<string, { kg: number; n: number }>()
  for (const s of i.sales) {
    if (!inRange(s.sold_on, i) || s.sold_on > i.today) continue
    const p = sold.get(s.sold_on) ?? { kg: 0, n: 0 }
    p.kg += n(s.kg)
    p.n++
    sold.set(s.sold_on, p)
  }
  for (const [day, p] of sold) out.push(ev({ id: `s:${day}`, day, kind: 'sale', state: 'done', title: `${plural(p.n, 'sale')}, ${kg1(p.kg)}`, short: `${plural(p.n, 'sale')} · ${kg1(p.kg)}`, go: { page: 'saleslog' } }))
  for (const c of i.cleanLog)
    if (inRange(c.cleaned_on, i) && c.cleaned_on <= i.today)
      out.push(ev({ id: `cl:${c.id}`, day: c.cleaned_on, kind: 'clean', state: 'done', title: `Cleaned: ${roomName(c.room_id)}`, short: `Cleaned ${roomName(c.room_id)}`, go: { page: 'upkeep', intent: 'tab:cleaning' } }))
  for (const m of i.maintLog)
    if (inRange(m.done_on, i) && m.done_on <= i.today)
      out.push(ev({ id: `ml:${m.id}`, day: m.done_on, kind: 'upkeep', state: 'done', title: `Upkeep: ${i.maintNames.get(m.item_id) ?? 'machine'}`, go: { page: 'upkeep', intent: `open:${m.item_id}` } }))
  for (const w of i.water)
    if (inRange(w.tested_on, i) && w.tested_on <= i.today)
      out.push(ev({ id: `w:${w.id}`, day: w.tested_on, kind: 'water', state: 'done', title: `Water test: ${waterName(w.point)}`, go: { page: 'water' } }))
  return out
}

const roomName = (id: string) => {
  const s = ROOM_LABEL[id] ?? id
  return s.charAt(0) + s.slice(1).toLowerCase()
}
const waterName = (id: string) => {
  const s = (WATER_LABEL as Record<string, string>)[id] ?? id
  return s.charAt(0) + s.slice(1).toLowerCase()
}

/** A schedule that repeats every `every` days from `due`, inside the range (a late one shows on today). */
function repeats(due: string | null, every: number, i: CalInput, make: (day: string, late: boolean, k: number) => CalEvent | null, out: CalEvent[]) {
  if (!due || every <= 0) return
  let day = due
  let late = false
  if (day < i.today) {
    late = true
    day = i.today
  }
  let k = 0
  while (day <= i.to && k < 400) {
    if (day >= i.from) {
      const e = make(day, late && k === 0, k)
      if (e) out.push(e)
    }
    // The next one counts from the day this one is done; a late one is done today at the earliest.
    day = addDays(day, every)
    k++
  }
}

/** Jobs still to do, from the plans and rules. Days before today only show what is late (on today). */
/**
 * The grain run for a transfer: the last Wednesday before it. Grain sterilizing and substrate steaming stay on
 * different days (Erik, consult 0:05:37), so the ramp guide keeps Monday for steam and Wednesday for grain.
 */
export function grainDay(transfer: string): string {
  let d = addDays(transfer, -1)
  while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 3) d = addDays(d, -1)
  return d
}

export function plannedEvents(i: CalInput): CalEvent[] {
  const out: CalEvent[] = []
  const start = i.today > i.from ? i.today : i.from
  // --- Steam, cooling and knock for every planned knock (the farm schedule), from the first knock.
  const knockedDays = new Set(i.lots.filter((l) => !l.parent_lot_id).map((l) => l.knock_date))
  const knockedWeeks = new Set([...knockedDays].map(mondayOf))
  const steamDays = new Set(i.cooks.filter((c) => c.started_at && (c.purpose === 'substrate' || c.kind === 'steam_box')).map((c) => dayOf(c.started_at!)))
  const steamWeeks = new Set([...steamDays].map(mondayOf))
  // Knocks up to 10 weeks past the range still pull lab jobs into it (plates come weeks before the knock).
  const lastKnock = addDays(i.to, 70)
  const knocks: CalKnock[] = i.knocks
    ? i.knocks.filter((k) => k.day >= i.firstKnock || k.extra)
    : (() => {
        const list: CalKnock[] = []
        let mon = mondayOf(i.firstKnock > start ? i.firstKnock : start)
        for (let w = 0; w < 80 && mon <= lastKnock; w++, mon = addDays(mon, 7)) {
          const knock = addDays(mon, 1)
          if (knock < i.firstKnock) continue
          list.push({ id: `k:${knock}`, day: knock, steam: mon, lines: i.weekPlan(knock), extra: false })
        }
        return list
      })()
  // One planned knock in a week: any knock logged that week counts for it (a Wednesday knock replaces Tuesday's).
  const perWeek = new Map<string, number>()
  for (const k of knocks) perWeek.set(mondayOf(k.day), (perWeek.get(mondayOf(k.day)) ?? 0) + 1)
  const chain = new Map<string, { day: string; kind: CalKind; title: string; detail: string; n: number; unit: string }>()
  const steamByDay = new Map<string, number>()
  for (const kn of knocks) {
    const knock = kn.day
    if (knock > lastKnock) continue
    const lines = kn.lines.filter((l) => l.blocks > 0)
    const blocks = lines.reduce((t, l) => t + l.blocks, 0)
    if (!blocks) continue
    const split = lines.map((l) => `${l.grey ? 'Grey oyster' : i.speciesName(l.species)} ${l.blocks}${l.own ? (l.ifCheck ? ` (own spawn if check ${l.ifCheck} passes)` : ' (own spawn)') : ''}`).join(', ')
    const single = (perWeek.get(mondayOf(knock)) ?? 0) === 1 && !kn.extra
    if (kn.steam && kn.steam >= start && kn.steam <= i.to && !steamDays.has(kn.steam) && !(single && steamWeeks.has(mondayOf(kn.steam)))) steamByDay.set(kn.steam, (steamByDay.get(kn.steam) ?? 0) + blocks)
    if (knock >= start && knock <= i.to && !knockedDays.has(knock) && !(single && knockedWeeks.has(mondayOf(knock))))
      out.push(ev({ id: `pk:${kn.id}`, day: knock, kind: 'knock', state: 'planned', title: `${kn.extra ? 'Extra knock' : 'Knock'} ${plural(blocks, 'block')}`, short: `Knock · ${blocks}`, detail: `${split}${kn.note ? `. ${kn.note}` : ''}`, go: { page: 'runplan', intent: `week:${mondayOf(knock)}` } }))
    // The spawn chain for every line on own spawn, worked back from this knock (xeno.planChain: G2 12 days for
    // oysters, 14 for lion's mane, F05-0156/0159; a master 14 days, F05-0143; plates 8 or 15 days ahead).
    const own = new Map<string, { blocks: number; ifCheck: string | null }>()
    for (const l of lines) {
      if (!l.own) continue
      const was = own.get(l.species)
      own.set(l.species, { blocks: (was?.blocks ?? 0) + l.blocks, ifCheck: was?.ifCheck ?? l.ifCheck ?? null })
    }
    for (const [sp, o] of own) {
      const p = planChain(sp, o.blocks, knock, i.route)
      if (p.route === 'none') continue
      const name = i.speciesName(sp)
      const cond = o.ifCheck ? ` The knock uses it only if ramp check ${o.ifCheck} passes.` : ''
      const forKnock = `for the ${dayShortIso(knock)} knock (${plural(o.blocks, 'block')} on own spawn)`
      const add = (day: string | null, kind: CalKind, title: string, detail: string, extra = 0, unit = 'bag') => {
        if (!day || day < start || day > i.to) return
        // Grain cooks are shared: one 75X run per day and purpose, whatever the species.
        const k = kind === 'labcook' ? `${day}|${kind}|${title}` : `${day}|${kind}|${sp}`
        const was = chain.get(k)
        chain.set(k, was ? { ...was, detail: `${was.detail}; ${detail}`, n: was.n + extra } : { day, kind, title, detail, n: extra, unit })
      }
      add(addDays(p.plateBy, -1), 'labcook', 'Agar cook for plates', `${name}: ${plural(p.plates, 'plate')} ${forKnock}.${cond}`, p.plates, 'plate')
      add(p.plateBy, 'plate', `Plates for ${name}: ${plural(p.plates, 'plate')}`, `Slant to plate, then plate to plate, ${forKnock}.${cond}`)
      if (p.g1By) {
        add(grainDay(p.g1By), 'labcook', 'Grain cook (75X) for masters', `${name}: ${plural(p.g1, 'master bag')} ${forKnock}.${cond}`, p.g1)
        add(p.g1By, 'g1', `Plate to master (G1): ${name}, ${plural(p.g1, 'bag')}`, `${forKnock[0].toUpperCase()}${forKnock.slice(1)}.${cond}`)
      }
      add(grainDay(p.g2By), 'labcook', 'Grain cook (75X) for G2', `${name}: ${plural(p.g2Made, 'G2 bag')} ${forKnock}.${cond}`, p.g2Made)
      add(p.g2By, 'g2', `Master to G2: ${name}, ${plural(p.g2Made, 'bag')}`, `${forKnock[0].toUpperCase()}${forKnock.slice(1)}, ${p.g2Days} days to grow through.${cond}`)
    }
  }
  // One steam cook a day, however many knocks it feeds.
  for (const [day, bags] of steamByDay) {
    out.push(ev({ id: `ps:${day}`, day, kind: 'steam', state: 'planned', title: `Steam cook, ${plural(bags, 'bag')}`, short: `Steam · ${bags}`, detail: 'Coldest core 93 °C, held 4 hours.', go: { page: 'cooks' } }))
    out.push(ev({ id: `pc:${day}`, day, kind: 'cool', state: 'planned', title: 'Cooling overnight under the lab HEPA', short: 'Cooling', go: { page: 'cooks' } }))
  }
  for (const [k, c] of chain) {
    const title = c.kind === 'labcook' && c.n ? `${c.title}, ${plural(c.n, c.unit)}` : c.title
    out.push(ev({ id: `pl:${k}`, day: c.day, kind: c.kind, state: 'planned', title, detail: c.detail, go: { page: 'spawnplan' } }))
  }
  // --- Live lots: the expected move and first pick (Catawba days, mission.board).
  for (const r of i.rows) {
    const l = r.lot
    if (l.status === 'incubating') {
      const late = r.move === 'LATE'
      const day = late ? i.today : r.moveOn < i.today ? i.today : r.moveOn
      if (inRange(day, i)) out.push(ev({ id: `pm:${l.id}`, day, kind: 'move', state: late ? 'late' : 'planned', title: `Move to fruiting: ${l.lot_code}`, short: `Move ${l.lot_code}`, detail: `${plural(r.blocks, 'block')}, knocked ${dayShortIso(l.knock_date)}.`, go: { page: 'lots' } }))
    }
    if ((l.status === 'incubating' || l.status === 'fruiting') && r.harvestOn && r.flushesDone === 0) {
      const late = r.harvestFlag === 'LATE'
      const day = r.harvestOn < i.today ? i.today : r.harvestOn
      if (inRange(day, i)) out.push(ev({ id: `pp:${l.id}`, day, kind: 'pick', state: late ? 'late' : 'planned', title: `First pick: ${l.lot_code}`, short: `Pick ${l.lot_code}`, detail: r.expKg ? `About ${kg1(r.expKg)} expected.` : undefined, go: { page: 'lots' } }))
    }
  }
  // --- Culture bank: slants to replace and water tubes to check (bank.bankAge).
  const code = new Map(i.strains.map((s) => [s.id, s.code]))
  const bankDue = new Map<string, { day: string; late: boolean; slant: boolean; strain: string; n: number }>()
  for (const b of i.bank) {
    if (!b.due) continue
    const late = b.due < i.today
    const day = late ? i.today : b.due
    if (!inRange(day, i)) continue
    const slant = b.culture.kind === 'slant'
    const strain = code.get(b.culture.strain_id) ?? '?'
    const k = `${day}|${slant}|${strain}`
    const g = bankDue.get(k) ?? { day, late, slant, strain, n: 0 }
    g.n++
    bankDue.set(k, g)
  }
  for (const [k, g] of bankDue)
    out.push(ev({ id: `pb:${k}`, day: g.day, kind: 'bank', state: g.late ? 'late' : 'planned', title: `${g.slant ? 'Replace storage slants' : 'Check water tubes'}: ${g.strain} × ${g.n}`, go: { page: 'bank' } }))
  // --- Cleaning, upkeep and water, repeating on their own schedules (facility.cleanDue, maintBoard, waterDue).
  // Cleaning is one line a day, naming every room due that day (fruiting is daily, so a line per room would bury the rest).
  const cleans: CalEvent[] = []
  for (const c of i.cleanDue) {
    if (c.state === 'off') continue
    const first = c.dueOn ?? i.today
    repeats(first, c.every, i, (day, late) => ev({ id: `pcl:${c.room}:${day}`, day, kind: 'clean', state: late || (c.state === 'never' && day === i.today) ? 'late' : 'planned', title: roomName(c.room), go: { page: 'upkeep', intent: 'tab:cleaning' } }), cleans)
  }
  const cleanDays = new Map<string, CalEvent[]>()
  for (const c of cleans) cleanDays.set(`${c.day}|${c.state}`, [...(cleanDays.get(`${c.day}|${c.state}`) ?? []), c])
  for (const [k, list] of cleanDays) {
    const rooms = list.map((c) => c.title).sort()
    out.push({ ...list[0], id: `pcl:${k}`, title: `Clean: ${rooms.join(', ')}`, short: `Clean ${rooms.join(', ')}`, go: rooms.length === 1 ? { page: 'upkeep', intent: `clean:${i.cleanDue.find((c) => roomName(c.room) === rooms[0])?.room}` } : list[0].go })
  }
  for (const m of i.maintDue) {
    if (!m.dueOn) continue
    const every = n(m.item.every_days)
    const one = (day: string, late: boolean, k: number) => ev({ id: `pmt:${m.item.id}:${k}`, day, kind: 'upkeep', state: late ? 'late' : 'planned', title: `Upkeep: ${m.item.name}`, go: { page: 'upkeep', intent: `open:${m.item.id}` } })
    if (every > 0) repeats(m.dueOn, every, i, one, out)
    else {
      const late = m.dueOn < i.today
      const day = late ? i.today : m.dueOn
      if (inRange(day, i)) out.push(one(day, late, 0))
    }
  }
  for (const w of i.waterDue) {
    const every = n(i.waterEvery[w.point])
    repeats(w.dueOn ?? i.today, every, i, (day, late, k) => ev({ id: `pw:${w.point}:${k}`, day, kind: 'water', state: late || (!w.dueOn && k === 0) ? 'late' : 'planned', title: `Water test: ${waterName(w.point)}`, go: { page: 'water' } }), out)
  }
  // --- Tax and permits (compliance.calendar), ramp checks and steps, improvement check days.
  for (const t of i.tax) {
    const late = t.day < i.today
    const day = late ? i.today : t.day
    if (inRange(day, i)) out.push(ev({ id: `pt:${t.key}`, day, kind: 'tax', state: late ? 'late' : 'planned', title: t.text, go: { page: 'tax' } }))
  }
  for (const c of rampChecks()) {
    const day = checkDay(i.rampStart, c)
    if (inRange(day, i) && day >= i.today) out.push(ev({ id: `pr:${c.id}`, day, kind: 'ramp', state: 'planned', title: `Ramp check ${c.id}: go up to ${c.to} bags?`, short: `Ramp check ${c.id}`, go: { page: 'ramp', intent: `check:${c.id}` } }))
  }
  for (const s of rampSteps()) {
    const day = weekKnock(i.rampStart, s.from)
    if (inRange(day, i) && day >= i.today) out.push(ev({ id: `prs:${s.n}`, day, kind: 'ramp', state: 'planned', title: `Ramp step ${s.n}: ${s.bags} bags a week`, short: `Step up to ${s.bags}`, go: { page: 'ramp' } }))
  }
  // --- Standing-order deliveries (orders.orderLines): one line a day, naming each buyer and kilos.
  const del = new Map<string, { buyer: string; kg: number; species: string[] }[]>()
  for (const d of i.deliveries ?? []) {
    if (d.kg <= 0 || d.day < i.today || !inRange(d.day, i)) continue
    const list = del.get(d.day) ?? []
    const b = list.find((x) => x.buyer === d.buyer)
    if (b) {
      b.kg += d.kg
      if (!b.species.includes(d.species)) b.species.push(d.species)
    } else list.push({ buyer: d.buyer, kg: d.kg, species: [d.species] })
    del.set(d.day, list)
  }
  for (const [day, list] of del) {
    const kg = list.reduce((t, b) => t + b.kg, 0)
    const who = list.map((b) => b.buyer).sort()
    out.push(ev({ id: `pd:${day}`, day, kind: 'deliver', state: 'planned', title: `Deliver ${kg1(kg)}: ${who.join(', ')}`, short: `Deliver ${kg1(kg)}`, detail: list.map((b) => `${b.buyer} ${kg1(b.kg)} (${b.species.map(i.speciesName).join(', ')})`).join('; '), go: { page: 'orders', intent: `week:${mondayOf(day)}` } }))
  }
  for (const m of i.improve) {
    const late = m.day < i.today
    const day = late ? i.today : m.day
    if (inRange(day, i)) out.push(ev({ id: `pi:${m.id}`, day, kind: 'improve', state: late ? 'late' : 'planned', title: `Check: ${m.title}`, go: { page: 'improve', intent: `open:${m.id}` } }))
  }
  return out
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "2 Feb" (the calendar's own plain date, so the lib needs nothing from the UI). */
export const dayShortIso = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`

const STATE_ORDER: Record<CalState, number> = { late: 0, planned: 1, done: 2 }
const KIND_ORDER = new Map<string, number>(CAL_KINDS.map((k, idx) => [k.id, idx]))

/** Everything in the range, done and planned, sorted by day, then late first, then by kind. */
export function calendarEvents(i: CalInput): CalEvent[] {
  return [...doneEvents(i), ...plannedEvents(i)].sort(
    (a, b) => a.day.localeCompare(b.day) || STATE_ORDER[a.state] - STATE_ORDER[b.state] || (KIND_ORDER.get(a.kind) ?? 0) - (KIND_ORDER.get(b.kind) ?? 0) || a.title.localeCompare(b.title),
  )
}

/** Lots on the racks in the range: incubation, then fruiting. Ends that have not happened are the expected days. */
export function lotSpans(i: Pick<CalInput, 'from' | 'to' | 'today' | 'lots' | 'harvests' | 'rows'>): CalSpan[] {
  const out: CalSpan[] = []
  const lastPick = new Map<string, string>()
  for (const h of i.harvests) if (!lastPick.has(h.block_lot_id) || h.harvested_on > lastPick.get(h.block_lot_id)!) lastPick.set(h.block_lot_id, h.harvested_on)
  const row = new Map(i.rows.map((r) => [r.lot.id, r]))
  for (const l of i.lots) {
    if (l.parent_lot_id) continue
    if (l.knock_date > i.to) continue
    const r = row.get(l.id)
    const blocks = r ? r.blocks : n(l.bag_count)
    const moved = l.to_fruiting_on ?? null
    const ended = l.status !== 'incubating' && l.status !== 'fruiting'
    // Incubation.
    const incEnd = moved ?? (l.status === 'incubating' ? (r && r.moveOn > i.today ? r.moveOn : i.today) : lastPick.get(l.id) ?? l.knock_date)
    const incExpected = !moved && l.status === 'incubating' && incEnd > i.today
    if (incEnd >= i.from) out.push({ id: `${l.id}:inc`, code: l.lot_code, species: l.species_key, blocks, stage: 'incubation', from: l.knock_date, to: incEnd, expected: incExpected })
    // Fruiting.
    if (moved && moved <= i.to) {
      const last = lastPick.get(l.id) ?? null
      const end = ended ? last ?? moved : l.status === 'fruiting' ? [i.today, r?.harvestOn ?? i.today, last ?? i.today].sort().pop()! : last ?? moved
      if (end >= i.from) out.push({ id: `${l.id}:fr`, code: l.lot_code, species: l.species_key, blocks, stage: 'fruiting', from: moved, to: end, expected: !ended && end > i.today })
    }
  }
  return out.sort((a, b) => a.from.localeCompare(b.from) || a.code.localeCompare(b.code))
}

/** Days from `from` to `to`, both included. */
export function daysIn(from: string, to: string): string[] {
  const out: string[] = []
  const nDays = daysBetween(from, to)
  for (let k = 0; k <= nDays && k < 800; k++) out.push(addDays(from, k))
  return out
}

/** The six-week grid of a month view: Monday before the 1st to Sunday after the last day. */
export function monthGrid(month: string): string[] {
  const first = `${month}-01`
  const start = mondayOf(first)
  const d = new Date(`${first}T12:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + 1, 0)
  const last = d.toISOString().slice(0, 10)
  const end = addDays(mondayOf(last), 6)
  return daysIn(start, end)
}

/** Blocks on the racks each day, by stage, from the lot spans (the ribbon's summary lane). */
export function rackLoad(spans: CalSpan[], days: string[]): { day: string; incubation: number; fruiting: number }[] {
  return days.map((day) => {
    let incubation = 0
    let fruiting = 0
    for (const s of spans) if (s.from <= day && day <= s.to) s.stage === 'incubation' ? (incubation += s.blocks) : (fruiting += s.blocks)
    return { day, incubation, fruiting }
  })
}

// ---------- the day's planned jobs as reminders (one schedule, Joseph 8 Dec 2026) ----------
// The weekly routine ("Tuesday is knock day") used to be fixed text per weekday. Now it is the calendar's own
// planned jobs for today, so a knock reminder only shows on a day a knock is planned, with its blocks.
// Kinds that already have their own reminder (moves, picks, bank tubes, cleaning, upkeep, water, tax,
// improvement checks) are left out here so nothing shows twice.

export type RoutineScreen = 'PROPULSION' | 'XENO' | 'ORDERS' | 'SCHEDULE' | 'SEQUENCE'
export interface RoutineJob {
  key: string
  /** Upper case, like every Terminal reminder (Daily writes it plain). */
  text: string
  /** The checklist to open (FACILITY > CHECKLISTS), when the job has one. */
  check?: 'cook' | 'knock'
  /** Where the Terminal opens it. */
  screen: RoutineScreen
  /** The Daily page and intent. */
  go: { page: string; intent?: string }
}

const ROUTINE_KINDS: CalKind[] = ['steam', 'knock', 'plate', 'g1', 'g2', 'labcook', 'deliver', 'ramp']
const SCREEN_OF: Partial<Record<CalKind, RoutineScreen>> = { steam: 'PROPULSION', knock: 'SEQUENCE', plate: 'XENO', g1: 'XENO', g2: 'XENO', labcook: 'XENO', deliver: 'ORDERS', ramp: 'SCHEDULE' }

/** Today's planned (or late) routine jobs from the calendar, in the calendar's order. */
export function routineFor(events: CalEvent[], today: string): RoutineJob[] {
  const out: RoutineJob[] = []
  for (const e of events) {
    if (e.day !== today || e.state === 'done' || !ROUTINE_KINDS.includes(e.kind)) continue
    const up = (t: string) => t.toUpperCase()
    let text = up(e.title)
    let check: RoutineJob['check']
    if (e.kind === 'steam') {
      text = `TODAY: ${text}. ${e.detail ? `${up(e.detail)} ` : ''}OPEN THE STEAM RUN CHECKLIST.`
      check = 'cook'
    } else if (e.kind === 'knock') {
      text = `TODAY: ${text}${e.detail ? ` (${up(e.detail)})` : ''}. OPEN THE KNOCK DAY CHECKLIST.`
      check = 'knock'
    } else text = `TODAY: ${text}${e.detail ? `. ${up(e.detail)}` : ''}`
    out.push({ key: `routine:${e.id}`, text, check, screen: SCREEN_OF[e.kind] ?? 'SCHEDULE', go: e.go })
  }
  return out
}

/** The calendar's planned jobs as a phone calendar file: all-day events with an 08:00 alert. */
export function calendarIcs(events: CalEvent[], stampMs: number): string {
  const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
  const day8 = (d: string) => d.replace(/-/g, '')
  const dt = new Date(stampMs).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MYCOL//CALENDAR//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:MY/CO/L farm']
  for (const e of events) {
    if (e.state === 'done') continue
    const sum = `${e.title}`.slice(0, 120)
    lines.push(
      'BEGIN:VEVENT',
      // Same job, same day = same UID, so importing the file again updates instead of doubling.
      `UID:${e.id.replace(/[^A-Za-z0-9:_-]/g, '_')}@mycol`,
      `DTSTAMP:${dt}`,
      `DTSTART;VALUE=DATE:${day8(e.day)}`,
      `DTEND;VALUE=DATE:${day8(addDays(e.day, 1))}`,
      `SUMMARY:${esc(sum)}`,
      ...(e.detail ? [`DESCRIPTION:${esc(e.detail.slice(0, 400))}`] : []),
      `CATEGORIES:${esc(kindDef(e.kind).label)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(sum)}`,
      'TRIGGER:PT8H',
      'END:VALARM',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}

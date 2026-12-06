// BUYER LIST and MARKET DAYS (TRADE DOCK). Pure functions: no React, no store.
//
// Why (review 6 Dec 2026): buyers were only names typed on sales. The textbook's own buyer list template
// (t22 Our farm: buyer list) asks for one row per buyer, reviewed every month, and its sales rules are to win
// restaurant accounts with free samples and to be honest when quality is off (t22 key rule 11). So the list keeps
// a contact, a delivery day and a stage for each buyer, and a contact log of samples, visits, complaints and
// returns with a follow-up day. Payment terms are not a field: every buyer pays cash on delivery (Joseph, 6 Nov 2026).
//
// A market day (kilos taken, kilos brought back, hours, stall fee) answers the textbook's warning that a market
// is three or four hours of selling inside a twelve-hour day: is this market worth the day?

import type { Row } from './store'
import { netOf } from './iva'
import type { Channel } from '../data/ledger'
import { buyerKey } from './orders'
import type { Sale } from './trade'

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)
const utc = (day: string) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10))
export const dayGap = (from: string, to: string) => Math.round((utc(to) - utc(from)) / 86400000)
const addDays = (day: string, k: number) => new Date(utc(day) + k * 86400000).toISOString().slice(0, 10)
const sold = (s: Sale) => (s as { pay_status?: string }).pay_status !== 'written_off'

// ---------- buyers ----------

export type BuyerStage = 'prospect' | 'active' | 'paused' | 'lost'
export const STAGES: { id: BuyerStage; label: string }[] = [
  { id: 'prospect', label: 'PROSPECT' },
  { id: 'active', label: 'BUYING' },
  { id: 'paused', label: 'PAUSED' },
  { id: 'lost', label: 'LOST' },
]
export const stageLabel = (s: string) => STAGES.find((x) => x.id === s)?.label ?? s.toUpperCase()

export interface Buyer extends Row {
  name: string
  channel: Channel | null
  /** The person to ask for. */
  contact: string | null
  phone: string | null
  place: string | null
  /** 1 = Monday ... 7 = Sunday. */
  delivery_day: number | null
  stage: BuyerStage
  /** What they want: species and kilos a week, in words. */
  wants: string | null
  notes: string | null
  created_at?: string
  updated_at?: string
}

export type ContactKind = 'sample' | 'visit' | 'complaint' | 'return' | 'note'
export const CONTACT_KINDS: { id: ContactKind; label: string }[] = [
  { id: 'sample', label: 'SAMPLE GIVEN' },
  { id: 'visit', label: 'VISIT OR CALL' },
  { id: 'complaint', label: 'COMPLAINT' },
  { id: 'return', label: 'RETURN OR REFUND' },
  { id: 'note', label: 'NOTE' },
]
export const contactLabel = (k: string) => CONTACT_KINDS.find((x) => x.id === k)?.label ?? k.toUpperCase()

export interface BuyerLog extends Row {
  buyer_id: string
  day: string
  kind: ContactKind
  species_key: string | null
  kg: number | null
  lot_codes: string[] | null
  text: string | null
  follow_up_on: string | null
  done: boolean
  created_at?: string
  updated_at?: string
}

export function checkBuyer(name: string, list: Buyer[], selfId: string | null = null): string | null {
  const k = buyerKey(name)
  if (!k) return 'TYPE THE BUYER\'S NAME.'
  if (list.some((b) => b.id !== selfId && buyerKey(b.name) === k)) return 'THAT BUYER IS ALREADY ON THE LIST.'
  return null
}

export function checkContact(i: { day: string; kind: string; kg: number | null; species: string | null; text: string; follow: string | null }, today: string): string | null {
  if (!isDay(i.day)) return 'PICK THE DAY.'
  if (i.day > today) return 'THAT DAY IS IN THE FUTURE. USE THE FOLLOW-UP DAY FOR WHAT COMES NEXT.'
  if (!CONTACT_KINDS.some((k) => k.id === i.kind)) return 'PICK WHAT HAPPENED.'
  if (i.kg !== null && !(i.kg > 0)) return 'KG MUST BE MORE THAN 0, OR LEAVE IT EMPTY.'
  if (i.kg !== null && i.kg > 1000) return 'THAT IS MORE THAN A TONNE. CHECK THE KG.'
  if (i.kind === 'sample' && i.kg !== null && !i.species) return 'PICK THE SPECIES OF THE SAMPLE.'
  if ((i.kind === 'complaint' || i.kind === 'return' || i.kind === 'note' || i.kind === 'visit') && !i.text.trim()) return 'WRITE WHAT WAS SAID OR WHAT HAPPENED.'
  if (i.follow !== null && !isDay(i.follow)) return 'THE FOLLOW-UP DAY IS NOT A DATE.'
  if (i.follow !== null && i.follow < i.day) return 'THE FOLLOW-UP DAY IS BEFORE THE DAY IT HAPPENED.'
  return null
}

/** How long a list review looks back. */
export const RECENT_DAYS = 28
export const RATE_WEEKS = 8
/** A buying account with no sale for this long is flagged for a call. GUESS - REVIEW. */
export const QUIET_DAYS = 21

export interface BuyerLine {
  key: string
  /** null = a name typed on sales that is not on the list yet. */
  buyer: Buyer | null
  name: string
  sales: number
  kg: number
  crc: number
  first: string | null
  last: string | null
  /** Days since the last sale; null with no sale. */
  quiet: number | null
  /** Kilos a week over the last RATE_WEEKS weeks. */
  kgPerWeek: number
  /** Share of all sales money in the last RECENT_DAYS days, %. null when nothing sold. */
  sharePct: number | null
  /** Follow-ups not done yet, and the earliest of them. */
  open: number
  nextFollow: string | null
  /** Complaints and returns in the last 90 days. */
  complaints: number
  sampleKg: number
  /** A BUYING account that has gone quiet. */
  slipping: boolean
}

/** The buyer list joined to the sales log by name (spaces and capitals ignored). */
export function buyerBook(buyers: Buyer[], log: BuyerLog[], sales: Sale[], today: string): BuyerLine[] {
  const lines = new Map<string, BuyerLine>()
  const blank = (key: string, name: string, buyer: Buyer | null): BuyerLine => ({ key, buyer, name, sales: 0, kg: 0, crc: 0, first: null, last: null, quiet: null, kgPerWeek: 0, sharePct: null, open: 0, nextFollow: null, complaints: 0, sampleKg: 0, slipping: false })
  for (const b of buyers) lines.set(buyerKey(b.name), blank(buyerKey(b.name), b.name, b))
  const recentFrom = addDays(today, -(RECENT_DAYS - 1))
  const rateFrom = addDays(today, -(RATE_WEEKS * 7 - 1))
  let recentAll = 0
  const recent = new Map<string, number>()
  for (const s of sales) {
    if (!sold(s)) continue
    if (s.sold_on >= recentFrom && s.sold_on <= today) recentAll += netOf(s)
    const name = (s.buyer ?? '').trim()
    if (!name) continue
    const k = buyerKey(name)
    const l = lines.get(k) ?? blank(k, name, null)
    l.sales++
    l.kg += n(s.kg)
    l.crc += netOf(s)
    if (!l.first || s.sold_on < l.first) l.first = s.sold_on
    if (!l.last || s.sold_on > l.last) l.last = s.sold_on
    if (s.sold_on >= rateFrom && s.sold_on <= today) l.kgPerWeek += n(s.kg) / RATE_WEEKS
    if (s.sold_on >= recentFrom && s.sold_on <= today) recent.set(k, (recent.get(k) ?? 0) + netOf(s))
    lines.set(k, l)
  }
  const byId = new Map(buyers.map((b) => [b.id, buyerKey(b.name)]))
  const from90 = addDays(today, -89)
  for (const e of log) {
    const l = lines.get(byId.get(e.buyer_id) ?? '')
    if (!l) continue
    if (e.follow_up_on && !e.done) {
      l.open++
      if (!l.nextFollow || e.follow_up_on < l.nextFollow) l.nextFollow = e.follow_up_on
    }
    if ((e.kind === 'complaint' || e.kind === 'return') && e.day >= from90) l.complaints++
    if (e.kind === 'sample') l.sampleKg += n(e.kg)
  }
  for (const l of lines.values()) {
    l.quiet = l.last ? dayGap(l.last, today) : null
    l.sharePct = recentAll > 0 ? ((recent.get(l.key) ?? 0) / recentAll) * 100 : null
    l.slipping = l.buyer?.stage === 'active' && l.quiet !== null && l.quiet > QUIET_DAYS
  }
  const rank = (l: BuyerLine) => (l.nextFollow && l.nextFollow <= today ? 0 : !l.buyer ? 3 : l.buyer.stage === 'active' ? 1 : l.buyer.stage === 'prospect' ? 2 : l.buyer.stage === 'paused' ? 4 : 5)
  return [...lines.values()].sort((a, b) => rank(a) - rank(b) || (recent.get(b.key) ?? 0) - (recent.get(a.key) ?? 0) || b.crc - a.crc || a.name.localeCompare(b.name))
}

export interface FollowUp {
  entry: BuyerLog
  buyer: Buyer
  /** Days until it is due; negative = overdue. */
  left: number
}

/** Follow-ups that are overdue or due within `ahead` days, most overdue first. */
export function followUps(buyers: Buyer[], log: BuyerLog[], today: string, ahead = 2): FollowUp[] {
  const byId = new Map(buyers.map((b) => [b.id, b]))
  const out: FollowUp[] = []
  for (const e of log) {
    if (!e.follow_up_on || e.done) continue
    const buyer = byId.get(e.buyer_id)
    if (!buyer) continue
    const left = dayGap(today, e.follow_up_on)
    if (left <= ahead) out.push({ entry: e, buyer, left })
  }
  return out.sort((a, b) => a.left - b.left || a.buyer.name.localeCompare(b.buyer.name))
}

export const followText = (f: FollowUp) =>
  `${f.buyer.name.toUpperCase()}: ${contactLabel(f.entry.kind)} FOLLOW-UP ${f.left < 0 ? `${-f.left} D OVERDUE` : f.left === 0 ? 'TODAY' : `DUE ${f.entry.follow_up_on}`}`

export interface SampleResult {
  /** Buyers who were given at least one sample. */
  given: number
  /** Of those, the ones with a sale on or after their first sample day. */
  won: number
  kg: number
}

/** Do samples win accounts? Counts buyers sampled and how many bought afterwards. */
export function sampleResult(buyers: Buyer[], log: BuyerLog[], sales: Sale[]): SampleResult {
  const firstSample = new Map<string, string>()
  let kg = 0
  for (const e of log) {
    if (e.kind !== 'sample') continue
    kg += n(e.kg)
    const cur = firstSample.get(e.buyer_id)
    if (!cur || e.day < cur) firstSample.set(e.buyer_id, e.day)
  }
  let won = 0
  for (const b of buyers) {
    const day = firstSample.get(b.id)
    if (!day) continue
    const k = buyerKey(b.name)
    if (sales.some((s) => sold(s) && (s.buyer ?? '').trim() && buyerKey(s.buyer as string) === k && s.sold_on >= day)) won++
  }
  return { given: firstSample.size, won, kg }
}

// ---------- market days ----------

export interface MarketDay extends Row {
  day: string
  place: string | null
  hours: number | null
  kg_taken: number | null
  kg_back: number | null
  fee_crc: number | null
  notes: string | null
  created_at?: string
  updated_at?: string
}

export function checkMarket(i: { day: string; hours: number | null; taken: number | null; back: number | null; fee: number | null }, today: string): string | null {
  if (!isDay(i.day)) return 'PICK THE DAY.'
  if (i.day > today) return 'THAT DAY IS IN THE FUTURE.'
  if (i.hours !== null && (!(i.hours > 0) || i.hours > 24)) return 'HOURS MUST BE BETWEEN 0 AND 24.'
  if (i.taken !== null && !(i.taken > 0)) return 'KG TAKEN MUST BE MORE THAN 0.'
  if (i.back !== null && i.back < 0) return 'KG BROUGHT BACK CANNOT BE BELOW 0.'
  if (i.taken !== null && i.back !== null && i.back > i.taken) return 'YOU CANNOT BRING BACK MORE THAN YOU TOOK.'
  if (i.back !== null && i.taken === null) return 'TYPE THE KG TAKEN AS WELL.'
  if (i.fee !== null && i.fee < 0) return 'THE STALL FEE CANNOT BE BELOW 0.'
  if (i.hours === null && i.taken === null) return 'TYPE THE HOURS OR THE KG TAKEN.'
  return null
}

export interface MarketLine {
  m: MarketDay
  /** From the sales log: sales that day on the MARKET channel. */
  salesCrc: number
  salesKg: number
  /** Taken less brought back; null when either is missing. */
  goneKg: number | null
  /** Share of what was taken that did not come back, %. */
  gonePct: number | null
  /** Sales less the stall fee. */
  netCrc: number
  /** Net colones for each hour of the whole day (travel, set-up, selling, pack-down). null with no hours. */
  perHour: number | null
  /** Kilos gone from the table that are not in the sales log (samples, damage, or sales not typed). */
  unloggedKg: number | null
}

export function marketLines(days: MarketDay[], sales: Sale[]): MarketLine[] {
  return [...days]
    .sort((a, b) => b.day.localeCompare(a.day))
    .map((m) => {
      const mine = sales.filter((s) => s.sold_on === m.day && s.channel === 'market' && sold(s))
      const salesCrc = mine.reduce((t, s) => t + netOf(s), 0)
      const salesKg = mine.filter((s) => s.form === 'fresh').reduce((t, s) => t + n(s.kg), 0)
      const goneKg = m.kg_taken !== null && m.kg_back !== null ? n(m.kg_taken) - n(m.kg_back) : null
      const netCrc = salesCrc - n(m.fee_crc)
      return {
        m,
        salesCrc,
        salesKg,
        goneKg,
        gonePct: goneKg !== null && n(m.kg_taken) > 0 ? (goneKg / n(m.kg_taken)) * 100 : null,
        netCrc,
        perHour: m.hours !== null && n(m.hours) > 0 ? netCrc / n(m.hours) : null,
        unloggedKg: goneKg !== null ? Math.round((goneKg - salesKg) * 1000) / 1000 : null,
      }
    })
}

export interface MarketSummary {
  days: number
  hours: number
  netCrc: number
  perHour: number | null
  takenKg: number
  backKg: number
  /** Share of what was taken that came home again, %. */
  backPct: number | null
}

/** Totals over the newest `count` market days. */
export function marketSummary(lines: MarketLine[], count = 8): MarketSummary {
  const l = lines.slice(0, count)
  const hours = l.reduce((t, x) => t + n(x.m.hours), 0)
  const netCrc = l.reduce((t, x) => t + x.netCrc, 0)
  const both = l.filter((x) => x.goneKg !== null)
  const takenKg = both.reduce((t, x) => t + n(x.m.kg_taken), 0)
  const backKg = both.reduce((t, x) => t + n(x.m.kg_back), 0)
  return { days: l.length, hours, netCrc, perHour: hours > 0 ? netCrc / hours : null, takenKg, backKg, backPct: takenKg > 0 ? (backKg / takenKg) * 100 : null }
}

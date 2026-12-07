// Writes for the BUYER LIST and MARKET DAYS. One place for both faces (Terminal 5.3 / 5.9 and Daily's Buyers
// and Market days pages), so a buyer, a contact or a market day is the same record whichever face saved it.
import { uuid, type Store } from './store'
import type { Channel } from '../data/ledger'
import { addWaste } from './moneyActions'
import { checkBuyer, checkContact, checkMarket, type Buyer, type BuyerLog, type BuyerStage, type ContactKind, type MarketDay } from './buyers'

const nowIso = () => new Date().toISOString()
export const cleanText = (s: string | null | undefined, max = 200) => (s ?? '').trim().replace(/\s+/g, ' ').slice(0, max) || null

export async function addBuyer(store: Store, name: string, stage: BuyerStage, channel: Channel | null, existing: Buyer[], more: Partial<Buyer> = {}): Promise<Buyer> {
  const bad = checkBuyer(name, existing)
  if (bad) throw new Error(bad)
  const now = nowIso()
  const row: Buyer = { id: uuid(), name: cleanText(name, 60) as string, channel, contact: null, phone: null, place: null, delivery_day: null, stage, wants: null, notes: null, ...more, created_at: now, updated_at: now }
  await store.put('buyers', row)
  return row
}

export async function patchBuyer(store: Store, b: Buyer, p: Partial<Buyer>): Promise<void> {
  await store.put('buyers', { ...b, ...p, updated_at: nowIso() })
}

export async function renameBuyer(store: Store, b: Buyer, name: string, existing: Buyer[]): Promise<void> {
  const bad = checkBuyer(name, existing, b.id)
  if (bad) throw new Error(bad)
  await store.put('buyers', { ...b, name: cleanText(name, 60) as string, updated_at: nowIso() })
}

/** Removes the buyer and the contact log. Sales stay. */
export async function removeBuyer(store: Store, b: Buyer, log: BuyerLog[]): Promise<void> {
  const mine = log.filter((e) => e.buyer_id === b.id)
  if (mine.length) await store.del('buyer_log', mine.map((e) => e.id))
  await store.del('buyers', b.id)
}

export interface ContactIn {
  day: string
  kind: ContactKind
  /** Species and kilos count for a sample or a return only. */
  species?: string | null
  kg?: number | null
  /** Lot codes as typed: spaces, commas or semicolons between them. */
  lots?: string
  text?: string
  follow?: string | null
}

/** One contact with a buyer. A sample with kilos also goes in the waste log as SAMPLES, so the cold store count stays right. */
export async function logContact(store: Store, b: Buyer, i: ContactIn, today: string): Promise<BuyerLog> {
  const withKg = i.kind === 'sample' || i.kind === 'return'
  const k = withKg ? i.kg ?? null : null
  const species = withKg ? i.species ?? null : null
  const bad = checkContact({ day: i.day, kind: i.kind, kg: k, species, text: i.text ?? '', follow: i.follow || null }, today)
  if (bad) throw new Error(bad)
  const now = nowIso()
  const codes = (i.lots ?? '').toUpperCase().split(/[\s,;]+/).filter(Boolean)
  const row: BuyerLog = { id: uuid(), buyer_id: b.id, day: i.day, kind: i.kind, species_key: withKg && k !== null ? species : null, kg: k === null ? null : Math.round(k * 1000) / 1000, lot_codes: codes.length ? codes : null, text: cleanText(i.text, 300), follow_up_on: i.follow || null, done: false, created_at: now, updated_at: now }
  await store.put('buyer_log', row)
  if (i.kind === 'sample' && k !== null && species) await addWaste(store, { day: i.day, species, kg: k, route: 'sample', lots: codes, notes: `SAMPLE FOR ${b.name.toUpperCase()}` })
  return row
}

export async function followDone(store: Store, e: BuyerLog): Promise<void> {
  await store.put('buyer_log', { ...e, done: true, updated_at: nowIso() })
}

export interface MarketIn {
  day: string
  place?: string | null
  hours: number | null
  taken: number | null
  back: number | null
  fee: number | null
  notes?: string | null
}

/** A new market day, or (with `id`) the same day typed again. One row per day and market. */
export async function saveMarket(store: Store, i: MarketIn, existing: MarketDay[], today: string, id: string | null = null): Promise<MarketDay> {
  const bad = checkMarket(i, today)
  if (bad) throw new Error(bad)
  const place = cleanText(i.place, 60)
  if (existing.some((m) => m.id !== id && m.day === i.day && (m.place ?? '') === (place ?? ''))) throw new Error('THAT MARKET DAY IS ALREADY LOGGED. DELETE IT FIRST TO TYPE IT AGAIN.')
  const now = nowIso()
  const old = id ? existing.find((m) => m.id === id) : undefined
  const row: MarketDay = { ...(old ?? {}), id: old?.id ?? uuid(), day: i.day, place, hours: i.hours, kg_taken: i.taken, kg_back: i.back, fee_crc: i.fee, notes: cleanText(i.notes), created_at: old?.created_at ?? now, updated_at: now }
  await store.put('market_days', row)
  return row
}

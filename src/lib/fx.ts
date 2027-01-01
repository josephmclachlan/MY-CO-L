// Colones per US dollar, kept per day. Every record is stored in colones; dollars are only shown,
// and always at the rate of the record's own day, so old earnings and costs never move when the rate does.
//
// The rate is fetched once a day when the app is online (a free public feed of daily market rates,
// with history, so past days can be filled in too). A rate you type for a day replaces the fetched one.
// With no rate on or before a day, the nearest later day is used, then the fallback on PRICE BOOK.

import type { Row, Store } from './store'

export interface FxRate extends Row {
  id: string // the day, yyyy-mm-dd: one rate per day
  day: string
  crc_per_usd: number
  source: 'AUTO' | 'MANUAL'
  fetched_at?: string
}

export const FX_TABLE = 'fx_rates'
/** The feed's history starts here. */
export const FX_FIRST_DAY = '2024-03-02'

/**
 * The built-in rate, used only until a daily rate has been fetched or typed. Checked 1 Jan 2027: the daily feed
 * gave ₡445.76 for 1 Jan 2027 (₡443.03 on 24 Dec 2026), and MONEX, the Central Bank's market, closed at ₡443.82 on
 * 18 Dec 2026. Joseph's own bank conversion the same day: ₡5,000,000 = US$11,229, about ₡445.
 */
export const BUILT_IN_FX = 446
export const BUILT_IN_FX_DAY = '2027-01-01'
/** The rate the app shipped with before 1 Jan 2027 (the 4 Nov 2026 electrical package's figure). A saved fallback
 *  still at exactly this was never typed by anyone, so it is treated as not set. */
export const OLD_DEFAULT_FX = 510
/** A fetched or typed rate more than this many days older than today is shown as OLD. */
export const FX_OLD_DAYS = 3

export interface FxLookup {
  rate: number
  day: string | null // the day the rate belongs to, null = the fallback
  source: 'AUTO' | 'MANUAL' | 'FALLBACK'
  exact: boolean
}

/** Rows sorted by day, ready for lookups. */
export function sortRates(rows: FxRate[]): FxRate[] {
  return rows.filter((r) => r.day && Number(r.crc_per_usd) > 0).sort((a, b) => a.day.localeCompare(b.day))
}

/** The rate for a day: that day's, else the last one before it, else the first after it, else the fallback. */
export function fxOn(day: string, sorted: FxRate[], fallback: number): FxLookup {
  const d = day.slice(0, 10)
  let lo = 0
  let hi = sorted.length - 1
  let best = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (sorted[mid].day <= d) {
      best = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  const r = best >= 0 ? sorted[best] : sorted[0]
  if (!r) return { rate: fallback, day: null, source: 'FALLBACK', exact: false }
  return { rate: Number(r.crc_per_usd), day: r.day, source: r.source, exact: r.day === d }
}

const dayNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000

/** Whole days between the rate's own day and today; null for the built-in fallback. */
export function fxAgeDays(l: FxLookup, today: string): number | null {
  return l.day ? Math.max(0, Math.round(dayNum(today.slice(0, 10)) - dayNum(l.day))) : null
}

export interface FxState {
  /** true when the rate shown is the built-in fallback or more than FX_OLD_DAYS days old. */
  warn: boolean
  /** LIVE, TYPED, OLD or BUILT-IN. */
  tag: 'LIVE' | 'TYPED' | 'OLD' | 'BUILT-IN'
  /** One plain sentence: where the rate came from and its date. */
  sentence: string
}

const pretty = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number)
  return `${dd} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`
}

/** How far to trust today's rate, in words both faces show. */
export function fxState(l: FxLookup, today: string, fallbackIsBuiltIn = true): FxState {
  const age = fxAgeDays(l, today)
  if (l.day === null || age === null)
    return {
      warn: true,
      tag: 'BUILT-IN',
      sentence: fallbackIsBuiltIn
        ? `No daily rate fetched yet. Using the built-in ₡${l.rate}, the rate on ${pretty(BUILT_IN_FX_DAY)}. It updates by itself when the app is online.`
        : `No daily rate fetched yet. Using your fallback ₡${l.rate}. It updates by itself when the app is online.`,
    }
  const when = age === 0 ? 'today' : age === 1 ? 'yesterday' : `${age} days ago`
  if (age > FX_OLD_DAYS)
    return { warn: true, tag: 'OLD', sentence: `Rate of ${pretty(l.day)} (${when}) ${l.source === 'MANUAL' ? 'that you typed' : 'fetched'}. No newer rate yet: check the app is online, or type today's.` }
  if (l.source === 'MANUAL') return { warn: false, tag: 'TYPED', sentence: `Typed for ${pretty(l.day)} (${when}).` }
  return { warn: false, tag: 'LIVE', sentence: `Market rate of ${pretty(l.day)} (${when}), fetched by the app.` }
}

/** Dollars for colones spent or earned on a day. */
export const usdOn = (crc: number, day: string, sorted: FxRate[], fallback: number) => crc / fxOn(day, sorted, fallback).rate

/** Last day of a billed month (yyyy-mm or yyyy-mm-dd), for converting a monthly bill. */
export function monthEnd(month: string): string {
  const [y, m] = month.slice(0, 7).split('-').map(Number)
  const d = new Date(y, m, 0)
  return `${y}-${String(m).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------- fetching ----------

type Fetcher = (url: string) => Promise<unknown>
const getJson: Fetcher = async (url) => {
  const r = await fetch(url, { cache: 'no-store' })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

/** Pull CRC out of the feed's reply: { date, usd: { crc } } or { rates: { CRC } }. */
export function readFeed(j: unknown): { day: string | null; rate: number } | null {
  if (!j || typeof j !== 'object') return null
  const o = j as { date?: unknown; usd?: { crc?: unknown }; rates?: { CRC?: unknown }; time_last_update_utc?: unknown }
  const rate = Number(o.usd?.crc ?? o.rates?.CRC)
  if (!(rate > 100 && rate < 5000)) return null // colones per dollar has never been outside this
  let day: string | null = typeof o.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : null
  if (!day && typeof o.time_last_update_utc === 'string') {
    const t = Date.parse(o.time_last_update_utc)
    if (Number.isFinite(t)) day = new Date(t).toISOString().slice(0, 10)
  }
  return { day, rate }
}

/** One day's rate ('latest' for today). Tries the feed on two mirrors, then a second feed for today. */
export async function fetchRate(day: string | 'latest', get: Fetcher = getJson): Promise<{ day: string | null; rate: number } | null> {
  const urls = [
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${day}/v1/currencies/usd.min.json`,
    `https://${day}.currency-api.pages.dev/v1/currencies/usd.min.json`,
    ...(day === 'latest' ? ['https://open.er-api.com/v6/latest/USD'] : []),
  ]
  for (const u of urls) {
    try {
      const got = readFeed(await get(u))
      if (got) return got
    } catch {
      // next mirror
    }
  }
  return null
}

const inFlight = new Set<string>()
const failed = new Set<string>()
/** Back online or a new day: try days that failed again. */
export function forgetFailures(): void {
  failed.clear()
}

/** Fill in missing days: today first, then up to `max` past days that records need. Never replaces a typed rate. */
export async function syncRates(store: Store, need: string[], today: string, opts: { max?: number; get?: Fetcher } = {}): Promise<number> {
  // The empty store screens get for a moment before the real one opens: a rate saved there would be thrown away,
  // and while it was being fetched the real store's request for the same day was skipped (found 1 Jan 2027).
  if (store.placeholder) return 0
  if (store.backend.kind === 'locked' || store.backend.stale) return 0
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0
  await store.ensure(FX_TABLE)
  const have = new Set(store.rows<FxRate>(FX_TABLE).map((r) => r.day))
  const want = [today, ...[...new Set(need.map((d) => d.slice(0, 10)))].filter((d) => d < today && d >= FX_FIRST_DAY).sort().reverse()]
  const todo = want.filter((d) => !have.has(d) && !inFlight.has(d) && !failed.has(d)).slice(0, opts.max ?? 12)
  let saved = 0
  for (const d of todo) {
    inFlight.add(d)
    try {
      const got = await fetchRate(d === today ? 'latest' : d, opts.get)
      if (!got) {
        failed.add(d)
        continue
      }
      // The feed may answer 'latest' with yesterday's date: keep it under the day it belongs to.
      const day = d === today ? (got.day && got.day <= today ? got.day : today) : d
      const now = store.rows<FxRate>(FX_TABLE).find((r) => r.day === day)
      if (now?.source === 'MANUAL') continue
      await store.put(FX_TABLE, { id: day, day, crc_per_usd: Math.round(got.rate * 100) / 100, source: 'AUTO', fetched_at: new Date().toISOString() }, { label: `EXCHANGE RATE ${day} FETCHED` })
      saved++
    } catch {
      failed.add(d)
    } finally {
      inFlight.delete(d)
    }
  }
  return saved
}

/** A rate you typed for a day. Replaces whatever was there. */
export async function setManualRate(store: Store, day: string, rate: number): Promise<void> {
  await store.put(FX_TABLE, { id: day, day, crc_per_usd: rate, source: 'MANUAL', fetched_at: new Date().toISOString() })
}

/** Forget a typed rate so the fetched one can come back. */
export async function clearRate(store: Store, day: string): Promise<void> {
  await store.del(FX_TABLE, day)
  failed.delete(day)
}

// PEST LOG (ENGINEERING 7.9 SAFETY, beside the incident log). Pure functions: no React, no store.
//
// Why (review 6 Dec 2026): the textbook's pest section (t17-pests) is short but its one hard case is a crop lost to
// fungus gnats at Catawba (Ryan), answered with sealing, screens and sticky traps "about 8 per room or one on
// every shelf". A trap only helps if somebody counts it, and a count only helps if last week's count is beside it.
// The app had nowhere to write a trap count, a rat sighting or chewed sacks.
//
// What the sources give (and all this file uses): tape every gap, magnetic bug screens on every opening, sticky
// traps about 8 per room or one on every shelf, compost away from the entrances, a coarse filter on the humidifier
// box intake, grain turned over fast (sorghum is attacked fastest), pellets and grain stored dry, rats go for raw
// soy hull pellets and ignore combo pellets. The sources give NO identification guide and NO control beyond that
// (t17-open), so this log counts and compares; it does not diagnose.

import type { Row } from './store'

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)
const utc = (day: string) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10))
const gap = (from: string, to: string) => Math.round((utc(to) - utc(from)) / 86400000)

export type PestKind = 'gnat' | 'fly' | 'mite' | 'rodent' | 'grain_insect' | 'other'
export const PEST_KINDS: { id: PestKind; label: string }[] = [
  { id: 'gnat', label: 'FUNGUS GNATS' },
  { id: 'fly', label: 'FLIES' },
  { id: 'mite', label: 'MITES' },
  { id: 'rodent', label: 'RATS OR MICE' },
  { id: 'grain_insect', label: 'BUGS IN GRAIN OR PELLETS' },
  { id: 'other', label: 'OTHER' },
]
export const pestLabel = (k: string) => PEST_KINDS.find((x) => x.id === k)?.label ?? k.toUpperCase()

/** How it was noticed. A trap count is a number you can compare week to week; the others are one-off notes. */
export type PestHow = 'trap' | 'seen' | 'damage'
export const PEST_HOWS: { id: PestHow; label: string }[] = [
  { id: 'trap', label: 'STICKY TRAP COUNT' },
  { id: 'seen', label: 'SEEN' },
  { id: 'damage', label: 'DAMAGE FOUND' },
]
export const howLabel = (k: string) => PEST_HOWS.find((x) => x.id === k)?.label ?? k.toUpperCase()

export interface PestEntry extends Row {
  day: string
  /** Room id from data/rooms, or null for outside / not a room. */
  room: string | null
  pest: PestKind
  how: PestHow
  /** Trap: insects on the traps of that room, all traps added up. Seen/damage: how many, when it can be counted. */
  count: number | null
  /** Trap counts only: how many traps were counted, so a room with more traps is not read as a worse room. */
  traps: number | null
  /** What was done: gap taped, screen fitted, traps changed, sack thrown out. */
  action: string | null
  who: string | null
  notes: string | null
  created_at?: string
  updated_at?: string
}

export interface PestForm {
  day: string
  pest: string
  how: string
  count: number | null
  traps: number | null
}

export function checkPest(i: PestForm, today: string): string | null {
  if (!isDay(i.day)) return 'PICK THE DAY.'
  if (i.day > today) return 'THAT DAY IS IN THE FUTURE.'
  if (!PEST_KINDS.some((k) => k.id === i.pest)) return 'PICK WHAT IT WAS.'
  if (!PEST_HOWS.some((k) => k.id === i.how)) return 'PICK HOW IT WAS NOTICED.'
  if (i.count !== null && (!Number.isFinite(i.count) || i.count < 0 || i.count > 100000 || !Number.isInteger(i.count))) return 'THE COUNT IS A WHOLE NUMBER, 0 OR MORE.'
  if (i.how === 'trap' && i.count === null) return 'TYPE HOW MANY WERE ON THE TRAPS (0 IF NONE).'
  if (i.traps !== null && (!Number.isInteger(i.traps) || i.traps < 1 || i.traps > 500)) return 'TRAPS COUNTED IS A WHOLE NUMBER, 1 OR MORE.'
  return null
}

/** Insects per trap, so rooms with different numbers of traps compare. One trap is assumed when none was typed. */
export const perTrap = (e: Pick<PestEntry, 'count' | 'traps'>): number | null => (e.count === null ? null : e.count / (e.traps && e.traps > 0 ? e.traps : 1))

export type Trend = 'FIRST COUNT' | 'UP' | 'DOWN' | 'SAME'

export interface TrapLine {
  room: string | null
  pest: PestKind
  /** Newest trap count for this room and pest. */
  last: PestEntry
  /** The count before it; null when this is the first. */
  prev: PestEntry | null
  lastPerTrap: number
  prevPerTrap: number | null
  trend: Trend
  /** Days since the newest count. */
  age: number
}

/** A count per trap has to move by more than this share of the count before it to be UP or DOWN (any rise from zero is UP). GUESS. */
export const TREND_SHARE = 0.25

export function trendOf(now: number, before: number | null): Trend {
  if (before === null) return 'FIRST COUNT'
  if (before === 0) return now > 0 ? 'UP' : 'SAME'
  const d = (now - before) / before
  return d > TREND_SHARE ? 'UP' : d < -TREND_SHARE ? 'DOWN' : 'SAME'
}

const newest = (a: PestEntry, b: PestEntry) => b.day.localeCompare(a.day) || (b.created_at ?? '').localeCompare(a.created_at ?? '') || b.id.localeCompare(a.id)

/** One line per room and pest that has a trap count: the newest count against the one before. Rising lines first. */
export function trapLines(list: PestEntry[], today: string): TrapLine[] {
  const groups = new Map<string, PestEntry[]>()
  for (const e of list) {
    if (e.how !== 'trap' || e.count === null || e.day > today) continue
    const k = `${e.room ?? ''}|${e.pest}`
    ;(groups.get(k) ?? groups.set(k, []).get(k)!).push(e)
  }
  const out: TrapLine[] = []
  for (const g of groups.values()) {
    g.sort(newest)
    const last = g[0]
    const prev = g[1] ?? null
    const lp = perTrap(last) as number
    const pp = prev ? perTrap(prev) : null
    out.push({ room: last.room, pest: last.pest, last, prev, lastPerTrap: lp, prevPerTrap: pp, trend: trendOf(lp, pp), age: gap(last.day, today) })
  }
  const rank: Record<Trend, number> = { UP: 0, 'FIRST COUNT': 1, SAME: 2, DOWN: 3 }
  return out.sort((a, b) => rank[a.trend] - rank[b.trend] || b.lastPerTrap - a.lastPerTrap || (a.room ?? '').localeCompare(b.room ?? '') || a.pest.localeCompare(b.pest))
}

/** Traps go unread after this many days. GUESS: weekly, with the weekly clean. */
export const TRAP_CHECK_DAYS = 7

export interface PestStats {
  lines: TrapLine[]
  rising: TrapLine[]
  /** Rooms whose newest trap count is older than TRAP_CHECK_DAYS. Only rooms that have ever had a count. */
  stale: { room: string | null; age: number }[]
  /** Entries in the last 30 days, per pest. */
  last30: { pest: PestKind; n: number }[]
  /** Sightings and damage (not trap counts) in the last 30 days. */
  sightings30: number
}

export function pestStats(list: PestEntry[], today: string): PestStats {
  const lines = trapLines(list, today)
  const byRoom = new Map<string, number>()
  for (const l of lines) {
    const k = l.room ?? ''
    byRoom.set(k, Math.min(byRoom.get(k) ?? Infinity, l.age))
  }
  const stale = [...byRoom.entries()].filter(([, age]) => age > TRAP_CHECK_DAYS).map(([room, age]) => ({ room: room || null, age })).sort((a, b) => b.age - a.age)
  const recent = list.filter((e) => gap(e.day, today) >= 0 && gap(e.day, today) < 30)
  const last30 = PEST_KINDS.map((k) => ({ pest: k.id, n: recent.filter((e) => e.pest === k.id).length })).filter((x) => x.n > 0)
  return { lines, rising: lines.filter((l) => l.trend === 'UP'), stale, last30, sightings30: recent.filter((e) => e.how !== 'trap').length }
}

const roomWord = (id: string | null) => (id ? id.toUpperCase() : 'OUTSIDE')

/** Lines for REMINDERS: every rising trap count, and every room whose traps were not counted for a week. */
export function pestReminders(list: PestEntry[], today: string): { key: string; text: string; warn: boolean; due: string }[] {
  const st = pestStats(list, today)
  const out: { key: string; text: string; warn: boolean; due: string }[] = []
  for (const l of st.rising) {
    out.push({ key: `up:${l.last.id}`, warn: true, due: l.last.day, text: `${pestLabel(l.pest)} RISING IN ${roomWord(l.room)}: ${fmt(l.lastPerTrap)} A TRAP, WAS ${fmt(l.prevPerTrap ?? 0)}. SEAL GAPS, CHECK SCREENS, ADD TRAPS` })
  }
  for (const s of st.stale) out.push({ key: `stale:${s.room ?? ''}`, warn: false, due: today, text: `STICKY TRAPS IN ${roomWord(s.room)} NOT COUNTED FOR ${s.age} DAYS` })
  return out
}
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

/** What the sources say to do, by pest. Shown under the form; nothing here goes beyond t17-pests and t09/t10 storage notes. */
export const PEST_ADVICE: Record<PestKind, string[]> = {
  gnat: [
    'TAPE EVERY GAP AND FIT MAGNETIC BUG SCREENS ON EVERY OPENING.',
    'HANG STICKY TRAPS EVERYWHERE: ABOUT 8 A ROOM, OR ONE ON EVERY SHELF.',
    'KEEP COMPOST AWAY FROM THE ENTRANCES.',
    'CATAWBA LOST A BLUE OYSTER CROP TO FUNGUS GNATS: ACT ON A RISING COUNT, DO NOT WAIT.',
  ],
  fly: [
    'SAME AS GNATS: SEAL GAPS, SCREENS ON EVERY OPENING, STICKY TRAPS.',
    'A COARSE FILTER ON THE HUMIDIFIER BOX INTAKE KEEPS BUGS OUT OF THE FOG.',
    'KING OYSTER IS HARD TO GROW WITHOUT FLY PROBLEMS.',
  ],
  mite: [
    'CULTURES SENT BETWEEN FARMS CAN CARRY MITES AND INSECTS: TRACK WHERE EACH CULTURE CAME FROM.',
    'THE SOURCES GIVE NO CONTROL FOR MITES BEYOND SEALING, SCREENS AND TRAPS.',
  ],
  rodent: [
    'RATS GO FOR RAW SOY HULL PELLETS AND GRAIN AND WILL BORE THROUGH WALLS FOR THEM. THEY IGNORE COMBO PELLETS.',
    'STORE GRAIN AND PELLETS INDOORS AND DRY. PEST CONTROL AROUND GRAIN IS AN ONGOING JOB, NOT A ONE-OFF.',
  ],
  grain_insect: [
    'TURN GRAIN STOCK OVER FAST. SORGHUM (MILO) IS ATTACKED BY INSECTS FAR FASTER THAN OTHER GRAINS, EVEN STORED DRY.',
    'ASK THE SUPPLIER HOW THE GRAIN IS CLEANED AND GRADED.',
  ],
  other: ['WRITE WHAT IT WAS AND WHERE. IMPORTED LOGS AND BLOCKS CAN CARRY HITCHHIKING PESTS.'],
}
export const PEST_ADVICE_SRC = 'TEXTBOOK t17 (INSECTS AND RODENTS). THE SOURCES HAVE NO GUIDE TO TELL ONE INSECT FROM ANOTHER AND NO CONTROL BEYOND THESE STEPS.'

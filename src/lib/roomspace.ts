// ROOM SPACE: will the blocks fit? Pure functions: no React, no store.
//
// Where the numbers come from:
//  - Spaces in the fruiting room: the textbook's figure for a 40 x 8 ft container fruit room, up to 13 racks
//    (7 + 6) of 50 blocks = 650, with a 71 cm aisle (t14-size, t03-capacity). It is a ceiling, not a count of
//    Joseph's own racks: he types his real count once the racks are in.
//  - Spaces in incubation: NOT in the sources for a 40 ft container, so there is no default. 0 = not set, no check.
//  - Days in incubation: the middle of the species' move window (the textbook's block incubation days).
//  - Days in fruiting: Catawba's knock-to-last-pick days (ROOM_DAYS) less the incubation days.
//  - A weekly plan fills a room to (weeks a block stays, rounded up) x (bags a week): the fullest moment is the
//    day a new knock comes in, before the oldest lot leaves.
import { ROOM_DAYS, ROOM_DAYS_OTHER } from '../data/ledger'
import { expectFor } from './mission'

export type RoomKey = 'incubation' | 'fruiting'
export const ROOM_LABEL: Record<RoomKey, string> = { incubation: 'INCUBATION', fruiting: 'FRUITING' }

/** Textbook ceiling for a 40 x 8 ft container fruit room (t14-size): 13 racks x 50 blocks. */
export const FRUIT_ROOM_TEXTBOOK = 650
/** Call a room TIGHT from this share of its spaces. GUESS. */
export const TIGHT_AT = 0.9

export interface RoomLoad {
  incubation: number
  fruiting: number
}

/** Days one block of this species sits in each room. */
export function daysInRooms(species: string): { inc: number; fruit: number } {
  const ex = expectFor(species)
  const inc = (ex.moveOpen + ex.moveLate) / 2
  const d = ROOM_DAYS[species] ?? ROOM_DAYS_OTHER
  return { inc, fruit: Math.max(d.pick, d.first + d.pick - inc) }
}

/** Blocks in each room at the fullest moment of the week once this split is knocked every week. */
export function planLoad(split: { key: string; bags: number }[]): RoomLoad {
  let incubation = 0
  let fruiting = 0
  for (const s of split) {
    if (!(s.bags > 0)) continue
    const d = daysInRooms(s.key)
    incubation += Math.ceil(d.inc / 7) * s.bags
    fruiting += Math.ceil(d.fruit / 7) * s.bags
  }
  return { incubation: Math.round(incubation), fruiting: Math.round(fruiting) }
}

export type SpaceState = 'NOT SET' | 'OK' | 'TIGHT' | 'OVER'
export function spaceState(blocks: number, cap: number): SpaceState {
  if (!(cap > 0)) return 'NOT SET'
  if (blocks > cap) return 'OVER'
  return blocks >= cap * TIGHT_AT ? 'TIGHT' : 'OK'
}

export interface RoomSpace {
  room: RoomKey
  label: string
  /** Block spaces in the room; 0 = not set. */
  cap: number
  /** Live blocks in the room today. */
  now: number
  /** Blocks at the fullest moment once the plan runs every week. */
  plan: number
  nowState: SpaceState
  planState: SpaceState
}

export function roomSpace(caps: RoomLoad, now: RoomLoad, plan: RoomLoad): RoomSpace[] {
  return (['incubation', 'fruiting'] as RoomKey[]).map((room) => ({
    room,
    label: ROOM_LABEL[room],
    cap: caps[room],
    now: now[room],
    plan: plan[room],
    nowState: spaceState(now[room], caps[room]),
    planState: spaceState(plan[room], caps[room]),
  }))
}

/** One line per room that is tight or over, in plain words. Empty when everything fits or no limit is set. */
export function spaceWarnings(rows: RoomSpace[]): string[] {
  const out: string[] = []
  for (const r of rows) {
    if (r.nowState === 'OVER') out.push(`${r.label} HOLDS ${r.now} BLOCKS NOW. IT HAS ${r.cap} SPACES: ${r.now - r.cap} TOO MANY.`)
    if (r.planState === 'OVER') out.push(`THIS PLAN, KNOCKED EVERY WEEK, PUTS ${r.plan} BLOCKS IN ${r.label}. IT HAS ${r.cap} SPACES: ${r.plan - r.cap} TOO MANY. CUT THE WEEK TO FIT, OR ADD RACKS.`)
    else if (r.planState === 'TIGHT') out.push(`THIS PLAN, KNOCKED EVERY WEEK, FILLS ${r.label} TO ${r.plan} OF ${r.cap} SPACES. NO ROOM FOR A LATE LOT.`)
  }
  return out
}

/** NEW BLOCK LOT: do these blocks fit in incubation today? null = they fit, or no limit is set. */
export function knockFits(blocks: number, incubatingNow: number, cap: number): string | null {
  if (!(cap > 0) || !(blocks > 0)) return null
  const after = incubatingNow + blocks
  if (after <= cap) return null
  return `INCUBATION HOLDS ${incubatingNow} BLOCKS NOW AND HAS ${cap} SPACES. THESE ${blocks} MAKE ${after}: ${after - cap} TOO MANY. MOVE A LOT TO FRUITING FIRST, OR CHANGE THE SPACES IN PRODUCTION SEQUENCE IF THE COUNT IS WRONG.`
}

// INCIDENT LOG and EMERGENCY SHEET (ENGINEERING). Pure functions: no React, no store.
//
// Why (review 6 Dec 2026): the safety chapter (t18) is built from other farms' injuries and near misses, and the
// business chapter says to have a plan for floods and site emergencies before you need one, printed and posted
// (t22 Our farm: emergency plan). The app had power-cut and upkeep logs but nowhere to write down an injury, a
// near miss or a break-in, and nowhere to keep the blanks the emergency plan asks to be filled in.
//
// No phone number is shipped in the code except 911: everything else is typed by the farm.

import type { Row } from './store'

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)
const utc = (day: string) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10))
const gap = (from: string, to: string) => Math.round((utc(to) - utc(from)) / 86400000)

export type IncidentKind = 'injury' | 'near_miss' | 'equipment' | 'food_safety' | 'security' | 'other'
export const INCIDENT_KINDS: { id: IncidentKind; label: string }[] = [
  { id: 'injury', label: 'INJURY' },
  { id: 'near_miss', label: 'NEAR MISS' },
  { id: 'equipment', label: 'EQUIPMENT FAILURE' },
  { id: 'food_safety', label: 'FOOD SAFETY' },
  { id: 'security', label: 'THEFT OR BREAK-IN' },
  { id: 'other', label: 'OTHER' },
]
export const incidentLabel = (k: string) => INCIDENT_KINDS.find((x) => x.id === k)?.label ?? k.toUpperCase()

export interface Incident extends Row {
  day: string
  kind: IncidentKind
  room: string | null
  /** What happened. */
  what: string
  /** What was done about it, and what changes so it does not happen again. */
  action: string | null
  /** The day the cause was fixed. null = still open. */
  fixed_on: string | null
  who: string | null
  created_at?: string
  updated_at?: string
}

export function checkIncident(i: { day: string; kind: string; what: string; fixed: string | null }, today: string): string | null {
  if (!isDay(i.day)) return 'PICK THE DAY.'
  if (i.day > today) return 'THAT DAY IS IN THE FUTURE.'
  if (!INCIDENT_KINDS.some((k) => k.id === i.kind)) return 'PICK WHAT KIND IT WAS.'
  if (i.what.trim().length < 3) return 'WRITE WHAT HAPPENED.'
  if (i.fixed !== null && !isDay(i.fixed)) return 'THE FIXED DAY IS NOT A DATE.'
  if (i.fixed !== null && i.fixed < i.day) return 'THE FIXED DAY IS BEFORE THE DAY IT HAPPENED.'
  if (i.fixed !== null && i.fixed > today) return 'THE FIXED DAY IS IN THE FUTURE.'
  return null
}

export interface IncidentStats {
  /** Not fixed yet, oldest first. */
  open: Incident[]
  /** Days since the last injury; null when none was ever logged. */
  sinceInjury: number | null
  /** Count per kind in the last 90 days. */
  last90: { kind: IncidentKind; n: number }[]
  /** The oldest open incident's age in days. */
  oldestOpen: number | null
}

export function incidentStats(list: Incident[], today: string): IncidentStats {
  const open = list.filter((i) => !i.fixed_on).sort((a, b) => a.day.localeCompare(b.day))
  const injuries = list.filter((i) => i.kind === 'injury' && i.day <= today).map((i) => i.day).sort()
  const last90 = INCIDENT_KINDS.map((k) => ({ kind: k.id, n: list.filter((i) => i.kind === k.id && gap(i.day, today) >= 0 && gap(i.day, today) < 90).length })).filter((x) => x.n > 0)
  return { open, sinceInjury: injuries.length ? gap(injuries[injuries.length - 1], today) : null, last90, oldestOpen: open.length ? gap(open[0].day, today) : null }
}

/** An open incident nags after this many days. GUESS - REVIEW. */
export const OPEN_NAG_DAYS = 7

// ---------- the emergency sheet ----------

export const EMERGENCY_ID = 'emergency'

export interface EmergencyContact {
  id: string
  label: string
  name: string
  phone: string
}

export interface EmergencySheet {
  contacts: EmergencyContact[]
  /** The blanks the textbook's emergency plan asks to be filled in (t22 Our farm: emergency plan). */
  blanks: Record<string, string>
}

/** The blanks, in the order the textbook lists them. */
export const BLANKS: { id: string; label: string; hint: string }[] = [
  { id: 'fuel', label: 'GENERATOR FUEL ON HAND, AND THE HOURS IT RUNS THE EMERGENCY LIST', hint: 'E.G. 2 CYLINDERS OF 45 KG, ABOUT 30 H' },
  { id: 'keys', label: 'WHO HOLDS A KEY AND A BREAKER MAP', hint: 'NAMES' },
  { id: 'cultures', label: 'WHERE THE OFF-SITE BACKUP CULTURES ARE KEPT', hint: 'PLACE AND WHO TO CALL' },
  { id: 'insurance', label: 'INSURANCE: WHAT IS COVERED (CROP, EQUIPMENT), POLICY NUMBER', hint: 'OR "NONE"' },
  { id: 'save', label: 'WHAT TO SAVE FIRST, IN ORDER', hint: 'E.G. CULTURE FRIDGE, INCUBATION, FRUITING, COLD ROOMS' },
  { id: 'meet', label: 'WHERE PEOPLE MEET IF THE SITE MUST BE LEFT', hint: 'A PLACE ON HIGH GROUND' },
  { id: 'firstaid', label: 'WHERE THE FIRST AID KIT AND FIRE EXTINGUISHERS ARE', hint: 'ROOM AND WALL' },
]

const C = (id: string, label: string, phone = ''): EmergencyContact => ({ id, label, name: '', phone })
/** Starter lines. Only 911 is filled in: it is Costa Rica's single emergency number. */
export const STARTER_CONTACTS: EmergencyContact[] = [
  C('911', 'FIRE, AMBULANCE, POLICE', '911'),
  C('ice', 'ICE POWER FAULTS'),
  C('electrician', 'ELECTRICIAN'),
  C('ac', 'AIR CONDITIONING AND COLD ROOM TECHNICIAN'),
  C('water', 'PLUMBER / WATER SYSTEM'),
  C('clinic', 'NEAREST CLINIC'),
  C('key', 'NEIGHBOUR WITH A KEY'),
  C('spawn', 'SPAWN AND CULTURE SUPPLIER'),
]

export const DEFAULT_EMERGENCY: EmergencySheet = { contacts: STARTER_CONTACTS.map((c) => ({ ...c })), blanks: {} }

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** Saved sheet, cleaned. A missing or broken value gives the starter sheet. */
export function mergeEmergency(saved: unknown): EmergencySheet {
  const o = saved && typeof saved === 'object' ? (saved as Record<string, unknown>) : null
  if (!o) return { contacts: STARTER_CONTACTS.map((c) => ({ ...c })), blanks: {} }
  const contacts = Array.isArray(o.contacts)
    ? (o.contacts as unknown[])
        .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
        .map((c, i) => ({ id: text(c.id, 40) || `c${i}`, label: text(c.label, 60).toUpperCase() || 'CONTACT', name: text(c.name, 60), phone: text(c.phone, 30) }))
        .slice(0, 40)
    : STARTER_CONTACTS.map((c) => ({ ...c }))
  const blanks: Record<string, string> = {}
  const b = o.blanks && typeof o.blanks === 'object' ? (o.blanks as Record<string, unknown>) : {}
  for (const k of BLANKS) if (text(b[k.id], 300)) blanks[k.id] = text(b[k.id], 300)
  return { contacts, blanks }
}

/** How much of the sheet is still empty: contacts with no phone, and blanks with no answer. */
export function emergencyGaps(s: EmergencySheet): { contacts: number; blanks: number; total: number } {
  const contacts = s.contacts.filter((c) => !c.phone.trim()).length
  const blanks = BLANKS.filter((b) => !s.blanks[b.id]).length
  return { contacts, blanks, total: contacts + blanks }
}

/** The sheet as plain text, to print and post in the lab and by the generator. */
export function emergencyText(s: EmergencySheet, farm = 'MY/CO/L'): string {
  const lines = [`${farm} // EMERGENCY SHEET`, '', 'CONTACTS']
  for (const c of s.contacts) lines.push(`  ${c.label}: ${[c.name, c.phone].filter(Boolean).join(' ') || '________'}`)
  lines.push('', 'THE FARM')
  for (const b of BLANKS) lines.push(`  ${b.label}: ${s.blanks[b.id] || '________'}`)
  return lines.join('\n')
}

/** What to do, from the textbook's emergency plan (t22 Our farm). Breaker numbers live on the POWER CUT checklist. */
export const EMERGENCY_STEPS: { event: string; steps: string[] }[] = [
  {
    event: 'POWER CUT',
    steps: [
      'FIRST 15 MINUTES: NOTE THE START TIME (PRESS POWER WENT OUT IN POWER CUTS). CHECK THE CULTURE FRIDGE AND COLD ROOMS ARE SHUT. WALK FRUITING AND INCUBATION: IS CO2 RISING? START THE GENERATOR IF THE CUT IS LONGER THAN A FEW MINUTES.',
      'FIRST HOUR: GENERATOR ON THE EMERGENCY BREAKERS ONLY. FOLLOW THE POWER CUT CHECKLIST. NEVER RUN THE STEAM HEATER AND THE BIG AIR CONDITIONERS ON THE GENERATOR TOGETHER. CHECK INCUBATION FIRST: IT MAKES THE MOST HEAT.',
      'SAME DAY: CHECK FUEL. TELL ANY BUYER YOU WILL MISS. CHECK CO2 AND TEMPERATURES AGAIN.',
    ],
  },
  {
    event: 'AIR CONDITIONER FAILURE',
    steps: [
      'FIRST 15 MINUTES: FIND WHICH ROOM AND WHICH UNIT. CHECK THE SECOND UNIT IN THAT ROOM.',
      'FIRST HOUR: OPEN DOORS ONLY IF OUTSIDE IS COOLER THAN INSIDE. MOVE CROP TO THE ROOM WITH WORKING COOLING IF YOU CAN. CALL THE TECHNICIAN.',
      'SAME DAY: LOG THE ROOM TEMPERATURE AT THE WORST POINT. ORDER THE FAILED PART.',
    ],
  },
  {
    event: 'FLOOD',
    steps: [
      'FIRST 15 MINUTES: CUT POWER TO THE WET AREA AT THE BREAKER. DO NOT ENTER WATER WITH POWER ON. GET PEOPLE TO SAFE GROUND FIRST.',
      'FIRST HOUR: MOVE BOXED PRODUCT, CULTURES AND SPAWN UP AND OUT OF THE WATER PATH. ONE PERSON DECIDES.',
      'SAME DAY: PHOTOGRAPH EVERYTHING. LOOK FOR WHAT WILL FEED MOULD LATER: WET PILES, CARDBOARD, OLD EQUIPMENT.',
    ],
  },
  {
    event: 'INJURY OR BURN',
    steps: [
      'STOP THE WORK. FOR A STEAM OR HOT WATER BURN, COOL IT UNDER RUNNING WATER FOR 20 MINUTES. CALL 911 FOR ANYTHING SERIOUS.',
      'AFTERWARDS: WRITE IT IN THE INCIDENT LOG THE SAME DAY, WITH WHAT CHANGES SO IT DOES NOT HAPPEN AGAIN.',
    ],
  },
]

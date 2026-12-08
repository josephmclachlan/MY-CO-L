// Real farm facts used for boot, idle and menu text. Sources: Joseph's
// electrical package (status 4 Nov 2026) and the 100-bag farm schedule.
// The "noise" on boot and idle screens is made of these codes, never nonsense.

export const STATION = {
  company: 'BLACK FLAG FUNGI',
  station: 'TALAMANCA STATION',
  place: 'PLAYA NEGRA // LIMON // CR',
  system: 'MY/CO/L',
  longName: 'MYCOLOGICAL CONTROL LATTICE',
  build: '0.3.0',
}

// Species letters used in the decorative lot codes (letters + knock date MMDD, e.g. B1020).
// Catawba's letters for the crop plan (Joseph, 6 Nov 2026): blue B, lion's mane L, comb tooth CT,
// golden Y, phoenix X (Catawba's Italian stand-in), pink PK. The real map is LOT_LETTER in src/lib/xeno.ts.
export const SPECIES_LETTERS = ['B', 'L', 'CT', 'Y', 'X', 'PK'] as const

// Slot numbers in the one breaker box (Eaton CH, slots 1-32 as wired).
export const BREAKERS = Array.from({ length: 32 }, (_, i) => String(i + 1))

export const SELF_TEST: [string, string][] = [
  ['MAINS 120/240V 60HZ SPLIT PHASE', 'OK'],
  ['ICE METER 200A / FEEDER 3/0 AL 155A', 'LIMIT 155A'],
  ['FEEDER 3/0 AL 115M', 'OK'],
  ['BOX EATON CH 225A MLO', '32 SLOTS'],
  ['BASELINE L1 58.9A  L2 58.0A', '47%'],
  ['HVAC 2x36K + 2x12K INVERTER', 'NOMINAL'],
  ['HEPA FFU x3', 'NOMINAL'],
  ['FRUITING AIR S8 x2 + HURRICANE x2', 'NOMINAL'],
  ['GENERATOR XP17500HX // SAME BOX', 'STANDBY'],
  ['KNOCK PLAN', '130 BLK/WK'],
]

/** A plausible lot code from recent Tuesdays (knock day). */
export function lotCode(offsetWeeks = 0): string {
  const d = new Date()
  const back = (d.getDay() + 5) % 7 // days since last Tuesday
  d.setDate(d.getDate() - back - offsetWeeks * 7)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const s = SPECIES_LETTERS[Math.floor(Math.random() * SPECIES_LETTERS.length)]
  return `${s}${mm}${dd}`
}

/** One row of farm-code noise for the data columns. */
export function codeRow(): string {
  const r = Math.random()
  const hex = () => Math.floor(Math.random() * 0xffff).toString(16).toUpperCase().padStart(4, '0')
  if (r < 0.3) return `${lotCode(Math.floor(Math.random() * 6))} ${hex()}`
  if (r < 0.55) {
    const b = BREAKERS[Math.floor(Math.random() * BREAKERS.length)].padEnd(3, ' ')
    return `${b} ${(Math.random() * 30).toFixed(1).padStart(4, '0')}A`
  }
  if (r < 0.7) return `P${1 + Math.floor(Math.random() * 4)}.${String(Math.floor(Math.random() * 17) + 1).padStart(2, '0')} ${hex()}`
  if (r < 0.85) return `${(15 + Math.random() * 4).toFixed(1)}C ${(85 + Math.random() * 10).toFixed(0)}%`
  return `${hex()} ${hex()}`
}

export interface ModuleDef {
  key: string // what to type at the prompt
  num: number
  name: string
  what: string
  build: number // which build thread delivers it
}

export const MODULES: ModuleDef[] = [
  { key: 'SPECIMEN', num: 1, name: 'SPECIMEN FILES', what: 'SPECIES READOUTS', build: 3 },
  { key: 'VITALS', num: 2, name: 'VITALS', what: 'POWER AND BREAKERS', build: 2 },
  { key: 'DECK', num: 3, name: 'DECK PLAN', what: 'ROOMS AND EQUIPMENT', build: 2 },
  { key: 'CARGO', num: 4, name: 'CARGO', what: 'STOCK MANIFEST', build: 4 },
  { key: 'XENO', num: 5, name: 'XENOGENETICS', what: 'STRAINS AND CULTURES', build: 6 },
  { key: 'HAZARD', num: 6, name: 'HAZARD INDEX', what: 'CONTAMINANTS AND PESTS', build: 8 },
  { key: 'PROPULSION', num: 7, name: 'PROPULSION', what: 'STEAM AND COOK LOG', build: 9 },
  { key: 'LEDGER', num: 8, name: 'LEDGER', what: 'COST OF GOODS', build: 9 },
  { key: 'TRADE', num: 9, name: 'TRADE', what: 'SALES', build: 9 },
  { key: 'SEQUENCE', num: 10, name: 'PRODUCTION SEQUENCE', what: 'BAG RUN PLANNER', build: 3 },
  { key: 'MANUAL', num: 11, name: 'MANUAL', what: 'THE TEXTBOOK', build: 5 },
  { key: 'MISSION', num: 12, name: 'MISSION CONTROL', what: 'LOTS, BOARD, HARVEST LOG', build: 12 },
  { key: 'HISTORY', num: 13, name: 'HISTORY', what: 'EDITS, UNDO AND SYNC', build: 13 },
  { key: 'YIELD', num: 14, name: 'PRODUCTION RECORDS', what: 'BE%, SCORECARD, TRIALS', build: 14 },
  { key: 'ORDERS', num: 15, name: 'STANDING ORDERS', what: 'BUYERS, FORECAST, PICK LIST', build: 15 },
  { key: 'MONEY', num: 16, name: 'MONEY', what: 'OWED, PROFIT, CASH FLOW, TRENDS', build: 16 },
  { key: 'FACILITY', num: 17, name: 'FACILITY LOGS', what: 'POWER CUTS, WATER, UPKEEP', build: 17 },
  { key: 'ATMOS', num: 18, name: 'ATMOSPHERICS', what: 'CLIMATE SENSORS AND ALARMS', build: 18 },
  { key: 'SEARCH', num: 19, name: 'SEARCH', what: 'FIND ANY RECORD, CHANGE MANY', build: 19 },
  { key: 'DATA', num: 20, name: 'DATA', what: 'EXPORT, BACKUP, RESTORE, GOOGLE SHEET', build: 20 },
  { key: 'STAFF', num: 21, name: 'STAFF', what: 'ROLES AND ACCESS', build: 21 },
  { key: 'ASK', num: 22, name: 'ASK MY/CO/L', what: 'FARM ASSISTANT: QUESTIONS AND COMMANDS', build: 22 },
  { key: 'GUIDE', num: 23, name: 'USER GUIDE', what: 'HOW TO USE EVERY SCREEN', build: 23 },
  { key: 'COLD', num: 24, name: 'COLD STORE', what: 'FRESH MUSHROOMS ON HAND', build: 24 },
  { key: 'RUNS', num: 25, name: 'RUN TRENDS', what: 'EVERY RUN: INPUTS, ROOMS, YIELD, PROFIT, PROJECTIONS', build: 25 },
  { key: 'CALENDAR', num: 26, name: 'FARM CALENDAR', what: 'EVERY JOB BY DAY, DONE AND PLANNED', build: 26 },
  { key: 'RAMP', num: 27, name: 'RAMP PLAN', what: 'STEPS TO THE FULL CART, CHECKS, DATES', build: 27 },
]

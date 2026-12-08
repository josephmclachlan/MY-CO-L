// HOUSEHOLD BUDGET (Joseph, 6 Dec 2026): what the household needs each month, in up to three scenarios, so the app
// can work back to the bags a week that pay for it (income goal: src/lib/crtax.ts and bagsForProfit in money.ts).
//
// Saved as one settings record (app_settings, id "household"), so it is in backups and the edit history like the
// rest of BURSAR. The starter list holds line NAMES only; every amount is typed by Joseph.
//
// Two rules his own spreadsheet missed (review 6 Dec 2026):
// - A FARM line (work electricity, equipment wear, farm repairs) is already a cost of the farm. It is shown, but it
//   is NOT added to what the household must take home: counting it here too would count it twice.
// - A line paid once a year (marchamo, school enrolment, municipal taxes) is spread over twelve months.
//
// Pure functions, covered by household.test.ts.

export const HOUSEHOLD_ID = 'household'
export const SCENARIOS = 3

export type LineKind = 'home' | 'farm'
export type LinePer = 'month' | 'year'

export interface HouseLine {
  id: string
  label: string
  kind: LineKind
  per: LinePer
  /** Colones, one figure per scenario. */
  amounts: number[]
}

export interface Household {
  names: string[]
  lines: HouseLine[]
  /** Personal CCSS (independent worker) as % of income before it. null = not typed yet. */
  ccssPct: number | null
  /** Farm overheads a month that no block carries: accountant, permits, insurance, paid help. Colones. */
  farmFixed: number
}

const L = (id: string, label: string, kind: LineKind = 'home', per: LinePer = 'month'): HouseLine => ({ id, label, kind, per, amounts: Array(SCENARIOS).fill(0) })

/** Line names to start from. Amounts are all zero until typed. */
export const STARTER_LINES: HouseLine[] = [
  L('groceries', 'GROCERIES'),
  L('cleaning', 'CLEANING SUPPLIES'),
  L('toiletries', 'TOILETRIES'),
  L('pets', 'PET FOOD AND VET'),
  L('fuel', 'VEHICLE FUEL (PERSONAL)'),
  L('vehicle', 'VEHICLE REPAIRS AND TYRES'),
  L('marchamo', 'MARCHAMO, INSPECTION, VEHICLE INSURANCE', 'home', 'year'),
  L('phone', 'PHONE'),
  L('internet', 'INTERNET'),
  L('power-home', 'ELECTRICITY (HOME)'),
  L('cooking-gas', 'COOKING GAS'),
  L('water', 'WATER'),
  L('streaming', 'STREAMING AND SUBSCRIPTIONS'),
  L('medical', 'MEDICAL AND DENTAL'),
  L('child-support', 'CHILD SUPPORT'),
  L('classes', 'CHILDREN: CLASSES AND ACTIVITIES'),
  L('tuition', 'CHILDREN: SCHOOL FEES'),
  L('school-year', 'SCHOOL ENROLMENT, UNIFORMS, BOOKS', 'home', 'year'),
  L('clothing', 'CLOTHING'),
  L('social', 'SOCIAL LIFE'),
  L('health', 'GYM AND HEALTH'),
  L('home-repairs', 'HOME REPAIRS'),
  L('property-tax', 'MUNICIPAL AND PROPERTY TAXES (HOME)', 'home', 'year'),
  L('gifts', 'GIFTS, HOLIDAYS, TRAVEL', 'home', 'year'),
  L('savings', 'MY SAVINGS'),
  L('savings-shared', 'SHARED SAVINGS'),
  L('emergency', 'EMERGENCY FUND'),
  L('power-farm', 'ELECTRICITY (FARM)', 'farm'),
  L('wear-farm', 'EQUIPMENT WEAR / DEPRECIATION (FARM)', 'farm'),
  L('repairs-farm', 'REPAIRS AND MAINTENANCE (FARM)', 'farm'),
]

export const DEFAULT_HOUSEHOLD: Household = { names: ['HIGH', 'MID', 'WORST CASE'], lines: STARTER_LINES.map((l) => ({ ...l, amounts: [...l.amounts] })), ccssPct: null, farmFixed: 0 }

const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().toUpperCase().slice(0, max) : '')
const money = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1e11, Math.max(0, Math.round(v))) : 0)

/** A saved record made safe: anything missing or broken falls back to the starter list. */
export function mergeHousehold(saved: unknown): Household {
  const s = (saved && typeof saved === 'object' ? saved : {}) as { names?: unknown; lines?: unknown; ccssPct?: unknown; farmFixed?: unknown }
  const names = DEFAULT_HOUSEHOLD.names.map((d, k) => (Array.isArray(s.names) && clean(s.names[k], 20)) || d)
  let lines: HouseLine[] | null = null
  if (Array.isArray(s.lines)) {
    const seen = new Set<string>()
    lines = []
    for (const x of s.lines) {
      if (!x || typeof x !== 'object') continue
      const o = x as Partial<HouseLine>
      const id = typeof o.id === 'string' && o.id && !seen.has(o.id) ? o.id : null
      const label = clean(o.label, 60)
      if (!id || !label) continue
      seen.add(id)
      lines.push({ id, label, kind: o.kind === 'farm' ? 'farm' : 'home', per: o.per === 'year' ? 'year' : 'month', amounts: Array.from({ length: SCENARIOS }, (_, k) => money(Array.isArray(o.amounts) ? o.amounts[k] : 0)) })
    }
  }
  const c = typeof s.ccssPct === 'number' && Number.isFinite(s.ccssPct) && s.ccssPct > 0 ? Math.min(60, s.ccssPct) : null
  return { names, lines: lines ?? DEFAULT_HOUSEHOLD.lines.map((l) => ({ ...l, amounts: [...l.amounts] })), ccssPct: c, farmFixed: money(s.farmFixed) }
}

/** A line's monthly figure in one scenario (a yearly line is spread over twelve months). */
export const perMonth = (l: HouseLine, k: number) => (l.per === 'year' ? (l.amounts[k] ?? 0) / 12 : l.amounts[k] ?? 0)

export interface HouseTotals {
  /** What the household must take home each month: the HOME lines only. */
  home: number
  /** FARM lines typed here: shown, never added to `home`. */
  farm: number
  /** Lines with a figure. */
  filled: number
}

export function houseTotals(h: Household, k: number): HouseTotals {
  let home = 0
  let farm = 0
  let filled = 0
  for (const l of h.lines) {
    const v = perMonth(l, k)
    if (v > 0) filled++
    if (l.kind === 'farm') farm += v
    else home += v
  }
  return { home, farm, filled }
}

/** Things a household budget often leaves out: shown as a checklist under the table. */
export const HOUSE_CHECKS = [
  'YOUR OWN CCSS IS NOT A LINE HERE: THE APP WORKS IT OUT FROM THE CCSS SCALE FOR INDEPENDENT WORKERS. TYPE A PERCENTAGE BELOW ONLY IF CCSS SET YOU A DIFFERENT ONE.',
  'INCOME TAX IS NOT A LINE EITHER: THE APP WORKS IT OUT FROM THE BANDS.',
  'YEARLY BILLS (MARCHAMO, ENROLMENT, PROPERTY TAX): MARK THEM "A YEAR" AND THE APP SPREADS THEM OVER 12 MONTHS.',
  'FARM COSTS (WORK ELECTRICITY, EQUIPMENT WEAR, FARM REPAIRS): MARK THEM "FARM". THEY ARE ALREADY IN WHAT A BLOCK COSTS, SO THEY ARE NOT ADDED AGAIN.',
  'AN EMERGENCY FUND OF THREE MONTHS OF THE HOME TOTAL IS THE USUAL TARGET BEFORE ANYTHING ELSE IS SAVED.',
  'THE PRICE A KILO USED HERE IS WHAT YOU KEEP AFTER IVA. A BUSINESS PAYS THE IVA ON TOP, SO YOU KEEP THE WHOLE PRICE. A FERIA SALE AT A FINAL ₡13,000 KEEPS ONLY ₡11,504, SO THE MORE YOU SELL AT THE FERIA, THE MORE BAGS YOU NEED.',
]

let seq = 0
/** A new, empty line. */
export const newLine = (label: string): HouseLine => ({ id: `x${Date.now().toString(36)}${(seq++).toString(36)}`, label: clean(label, 60) || 'NEW LINE', kind: 'home', per: 'month', amounts: Array(SCENARIOS).fill(0) })

/**
 * What a year of farm profit leaves in hand each month: CCSS off first (at `ccssPct` % of the profit), then income
 * tax on the rest. The inverse of goalTax in src/lib/crtax.ts.
 */
export function takeHomeFrom(profitPerMonth: number, ccssPct: number, tax: (profitYear: number) => number): number {
  const afterCcss = Math.max(0, profitPerMonth) * 12 * (1 - Math.min(60, Math.max(0, ccssPct)) / 100)
  return (afterCcss - tax(afterCcss)) / 12
}

/**
 * What the owners really took out: the OWNER'S PAY line on SPENDING, as an average over the last `months`
 * complete calendar months before `today` (the running month is left out: it is not over yet).
 * `months` counts only months from the first draw on, so a new farm is not averaged over empty months.
 */
export function drawPerMonth(moves: { day: string; line: string; amount_crc: number }[], today: string, months = 3): { avg: number; months: number; total: number } | null {
  const draws = moves.filter((m) => m.line === 'owner_draw' && Number(m.amount_crc) > 0)
  if (!draws.length) return null
  const ym = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`
  let y = Number(today.slice(0, 4))
  let m = Number(today.slice(5, 7))
  const first = draws.reduce((a, d) => (d.day < a ? d.day : a), draws[0].day).slice(0, 7)
  const keys: string[] = []
  for (let i = 0; i < months; i++) {
    m -= 1
    if (m < 1) {
      m = 12
      y -= 1
    }
    const k = ym(y, m)
    if (k >= first) keys.push(k)
  }
  if (!keys.length) return null
  const total = draws.filter((d) => keys.includes(d.day.slice(0, 7))).reduce((t, d) => t + Number(d.amount_crc), 0)
  return { avg: total / keys.length, months: keys.length, total }
}

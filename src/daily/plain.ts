// The Terminal speaks in capitals ("MOVE LM-47 TO FRUITING // DAY 19"). Daily shows the same words in
// sentence case. Codes (anything with a digit), units and a short list of names stay as they are.

const KEEP = new Set(['IVA', 'ICE', 'CSV', 'PDF', 'SINPE', 'CCSS', 'INS', 'UV', 'CO2', 'RH', 'AC', 'UPS', 'ZIP', 'MY/CO/L', 'BE', 'P&L', 'USD', 'CRC', 'PIN', 'OK', 'TT', 'LM', 'PH', 'BO', 'GO', 'PK', 'G1', 'G2', 'P0', 'P1', 'P2', 'EN', 'ES', 'WhatsApp', 'TribuCR', 'D-104', 'D-101', 'REA', 'PYMPA', 'MEIC', 'MAG', 'SENASA', 'CCSS.', 'T/E', 'P3', 'P4', 'LC', '75X', 'HEPA', 'HVAC', 'FFU', 'ZVS', 'LED', 'PID', 'GFCI', 'PC', 'GB', 'GPU', 'CPU', 'RAM', 'API', 'LLM', 'PPE', 'RO']) 
const NAMES = new Map([
  ['CATAWBA', 'Catawba'],
  ['WHATSAPP', 'WhatsApp'],
  ['HACIENDA', 'Hacienda'],
  ['TRIBU-CR', 'TribuCR'],
  ['GOVEE', 'Govee'],
  ['LENNOX', 'Lennox'],
  ['GOOGLE', 'Google'],
  ['FUNGUSLAB', 'FungusLab'],
  ['BIOSMATTER', 'Biosmatter'],
  ['MONDAY', 'Monday'],
  ['TUESDAY', 'Tuesday'],
  ['WEDNESDAY', 'Wednesday'],
  ['THURSDAY', 'Thursday'],
  ['FRIDAY', 'Friday'],
  ['SATURDAY', 'Saturday'],
  ['SUNDAY', 'Sunday'],
  ['JOSEPH', 'Joseph'],
  ["LION'S", "Lion's"],
  ['JAN', 'Jan'],
  ['FEB', 'Feb'],
  ['MAR', 'Mar'],
  ['APR', 'Apr'],
  ['JUN', 'Jun'],
  ['JUL', 'Jul'],
  ['AUG', 'Aug'],
  ['SEP', 'Sep'],
  ['SEPT', 'Sept'],
  ['OCT', 'Oct'],
  ['NOV', 'Nov'],
  ['DEC', 'Dec'],
])
const UNITS = new Map([
  ['KG', 'kg'],
  ['G', 'g'],
  ['L', 'L'],
  ['KM', 'km'],
  ['KWH', 'kWh'],
  ['KW', 'kW'],
  ['WK', 'wk'],
  ['D', 'd'],
  ['H', 'h'],
  ['MIN', 'min'],
  ['C', 'C'],
  ['°C', '°C'],
  ['PPM', 'ppm'],
  ['F', 'F'],
  ['°F', '°F'],
  ['PSI', 'psi'],
  ['W', 'W'],
])

function word(w: string, first: boolean): string {
  const core = w.replace(/^[("'¿¡]+|[)"'.,:;!?]+$/g, '')
  if (!core) return w
  const lead = w.slice(0, w.indexOf(core))
  const tail = w.slice(w.indexOf(core) + core.length)
  let out: string
  if (KEEP.has(core) || /\d/.test(core) || /^[₡$]/.test(core)) out = core
  else if (NAMES.has(core)) out = NAMES.get(core)!
  else if (/'S$/.test(core) && NAMES.has(core.slice(0, -2))) out = `${NAMES.get(core.slice(0, -2))}'s`
  else if (UNITS.has(core)) out = UNITS.get(core)!
  else if (core !== core.toUpperCase()) out = core // already mixed case: someone typed it that way
  else {
    const low = core.toLowerCase()
    out = first ? low.charAt(0).toUpperCase() + low.slice(1) : low
  }
  return lead + out + tail
}

/** Names of more than one word, which the word-by-word pass cannot see. */
const PHRASES: [RegExp, string | ((m: string) => string)][] = [
  [/\bcap n stem\b/gi, 'Cap n Stem'],
  [/\bhigh country fungi\b/gi, 'High Country Fungi'],
  [/\bplaya negra\b/gi, 'Playa Negra'],
  [/\bpuerto viejo\b/gi, 'Puerto Viejo'],
  [/\bcosta rica\b/gi, 'Costa Rica'],
  [/\ball american\b/gi, 'All American'],
  [/\bmegachefs?\b/gi, (m: string) => (m.toLowerCase().endsWith('s') ? 'MegaChefs' : 'MegaChef')],
  [/\bac infinity\b/gi, 'AC Infinity'],
]

/** "MOVE LM-47 TO FRUITING // DAY 19, LATE" -> "Move LM-47 to fruiting · day 19, late". */
export function plain(text: string | null | undefined): string {
  if (!text) return ''
  const parts = text.replace(/\s*\/\/\s*/g, ' · ').split(/(\s+)/)
  let first = true
  const out: string[] = []
  for (const p of parts) {
    if (/^\s+$/.test(p) || p === '') {
      out.push(p)
      continue
    }
    out.push(word(p, first))
    first = /[.!?:]$/.test(p) && !/\d[.:]$/.test(p) ? true : p === '·' ? true : false
  }
  return PHRASES.reduce((t, [re, to]) => t.replace(re, to as string), out.join(''))
}

/** Text someone typed: kept as typed, unless it came from the Terminal in capitals (a lone last letter stays a capital: "Round A"). */
export const typed = (t: string | null | undefined) => (!t ? '' : /[a-z]/.test(t) ? t : plain(t).replace(/\b([a-z])$/, (m) => m.toUpperCase()))

/** A Terminal error thrown by a shared action, shown in Daily's words. */
export function plainError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e ?? '')
  return plain(m) || 'That did not save. Try again.'
}

/** Title case for a species name: "LION'S MANE" -> "Lion's mane". */
export const sentence = (s: string) => plain(s)

/** A money line's name in Daily: the Terminal's names point at its modules (LEDGER, CARGO), so three are reworded. */
const LINE_WORDS: Record<string, string> = {
  electricity: 'Electricity (from the ICE bills)',
  cargo: 'Supply deliveries (at last price)',
  labour_hours: 'Hours worked × hourly rate',
}
export const moneyLine = (id: string, label: string) => LINE_WORDS[id] ?? plain(label)

/** A record line in Daily words: plain case, ISO dates as "2 Nov", snake_case words spaced. */
export function plainLine(text: string | null | undefined): string {
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return plain(text)
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, _y, m, d) => `${Number(d)} ${MON[Number(m) - 1] ?? m}`)
    .replace(/([a-z])_([a-z])/gi, '$1 $2')
}

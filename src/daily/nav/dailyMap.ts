// Where every Terminal station lives in Daily (spec section 3). dailyMap.test.ts checks that all of
// src/nav/decks.ts is here exactly once, so nothing the Terminal can do is out of reach in Daily.
//
// tier N = a native Daily screen, G = a Daily list page (first release opens the Terminal screen),
// B = a bridge card that opens the Terminal at that station.

import { STAFF_MODULES } from '../../lib/roles'
import { stationById } from '../../nav/decks'

export type SectionId = 'today' | 'plan' | 'grow' | 'lab' | 'stock' | 'sell' | 'money' | 'farm' | 'library' | 'settings'
export type Tier = 'N' | 'G' | 'B'

export interface Section {
  id: SectionId
  name: string
  /** One plain sentence under the section title. */
  sub: string
  color: string
  tint: string
  deep: string
  icon: string
}

export const SECTIONS: Section[] = [
  { id: 'today', name: 'Today', sub: 'What needs doing, and how the farm is doing.', color: '#151A18', tint: '#ECEEEA', deep: '#151A18', icon: 'today' },
  { id: 'plan', name: 'Plan', sub: 'The farm calendar, the ramp and the planners: every job, day by day.', color: '#3D5A80', tint: '#E6ECF4', deep: '#2B4263', icon: 'calendar' },
  { id: 'grow', name: 'Grow', sub: 'Block lots, harvests, steam cooks and how each run did.', color: '#1F7A4D', tint: '#E3F2E9', deep: '#14603B', icon: 'grow' },
  { id: 'lab', name: 'Lab', sub: 'Strains, the culture bank, plates and spawn.', color: '#6A4BC4', tint: '#ECE8FA', deep: '#4E33A3', icon: 'lab' },
  { id: 'stock', name: 'Stock', sub: 'The cold store, supplies and what did not sell.', color: '#B4530A', tint: '#FBEBDD', deep: '#8A3D00', icon: 'stock' },
  { id: 'sell', name: 'Sell', sub: 'Sales, buyers, weekly orders and money owed.', color: '#1D63D8', tint: '#E3EDFC', deep: '#124AAE', icon: 'sell' },
  { id: 'money', name: 'Money', sub: 'Profit, cash, costs, budgets and tax dates.', color: '#B0286E', tint: '#FAE4EF', deep: '#8C1B55', icon: 'money' },
  { id: 'farm', name: 'Farm', sub: 'Rooms, climate, power, water, upkeep and safety.', color: '#00757A', tint: '#DDF1F1', deep: '#005B5F', icon: 'farm' },
  { id: 'library', name: 'Library', sub: 'Species files, pests, the textbook and the guide.', color: '#56606A', tint: '#E9ECEF', deep: '#3F4850', icon: 'library' },
  { id: 'settings', name: 'Settings', sub: 'Version, language, history, backup and access.', color: '#56606A', tint: '#E9ECEF', deep: '#3F4850', icon: 'settings' },
]
export const sectionById = (id: SectionId) => SECTIONS.find((s) => s.id === id)!

export interface DailyPage {
  /** The station id from src/nav/decks.ts (or the page's own id when `daily` is set). */
  station: string
  /** A page only Daily has (the LEAN pages): no Terminal station behind it. */
  daily?: true
  section: SectionId
  title: string
  /** What the page is for, in one line. */
  about: string
  tier: Tier
  /** A small head the page sits under in the rail (Money's three groups). */
  group?: string
  /** Other sections that list this page too (Joseph 8 Dec 2026: the planners sit under Plan as well). Same page, same records. */
  also?: SectionId[]
  /** The page's own tabs, mapped to the Terminal tabs they cover. */
  tabs?: { label: string; terminal: string[] }[]
}

export const PAGES: DailyPage[] = [
  // Today
  { station: 'today', section: 'today', title: 'Today', about: 'Jobs due today and this week.', tier: 'N', tabs: [{ label: 'Today', terminal: ['TODAY'] }] },
  { station: 'ask', section: 'today', title: 'Ask MY/CO/L', about: 'Ask the farm assistant, or tell it what happened.', tier: 'N' },
  { station: 'search', section: 'today', title: 'Search', about: 'Find any record.', tier: 'N' },
  { station: 'checklists', section: 'today', title: 'Checklists', about: 'Daily and weekly sign-offs.', tier: 'N', tabs: [{ label: 'Checklists', terminal: ['CHECKLISTS'] }] },
  { station: 'reminders', section: 'today', title: 'Reminders', about: 'Everything due, and the status board.', tier: 'N', tabs: [{ label: 'Status', terminal: ['STATUS'] }, { label: 'All reminders', terminal: ['REMINDERS'] }, { label: 'Assumptions', terminal: ['GUESSES'] }] },
  { station: 'flow', section: 'today', title: 'Flow', about: 'How work moves from knock to buyer: what waits, how long each step takes, what is lost.', tier: 'N', daily: true },
  { station: 'improve', section: 'today', title: 'Improvements', about: 'One small change at a time: try it, check it, keep it or drop it.', tier: 'N', daily: true },
  // Plan
  { station: 'calendar', section: 'plan', title: 'Calendar', about: 'Every farm job by day: lab, steam, knocks, moves, picks, cleaning, upkeep, tax.', tier: 'N' },
  { station: 'ramp', section: 'plan', title: 'Ramp plan', about: 'From 30 bags a week in January to a full cart of 150: steps, checks and dates.', tier: 'N', also: ['grow'] },
  // Grow
  { station: 'lots', section: 'grow', title: 'Lots', about: 'Every live block lot, by room. Move a lot or log a pick.', tier: 'N', tabs: [{ label: 'Board', terminal: ['BOARD'] }, { label: 'Change many', terminal: ['BULK'] }, { label: 'Scan', terminal: ['SCAN'] }, { label: 'Assumptions', terminal: ['GUESSES'] }] },
  { station: 'newlot', section: 'grow', title: 'New block lot', about: 'Log blocks just inoculated.', tier: 'N', tabs: [{ label: 'New lot', terminal: ['NEWLOT'] }] },
  { station: 'harvest', section: 'grow', title: 'Harvests', about: 'Every pick, by lot and flush.', tier: 'N', tabs: [{ label: 'Harvests', terminal: ['HARVEST'] }] },
  { station: 'cooks', section: 'grow', title: 'Steam cooks', about: 'Each steam cook and its temperature curve.', tier: 'N' },
  { station: 'runplan', section: 'grow', title: 'Run planner', about: 'The knock schedule week by week, and the split for each knock: species, spawn, cart, rooms and supplies.', tier: 'N', also: ['plan'] },
  { station: 'yield', section: 'grow', title: 'Yields', about: 'Kilos a block, scorecards and strain trials.', tier: 'N' },
  { station: 'runs', section: 'grow', title: 'Run trends', about: 'Every run: cook, mix, rooms, yield and profit.', tier: 'N' },
  // Lab
  { station: 'strains', section: 'lab', title: 'Strains', about: 'Every strain and its family tree.', tier: 'N', tabs: [{ label: 'List', terminal: ['STRAINS'] }, { label: 'Family tree', terminal: ['LINEAGE'] }] },
  { station: 'bank', section: 'lab', title: 'Culture bank', about: 'Slants and water tubes, tests and ages.', tier: 'N', tabs: [{ label: 'Bank', terminal: ['BANK'] }] },
  { station: 'stock', section: 'lab', title: 'Culture stock', about: 'Plates, masters, grain spawn and labels.', tier: 'N', tabs: [{ label: 'Stock', terminal: ['STOCK'] }, { label: 'Labels', terminal: ['LABELS'] }] },
  { station: 'spawnplan', section: 'lab', title: 'Spawn planner', about: 'Spawn needed for the coming runs.', tier: 'N', also: ['plan'], tabs: [{ label: 'Planner', terminal: ['PLANNER'] }] },
  // Stock
  { station: 'manifest', section: 'stock', title: 'Supplies', about: 'Supplies on hand, use and reorders.', tier: 'N' },
  { station: 'cold', section: 'stock', title: 'Cold store', about: 'Fresh kilos on hand, oldest first.', tier: 'N' },
  { station: 'waste', section: 'stock', title: 'Surplus and waste', about: 'What did not sell: dried, donated, composted.', tier: 'N', tabs: [{ label: 'Waste', terminal: ['WASTE'] }] },
  // Sell
  { station: 'sale', section: 'sell', title: 'New sale', about: 'Log a sale: buyer, kilos, price.', tier: 'N', tabs: [{ label: 'Sale', terminal: ['SALE'] }] },
  { station: 'saleslog', section: 'sell', title: 'Sales', about: 'Every sale, and totals by week, species and buyer.', tier: 'N', tabs: [{ label: 'Log', terminal: ['LOG'] }, { label: 'Totals', terminal: ['TOTALS'] }, { label: 'Assumptions', terminal: ['GUESSES'] }] },
  { station: 'buyers', section: 'sell', title: 'Buyers', about: 'Contacts, prospects, samples and follow-ups.', tier: 'N', tabs: [{ label: 'Buyers', terminal: ['BUYERS'] }] },
  { station: 'orders', section: 'sell', title: 'Weekly orders', about: 'Standing orders, forecast and pick list.', tier: 'N', tabs: [{ label: 'Orders', terminal: ['ORDERS'] }, { label: 'Forecast', terminal: ['FORECAST'] }, { label: 'Pick list', terminal: ['PICK'] }, { label: 'Assumptions', terminal: ['GUESSES'] }] },
  { station: 'pricelist', section: 'sell', title: 'Price list', about: 'The WhatsApp list of what is for sale.', tier: 'N', tabs: [{ label: 'List', terminal: ['LIST'] }] },
  { station: 'owed', section: 'sell', title: 'Money owed', about: 'Who owes what, and receipts.', tier: 'N', tabs: [{ label: 'Owed', terminal: ['OWED'] }, { label: 'Receipts', terminal: ['RECEIPTS'] }] },
  { station: 'trends', section: 'sell', title: 'Sales trends', about: 'Sales by week, species, channel and buyer.', tier: 'N', tabs: [{ label: 'Trends', terminal: ['TRENDS'] }] },
  { station: 'trace', section: 'sell', title: 'Trace and recall', about: 'From a sale back to its lot, cook and strain.', tier: 'N', tabs: [{ label: 'Trace', terminal: ['TRACE'] }] },
  { station: 'market', section: 'sell', title: 'Market days', about: 'Kilos taken and brought back, and what a market pays.', tier: 'N', tabs: [{ label: 'Market', terminal: ['MARKET'] }] },
  // Money
  { station: 'pnl', section: 'money', group: 'Results', title: 'Profit and loss', about: 'Each month: sales, costs, profit, break-even.', tier: 'N', tabs: [{ label: 'Statement', terminal: ['PNL'] }, { label: 'Assumptions', terminal: ['GUESSES'] }] },
  { station: 'sources', section: 'money', group: 'Results', title: 'Payment sources', about: 'Money in by cash, SINPE, card and transfer, and how each moves.', tier: 'N', tabs: [{ label: 'Sources', terminal: ['SOURCES'] }] },
  { station: 'cash', section: 'money', group: 'Results', title: 'Cash flow', about: '12 months of cash, spending and money in.', tier: 'N', tabs: [{ label: 'Cash', terminal: ['CASH'] }, { label: 'Spending', terminal: ['SPEND'] }] },
  { station: 'budget', section: 'money', group: 'Results', title: 'Budget', about: 'The plan for each month.', tier: 'N', tabs: [{ label: 'Budget', terminal: ['BUDGET'] }] },
  { station: 'whatif', section: 'money', group: 'Results', title: 'What-if', about: 'Try prices and bag counts before changing them.', tier: 'N', tabs: [{ label: 'What-if', terminal: ['WHATIF'] }] },
  { station: 'margins', section: 'money', group: 'Results', title: 'Margins', about: 'Every cost of a bag, the margin by species and buyer, and what moves profit.', tier: 'N', tabs: [{ label: 'Margins', terminal: ['MARGINS'] }] },
  { station: 'cogs', section: 'money', group: 'Costs', title: 'Cost per kilo', about: 'What a kilo costs to grow, week by week.', tier: 'G', tabs: [{ label: 'Overview', terminal: ['overview'] }] },
  { station: 'bills', section: 'money', group: 'Costs', title: 'Electricity', about: 'ICE electricity bills.', tier: 'G', tabs: [{ label: 'Bills', terminal: ['bills'] }] },
  { station: 'labour', section: 'money', group: 'Costs', title: 'Labour hours', about: 'Hours worked, by task.', tier: 'G', tabs: [{ label: 'Hours', terminal: ['labour'] }] },
  { station: 'trips', section: 'money', group: 'Costs', title: 'Trips', about: 'Kilometres driven and delivery cost a kilo.', tier: 'G', tabs: [{ label: 'Trips', terminal: ['TRIPS'] }] },
  { station: 'pricebook', section: 'money', group: 'Costs', title: 'Price book', about: 'Every price and cost, and the exchange rate.', tier: 'G', tabs: [{ label: 'Prices', terminal: ['settings'] }] },
  { station: 'household', section: 'money', group: 'Plans and duties', title: 'Household goal', about: 'What home needs, and the bags a week that pay it.', tier: 'N', tabs: [{ label: 'Home', terminal: ['HOME'] }] },
  { station: 'tax', section: 'money', group: 'Plans and duties', title: 'Tax calendar', about: 'Returns, permits and renewals: what is due when.', tier: 'N', tabs: [{ label: 'Tax', terminal: ['TAX'] }] },
  { station: 'reserve', section: 'money', group: 'Plans and duties', title: 'Equipment fund', about: 'Save now to replace equipment as it wears out.', tier: 'G', tabs: [{ label: 'Fund', terminal: ['RESERVE'] }] },
  // Farm
  { station: 'life', section: 'farm', title: 'Climate', about: 'Rooms now, sensor graphs and alarms.', tier: 'N' },
  { station: 'grid', section: 'farm', title: 'Power', about: 'Breakers, loads and the generator.', tier: 'N' },
  { station: 'cuts', section: 'farm', title: 'Power cuts', about: 'Every cut and how long it lasted.', tier: 'N', tabs: [{ label: 'Cuts', terminal: ['POWER CUTS'] }] },
  { station: 'deckplan', section: 'farm', title: 'Rooms plan', about: 'Rooms and equipment, drawn to scale.', tier: 'N' },
  { station: 'water', section: 'farm', title: 'Water tests', about: 'Water tests and when the next is due.', tier: 'N', tabs: [{ label: 'Water', terminal: ['WATER'] }] },
  { station: 'upkeep', section: 'farm', title: 'Upkeep and cleaning', about: 'Maintenance and cleaning logs.', tier: 'N', tabs: [{ label: 'Upkeep', terminal: ['MAINTENANCE'] }, { label: 'Cleaning', terminal: ['CLEANING'] }] },
  { station: 'safety', section: 'farm', title: 'Safety', about: 'Incident log, pest log and the emergency sheet.', tier: 'N', tabs: [{ label: 'Incidents', terminal: ['INCIDENTS'] }, { label: 'Pests', terminal: ['PESTS'] }, { label: 'Emergency sheet', terminal: ['EMERGENCY'] }] },
  // Library
  { station: 'species', section: 'library', title: 'Species files', about: 'Growing readouts for every species.', tier: 'N' },
  { station: 'hazard', section: 'library', title: 'Contaminants and pests', about: 'Spot it, find the cause, treat it.', tier: 'N' },
  { station: 'textbook', section: 'library', title: 'Textbook', about: 'The full growing textbook.', tier: 'N' },
  { station: 'guide', section: 'library', title: 'User guide', about: 'How Daily works, and where everything is.', tier: 'N' },
  // Settings
  { station: 'history', section: 'settings', title: 'Edit history', about: 'Every change, undo, and saving status.', tier: 'N' },
  { station: 'vault', section: 'settings', title: 'Backup and sync', about: 'Backup, export, restore and the Google Sheet.', tier: 'N' },
  { station: 'crew', section: 'settings', title: 'People and access', about: 'Owner and staff roles, and the device lock.', tier: 'N' },
  { station: 'tuning', section: 'settings', title: 'Look and language', about: 'Version, language, gloves and text size.', tier: 'N' },
]

export const pageByStation = (id: string) => PAGES.find((p) => p.station === id) ?? null
export const pagesOf = (s: SectionId) => PAGES.filter((p) => p.section === s || p.also?.includes(s))

// Owner-only pages follow the Terminal's role rule (src/lib/roles.ts): a station whose screen staff cannot open.
export const ownerOnly = (station: string): boolean => {
  const s = stationById(station)
  return !!s && !STAFF_MODULES.includes(s.screen)
}

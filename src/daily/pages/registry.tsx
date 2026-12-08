import { Sources } from './Sources'
import type { ReactNode } from 'react'
import type { Farm } from '../data'
import { Today } from './Today'
import { Harvests, Lots } from './Grow'
import { Cold, Owed, SalesLog, SalesTrends } from './Sell'
import { Pnl } from './Money'
import { Tax } from './Tax'
import { Budget, HouseholdGoal, WhatIf } from './Plans'
import { CostPerKilo, Electricity, Labour } from './Costs'
import { Margins } from './Margins'
import { EquipmentFund, PriceBook, Trips } from './Books'
import { Cash } from './Cash'
import { History, Reminders, Tuning } from './Other'
import { Climate } from './FarmClimate'
import { PowerGrid } from './FarmGrid'
import { RoomsPlan } from './FarmRooms'
import { Hazards, SpeciesFiles, Textbook } from './Library'
import { Crew, Vault } from './Settings'
import { Ask } from './Ask'
import { Flow } from './Flow'
import { Improvements } from './Improve'
import { SearchPage } from '../shell/Search'
import { Guide } from './Guide'
import { Supplies, Waste } from './Stock'
import { Buyers, Market } from './Buyers'
import { Orders, PriceList } from './Orders'
import { Trace } from './Trace'
import { Cooks } from './Cooks'
import { Yields } from './Yields'
import { RunTrends } from './RunTrends'
import { RunPlanner } from './RunPlanner'
import { Ramp } from './Ramp'
import { Calendar } from './Calendar'
import { Strains } from './LabStrains'
import { CultureStock } from './LabStock'
import { CultureBank } from './LabBank'
import { SpawnPlanner } from './LabSpawnPlan'
import { PowerCuts, WaterTests } from './FarmPower'
import { Checklists, Upkeep } from './FarmUpkeep'
import { Safety } from './FarmSafety'

/** Stations Daily draws itself. Every other station in dailyMap.ts shows its bridge card. */
export const NATIVE: Record<string, (f: Farm) => ReactNode> = {
  today: (f) => <Today f={f} />,
  reminders: (f) => <Reminders f={f} />,
  lots: (f) => <Lots f={f} />,
  harvest: (f) => <Harvests f={f} />,
  cold: (f) => <Cold f={f} />,
  saleslog: (f) => <SalesLog f={f} />,
  owed: (f) => <Owed f={f} />,
  trends: (f) => <SalesTrends f={f} />,
  pnl: (f) => <Pnl f={f} />,
  sources: (f) => <Sources f={f} />,
  margins: (f) => <Margins f={f} />,
  cash: (f) => <Cash f={f} />,
  budget: (f) => <Budget f={f} />,
  whatif: (f) => <WhatIf f={f} />,
  household: (f) => <HouseholdGoal f={f} />,
  cogs: (f) => <CostPerKilo f={f} />,
  bills: (f) => <Electricity f={f} />,
  labour: (f) => <Labour f={f} />,
  trips: (f) => <Trips f={f} />,
  reserve: (f) => <EquipmentFund f={f} />,
  pricebook: (f) => <PriceBook f={f} />,
  tax: (f) => <Tax f={f} />,
  life: (f) => <Climate f={f} />,
  grid: (f) => <PowerGrid f={f} />,
  deckplan: (f) => <RoomsPlan f={f} />,
  species: (f) => <SpeciesFiles f={f} />,
  hazard: (f) => <Hazards f={f} />,
  textbook: (f) => <Textbook f={f} />,
  guide: (f) => <Guide f={f} />,
  ask: (f) => <Ask f={f} />,
  flow: (f) => <Flow f={f} />,
  improve: (f) => <Improvements f={f} />,
  search: (f) => <SearchPage f={f} />,
  vault: (f) => <Vault f={f} />,
  crew: (f) => <Crew f={f} />,
  history: () => <History />,
  tuning: () => <Tuning />,
  manifest: (f) => <Supplies f={f} />,
  waste: (f) => <Waste f={f} />,
  buyers: (f) => <Buyers f={f} />,
  market: (f) => <Market f={f} />,
  orders: (f) => <Orders f={f} />,
  pricelist: (f) => <PriceList f={f} />,
  trace: (f) => <Trace f={f} />,
  cooks: (f) => <Cooks f={f} />,
  yield: (f) => <Yields f={f} />,
  runs: (f) => <RunTrends f={f} />,
  runplan: (f) => <RunPlanner f={f} />,
  ramp: (f) => <Ramp f={f} />,
  calendar: (f) => <Calendar f={f} />,
  strains: (f) => <Strains f={f} />,
  stock: (f) => <CultureStock f={f} />,
  bank: (f) => <CultureBank f={f} />,
  spawnplan: (f) => <SpawnPlanner f={f} />,
  cuts: (f) => <PowerCuts f={f} />,
  water: (f) => <WaterTests f={f} />,
  upkeep: (f) => <Upkeep f={f} />,
  checklists: (f) => <Checklists f={f} />,
  safety: (f) => <Safety f={f} />,
}

/** Stations that open a quick form rather than a page. */
export const FORM_STATIONS = new Set(['newlot', 'sale'])

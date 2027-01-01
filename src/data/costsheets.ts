// JOSEPH'S OWN COST SHEETS (sent 6 Dec 2026 in the full app review thread), loaded as the starting figures:
//
// 1. BATCH COST SHEET (one block): soy hull pellets 46 kg sack at ₡331 a kg, wood (sawdust) pellets 35 kg sack at
//    ₡373 a kg landed, Unicorn XLS-A grow bags 2,000 for ₡788,000 (₡394 each), 3T spawn bags 300 for ₡82,000
//    (₡273 each), millet ₡1,200 a kg, electricity ₡256 a kWh at the top block. Bought spawn on the same sheet was
//    ₡4,600 a kg, but the spawn split decided on 3 Dec 2026 prices bought spawn per species (src/lib/spawnbuy.ts),
//    so it is not loaded here.
// 2. BUILD COST SHEET ("cost tracking on the build", US$104,510.61 complete project) and the USA LAB ORDER
//    (true cost US$29,258.05). Every piece of equipment that wears out and will be bought again is grouped into a
//    replacement fund line below. Left out: consulting and art, crane fill, posts (site work, never bought again),
//    lab supplies, agar, bags, grain, pellets and spawn (supplies, costed per block), months of electricity and
//    personal lines.
//
// US$ are turned into colones at ₡446 to US$1, the rate on 1 Jan 2027 (see BUILT_IN_FX in src/lib/fx.ts). Until
// 1 Jan 2027 this used ₡510, an old rate about 14% too high; lists still holding those untouched figures are moved
// to the new rate once (src/lib/reserve.ts, sheet version 2). These are replacement estimates, not money records,
// so no saved sale, cost or bill changes. The YEARS each item lasts are GUESSES to
// start from. Every figure stays editable in CARGO, PRICE BOOK and REPLACEMENT FUND; a typed figure always wins.

/** Date and name the sheet prices are recorded under in CARGO. */
export const SHEET_DAY = '2026-12-06'
export const SHEET_SUPPLIER = "JOSEPH'S BATCH COST SHEET"

/** ₡ per CARGO unit, by CARGO item code. */
export const SHEET_PRICES: Record<string, number> = {
  SAWDUST: 373, // wood pellets, landed, per kg
  'SOY-HULL': 331, // soy hull pellets, per kg
  'BAG-10': 394, // Unicorn XLS-A grow bag
  'SPAWN-BAG': 273, // Unicorn 3T spawn bag
  GRAIN: 1200, // millet, per kg
}

import { BUILT_IN_FX, OLD_DEFAULT_FX } from '../lib/fx'

/** ₡ per US$ the sheet figures are turned into colones at. */
export const SHEET_FX = BUILT_IN_FX
/** The rate the sheet figures used before 1 Jan 2027. */
export const OLD_SHEET_FX = OLD_DEFAULT_FX

export interface SheetAsset {
  id: string
  label: string
  /** US$ from the sheets. */
  usd: number
  years: number
  /** What went into the line, from the sheets. */
  note: string
}

/** The replacement fund lines. ids match STARTER_ASSETS where one existed, so a farm's typed figures are kept. */
export const SHEET_ASSETS: SheetAsset[] = [
  { id: 'ac', label: 'MINI-SPLIT AIR CONDITIONERS (ALL)', usd: 6411.06, years: 8, note: 'BUILD SHEET: AIR CONDITIONING 2 X 36K + 2 X 12K BTU' },
  { id: 'humidifier', label: 'HUMIDIFIER (TAC XL MISTING SYSTEM)', usd: 3127, years: 4, note: 'LAB ORDER: TAC XL MISTING SYSTEM' },
  { id: 'steam', label: 'STEAM BOX, CART AND BOILER', usd: 2740.27, years: 10, note: 'BUILD SHEET: BOILER AND STEAM BOX, STEAM TANK AND BOILER; LAB ORDER: BOILER EQUIPMENT' },
  { id: 'autoclave', label: 'ALL AMERICAN 75X STERILIZER', usd: 1320, years: 15, note: 'LAB ORDER' },
  { id: 'cookers', label: 'MEGACHEF COOKERS (ALL)', usd: 556.36, years: 4, note: 'LAB ORDER: 4 MEGACHEF 12 QT' },
  { id: 'hepa', label: 'HEPA UNITS AND FILTERS', usd: 3696.41, years: 8, note: 'LAB ORDER: HEPA FFU X2, LAB RATZ FFU, FILTER BOXES X3, MERV PRE-FILTERS; BUILD SHEET: FFU' },
  { id: 'fans', label: 'FANS, DAMPERS AND CO2 CONTROLLERS', usd: 2589.19, years: 5, note: 'LAB ORDER: AC INFINITY 4/8/10 IN, HURRICANE FANS, DAMPERS, 3 CO2 CONTROLLERS' },
  { id: 'fridges', label: 'FRIDGES', usd: 3665, years: 8, note: 'BUILD SHEET: COMMERCIAL FRIDGES 3 DOOR' },
  { id: 'generator', label: 'GENERATOR', usd: 4000, years: 10, note: 'BUILD SHEET' },
  { id: 'water', label: 'WATER TREATMENT (FILTERS, UV, RO)', usd: 0, years: 8, note: 'NOT ON THE BUILD SHEETS: TYPE THE COST WHEN THE SYSTEM IS BOUGHT' },
  { id: 'racks', label: 'SHELVING AND CARTS', usd: 6000, years: 12, note: 'LAB ORDER: ROLLING RACKS' },
  { id: 'sensors', label: 'SENSORS AND CONTROLLERS', usd: 612.79, years: 4, note: 'LAB ORDER: GOVEE PROBES X4, MADGETECH X2, TEMP CONTROLLERS X2' },
  { id: 'tools', label: 'SCALES, SEALER, LAB TOOLS', usd: 3293.68, years: 5, note: 'LAB ORDER: AMAZON TOOL AND FAN ORDER, LAB 2; BUILD SHEET: FINAL LAB ORDER, RUBBER STAMPS' },
  { id: 'rooms', label: 'CONTAINERS: DOORS, SEALS, FLOORS, INSULATION', usd: 15108.22, years: 15, note: 'BUILD SHEET: LAMINATE FLOORING, CUTOUTS AND ROOF, DOORS, RESIN FLOORING' },
  { id: 'lights', label: 'LIGHTS (16 UNITS)', usd: 712.8, years: 5, note: 'LAB ORDER: LIGHT UNITS X16' },
  { id: 'bagger', label: 'THOR BAGGER, PRE-PUMP AND IMPULSE SEALER', usd: 2306.49, years: 8, note: 'LAB ORDER' },
  { id: 'electrical', label: 'ELECTRICAL: METER, FEEDER, PANEL, WIRING', usd: 9752.06, years: 25, note: 'BUILD SHEET: ELECTRIC' },
  { id: 'containers', label: 'SHIPPING CONTAINERS (THE BOXES)', usd: 13827.19, years: 25, note: 'BUILD SHEET: CONTAINERS' },
  { id: 'freight', label: 'SHIPPING EQUIPMENT TO COSTA RICA', usd: 3966.29, years: 8, note: 'LAB ORDER: DELIVERY. REPLACED KIT HAS TO BE SHIPPED AGAIN' },
  { id: 'market', label: 'MARKET STAND, COOLERS AND CRATES', usd: 3000, years: 5, note: 'BUILD SHEET: FARMERS MARKET MATERIALS, COOLERS, PACKAGING' },
]

/** Colones for a sheet line, rounded to the nearest ₡1,000. */
export const sheetCrc = (a: SheetAsset, fx: number = SHEET_FX) => Math.round((a.usd * fx) / 1000) * 1000

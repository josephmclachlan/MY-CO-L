import { useMemo } from 'react'
import { useTable } from './StoreContext'
import { useRecords } from './useRecords'
import { useLedger } from './useLedger'
import { useSensorSettings } from './useSensors'
import { useNow } from './useFacility'
import { useFx } from './useFx'
import { indexReadings, type Reading } from '../lib/sensors'
import { farmDay, type PowerCut } from '../lib/facility'
import { MIX_TABLE, buildRuns, type SubstrateMix } from '../lib/runs'
import type { GrainRun } from '../lib/xeno'
import type { Sale } from '../lib/trade'
import type { WasteEntry } from '../lib/money'

/** Every table RUN TRENDS reads, and the run book built from them (one run per block lot). */
export function useRuns() {
  const r = useRecords()
  const led = useLedger()
  const grainRuns = useTable<GrainRun>('grain_runs')
  const mixes = useTable<SubstrateMix>(MIX_TABLE)
  const sales = useTable<Sale>('sales')
  const waste = useTable<WasteEntry>('waste_log')
  const readings = useTable<Reading>('sensor_readings')
  const cuts = useTable<PowerCut>('power_cuts')
  const sensorSettings = useSensorSettings()
  const fx = useFx()
  // Runs change by the day; a 10-minute tick keeps "today" right without redrawing all the time.
  const now = useNow(600000)
  const today = farmDay(now)
  const idx = useMemo(() => indexReadings(readings), [readings])
  const book = useMemo(
    () =>
      buildRuns({
        recs: r.recs, losses: r.losses, harvests: r.harvests, strains: r.strains, grainRuns, cooks: r.cooks, mixes, sales, waste,
        readings: idx, sensorSettings, cuts, ledger: led.ledger, fxRate: fx.rate, today, now,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [r.recs, r.losses, r.harvests, r.strains, grainRuns, r.cooks, mixes, sales, waste, idx, sensorSettings, cuts, led.ledger, fx.rows, today],
  )
  return { ...book, mixes, sales, waste, harvests: r.harvests, cooks: r.cooks, practice: r.practice, plan: led.plan, today, now }
}
export type RunsData = ReturnType<typeof useRuns>

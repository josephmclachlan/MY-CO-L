// Plain calendar-day sums with no other imports, so the farm schedule and the ramp can use them without pulling
// in the species files (which read the crop plan, which reads the schedule).

/** YYYY-MM-DD plus n days. */
export function addDays(s: string, n: number): string {
  const d = new Date(`${s.slice(0, 10)}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

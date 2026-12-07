import { SPECIES } from '../data/species'
import { sentence } from './plain'

// Species colours and two-letter codes for Daily (spec 2: species badges). Fixed order, never re-sorted.
// Checked for contrast with white text (4.9:1 or better) and for colour-blind separation.
const LOOK: Record<string, { code: string; color: string }> = {
  'lions-mane': { code: 'LM', color: '#1F6FCB' },
  'blue-oyster': { code: 'BO', color: '#008060' },
  'phoenix-oyster': { code: 'PH', color: '#5B4AC4' },
  'golden-oyster': { code: 'GO', color: '#8A6100' },
  'pink-oyster': { code: 'PK', color: '#C2306B' },
  'turkey-tail': { code: 'TT', color: '#8A4A12' },
}
export const SPECIES_ORDER = Object.keys(LOOK)
const OTHER = '#56606A'

export function speciesLook(key: string | null | undefined): { code: string; color: string; name: string } {
  const k = key ?? ''
  const s = SPECIES.find((x) => x.id === k)
  const name = s ? sentence(s.name) : k ? sentence(k.replace(/-/g, ' ').toUpperCase()) : 'Unknown'
  const look = LOOK[k]
  if (look) return { ...look, name }
  const code = (s?.name ?? k).replace(/[^A-Za-z ]/g, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?'
  return { code, color: OTHER, name }
}

/** Sort species keys in the fixed badge order, others after by name. */
export function bySpeciesOrder(a: string, b: string): number {
  const ia = SPECIES_ORDER.indexOf(a)
  const ib = SPECIES_ORDER.indexOf(b)
  if (ia >= 0 && ib >= 0) return ia - ib
  if (ia >= 0) return -1
  if (ib >= 0) return 1
  return a.localeCompare(b)
}

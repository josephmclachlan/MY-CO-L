// The Money payment-method filter, shared by both faces and every Money screen on this device (localStorage).
import { useSyncExternalStore } from 'react'
import { cleanSources, type PaySource } from '../lib/paymethod'

const KEY = 'mycol.money.source.v1'
const subs = new Set<() => void>()
let cache: PaySource[] | null = null

function read(): PaySource[] {
  if (cache) return cache
  try {
    cache = cleanSources(JSON.parse(localStorage.getItem(KEY) ?? '[]'))
  } catch {
    cache = []
  }
  return cache
}

export function setSaleSource(sel: PaySource[]): void {
  cache = cleanSources(sel)
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    // Private windows can block storage: the filter still works until the page closes.
  }
  subs.forEach((f) => f())
}

export function toggleSaleSource(cur: PaySource[], p: PaySource): void {
  setSaleSource(cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p])
}

export function useSaleSource(): PaySource[] {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    read,
    read,
  )
}

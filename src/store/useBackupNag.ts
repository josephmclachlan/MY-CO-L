import { useSyncExternalStore } from 'react'
import { backupNag } from '../lib/dataExport'

/** The backup reminder text, refreshed when a backup is made. */
let nagVer = 0
const nagSubs = new Set<() => void>()
export const bumpNag = () => {
  nagVer++
  for (const f of nagSubs) f()
}
export function useNag() {
  useSyncExternalStore((f) => (nagSubs.add(f), () => void nagSubs.delete(f)), () => nagVer)
  return backupNag()
}


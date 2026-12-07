// Switching between the two faces of the app (Terminal and Daily) keeps your place.
// The face being left writes the station it was on here; the face that opens reads it once.
// sessionStorage: it only has to survive the switch, not a restart.

const KEY = 'mycol.face.goto'

/** Remember the station (an id from src/nav/decks.ts) to open after the switch. */
export function setGoto(stationId: string | null | undefined): void {
  try {
    if (stationId) sessionStorage.setItem(KEY, stationId)
    else sessionStorage.removeItem(KEY)
  } catch {
    // Private windows can block storage: the other face simply opens on its home page.
  }
}

/** The station to open, read once. */
export function takeGoto(): string | null {
  try {
    const v = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    return v
  } catch {
    return null
  }
}

/** Is a switch waiting? (Read without taking it: the Terminal skips its power-on screen when it is.) */
export function hasGoto(): boolean {
  try {
    return sessionStorage.getItem(KEY) !== null
  } catch {
    return false
  }
}

import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULTS, DEFAULTS_ROUND, loadSettings } from './settings'

describe('settings', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('starts the screen and the wireframes at 100% brightness', () => {
    expect(DEFAULTS.look.brightness).toBe(1)
    expect(DEFAULTS.look.models).toBe(1)
  })

  it('fills in the brightness sliders for settings saved before they existed, and keeps the rest', () => {
    const store = new Map([['mycol.settings.v1', JSON.stringify({ look: { theme: 'SODIUM', clean: false }, sound: { enabled: false }, defaultsRound: 2 })]])
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
    const s = loadSettings()
    expect(s.look.theme).toBe('SODIUM')
    expect(s.look.clean).toBe(false)
    expect(s.look.brightness).toBe(1)
    expect(s.look.models).toBe(1)
    expect(s.sound.enabled).toBe(false)
    expect(s.sound.master).toBe(DEFAULTS.sound.master)
  })
  it('opens in Daily, with the Terminal CLEAN and blue, on a new device (Joseph, 8 Dec 2026)', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
    const s = loadSettings()
    expect(s.face).toBe('DAILY')
    expect(s.look.theme).toBe('CRYO')
    expect(s.look.clean).toBe(true)
  })

  it('moves a device saved before those defaults over once, keeping its other choices', () => {
    const store = new Map([['mycol.settings.v1', JSON.stringify({ face: 'TERMINAL', look: { theme: 'PHOSPHOR', clean: false, brightness: 1.2 }, sound: { master: 0.2 } })]])
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
    const s = loadSettings()
    expect(s.face).toBe('DAILY')
    expect(s.look.theme).toBe('CRYO')
    expect(s.look.clean).toBe(true)
    expect(s.look.brightness).toBe(1.2)
    expect(s.sound.master).toBe(0.2)
    expect(s.defaultsRound).toBe(DEFAULTS_ROUND)
  })

  it('keeps what the device chose after taking the new defaults', () => {
    const store = new Map([['mycol.settings.v1', JSON.stringify({ face: 'TERMINAL', look: { theme: 'PHOSPHOR', clean: false }, defaultsRound: DEFAULTS_ROUND })]])
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
    const s = loadSettings()
    expect(s.face).toBe('TERMINAL')
    expect(s.look.theme).toBe('PHOSPHOR')
    expect(s.look.clean).toBe(false)
  })
})

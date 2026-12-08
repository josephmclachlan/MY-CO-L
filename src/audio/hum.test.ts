// The constant background hum is gone by default (Joseph, 8 Dec 2026).
// A fake Web Audio context counts which steady sources are running, so these
// tests check what would actually be heard, not just the settings values.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULTS, loadSettings, saveSettings } from '../settings/settings'
import type { SoundSettings } from '../settings/settings'
import { SoundEngine } from './engine'

class Param {
  value = 0
  setTargetAtTime(v: number) {
    this.value = v
  }
  cancelScheduledValues() {}
  setValueAtTime(v: number) {
    this.value = v
  }
  linearRampToValueAtTime(v: number) {
    this.value = v
  }
  exponentialRampToValueAtTime(v: number) {
    this.value = v
  }
}
class Node {
  connect<T>(n: T): T {
    return n
  }
  disconnect() {}
}
let running = 0
class Source extends Node {
  started = false
  frequency = new Param()
  detune = new Param()
  playbackRate = new Param()
  type = ''
  buffer: unknown = null
  loop = false
  start() {
    this.started = true
    running++
  }
  stop() {
    if (this.started) running--
    this.started = false
  }
}
class Gain extends Node {
  gain = new Param()
}
class Filter extends Node {
  type = ''
  frequency = new Param()
  Q = new Param()
  gain = new Param()
}
class Comp extends Node {
  threshold = new Param()
  ratio = new Param()
  knee = new Param()
  attack = new Param()
  release = new Param()
}
class FakeCtx {
  state = 'running'
  currentTime = 0
  sampleRate = 8000
  destination = new Node()
  onstatechange: (() => void) | null = null
  createGain() {
    return new Gain()
  }
  createOscillator() {
    return new Source()
  }
  createBufferSource() {
    return new Source()
  }
  createBiquadFilter() {
    return new Filter()
  }
  createDynamicsCompressor() {
    return new Comp()
  }
  createBuffer(_c: number, len: number) {
    return { getChannelData: () => new Float32Array(len) }
  }
  resume() {
    return Promise.resolve()
  }
}

const humNodes = (e: SoundEngine) => (e as unknown as { humNodes: unknown[] }).humNodes.length
const ambNodes = (e: SoundEngine) => (e as unknown as { ambienceNodes: unknown[] }).ambienceNodes.length
const bus = (e: SoundEngine) => (e as unknown as { bus: Record<string, Gain> }).bus

beforeEach(() => {
  running = 0
  vi.stubGlobal('window', { AudioContext: FakeCtx, setTimeout, clearTimeout, setInterval, clearInterval })
  vi.stubGlobal('AudioScheduledSourceNode', Source)
})
afterEach(() => vi.unstubAllGlobals())

const fresh = (s: Partial<SoundSettings> = {}) => {
  const e = new SoundEngine({ ...DEFAULTS.sound, ...s })
  void e.unlock()
  running = 0 // ignore the one-shot silent sample that unlocks iPhone audio
  return e
}

describe('room hum (off by default)', () => {
  it('defaults: sound on, clacky typing kept, hum and ambience off', () => {
    expect(DEFAULTS.sound.enabled).toBe(true)
    expect(DEFAULTS.sound.typingVoice).toBe('CLACK')
    expect(DEFAULTS.sound.humOn).toBe(false)
    expect(DEFAULTS.sound.ambienceOn).toBe(false)
    expect(DEFAULTS.sound.hum).toBe(0.3) // the level is kept for anyone who turns it back on
  })

  it('mock trial: with default settings nothing steady plays after sound unlocks', () => {
    const e = fresh()
    expect(humNodes(e)).toBe(0)
    expect(ambNodes(e)).toBe(0)
    expect(running).toBe(0)
    expect(bus(e).hum.gain.value).toBe(0)
    // other layers still at their normal levels (expected = level x layer scale)
    expect(bus(e).typing.gain.value).toBeGreaterThan(0)
    expect(bus(e).drone.gain.value).toBeCloseTo(0.35 * 0.07)
  })

  it('the hum comes back only when switched on, and stops again when switched off', () => {
    const e = fresh()
    e.apply({ ...DEFAULTS.sound, humOn: true })
    expect(humNodes(e)).toBeGreaterThan(0)
    expect(running).toBe(5) // 3 tones + LFO + noise bed
    expect(bus(e).hum.gain.value).toBeCloseTo(0.3 * 0.09)
    e.apply({ ...DEFAULTS.sound, humOn: false })
    expect(humNodes(e)).toBe(0)
    expect(running).toBe(0)
    expect(bus(e).hum.gain.value).toBe(0)
  })

  it('history: settings saved before this change (no humOn) load with the hum OFF, other choices kept', () => {
    const store = new Map([['mycol.settings.v1', JSON.stringify({ sound: { enabled: true, hum: 0.8, typing: 0.2, typingVoice: 'BLIP' } })]])
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
    const s = loadSettings()
    expect(s.sound.humOn).toBe(false)
    expect(s.sound.hum).toBe(0.8)
    expect(s.sound.typing).toBe(0.2)
    expect(s.sound.typingVoice).toBe('BLIP')
    // a device that turns it on keeps it on across a reload
    saveSettings({ ...s, sound: { ...s.sound, humOn: true } })
    expect(loadSettings().sound.humOn).toBe(true)
  })

  it('stress: 5,000 random setting changes never leave a hum playing unless sound AND hum are on', () => {
    const e = fresh()
    let s: SoundSettings = { ...DEFAULTS.sound }
    for (let i = 0; i < 5000; i++) {
      const r = Math.random()
      if (r < 0.3) s = { ...s, humOn: !s.humOn }
      else if (r < 0.5) s = { ...s, enabled: !s.enabled }
      else if (r < 0.65) s = { ...s, ambienceOn: !s.ambienceOn }
      else if (r < 0.85) s = { ...s, hum: Math.random() }
      else s = { ...s, master: Math.random() }
      e.apply(s)
      const humOn = s.enabled && s.humOn
      expect(humNodes(e) > 0).toBe(humOn)
      expect(ambNodes(e) > 0).toBe(s.enabled && s.ambienceOn)
      if (!s.humOn) expect(bus(e).hum.gain.value).toBe(0)
    }
    e.apply({ ...s, humOn: false, ambienceOn: false })
    expect(running).toBe(0)
  })
})

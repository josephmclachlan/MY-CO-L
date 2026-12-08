import { normLang } from '../lib/i18n'
// Every adjustable look and sound value lives here, with its default.
// Settings are saved on this device (localStorage), so phone and laptop can be
// tuned differently: a phone speaker wants different levels than a laptop.

export type ThemeName = 'PHOSPHOR' | 'CRYO' | 'SODIUM' | 'ALERT' | 'SPORE'
export const THEMES: ThemeName[] = ['PHOSPHOR', 'CRYO', 'SODIUM', 'ALERT', 'SPORE']

export type DataFont = 'SHARE TECH MONO' | 'VT323'
export type SoundMode = 'CHATTER' | 'TICK'
export type TypingVoice = 'CLACK' | 'BLIP'

export interface LookSettings {
  theme: ThemeName
  dataFont: DataFont
  clean: boolean // sunlight mode: no glow, no scanlines, no curve, no flicker
  strength: number // 0..1 master for every screen effect
  glow: number // 0..1
  scanlines: number // 0..1
  curve: number // 0..1
  flicker: number // 0..1
  noise: number // 0..1 grain and faint streaks
  brightness: number // 0.6..1.5 the whole screen (1 = as designed)
  models: number // 0.5..2 the species wireframes only (1 = the default drawing)
  textSize: number // 0.85..1.3 multiplier
  typeSpeed: number // characters per second for normal output
}

export interface SoundSettings {
  enabled: boolean
  mode: SoundMode
  typingVoice: TypingVoice // CLACK = keyboard, typewriter and printer; BLIP = electronic
  master: number // 0..1
  typing: number // blip per character
  chatter: number // data bursts locked to data animations
  drone: number // two-tone drone while a screen is working
  hum: number // quiet room hum (only while humOn)
  humOn: boolean // off by default (Joseph, 8 Dec 2026: no constant background hum)
  signals: number // confirm beep, chirps, swoop, whoosh, alarm
  warble: number // processing warble
  glitch: number // rare dropouts and crackle, only while text prints
  ambience: number // optional room rumble and air hiss
  ambienceOn: boolean // off by default (phone speakers)
  glitchOn: boolean
}

export interface Settings {
  look: LookSettings
  sound: SoundSettings
  /** Screen language for this device. */
  lang: 'EN' | 'ES'
  /** Glove mode: big buttons and the number pad. */
  glove: boolean
  bootSeen: boolean // after the first full boot, the boot can be skipped
  fullBoot: boolean // always play the whole boot sequence
  /** Which face this device opens: the CRT Terminal or the plain Daily app. Same data either way. */
  face: Face
  /**
   * Which set of defaults this device has taken (DEFAULTS_ROUND). Joseph, 8 Dec 2026: the app opens in Daily,
   * and the Terminal starts CLEAN on the blue CRYO screen. A device saved before that takes the new defaults
   * once; after that, whatever is chosen on the device stays.
   */
  defaultsRound: number
}

/** Bumped when the defaults change in a way every device should take once (see Settings.defaultsRound). */
export const DEFAULTS_ROUND = 2

/** The two faces of the app (src/daily is DAILY). A device setting: no record, no migration. */
export type Face = 'TERMINAL' | 'DAILY'

export const DEFAULTS: Settings = {
  look: {
    theme: 'CRYO',
    dataFont: 'SHARE TECH MONO',
    clean: true,
    strength: 0.7,
    glow: 0.6,
    scanlines: 0.5,
    curve: 0.5,
    flicker: 0.25,
    noise: 0.3,
    brightness: 1,
    models: 1,
    textSize: 1,
    typeSpeed: 14,
  },
  sound: {
    enabled: true,
    mode: 'CHATTER',
    typingVoice: 'CLACK',
    master: 0.5,
    typing: 0.55,
    chatter: 0.45,
    drone: 0.35,
    hum: 0.3,
    humOn: false,
    signals: 0.55,
    warble: 0.4,
    glitch: 0.35,
    ambience: 0.4,
    ambienceOn: false,
    glitchOn: true,
  },
  lang: 'EN',
  glove: false,
  bootSeen: false,
  fullBoot: false,
  face: 'DAILY',
  defaultsRound: DEFAULTS_ROUND,
}

const KEY = 'mycol.settings.v1'

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return structuredClone(DEFAULTS)
    const saved = JSON.parse(raw) as Partial<Settings>
    // Saved before the 8 Dec 2026 defaults: take them once (Daily first, Terminal CLEAN and blue).
    const fresh = saved.defaultsRound !== DEFAULTS_ROUND
    const look = { ...DEFAULTS.look, ...(saved.look ?? {}) }
    if (fresh) {
      look.theme = DEFAULTS.look.theme
      look.clean = DEFAULTS.look.clean
    }
    return {
      ...DEFAULTS,
      ...saved,
      lang: normLang(saved.lang),
      glove: saved.glove === true,
      face: fresh ? DEFAULTS.face : saved.face === 'TERMINAL' ? 'TERMINAL' : 'DAILY',
      look,
      sound: { ...DEFAULTS.sound, ...(saved.sound ?? {}) },
      defaultsRound: DEFAULTS_ROUND,
    }
  } catch {
    return structuredClone(DEFAULTS)
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // Private windows can block storage. The app still works; it just forgets.
  }
}

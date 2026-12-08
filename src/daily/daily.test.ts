import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { STATIONS } from '../nav/decks'
import { PAGES, SECTIONS, pageByStation } from './nav/dailyMap'
import { plain } from './plain'
import { isKnownPage, sectionOfPage } from './nav/route'

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]))

describe('Daily map', () => {
  it('gives every Terminal station exactly one home in Daily', () => {
    for (const s of STATIONS) expect(PAGES.filter((p) => p.station === s.id), s.id).toHaveLength(1)
    expect(PAGES.filter((p) => !p.daily)).toHaveLength(STATIONS.length)
  })
  it('names only real stations and real sections', () => {
    const ids = new Set(STATIONS.map((s) => s.id))
    const secs = new Set(SECTIONS.map((s) => s.id))
    for (const p of PAGES) {
      // A Daily-only page has an id of its own that no Terminal station uses.
      expect(ids.has(p.station), p.station).toBe(!p.daily)
      expect(secs.has(p.section), p.station).toBe(true)
    }
  })
  it('covers every station tab in the Terminal with a Daily tab or leaves it to the whole page', () => {
    for (const s of STATIONS) {
      const p = pageByStation(s.id)!
      if (!p.tabs || !s.tabs) continue
      const covered = new Set(p.tabs.flatMap((t) => t.terminal.map((x) => x.toUpperCase())))
      for (const t of s.tabs) expect(covered.has(String(t).toUpperCase()), `${s.id} ${t}`).toBe(true)
    }
  })
  it('knows its own page ids', () => {
    expect(isKnownPage('today')).toBe(true)
    expect(isKnownPage('sec:grow')).toBe(true)
    expect(isKnownPage('sec:nowhere')).toBe(false)
    expect(isKnownPage('nowhere')).toBe(false)
    expect(sectionOfPage('owed')).toBe('sell')
    expect(sectionOfPage('sec:money')).toBe('money')
    expect(isKnownPage('flow')).toBe(true)
    expect(sectionOfPage('improve')).toBe('today')
  })
})

describe('Daily controls', () => {
  it('never uses a system select, date, time, month or number control (the iPhone wheel rule)', () => {
    const bad = /<select|type="date"|type="time"|type="month"|type="number"|type="datetime-local"/
    for (const f of files(join(__dirname))) {
      if (!/\.tsx?$/.test(f) || f.endsWith('.test.ts')) continue
      expect(bad.test(readFileSync(f, 'utf8')), f).toBe(false)
    }
  })
})

describe('plain words', () => {
  it('turns Terminal capitals into sentence case and keeps codes', () => {
    expect(plain('MOVE LM1201 TO FRUITING // DAY 18')).toBe('Move LM1201 to fruiting · Day 18')
    expect(plain('TYPE THE KG SOLD.')).toMatch(/^Type the kg sold\.$/)
  })
  it('keeps names of more than one word and short codes', () => {
    expect(plain('TWO FLUSHES AT CAP N STEM.')).toBe('Two flushes at Cap n Stem.')
    expect(plain('RO MEMBRANE, CLEANING AND PPE')).toBe('RO membrane, cleaning and PPE')
  })
})

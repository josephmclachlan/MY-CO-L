// RUN TRENDS statistics against hand-worked numbers and the published critical values of r and t.
import { describe, expect, it } from 'vitest'
import { MIN_GROUP, MIN_RUNS, bandOf, betaInc, groupMeans, linFit, linkOf, lnGamma, mean, median, oddsText, pOfR, sd, tTwoSided } from './runstats'

describe('the building blocks', () => {
  it('ln gamma: whole numbers are factorials, a half is root pi', () => {
    expect(lnGamma(1)).toBeCloseTo(0, 10)
    expect(lnGamma(5)).toBeCloseTo(Math.log(24), 10)
    expect(lnGamma(11)).toBeCloseTo(Math.log(3628800), 9)
    expect(lnGamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 10)
    expect(lnGamma(1.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI) / 2), 10)
  })
  it('incomplete beta: closed forms', () => {
    for (const x of [0, 0.1, 0.37, 0.5, 0.9, 1]) expect(betaInc(1, 1, x)).toBeCloseTo(x, 10) // uniform
    expect(betaInc(2, 2, 0.5)).toBeCloseTo(0.5, 10)
    // a=2, b=3: I = x^2 (6 - 8x + 3x^2). x = 0.4 -> 0.16 x 3.28 = 0.5248
    expect(betaInc(2, 3, 0.4)).toBeCloseTo(0.5248, 10)
    // a=1: I = 1 - (1-x)^b. b = 4, x = 0.3 -> 1 - 0.2401 = 0.7599
    expect(betaInc(1, 4, 0.3)).toBeCloseTo(0.7599, 10)
    expect(betaInc(3, 2, -1)).toBe(0)
    expect(betaInc(3, 2, 2)).toBe(1)
  })
  it('t distribution: closed forms for 1, 2 and 3 degrees of freedom', () => {
    // df 1: p = 1 - (2/pi) atan(t)
    expect(tTwoSided(1, 1)).toBeCloseTo(0.5, 10)
    expect(tTwoSided(12.7062, 1)).toBeCloseTo(0.05, 5)
    // df 2: p = 1 - t / sqrt(2 + t^2). t = 2 -> 1 - 2/sqrt(6) = 0.183503
    expect(tTwoSided(2, 2)).toBeCloseTo(1 - 2 / Math.sqrt(6), 10)
    // df 3: F(t) = 1/2 + (1/pi)[(t/sqrt3)/(1 + t^2/3) + atan(t/sqrt3)]
    const t = 2.3094010767585034
    const F = 0.5 + (1 / Math.PI) * ((t / Math.sqrt(3)) / (1 + (t * t) / 3) + Math.atan(t / Math.sqrt(3)))
    expect(tTwoSided(t, 3)).toBeCloseTo(2 * (1 - F), 10)
    expect(tTwoSided(0, 7)).toBe(1)
    expect(tTwoSided(-2.5, 9)).toBeCloseTo(tTwoSided(2.5, 9), 12)
  })
  it('t distribution: the table values every statistics book prints (two-sided 0.05)', () => {
    expect(tTwoSided(2.228, 10)).toBeCloseTo(0.05, 3)
    expect(tTwoSided(2.086, 20)).toBeCloseTo(0.05, 3)
    expect(tTwoSided(3.169, 10)).toBeCloseTo(0.01, 3)
    expect(tTwoSided(1.96, 1e6)).toBeCloseTo(0.05, 3)
  })
  it('chance value of r: the critical values of the correlation coefficient', () => {
    // two-sided 0.05: n=5 r=0.8783, n=10 r=0.6319, n=20 r=0.4438, n=30 r=0.3610. 0.01: n=10 r=0.7646
    expect(pOfR(0.8783, 5)).toBeCloseTo(0.05, 3)
    expect(pOfR(0.6319, 10)).toBeCloseTo(0.05, 3)
    expect(pOfR(0.4438, 20)).toBeCloseTo(0.05, 3)
    expect(pOfR(0.361, 30)).toBeCloseTo(0.05, 3)
    expect(pOfR(0.7646, 10)).toBeCloseTo(0.01, 3)
    expect(pOfR(-0.6319, 10)).toBeCloseTo(pOfR(0.6319, 10) as number, 12)
    expect(pOfR(1, 8)).toBe(0)
    expect(pOfR(0, 8)).toBe(1)
    expect(pOfR(0.9, 2)).toBeNull() // two points always make a perfect line: it means nothing
  })
  it('mean, sd, median', () => {
    expect(mean([])).toBeNull()
    expect(mean([2, 4, 9])).toBe(5)
    expect(sd([5])).toBeNull()
    // 2, 4, 4, 4, 5, 5, 7, 9: mean 5, sum of squares 32, / 7 = 4.571428, root = 2.13809
    expect(sd([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138089935, 8)
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
    expect(median([])).toBeNull()
  })
})

describe('straight-line fit, hand-worked', () => {
  it('a perfect line', () => {
    const f = linFit([{ x: 1, y: 2 }, { x: 2, y: 4 }, { x: 3, y: 6 }])!
    expect(f.slope).toBeCloseTo(2, 12)
    expect(f.intercept).toBeCloseTo(0, 12)
    expect(f.r).toBeCloseTo(1, 12)
    expect(f.p).toBe(0)
  })
  it('five runs: x 1..5, y 2 1 4 3 5 -> slope 0.8, intercept 0.6, r 0.8, chance 0.104', () => {
    // mean x 3, mean y 3. Sxx 10, Syy 10, Sxy 8. slope 8/10, intercept 3 - 0.8 x 3, r 8/10.
    // t = 0.8 sqrt(3 / 0.36) = 2.3094, df 3 -> p = 0.10408 (closed form above).
    const f = linFit([1, 2, 3, 4, 5].map((x, i) => ({ x, y: [2, 1, 4, 3, 5][i] })))!
    expect(f.n).toBe(5)
    expect(f.slope).toBeCloseTo(0.8, 12)
    expect(f.intercept).toBeCloseTo(0.6, 12)
    expect(f.r).toBeCloseTo(0.8, 12)
    expect(f.p).toBeCloseTo(0.10408, 4)
    expect(f.meanX).toBe(3)
    expect(f.meanY).toBe(3)
  })
  it('a falling line has a negative slope and r', () => {
    const f = linFit([{ x: 58, y: 95 }, { x: 60, y: 90 }, { x: 62, y: 80 }, { x: 64, y: 78 }, { x: 66, y: 70 }, { x: 68, y: 61 }])!
    expect(f.slope as number).toBeLessThan(0)
    expect(f.r as number).toBeLessThan(-0.98)
    expect(f.p as number).toBeLessThan(0.001)
  })
  it('no spread: every x the same gives no line; every y the same gives a flat line and no r', () => {
    const sameX = linFit([{ x: 60, y: 80 }, { x: 60, y: 90 }, { x: 60, y: 100 }])!
    expect(sameX.slope).toBeNull()
    expect(sameX.r).toBeNull()
    expect(sameX.p).toBeNull()
    const sameY = linFit([{ x: 58, y: 80 }, { x: 60, y: 80 }, { x: 62, y: 80 }])!
    expect(sameY.slope).toBeCloseTo(0, 12)
    expect(sameY.r).toBeNull()
    // float dust is not a spread
    expect(linFit([{ x: 60, y: 1 }, { x: 60.0000000001, y: 2 }, { x: 60, y: 3 }])!.slope).toBeNull()
  })
  it('junk points are dropped; nothing at all gives null', () => {
    expect(linFit([])).toBeNull()
    expect(linFit([{ x: NaN, y: 1 }, { x: 1, y: Infinity }])).toBeNull()
    expect(linFit([{ x: 1, y: 1 }, { x: NaN, y: 5 }, { x: 2, y: 2 }])!.n).toBe(2)
  })
  it('the fit does not care about units: shifting or scaling x and y keeps r and the chance value', () => {
    const pts = [{ x: 58, y: 71 }, { x: 60.5, y: 88 }, { x: 61, y: 79 }, { x: 63, y: 97 }, { x: 64.5, y: 91 }, { x: 66, y: 104 }]
    const a = linFit(pts)!
    const b = linFit(pts.map((p) => ({ x: p.x * 1.8 + 32, y: p.y * 1000 - 7 })))!
    expect(b.r).toBeCloseTo(a.r as number, 10)
    expect(b.p).toBeCloseTo(a.p as number, 10)
  })
})

describe('reading a fit in plain words', () => {
  const line = (n: number, noise: number[]) => linFit(Array.from({ length: n }, (_, i) => ({ x: i, y: i + (noise[i] ?? 0) })))
  it('never judges fewer than 5 runs, however perfect the line', () => {
    expect(MIN_RUNS).toBe(5)
    const four = linkOf(line(4, []))
    expect(four.level).toBe('TOO FEW')
    expect(four.need).toBe(1)
    expect(linkOf(null)).toMatchObject({ level: 'TOO FEW', n: 0, need: 5 })
    expect(linkOf(line(5, [])).level).toBe('LIKELY')
  })
  it('likely under 1 in 20, possible under 1 in 10, else no clear link', () => {
    // n = 10 at the table values: r 0.6319 is the 0.05 line, r 0.5494 the 0.10 line.
    const at = (r: number) => linkOf({ n: 10, slope: 1, intercept: 0, r, p: pOfR(r, 10), meanX: 0, meanY: 0 })
    expect(at(0.7).level).toBe('LIKELY')
    expect(at(0.7).dir).toBe('up')
    expect(at(-0.7).dir).toBe('down')
    expect(at(0.6).level).toBe('POSSIBLE')
    expect(at(0.5).level).toBe('NONE')
    expect(at(0.5).dir).toBeNull()
    // five runs need a very steep line: r 0.8 is still chance 1 in 10
    expect(linkOf(linFit([1, 2, 3, 4, 5].map((x, i) => ({ x, y: [2, 1, 4, 3, 5][i] })))).level).toBe('NONE')
  })
  it('a column that never changes is FLAT, not a link', () => {
    expect(linkOf(linFit([1, 2, 3, 4, 5, 6].map((x) => ({ x, y: 80 })))).level).toBe('FLAT')
    expect(linkOf(linFit([1, 2, 3, 4, 5, 6].map((y) => ({ x: 60, y })))).level).toBe('FLAT')
  })
  it('odds in words', () => {
    expect(oddsText(null)).toBe('-')
    expect(oddsText(0.05)).toBe('1 IN 20')
    expect(oddsText(0.104)).toBe('1 IN 10')
    expect(oddsText(0.6)).toBe('MORE THAN 1 IN 2')
    expect(oddsText(0.0004)).toBe('UNDER 1 IN 1000')
  })
})

describe('groups and bands', () => {
  it('group averages, with small groups marked', () => {
    const rows = [
      { k: 'BOUGHT', v: 90 }, { k: 'BOUGHT', v: 100 }, { k: 'BOUGHT', v: 95 },
      { k: 'OWN', v: 80 }, { k: 'OWN', v: 70 },
      { k: null, v: 500 }, { k: 'OWN', v: null },
    ]
    const g = groupMeans(rows, (r) => r.k, (r) => r.v)
    const bought = g.find((x) => x.key === 'BOUGHT')!
    const own = g.find((x) => x.key === 'OWN')!
    expect(g.length).toBe(2)
    expect(bought).toMatchObject({ n: 3, mean: 95, min: 90, max: 100, few: false })
    expect(bought.sd).toBeCloseTo(5, 10)
    expect(own).toMatchObject({ n: 2, mean: 75, few: true })
    expect(MIN_GROUP).toBe(3)
  })
  it('bands: a value on the line belongs to the band above it', () => {
    expect(bandOf(60, 2)).toMatchObject({ lo: 60, hi: 62, key: '60 TO 62' })
    expect(bandOf(61.99, 2).key).toBe('60 TO 62')
    expect(bandOf(59.99, 2).key).toBe('58 TO 60')
    expect(bandOf(0.3, 0.1).key).toBe('0.3 TO 0.4') // 0.3 / 0.1 is 2.9999999999999996 in floating point
    expect(bandOf(0.92, 0.1).key).toBe('0.9 TO 1.0')
    expect(bandOf(-0.5, 1).key).toBe('-1 TO 0')
    expect(bandOf(12345, 10000).key).toBe('10000 TO 20000')
    expect(bandOf(5, 0).key).toBe('5 TO 6')
  })
})

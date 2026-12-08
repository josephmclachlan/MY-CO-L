// Daily charts (spec 4.5): one job and one axis per chart, hairline grid, text in ink or grey, a read-out
// line for the value under the pointer or finger, a "show as table" switch and CSV export on the cards.
// Bars rise and lines trace once; nothing moves under reduced motion (the CSS switches it off).

import { useState, type ReactNode } from 'react'
import { niceTicks, shortNum, useWidth } from '../../components/Charts'
import { Btn } from './kit'
import { Icon } from './icons'
import { csvDownload } from './csv'

const GRID = '#EEF0EC'
/** Axis ticks that always reach past the tallest value, so no bar or line runs off the top of the plot. */
function ticksOver(lo: number, hi: number, n = 3): number[] {
  const t = niceTicks(lo, hi, n)
  if (t.length < 2) return t
  const step = t[1] - t[0]
  while (t[t.length - 1] < hi - step * 1e-6) t.push(Math.round((t[t.length - 1] + step) / step) * step)
  while (t[0] > lo + step * 1e-6) t.unshift(Math.round((t[0] - step) / step) * step)
  return t
}
const AXIS_W = 44

export interface Bar {
  key: string
  label: string
  value: number
  /** An ink tick on the bar: the plan or a target. */
  mark?: number | null
  /** Text for the read-out line. */
  read: string
  color?: string
}

/** Label every bar when they fit (about 52 px a label), else every nth. */
const labelEvery = (n: number, plotW: number) => Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 52))))
/** Always the last label; the others every nth, but not so close to the last that they touch. */
const showLabel = (i: number, n: number, every: number) => i === n - 1 || (i % every === 0 && n - 1 - i >= every)

/** Columns by week or month, one series. The last bar is labelled. */
export function BarChart({ bars, color, height = 200, fmt = shortNum, label, onPick }: { bars: Bar[]; color: string; height?: number; fmt?: (v: number) => string; label: string; onPick?: (b: Bar) => void }) {
  const [ref, w] = useWidth(240)
  const [hi, setHi] = useState<number | null>(null)
  const max = Math.max(1, ...bars.map((b) => Math.max(b.value, b.mark ?? 0)))
  const ticks = ticksOver(0, max, 3)
  const top = ticks[ticks.length - 1] || max
  const plotW = w - AXIS_W
  const plotH = height - 24
  const step = plotW / Math.max(1, bars.length)
  const bw = Math.min(24, step * 0.62)
  // Label every bar when they fit (about 52 px a label), else every nth, always the last.
  const every = Math.max(1, Math.ceil(bars.length / Math.max(2, Math.floor(plotW / 52))))
  const y = (v: number) => plotH - (v / top) * (plotH - 14)
  const cur = hi !== null ? bars[hi] : bars[bars.length - 1]
  return (
    <div ref={ref} style={{ width: '100%' }}>
      <div className="d-readout" aria-live="polite">
        {cur ? cur.read : ' '}
      </div>
      <svg className="d-chart" width={w} height={height} role="img" aria-label={label} onMouseLeave={() => setHi(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={AXIS_W} x2={w} y1={y(t)} y2={y(t)} stroke={GRID} />
            <text x={AXIS_W - 8} y={y(t) + 4} textAnchor="end">
              {fmt(t)}
            </text>
          </g>
        ))}
        {bars.map((b, i) => {
          const x = AXIS_W + i * step + (step - bw) / 2
          const h = Math.max(0, plotH - y(b.value))
          const last = i === bars.length - 1
          return (
            <g key={b.key} onMouseEnter={() => setHi(i)} onClick={() => (setHi(i), onPick?.(b))} style={{ cursor: onPick ? 'pointer' : undefined }}>
              <rect x={AXIS_W + i * step} y={0} width={step} height={plotH} fill="transparent" />
              {h > 0 && <path className="bar" style={{ animationDelay: `${i * 30}ms` }} d={roundTop(x, y(b.value), bw, h, 4)} fill={b.color ?? (hi === i || (hi === null && last) ? color : mix(color))} />}
              {b.mark != null && b.mark > 0 && <line x1={x - 3} x2={x + bw + 3} y1={y(b.mark)} y2={y(b.mark)} stroke="#151A18" strokeWidth={2} />}
              {(last || (i % every === 0 && bars.length - 1 - i >= every)) && (
                <text x={x + bw / 2} y={height - 6} textAnchor="middle">
                  {b.label}
                </text>
              )}
              {last && b.value > 0 && (
                <text x={x + bw / 2} y={y(b.value) - 6} textAnchor="middle" style={{ fill: '#151A18', fontWeight: 650 }}>
                  {fmt(b.value)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export interface Stack {
  key: string
  label: string
  parts: { key: string; value: number; color: string; name: string }[]
  read: string
}
/** Stacked columns, only for parts of a whole (kilos by species). */
export function StackChart({ stacks, height = 200, fmt = shortNum, label }: { stacks: Stack[]; height?: number; fmt?: (v: number) => string; label: string }) {
  const [ref, w] = useWidth(240)
  const [hi, setHi] = useState<number | null>(null)
  const max = Math.max(1, ...stacks.map((s) => s.parts.reduce((n, p) => n + p.value, 0)))
  const ticks = ticksOver(0, max, 3)
  const top = ticks[ticks.length - 1] || max
  const plotW = w - AXIS_W
  const plotH = height - 24
  const step = plotW / Math.max(1, stacks.length)
  const bw = Math.min(24, step * 0.62)
  const y = (v: number) => plotH - (v / top) * (plotH - 14)
  const cur = hi !== null ? stacks[hi] : stacks[stacks.length - 1]
  const every = labelEvery(stacks.length, plotW)
  const names = new Map<string, { name: string; color: string }>()
  for (const s of stacks) for (const p of s.parts) if (!names.has(p.key)) names.set(p.key, p)
  return (
    <div ref={ref} style={{ width: '100%' }}>
      <div className="d-legend" style={{ marginBottom: 6 }}>
        {[...names.entries()].map(([k, p]) => (
          <span key={k}>
            <i style={{ background: p.color }} />
            {p.name}
          </span>
        ))}
      </div>
      <div className="d-readout" aria-live="polite">
        {cur ? cur.read : ' '}
      </div>
      <svg className="d-chart" width={w} height={height} role="img" aria-label={label} onMouseLeave={() => setHi(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={AXIS_W} x2={w} y1={y(t)} y2={y(t)} stroke={GRID} />
            <text x={AXIS_W - 8} y={y(t) + 4} textAnchor="end">
              {fmt(t)}
            </text>
          </g>
        ))}
        {stacks.map((s, i) => {
          const x = AXIS_W + i * step + (step - bw) / 2
          let acc = 0
          return (
            <g key={s.key} onMouseEnter={() => setHi(i)} onClick={() => setHi(i)} className="bar" style={{ animationDelay: `${i * 30}ms` }}>
              <rect x={AXIS_W + i * step} y={0} width={step} height={plotH} fill="transparent" />
              {s.parts.map((p) => {
                if (p.value <= 0) return null
                const y0 = y(acc)
                acc += p.value
                const y1 = y(acc)
                return <rect key={p.key} x={x} y={y1 + 1} width={bw} height={Math.max(0, y0 - y1 - 1)} fill={p.color} opacity={hi === null || hi === i ? 1 : 0.45} />
              })}
              {showLabel(i, stacks.length, every) && (
                <text x={x + bw / 2} y={height - 6} textAnchor="middle">
                  {s.label}
                </text>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export interface Series {
  key: string
  name: string
  color: string
  values: (number | null)[]
  dashed?: boolean
  area?: boolean
}
/** Lines over the same periods, one axis. */
export function LineChart({ labels, series, height = 220, fmt = shortNum, label, refLine, zero = true, mark, legend }: { labels: string[]; series: Series[]; /** Draw the series key above the chart. */ legend?: boolean; height?: number; fmt?: (v: number) => string; label: string; refLine?: { value: number; text: string }; zero?: boolean; /** The point shown when nothing is hovered (default: the last). */ mark?: number }) {
  const [ref, w] = useWidth(240)
  const [hi, setHi] = useState<number | null>(null)
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null))
  if (refLine) all.push(refLine.value)
  const lo0 = Math.min(...all, zero ? 0 : Infinity)
  const hi0 = Math.max(...all, 1)
  const ticks = ticksOver(lo0 === Infinity ? 0 : lo0, hi0, 3)
  const lo = ticks[0]
  const top = ticks[ticks.length - 1]
  const plotW = w - AXIS_W - 12
  const plotH = height - 24
  const x = (i: number) => AXIS_W + (labels.length <= 1 ? plotW / 2 : (i / (labels.length - 1)) * plotW)
  const y = (v: number) => 8 + (plotH - 8) - ((v - lo) / (top - lo || 1)) * (plotH - 8)
  const path = (vals: (number | null)[]) => {
    let d = ''
    let pen = false
    vals.forEach((v, i) => {
      if (v === null) return (pen = false)
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`
      pen = true
    })
    return d
  }
  const at = hi ?? (mark !== undefined && mark >= 0 && mark < labels.length ? mark : labels.length - 1)
  // Label every point when they fit (about 48 px a label), else every nth, always the last.
  const every = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(plotW / 48))))
  return (
    <div ref={ref} style={{ width: '100%' }}>
      {legend && (
        <div className="d-legend" style={{ marginBottom: 6 }}>
          {series.map((s) => (
            <span key={s.key}>
              <i style={{ background: s.color, opacity: s.dashed ? 0.55 : 1 }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
      <div className="d-readout" aria-live="polite">
        {labels[at] !== undefined ? `${labels[at]}: ${series.map((s) => `${s.name} ${s.values[at] === null ? '-' : fmt(s.values[at] as number)}`).join(' · ')}` : ' '}
      </div>
      <svg
        className="d-chart"
        width={w}
        height={height}
        role="img"
        aria-label={label}
        onMouseLeave={() => setHi(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect()
          const i = Math.round(((e.clientX - r.left - AXIS_W) / plotW) * (labels.length - 1))
          setHi(Math.max(0, Math.min(labels.length - 1, i)))
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={AXIS_W} x2={w} y1={y(t)} y2={y(t)} stroke={t === 0 && lo < 0 ? '#8A938E' : GRID} />
            <text x={AXIS_W - 8} y={y(t) + 4} textAnchor="end">
              {fmt(t)}
            </text>
          </g>
        ))}
        {refLine && (
          <g>
            <line x1={AXIS_W} x2={w - 12} y1={y(refLine.value)} y2={y(refLine.value)} stroke="#151A18" strokeWidth={1.5} strokeDasharray="5 4" />
            <text x={w - 12} y={y(refLine.value) - 6} textAnchor="end" style={{ fill: '#151A18', fontWeight: 600 }}>
              {refLine.text}
            </text>
          </g>
        )}
        {series.map((s) =>
          s.area ? <path key={`${s.key}-a`} d={`${path(s.values)}L${x(s.values.length - 1)} ${y(Math.max(lo, 0))}L${x(0)} ${y(Math.max(lo, 0))}Z`} fill={s.color} opacity={0.1} /> : null,
        )}
        {series.map((s) => (
          <path key={s.key} className="line" pathLength={1} d={path(s.values)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? '0.012 0.01' : undefined} />
        ))}
        {hi !== null && <line x1={x(hi)} x2={x(hi)} y1={8} y2={plotH} stroke="#8A938E" strokeWidth={1} />}
        {series.map((s) => {
          const v = s.values[at]
          return v === null || v === undefined ? null : <circle key={`${s.key}-d`} cx={x(at)} cy={y(v)} r={4.5} fill={s.color} stroke="#fff" strokeWidth={2} />
        })}
        {labels.map((l, i) =>
          i === labels.length - 1 || (i % every === 0 && labels.length - 1 - i >= every) ? (
            <text key={i} x={x(i)} y={height - 6} textAnchor="middle">
              {l}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  )
}

/** Paired columns: money in (colour) beside money out (grey), with an optional line (break-even). */
export function PairChart({ labels, a, b, aName, bName, color, height = 220, fmt = shortNum, label, line, lineName, onPick, mark }: { labels: string[]; a: number[]; b: number[]; aName: string; bName: string; color: string; height?: number; fmt?: (v: number) => string; label: string; line?: (number | null)[]; lineName?: string; onPick?: (i: number) => void; /** The bar read out when nothing is hovered (default: the last). */ mark?: number }) {
  const [ref, w] = useWidth(240)
  const [hi, setHi] = useState<number | null>(null)
  const max = Math.max(1, ...a, ...b, ...(line ?? []).map((v) => v ?? 0))
  const ticks = ticksOver(0, max, 3)
  const top = ticks[ticks.length - 1] || max
  const plotW = w - AXIS_W
  const plotH = height - 24
  const step = plotW / Math.max(1, labels.length)
  const bw = Math.min(20, (step * 0.7) / 2)
  const every = labelEvery(labels.length, plotW)
  const y = (v: number) => plotH - (Math.max(0, v) / top) * (plotH - 14)
  const at = hi ?? (mark !== undefined && mark >= 0 && mark < labels.length ? mark : labels.length - 1)
  return (
    <div ref={ref} style={{ width: '100%' }}>
      <div className="d-readout" aria-live="polite">
        {labels[at] !== undefined ? `${labels[at]}: ${aName} ${fmt(a[at])} · ${bName} ${fmt(b[at])}${line && line[at] != null ? ` · ${lineName} ${fmt(line[at] as number)}` : ''}` : ' '}
      </div>
      <svg className="d-chart" width={w} height={height} role="img" aria-label={label} onMouseLeave={() => setHi(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={AXIS_W} x2={w} y1={y(t)} y2={y(t)} stroke={GRID} />
            <text x={AXIS_W - 8} y={y(t) + 4} textAnchor="end">
              {fmt(t)}
            </text>
          </g>
        ))}
        {labels.map((l, i) => {
          const cx = AXIS_W + i * step + step / 2
          const ha = plotH - y(a[i])
          const hb = plotH - y(b[i])
          return (
            <g key={i} onMouseEnter={() => setHi(i)} onClick={() => (setHi(i), onPick?.(i))} style={{ cursor: onPick ? 'pointer' : undefined }}>
              <rect x={AXIS_W + i * step} y={0} width={step} height={plotH} fill="transparent" />
              {ha > 0 && <path className="bar" d={roundTop(cx - bw - 1, y(a[i]), bw, ha, 3)} fill={color} opacity={hi === null || hi === i ? 1 : 0.5} />}
              {hb > 0 && <path className="bar" d={roundTop(cx + 1, y(b[i]), bw, hb, 3)} fill="#7D8782" opacity={hi === null || hi === i ? 1 : 0.5} />}
              {showLabel(i, labels.length, every) && (
                <text x={cx} y={height - 6} textAnchor="middle">
                  {l}
                </text>
              )}
            </g>
          )
        })}
        {line && (
          <path
            className="line"
            pathLength={1}
            fill="none"
            stroke="#151A18"
            strokeWidth={1.8}
            strokeDasharray="0.015 0.012"
            d={line.map((v, i) => (v === null ? '' : `${i === 0 || line[i - 1] === null ? 'M' : 'L'}${(AXIS_W + i * step + step / 2).toFixed(1)} ${y(v).toFixed(1)}`)).join('')}
          />
        )}
      </svg>
      <div className="d-legend">
        <span>
          <i style={{ background: color }} />
          {aName}
        </span>
        <span>
          <i style={{ background: '#7D8782' }} />
          {bName}
        </span>
        {line && lineName && (
          <span>
            <i style={{ background: 'transparent', borderTop: '2px dashed #151A18', height: 0, width: 14, borderRadius: 0 }} />
            {lineName}
          </span>
        )}
      </div>
    </div>
  )
}

export interface Point {
  key: string
  x: number
  y: number
  color: string
  read: string
}
/** Dots, with an optional best-fit line and a reference line (Catawba). */
export function ScatterChart({ points, xName, yName, height = 260, fit, refY, refText, onPick, picked = [], fmtX = shortNum, fmtY = shortNum, hint = 'Point at a dot to read the run. Click it to compare.' }: { hint?: string; points: Point[]; xName: string; yName: string; height?: number; fit?: { a: number; b: number } | null; refY?: number | null; refText?: string; onPick?: (p: Point) => void; picked?: string[]; fmtX?: (v: number) => string; fmtY?: (v: number) => string }) {
  const [ref, w] = useWidth(240)
  const [hi, setHi] = useState<Point | null>(null)
  if (!points.length) return <div ref={ref} className="d-empty">No finished runs with this figure yet.</div>
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y).concat(refY ?? [])
  const tx = ticksOver(Math.min(...xs), Math.max(...xs), 4)
  const ty = ticksOver(Math.min(0, ...ys), Math.max(...ys), 3)
  const plotW = w - AXIS_W - 12
  const plotH = height - 40
  const X = (v: number) => AXIS_W + ((v - tx[0]) / (tx[tx.length - 1] - tx[0] || 1)) * plotW
  const Y = (v: number) => 8 + (plotH - 8) - ((v - ty[0]) / (ty[ty.length - 1] - ty[0] || 1)) * (plotH - 8)
  return (
    <div ref={ref} style={{ width: '100%' }}>
      <div className="d-readout" aria-live="polite">
        {hi ? hi.read : hint}
      </div>
      <svg className="d-chart" width={w} height={height} role="img" aria-label={`${yName} against ${xName}`}>
        {ty.map((t) => (
          <g key={t}>
            <line x1={AXIS_W} x2={w} y1={Y(t)} y2={Y(t)} stroke={GRID} />
            <text x={AXIS_W - 8} y={Y(t) + 4} textAnchor="end">
              {fmtY(t)}
            </text>
          </g>
        ))}
        {tx.map((t) => (
          <text key={t} x={X(t)} y={plotH + 18} textAnchor="middle">
            {fmtX(t)}
          </text>
        ))}
        <text x={AXIS_W + plotW / 2} y={height - 2} textAnchor="middle" style={{ fontWeight: 600 }}>
          {xName}
        </text>
        {refY != null && (
          <g>
            <line x1={AXIS_W} x2={w - 12} y1={Y(refY)} y2={Y(refY)} stroke="#7D8782" strokeWidth={1.5} strokeDasharray="5 4" />
            <text x={w - 12} y={Y(refY) - 6} textAnchor="end">
              {refText}
            </text>
          </g>
        )}
        {fit && <line className="line" pathLength={1} x1={X(tx[0])} x2={X(tx[tx.length - 1])} y1={Y(fit.a + fit.b * tx[0])} y2={Y(fit.a + fit.b * tx[tx.length - 1])} stroke="#151A18" strokeWidth={1.5} />}
        {points.map((p) => (
          <circle key={p.key} cx={X(p.x)} cy={Y(p.y)} r={picked.includes(p.key) ? 7 : 5} fill={p.color} stroke={picked.includes(p.key) ? '#151A18' : '#fff'} strokeWidth={2} style={{ cursor: 'pointer' }} onMouseEnter={() => setHi(p)} onClick={() => (setHi(p), onPick?.(p))}>
            <title>{p.read}</title>
          </circle>
        ))}
      </svg>
    </div>
  )
}

/** Horizontal bars with the value at the end. */
export function BarList({ rows, fmt = shortNum, max }: { rows: { key: string; label: ReactNode; value: number; color: string; note?: string }[]; fmt?: (v: number) => string; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {rows.map((r, i) => (
        <div key={r.key} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div style={{ display: 'flex', gap: 8, fontSize: 14, alignItems: 'center' }}>
            <span style={{ flex: 1, minWidth: 0, fontWeight: 550 }}>{r.label}</span>
            {r.note && <span className="small muted">{r.note}</span>}
            <b className="num">{fmt(r.value)}</b>
          </div>
          <div className="d-hbar">
            <i style={{ width: `${Math.max(0, Math.min(100, (r.value / top) * 100))}%`, background: r.color, animationDelay: `${i * 60}ms` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

/** One bar in parts (the cold store by age). */
export function PartBar({ parts, label }: { parts: { key: string; value: number; color: string; name: string }[]; label: string }) {
  const total = parts.reduce((n, p) => n + p.value, 0)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div role="img" aria-label={label} style={{ display: 'flex', height: 22, borderRadius: 6, overflow: 'hidden', gap: 2, background: total ? undefined : '#ECEEEA' }}>
        {parts.map((p) => (p.value > 0 ? <i key={p.key} title={`${p.name}: ${p.value.toFixed(1)}`} style={{ flex: p.value, background: p.color, transformOrigin: 'left', animation: 'd-wide .8s var(--d-ease) both' }} /> : null))}
      </div>
      <div className="d-legend">
        {parts.map((p) => (
          <span key={p.key}>
            <i style={{ background: p.color }} />
            {p.name}
          </span>
        ))}
      </div>
    </div>
  )
}

/** A thin sparkline for a key number tile. */
export function Spark({ values, color, label }: { values: number[]; color: string; label: string }) {
  if (values.length < 2) return null
  const w = 84
  const h = 28
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * (w - 4) + 2).toFixed(1)} ${(h - 3 - ((v - lo) / (hi - lo || 1)) * (h - 6)).toFixed(1)}`).join('')
  return (
    // Shrinks with its card (viewBox) instead of running past the edge; never wider than the room it has.
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="d-chart d-spark" role="img" aria-label={label} style={{ flex: `0 1 ${w}px`, minWidth: 40, maxWidth: '100%' }}>
      <path className="line" pathLength={1} d={d} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** The "show as table" and "Export CSV" pair under a chart card's title. */
export function ChartTools({ asTable, onTable, csv }: { asTable: boolean; onTable: (v: boolean) => void; csv?: { name: string; rows: (string | number)[][] } }) {
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      <Btn sm kind="quiet" onClick={() => onTable(!asTable)}>
        {asTable ? 'Show chart' : 'Show as table'}
      </Btn>
      {csv && (
        <Btn sm kind="quiet" onClick={() => csvDownload(csv.name, csv.rows)}>
          <Icon name="export" size={16} />
          CSV
        </Btn>
      )}
    </div>
  )
}

export function MiniTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="d-table-wrap">
      <table className="d-table">
        {head.some((h) => h) && <thead>
          <tr>
            {head.map((h, i) => (
              <th key={`${i}${h}`} className={i ? 'r' : ''}>
                {h}
              </th>
            ))}
          </tr>
        </thead>}
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={j ? 'r num' : ''}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A rounded-top bar path: rounded at the data end, square at the base. */
function roundTop(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h)
  return `M${x} ${y + h}V${y + rr}Q${x} ${y} ${x + rr} ${y}H${x + w - rr}Q${x + w} ${y} ${x + w} ${y + rr}V${y + h}Z`
}
/** A paler version of a colour for the bars that are not picked. */
function mix(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  const m = (c: number) => Math.round(c + (255 - c) * 0.55)
  return `rgb(${m(r)},${m(g)},${m(b)})`
}

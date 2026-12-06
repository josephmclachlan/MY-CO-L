import { useRef, useState } from 'react'
import { niceTicks, shortNum, useWidth } from './Charts'
import type { Fit } from '../lib/runstats'

// One measure against another (or against time), a dot per run, with the straight line that fits best.
// House rules (docs/DESIGN.md): one phosphor colour, hairline grid, a readout line for the dot under the
// finger or pointer, and a <title> on every mark. A dot still growing is drawn hollow.

export interface Dot {
  key: string
  x: number
  y: number
  title: string
  /** Hollow: the run is not finished, so its figure may still change. */
  open?: boolean
}

export function ScatterFit({
  dots,
  fit,
  label,
  fmtX = shortNum,
  fmtY = shortNum,
  xName,
  yName,
  onPick,
  selected,
  height = 220,
}: {
  dots: Dot[]
  fit: Fit | null
  label: string
  fmtX?: (v: number) => string
  fmtY?: (v: number) => string
  xName: string
  yName: string
  onPick?: (key: string) => void
  selected?: string | null
  height?: number
}) {
  const [box, w] = useWidth(220)
  const [hover, setHover] = useState<number | null>(null)
  // On a touch screen the first tap on a dot reads it and the second tap opens it. A mouse click opens at once.
  const tap = useRef<{ touch: boolean; was: number | null }>({ touch: false, was: null })
  const narrow = w < 420
  const H = narrow ? Math.max(170, height - 30) : height
  const padL = narrow ? 40 : 50
  const padR = 10
  const padT = 10
  const padB = 24
  const xs = dots.map((d) => d.x)
  const ys = dots.map((d) => d.y)
  let xlo = Math.min(...xs)
  let xhi = Math.max(...xs)
  let ylo = Math.min(...ys)
  let yhi = Math.max(...ys)
  if (!dots.length) {
    xlo = 0
    xhi = 1
    ylo = 0
    yhi = 1
  }
  if (xhi === xlo) {
    xlo -= 1
    xhi += 1
  }
  if (yhi === ylo) {
    ylo -= 1
    yhi += 1
  }
  const xt = niceTicks(xlo, xhi, narrow ? 2 : 4)
  const yt = niceTicks(ylo, yhi, narrow ? 2 : 3)
  xlo = Math.min(xlo, xt[0])
  xhi = Math.max(xhi, xt[xt.length - 1])
  ylo = Math.min(ylo, yt[0])
  yhi = Math.max(yhi, yt[yt.length - 1])
  const X = (v: number) => padL + ((v - xlo) / (xhi - xlo)) * (w - padL - padR)
  const Y = (v: number) => padT + (1 - (v - ylo) / (yhi - ylo)) * (H - padT - padB)
  const cur = hover !== null ? dots[hover] : selected ? dots.find((d) => d.key === selected) ?? null : null
  const nearest = (cx: number, cy: number) => {
    let best = -1
    let bd = Infinity
    dots.forEach((d, i) => {
      const dd = (X(d.x) - cx) ** 2 + (Y(d.y) - cy) ** 2
      if (dd < bd) {
        bd = dd
        best = i
      }
    })
    return best >= 0 && bd < 40 * 40 ? best : null
  }
  const at = (e: { clientX: number; clientY: number; currentTarget: SVGSVGElement }): number | null => {
    const r = e.currentTarget.getBoundingClientRect()
    const i = nearest(e.clientX - r.left, e.clientY - r.top)
    setHover(i)
    return i
  }
  const line =
    fit && fit.slope !== null && fit.intercept !== null && dots.length >= 2
      ? (() => {
          const a = Math.min(...xs)
          const b = Math.max(...xs)
          const ya = fit.intercept + fit.slope * a
          const yb = fit.intercept + fit.slope * b
          const clip = (v: number) => Math.max(ylo, Math.min(yhi, v))
          return { x1: X(a), y1: Y(clip(ya)), x2: X(b), y2: Y(clip(yb)) }
        })()
      : null
  return (
    <div ref={box} className="cx-chart">
      <div className="cx-readout" aria-live="polite">
        {cur ? (
          <>
            <b>{cur.title}</b> // {xName} {fmtX(cur.x)} // {yName} {fmtY(cur.y)}
            {cur.open ? ' // STILL GROWING' : ''}
          </>
        ) : (
          <span className="dim">{narrow ? 'TOUCH' : 'POINT AT'} A DOT TO READ IT{onPick ? (narrow ? ', TOUCH IT AGAIN TO OPEN THE RUN' : ', CLICK TO OPEN THE RUN') : ''}.</span>
        )}
      </div>
      <svg
        width={w}
        height={H}
        viewBox={`0 0 ${w} ${H}`}
        role="img"
        aria-label={`${label}: ${dots.length} runs`}
        onPointerMove={at}
        onPointerDown={(e) => {
          tap.current = { touch: e.pointerType !== 'mouse', was: hover }
          at(e)
        }}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}
        onClick={(e) => {
          const i = at(e)
          if (i === null) return
          if (tap.current.touch && tap.current.was !== i) return
          onPick?.(dots[i].key)
        }}
        className={onPick ? 'cx-pickable' : ''}
      >
        {yt.map((t) => (
          <g key={`y${t}`}>
            <line className="cx-grid" x1={padL} x2={w - padR} y1={Y(t)} y2={Y(t)} />
            <text className="cx-lab" x={padL - 4} y={Y(t) + 3.5} textAnchor="end">{fmtY(t)}</text>
          </g>
        ))}
        {xt.map((t) => (
          <g key={`x${t}`}>
            <line className="cx-grid" x1={X(t)} x2={X(t)} y1={padT} y2={H - padB} />
            <text className="cx-lab" x={X(t)} y={H - 7} textAnchor="middle">{fmtX(t)}</text>
          </g>
        ))}
        {line && <line className="cx-case" {...line} />}
        {line && <line className="cx-line rt-fit" {...line} />}
        {dots.map((d, i) => (
          <circle key={d.key} className={`rt-dot${d.open ? ' open' : ''}${hover === i || selected === d.key ? ' on' : ''}`} cx={X(d.x)} cy={Y(d.y)} r={hover === i || selected === d.key ? 5.5 : 4}>
            <title>{`${d.title}: ${xName} ${fmtX(d.x)}, ${yName} ${fmtY(d.y)}${d.open ? ' (still growing)' : ''}`}</title>
          </circle>
        ))}
      </svg>
      <div className="cx-legend">
        <span><i className="rt-sw" />FINISHED RUN</span>
        <span><i className="rt-sw open" />STILL GROWING</span>
        {line && <span><i className="cx-sw line" />BEST-FIT LINE</span>}
      </div>
    </div>
  )
}

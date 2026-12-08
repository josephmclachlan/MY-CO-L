// Drag a cart or lot mark across the plan and drop it on a room (mouse, pen or finger). A press that does not
// move is a tap: it picks the mark instead. Coordinates are turned into plan units with the SVG's own matrix,
// so the CRT curve and any zoom do not throw the drop off.

import { useRef, useState, type PointerEvent as RPointerEvent, type RefObject } from 'react'
import { roomAt, type PlanToken } from '../lib/roomMoves'

export interface DragState {
  token: PlanToken
  x: number
  y: number
  over: string | null
}

const SLOP = 6 // plan units before a press becomes a drag

export function usePlanDrag(svg: RefObject<SVGSVGElement | null>, onTap: (t: PlanToken) => void, onDrop: (t: PlanToken, room: string) => void) {
  const [drag, setDrag] = useState<DragState | null>(null)
  const start = useRef<{ t: PlanToken; x: number; y: number; moved: boolean; id: number } | null>(null)

  const toPlan = (e: { clientX: number; clientY: number }) => {
    const s = svg.current
    const m = s?.getScreenCTM()
    if (!s || !m) return null
    const p = s.createSVGPoint()
    p.x = e.clientX
    p.y = e.clientY
    const q = p.matrixTransform(m.inverse())
    return { x: q.x, y: q.y }
  }

  const down = (t: PlanToken) => (e: RPointerEvent<SVGGElement>) => {
    if (e.button !== 0) return
    const p = toPlan(e)
    if (!p) return
    e.stopPropagation()
    e.preventDefault() // no text selection while dragging; focus moves to the mark by hand below
    ;(e.currentTarget as SVGGElement).focus?.({ preventScroll: true })
    start.current = { t, x: p.x, y: p.y, moved: false, id: e.pointerId }
    try {
      svg.current?.setPointerCapture(e.pointerId)
    } catch {
      // some browsers refuse capture on SVG; the drag still works while the pointer stays on the plan
    }
  }
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    const s = start.current
    if (!s || e.pointerId !== s.id) return
    const p = toPlan(e)
    if (!p) return
    if (!s.moved && Math.hypot(p.x - s.x, p.y - s.y) < SLOP) return
    s.moved = true
    e.preventDefault()
    setDrag({ token: s.t, x: p.x, y: p.y, over: roomAt(p.x, p.y) })
  }
  const up = (e: RPointerEvent<SVGSVGElement>) => {
    const s = start.current
    if (!s || e.pointerId !== s.id) return
    start.current = null
    try {
      svg.current?.releasePointerCapture(e.pointerId)
    } catch {
      /* not captured */
    }
    const p = toPlan(e)
    setDrag(null)
    if (!s.moved) return onTap(s.t)
    const room = p ? roomAt(p.x, p.y) : null
    if (room && room !== s.t.room) onDrop(s.t, room)
    else if (room === s.t.room) onTap(s.t)
  }
  const cancel = () => {
    start.current = null
    setDrag(null)
  }
  return { drag, down, svgProps: { onPointerMove: move, onPointerUp: up, onPointerCancel: cancel } }
}

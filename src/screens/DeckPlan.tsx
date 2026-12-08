import { useEffect, useRef, useState } from 'react'
import { useApp } from '../settings/AppContext'
import { usePower } from '../power/PowerContext'
import { allCircuits, OUTLET_ROOM, type Circuit } from '../data/power'
import { ROOMS, roomAlarms, roomById, type Room } from '../data/rooms'
import { RoomClimate } from './Climate'
import { itemWatts, type Warning } from '../lib/power'
import { TypeText } from '../components/TypeText'
import { fmtQty } from '../lib/cargo'
import { BreakerBox, fmtW } from './Vitals'
import { GLYPHS } from '../data/planGlyphs'
import { useMover, useMoverData, subjectKey, type Mover, type MoverData, type Subject } from '../store/useMover'
import { cartsInRoom, LOT_ROOMS, planTokens, roomLog, roomName, stockInRoom, TOKEN_H, type PlanToken } from '../lib/roomMoves'
import { usePlanDrag } from '../components/usePlanDrag'
import { getInitials } from './FacilityParts'

function rackRows(x0: number, y0: number, count: number, rows: number[], w: number, h: number) {
  const out: { x: number; y: number }[] = []
  for (const y of rows) for (let i = 0; i < count; i++) out.push({ x: x0 + i * (w + 8), y: y0 + y })
  return out.map((p, i) => <rect key={i} x={p.x} y={p.y} width={w} height={h} className="deck-rack" />)
}

/** Which circuit feeds an item, and whether it is on. */
function useItemIndex() {
  const { config, on } = usePower()
  const map = new Map<string, Circuit>()
  for (const c of allCircuits(config.heater)) for (const i of c.items) map.set(i.id, c)
  return { map, lit: (item: string) => !!map.get(item) && on.has(map.get(item)!.id) }
}

/** A room is in alarm when a climate group is fully off or a broken rule involves its equipment. */
function inAlarm(room: Room, on: Set<string>, warns: Warning[]): boolean {
  return roomAlarms(room, on).length > 0 || warns.some((w) => w.level === 'warn' && w.rooms.includes(room.id))
}

function RoomOutline({ room, selected, alarm, onClick, watts, drop }: { room: Room; selected: boolean; alarm: boolean; onClick: () => void; watts: number; drop?: 'ok' | 'no' | null }) {
  const { x, y, w, h } = room.rect
  const lx = room.label?.x ?? x + w / 2
  const ly = room.label?.y ?? y + h / 2
  return (
    <g className={`deck-room ${room.id === 'outside' ? 'open' : ''} ${selected ? 'sel' : ''} ${alarm ? 'alarm' : ''} ${drop ? `drop-${drop}` : ''}`} onClick={onClick} role="button" tabIndex={0} aria-label={room.name} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onClick()}>
      <rect x={x} y={y} width={w} height={h} className="deck-hit" />
      <path d={`M${x} ${y}H${x + w}V${y + h}H${x}Z`} pathLength={1} className="deck-wall" />
      {alarm && <rect x={x + 4} y={y + 4} width={w - 8} height={h - 8} className="deck-alarm" />}
      <text x={lx} y={ly - 4} className="deck-label">
        {room.short}
      </text>
      <text x={lx} y={ly + 14} className="deck-kw">
        {(watts / 1000).toFixed(2)} KW
      </text>
    </g>
  )
}

/** The plan drawing: rooms, racks, equipment glyphs, live load per room. */
const subjectOf = (t: PlanToken): Subject => (t.kind === 'cart' ? { kind: 'cart', cart: t.ref, from: t.room } : { kind: 'lot', lotId: t.ref })

/** A cart or loose lot drawn on the plan: drag it to a room, or tap it to pick it. */
function Token({ t, armed, down, onKey }: { t: PlanToken; armed: boolean; down: (t: PlanToken) => (e: React.PointerEvent<SVGGElement>) => void; onKey: () => void }) {
  return (
    <g className={`deck-token ${armed ? 'armed' : ''} ${t.more ? 'more' : ''}`} onPointerDown={down(t)} role="button" tabIndex={0} aria-label={t.more ? `${t.more} more in ${roomName(t.room)}` : `${t.kind === 'cart' ? 'Cart' : 'Lot'} ${t.text}, ${t.blocks} blocks, in ${roomName(t.room)}. Drag to a room, or press Enter to move it.`} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onKey())}>
      <rect x={t.x} y={t.y} width={t.w} height={t.h} rx={2} />
      <text x={t.x + t.w / 2} y={t.y + TOKEN_H / 2 + 3.5} textLength={t.text.length > 6 ? t.w - 6 : undefined} lengthAdjust="spacingAndGlyphs">
        {t.text}
      </text>
    </g>
  )
}

function Plan({ d, mover }: { d: MoverData; mover: Mover }) {
  const { sound } = useApp()
  const { reading, on, state, selectedRoom, setSelectedRoom, warns } = usePower()
  const svg = useRef<SVGSVGElement | null>(null)
  const tokens = planTokens(d.live)
  const armedKey = mover.subject ? subjectKey(mover.subject) : null
  const tap = (t: PlanToken) => {
    sound.chirp()
    setSelectedRoom(t.room as Room['id'])
    if (!t.more) mover.arm(subjectOf(t))
  }
  const { drag, down, svgProps } = usePlanDrag(svg, tap, (t, room) => {
    if (t.more) return
    sound.chirp()
    setSelectedRoom(t.room as Room['id'])
    mover.arm(subjectOf(t), room)
  })
  const dropState = (id: string): 'ok' | 'no' | null => {
    if (drag) return drag.over === id ? (LOT_ROOMS.includes(id as Room['id']) && id !== drag.token.room ? 'ok' : 'no') : null
    if (mover.info && !mover.to) return id !== mover.info.from && mover.info.rooms.includes(id) ? 'ok' : null
    if (mover.to === id) return 'ok'
    return null
  }
  const { lit, map } = useItemIndex()
  const gen = state.source === 'generator'

  useEffect(() => {
    sound.beginData()
    const t = window.setTimeout(() => sound.endData(), 1400)
    return () => {
      window.clearTimeout(t)
      sound.endData()
    }
  }, [sound])

  return (
    <div className={`deck-frame ${gen ? 'hazard-box' : ''}`}>
      <svg ref={svg} viewBox="40 20 760 650" className={`deck-svg ${drag ? 'dragging' : ''}`} role="img" aria-label="Plan of the farm with live load by room. Carts and lots are drawn in their rooms: drag one to another room to move it." {...svgProps}>
        <g className="deck-detail">
          {/* lab: back-left table under two FFUs, stir-plate bench */}
          <rect x={64} y={48} width={64} height={64} className="deck-rack" />
          <rect x={132} y={140} width={36} height={38} className="deck-rack" />
          {/* packing: material store (soy, sawdust, grain, fruit bags) */}
          {['SOY', 'SAWDUST', 'GRAIN', 'BAGS'].map((t, i) => (
            <g key={t}>
              <rect x={122} y={330 + i * 36} width={44} height={30} className="deck-rack" />
              <text x={144} y={349 + i * 36} className="deck-tag">
                {t}
              </text>
            </g>
          ))}
          {/* cook room: steam box cart */}
          <rect x={232} y={115} width={44} height={92} className="deck-rack" />
          <text x={254} y={165} className="deck-tag">
            CART
          </text>
          {/* incubation shelving (lower) and fruiting racks (upper) */}
          {rackRows(250, 376, 8, [24, 64], 50, 22)}
          {rackRows(260, 488, 7, [14, 64], 48, 26)}
          {/* fruiting back door on its outer long wall, about 1 m from the back end, opening out to the roofed area */}
          <path d="M646 600H686" className="deck-door" />
          <path d="M686 600V638A38 38 0 0 1 648 600" className="deck-inner" />
          <text x={709} y={620} className="deck-tag">
            BACK
          </text>
          <text x={709} y={632} className="deck-tag">
            DOOR
          </text>
          {/* the breaker box: square Eaton CH box on the outside back wall behind incubation */}
          <rect x={735} y={418} width={14} height={22} className="deck-inner" />
          <path d="M738 424H746M738 429H746M738 434H746" className="deck-inner faint" />
          <text x={762} y={454} className="deck-tag">
            BREAKER
          </text>
          <text x={762} y={465} className="deck-tag">
            BOX
          </text>
          {/* fruiting is really stacked on top of incubation; the plan draws it beside, as Joseph's own plan does */}
          <text x={450} y={594} className="deck-tag">
            UPPER LEVEL, ON TOP OF INCUBATION
          </text>
          {/* side view, looking north */}
          <g className="deck-side">
            <text x={290} y={70} className="deck-note">
              SIDE VIEW // STACK
            </text>
            <path d="M280 270H780" className="deck-inner" />
            <rect x={290} y={185} width={80} height={85} className="deck-inner" />
            <text x={330} y={231} className="deck-tag">
              LAB/PACK
            </text>
            <rect x={370} y={185} width={400} height={85} className="deck-inner" />
            <text x={570} y={231} className="deck-tag">
              INCUBATION // LOWER 40 FT
            </text>
            <rect x={370} y={100} width={400} height={85} className="deck-inner" />
            <text x={570} y={146} className="deck-tag">
              FRUITING // UPPER 40 FT
            </text>
            <text x={290} y={292} className="deck-tag start">
              COOK ROOM (20 FT) IS BESIDE THE LAB, NORTH OF INCUBATION
            </text>
          </g>
        </g>
        {ROOMS.map((room) => (
          <RoomOutline
            key={room.id}
            room={room}
            selected={selectedRoom === room.id}
            alarm={inAlarm(room, on, warns)}
            watts={reading.rooms[room.id]}
            drop={dropState(room.id)}
            onClick={() => {
              // While something is picked to move, a tap on another room that can take it is where it goes.
              if (mover.info && !mover.to && mover.target(room.id)) return sound.chirp()
              if (room.id !== selectedRoom) sound.chirp()
              setSelectedRoom(room.id)
            }}
          />
        ))}
        <g className="deck-glyphs" aria-hidden>
          {GLYPHS.filter((g) => map.has(g.item)).map((g, i) => {
            const cls = `glyph ${lit(g.item) ? 'lit' : ''}`
            if (g.kind === 'disc') return <circle key={i} cx={g.x} cy={g.y} r={g.r} className={cls} />
            if (g.kind === 'fan')
              return (
                <g key={i} className={cls}>
                  <circle cx={g.x} cy={g.y} r={g.r} />
                  <path d={`M${g.x - g.r!} ${g.y}H${g.x + g.r!}M${g.x} ${g.y - g.r!}V${g.y + g.r!}`} />
                </g>
              )
            if (g.kind === 'light')
              return <rect key={i} x={g.x} y={g.y} width={g.w} height={g.h} className={`${cls} light`} />
            if (g.kind === 'meter')
              return (
                <g key={i} className={cls}>
                  <rect x={g.x} y={g.y} width={g.w} height={g.h} />
                  <circle cx={g.x + g.w! / 2} cy={g.y + g.h! / 2} r={1.5} />
                </g>
              )
            if (g.kind === 'ac')
              return (
                <g key={i} className={cls}>
                  <rect x={g.x} y={g.y} width={g.w} height={g.h} />
                  <path d={`M${g.x} ${g.y}L${g.x + g.w!} ${g.y + g.h!}M${g.x + g.w!} ${g.y}L${g.x} ${g.y + g.h!}`} />
                </g>
              )
            return <rect key={i} x={g.x} y={g.y} width={g.w} height={g.h} className={cls} />
          })}
        </g>
        <g className="deck-tokens">
          {tokens.map((t) => (
            <Token key={t.key} t={t} armed={!t.more && armedKey === subjectKey(subjectOf(t))} down={down} onKey={() => tap(t)} />
          ))}
          {drag && (
            <g className="deck-token ghost" aria-hidden>
              <rect x={drag.x - drag.token.w / 2} y={drag.y - drag.token.h / 2} width={drag.token.w} height={drag.token.h} rx={2} />
              <text x={drag.x} y={drag.y + 3.5}>{drag.token.text}</text>
            </g>
          )}
        </g>
        <text x={790} y={330} className="deck-note end">
          N ^
        </text>
        <text x={790} y={662} className="deck-note end">
          {gen ? 'GENERATOR // EMERGENCY POWER' : 'ICE UTILITY'}
        </text>
      </svg>
    </div>
  )
}

/** Everything about the selected room. */
function RoomReadout({ onOpenVitals, onOpenCargo, d, mover }: { onOpenVitals: () => void; onOpenCargo: () => void; d: MoverData; mover: Mover }) {
  const { config, on, reading, selectedRoom, warns, state } = usePower()
  const room = roomById(selectedRoom)!
  const circuits = allCircuits(config.heater)
  const items = circuits.flatMap((c) => c.items.filter((i) => i.room === room.id).map((i) => ({ i, c })))
  const feeds = circuits.filter((c) => c.items.some((i) => i.room === room.id) || OUTLET_ROOM[c.id] === room.id)
  const alarms = [...roomAlarms(room, on), ...warns.filter((w) => w.level === 'warn' && w.rooms.includes(room.id)).map((w) => w.text)]
  const gen = state.source === 'generator'

  return (
    <div className={`room-readout ${alarms.length ? 'hazard-box' : 'box'}`}>
      <MovePanel mover={mover} />
      <TypeText
        key={room.id + alarms.join('|')}
        group={3}
        lines={[
          { text: `${room.name}${room.nameGuess ? '  [NAME UNCONFIRMED]' : ''}`, cls: 'rr-name' },
          ...(room.alt ? [{ text: `CONTAINER: ${room.alt}`, cls: 'dim' }] : []),
          alarms.length
            ? { text: `STATUS: ALARM // ${alarms[0]}`, cls: 'warn' }
            : { text: `STATUS: NOMINAL${gen ? ' // ON GENERATOR' : ''}`, cls: '' },
          ...alarms.slice(1).map((a) => ({ text: `        ${a}`, cls: 'warn' })),
          { text: `LIVE LOAD ${fmtW(reading.rooms[room.id])}`, cls: '' },
        ]}
      />

      <div className="section-title rr-sec">SET POINTS</div>
      <dl className="facts tight">
        {room.setPoints.map((s) => (
          <span key={s.label} style={{ display: 'contents' }}>
            <dt>{s.label}</dt>
            <dd>{s.value}</dd>
          </span>
        ))}
      </dl>

      <div className="section-title rr-sec">EQUIPMENT</div>
      {items.length === 0 ? (
        <div className="dim">NO POWERED EQUIPMENT ASSIGNED.</div>
      ) : (
        <table className="bd-items">
          <tbody>
            {items.map(({ i, c }) => (
              <tr key={i.id} className={on.has(c.id) ? '' : 'dim'}>
                <td>
                  {i.qty > 1 ? `${i.qty} x ` : ''}
                  {i.name.toUpperCase()}
                  {i.roomGuess && <span className="unconf"> UNCONFIRMED</span>}
                </td>
                <td>{c.tag}</td>
                <td className="num">{on.has(c.id) ? fmtW(itemWatts(i.id, i.w, config.overrides)) : 'OFF'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="section-title rr-sec">CIRCUITS</div>
      <div className="brk-grid small">
        {feeds.map((c) => (
          <BreakerBox key={c.id} c={c} compact />
        ))}
      </div>
      {feeds.some((c) => c.items.some((i) => i.room !== room.id)) && (
        <div className="dim tiny">SOME CIRCUITS ALSO FEED OTHER ROOMS. FLIPPING ONE HERE SWITCHES THE WHOLE CIRCUIT.</div>
      )}
      <button type="button" className="btn" style={{ marginTop: 8 }} onClick={onOpenVitals}>
        OPEN VITALS
      </button>

      <RoomClimate room={room.id} />

      <RoomContents room={room.id} d={d} mover={mover} onOpenCargo={onOpenCargo} />
    </div>
  )
}

/** DECK PLAN: the farm as a line drawing. Tap a room for its equipment, circuits, load and set points. */
export function DeckPlan({ onOpenVitals, onOpenCargo }: { onOpenVitals: () => void; onOpenCargo: () => void }) {
  const { state } = usePower()
  const d = useMoverData()
  const mover = useMover(d)
  return (
    <div className={`deck ${state.source === 'generator' ? 'gen-mode' : ''}`}>
      <div className="deck-grid">
        <Plan d={d} mover={mover} />
        <RoomReadout onOpenVitals={onOpenVitals} onOpenCargo={onOpenCargo} d={d} mover={mover} />
      </div>
      <div className="dim tiny" style={{ marginTop: 8 }}>
        LAYOUT AND EQUIPMENT FROM YOUR ROOM LIST OF 8 NOV 2026. FRUITING IS DRAWN LIFTED UP AND RIGHT BECAUSE IT SITS ON TOP OF INCUBATION. WATTS MARKED EST ARE STILL ESTIMATES. CART MARKS ARE SYMBOLS, NOT TO SCALE: DRAG ONE TO ANOTHER ROOM TO MOVE IT, OR USE MOVE IN THE ROOM PANEL.
      </div>
    </div>
  )
}

/** Index for DECK PLAN (left column): every room with its live load and alarm state. */
export function DeckIndex() {
  const { reading, on, selectedRoom, setSelectedRoom, warns } = usePower()
  const { sound } = useApp()
  return (
    <>
      <div className="section-title">ROOMS</div>
      <ul className="index-list">
        {ROOMS.map((r) => {
          const alarm = inAlarm(r, on, warns)
          return (
            <li tabIndex={0}
              key={r.id}
              className={selectedRoom === r.id ? 'sel' : ''}
              onClick={() => {
                sound.chirp()
                setSelectedRoom(r.id)
              }}
            >
              <span>
                {alarm ? '!! ' : ''}
                {r.name}
              </span>
              <span className={alarm ? 'warn' : 'k'}>{(reading.rooms[r.id] / 1000).toFixed(1)}K</span>
            </li>
          )
        })}
      </ul>
    </>
  )
}

const fmtN = (n: number) => fmtQty(Math.round(n * 1000) / 1000)

/** The move being made: what, from, to (room buttons, never a native menu), how much, then CONFIRM. */
function MovePanel({ mover }: { mover: Mover }) {
  const { sound } = useApp()
  const { setSelectedRoom } = usePower()
  const i = mover.info
  if (!i) {
    return mover.done ? (
      <div className="mv-panel done" role="status">
        <span>{mover.done} UNDO REVERSES IT.</span>
        <button type="button" className="btn" onClick={() => mover.setDone(null)}>OK</button>
      </div>
    ) : null
  }
  const go = async () => {
    const msg = await mover.run(getInitials() || null)
    if (msg) sound.confirm()
  }
  return (
    <div className="mv-panel" role="group" aria-label={`Move ${i.title}`}>
      <div className="section-title rr-sec" style={{ marginTop: 0 }}>MOVE // {i.title}</div>
      <div className="dim tiny">{i.what}. NOW IN {roomName(i.from)}.</div>
      <div className="mv-to" role="radiogroup" aria-label="Move to">
        <span className="dim tiny">TO</span>
        {i.rooms.map((r) => (
          <button key={r} type="button" role="radio" aria-checked={mover.to === r} disabled={r === i.from} className={`btn ${mover.to === r ? 'on' : ''}`} onClick={() => (sound.chirp(), mover.target(r))}>
            {roomName(r)}
          </button>
        ))}
      </div>
      {!mover.to && <div className="dim tiny">PICK A ROOM ABOVE, OR TAP IT ON THE PLAN.</div>}
      {i.stock && (
        <div className="mv-qty">
          <label className="mv-all ck-check">
            <input type="checkbox" checked={mover.all} onChange={(e) => mover.setAll(e.target.checked)} />
            <span>ALL OF IT ({fmtN(i.stock.total)} {i.stock.item.unit.toUpperCase()}){mover.to ? ` AND KEEP IT IN ${roomName(mover.to)} FROM NOW ON` : ''}</span>
          </label>
          {!mover.all && (
            <label className="mv-n">
              <span className="dim tiny">HOW MUCH ({i.stock.item.unit.toUpperCase()}, UP TO {fmtN(i.stock.here)})</span>
              <input aria-label="Quantity to move" inputMode="decimal" value={mover.qty} onChange={(e) => mover.setQty(e.target.value)} />
            </label>
          )}
        </div>
      )}
      <input className="mv-note" aria-label="Note for this move" maxLength={200} placeholder="NOTE (OPTIONAL)" value={mover.notes} onChange={(e) => mover.setNotes(e.target.value)} />
      {mover.warnings.map((w) => (
        <div key={w} className="warn tiny">{w}</div>
      ))}
      {mover.error && <div className="warn">{mover.error}</div>}
      <div className="lg-btns">
        <button type="button" className="btn" disabled={!mover.to || mover.busy} onClick={() => void go()}>
          {mover.to ? `CONFIRM MOVE TO ${roomName(mover.to)}` : 'CONFIRM MOVE'}
        </button>
        <button type="button" className="btn" onClick={() => (mover.cancel(), setSelectedRoom(i.from as Room['id']))}>CANCEL</button>
      </div>
    </div>
  )
}

/** What is in a room: carts and lots, stock (with where else it sits), and what moved in or out lately. */
function RoomContents({ room, d, mover, onOpenCargo }: { room: Room['id']; d: MoverData; mover: Mover; onOpenCargo: () => void }) {
  const { sound } = useApp()
  const [showLog, setShowLog] = useState(false)
  const carts = LOT_ROOMS.includes(room) ? cartsInRoom(d.live, room) : []
  const stock = stockInRoom(d.items, d.moves, room)
  const counted = new Set(d.moves.map((m) => m.item_id))
  const log = roomLog(d.log, room, showLog ? 40 : 6)
  const arm = (s: Subject) => (sound.chirp(), mover.arm(s))
  const blocks = carts.reduce((n, c) => n + c.blocks, 0)
  return (
    <>
      {LOT_ROOMS.includes(room) && (
        <>
          <div className="section-title rr-sec">CARTS AND LOTS // {blocks} BLOCKS</div>
          {carts.length === 0 ? (
            <div className="dim tiny">NO LIVE BLOCKS IN THIS ROOM.</div>
          ) : (
            <table className="bd-items mv-list">
              <tbody>
                {carts.flatMap((c) =>
                  c.cart
                    ? [
                        <tr key={`c${c.cart}`}>
                          <td>
                            CART {c.cart}
                            <span className="dim"> // {c.lots.map((l) => l.lot.lot_code).join(' ')}</span>
                            {c.rooms.length > 1 && <span className="unconf"> SPLIT: ALSO IN {c.rooms.filter((r) => r !== room).map(roomName).join(', ')}</span>}
                          </td>
                          <td className="num">{c.blocks}</td>
                          <td><button type="button" className="btn" onClick={() => arm({ kind: 'cart', cart: c.cart!, from: room })}>MOVE</button></td>
                        </tr>,
                      ]
                    : c.lots.map((l) => (
                        <tr key={l.lot.id}>
                          <td>LOT {l.lot.lot_code} <span className="dim">// NO CART // {l.lot.status.toUpperCase()}</span></td>
                          <td className="num">{l.blocks}</td>
                          <td><button type="button" className="btn" onClick={() => arm({ kind: 'lot', lotId: l.lot.id })}>MOVE</button></td>
                        </tr>
                      )),
                )}
              </tbody>
            </table>
          )}
          {carts.some((c) => c.cart && c.lots.length > 1) && <div className="dim tiny">A CART MOVES ALL ITS LOTS IN THIS ROOM. TO MOVE ONE LOT OFF A CART, SPLIT IT OR CHANGE ITS CART IN MISSION CONTROL.</div>}
        </>
      )}

      <div className="section-title rr-sec">INVENTORY</div>
      <div className="placeholder">
        {stock.length === 0 ? (
          <div className="dim tiny">NO STOCK IS KEPT IN THIS ROOM. MOVE SOME HERE FROM ANOTHER ROOM, OR PICK A ROOM ON AN ITEM IN CARGO.</div>
        ) : (
          <>
            {stock.map((r) => {
              const isCounted = counted.has(r.item.id)
              return (
                <div key={r.item.id} className="cg-inv-row mv-inv">
                  <span>
                    {r.item.name}
                    {r.elsewhere.length > 0 && <span className="dim tiny"> // ALSO {r.elsewhere.map((e) => `${roomName(e.room)} ${fmtN(e.qty)}`).join(', ')}</span>}
                  </span>
                  <span className="dim">{isCounted ? `${fmtN(r.qty)} ${r.item.unit}` : 'NO COUNT'}{r.home ? '' : ' // AWAY'}</span>
                  <button type="button" className="btn" disabled={!(r.qty > 0)} title={r.qty > 0 ? 'Move this stock to another room' : 'Nothing here to move'} onClick={() => arm({ kind: 'stock', itemId: r.item.id, from: room })}>MOVE</button>
                </div>
              )
            })}
            <div className="dim tiny" style={{ marginTop: 4 }}>{stock.length} ITEMS. AWAY = KEPT ELSEWHERE, SOME MOVED HERE. DELIVERIES AND USES LAND IN EACH ITEM&apos;S OWN ROOM.</div>
          </>
        )}
        <button type="button" className="btn" style={{ marginTop: 6 }} onClick={onOpenCargo}>OPEN CARGO</button>
      </div>

      <div className="section-title rr-sec">MOVES IN AND OUT</div>
      {log.length === 0 ? (
        <div className="dim tiny">NOTHING HAS MOVED IN OR OUT YET.</div>
      ) : (
        <table className="bd-items mv-log">
          <tbody>
            {log.map((l) => (
              <tr key={l.id}>
                <td>{l.day.slice(5)}</td>
                <td>
                  {l.to_room === room ? 'IN ' : 'OUT '}
                  {l.kind === 'stock' ? l.label.toUpperCase() : `${l.kind === 'cart' ? `CART ${l.cart} // ` : ''}${l.label}`}
                  <span className="dim"> {l.to_room === room ? `FROM ${roomName(l.from_room)}` : `TO ${roomName(l.to_room)}`}{l.who ? ` // ${l.who}` : ''}</span>
                </td>
                <td className="num">{l.qty === null ? '' : `${fmtN(Number(l.qty))} ${(l.unit ?? '').toUpperCase()}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {roomLog(d.log, room, 999).length > 6 && (
        <button type="button" className="btn" onClick={() => setShowLog(!showLog)}>{showLog ? 'SHOW FEWER' : 'SHOW MORE MOVES'}</button>
      )}
    </>
  )
}

import { useEffect } from 'react'
import { useApp } from '../settings/AppContext'
import { usePower } from '../power/PowerContext'
import { allCircuits, OUTLET_ROOM, type Circuit } from '../data/power'
import { ROOMS, roomAlarms, roomById, type Room } from '../data/rooms'
import { RoomClimate } from './Climate'
import { itemWatts, type Warning } from '../lib/power'
import { TypeText } from '../components/TypeText'
import { useCargo } from '../store/useCargo'
import { fmtQty } from '../lib/cargo'
import { BreakerBox, fmtW } from './Vitals'
import { GLYPHS } from '../data/planGlyphs'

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

function RoomOutline({ room, selected, alarm, onClick, watts }: { room: Room; selected: boolean; alarm: boolean; onClick: () => void; watts: number }) {
  const { x, y, w, h } = room.rect
  const lx = room.label?.x ?? x + w / 2
  const ly = room.label?.y ?? y + h / 2
  return (
    <g className={`deck-room ${room.id === 'outside' ? 'open' : ''} ${selected ? 'sel' : ''} ${alarm ? 'alarm' : ''}`} onClick={onClick} role="button" tabIndex={0} aria-label={room.name} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onClick()}>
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
function Plan() {
  const { sound } = useApp()
  const { reading, on, state, selectedRoom, setSelectedRoom, warns } = usePower()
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
      <svg viewBox="40 20 760 650" className="deck-svg" role="img" aria-label="Plan of the farm with live load by room">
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
            onClick={() => {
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
function RoomReadout({ onOpenVitals, onOpenCargo }: { onOpenVitals: () => void; onOpenCargo: () => void }) {
  const { config, on, reading, selectedRoom, warns, state } = usePower()
  const { rows } = useCargo()
  const room = roomById(selectedRoom)!
  const circuits = allCircuits(config.heater)
  const items = circuits.flatMap((c) => c.items.filter((i) => i.room === room.id).map((i) => ({ i, c })))
  const feeds = circuits.filter((c) => c.items.some((i) => i.room === room.id) || OUTLET_ROOM[c.id] === room.id)
  const alarms = [...roomAlarms(room, on), ...warns.filter((w) => w.level === 'warn' && w.rooms.includes(room.id)).map((w) => w.text)]
  const gen = state.source === 'generator'

  return (
    <div className={`room-readout ${alarms.length ? 'hazard-box' : 'box'}`}>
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

      <div className="section-title rr-sec">INVENTORY</div>
      {(() => {
        const mine = rows.filter((r) => r.item.room === room.id)
        const low = mine.filter((r) => r.state === 'LOW' || r.state === 'OUT').length
        return (
          <div className="placeholder">
            {mine.length === 0 ? (
              <div className="dim tiny">NO STOCK ITEMS ARE ASSIGNED TO THIS ROOM. PICK A ROOM ON EACH ITEM IN CARGO.</div>
            ) : (
              <>
                {mine.map((r) => (
                  <div key={r.item.id} className="cg-inv-row">
                    <span className={r.state === 'LOW' || r.state === 'OUT' ? 'warn' : ''}>{r.item.name}</span>
                    <span className={r.state === 'LOW' || r.state === 'OUT' ? 'warn' : 'dim'}>{r.counted ? `${fmtQty(r.onHand)} ${r.item.unit}` : 'NO COUNT'}{r.state === 'LOW' || r.state === 'OUT' ? ` // ${r.state}` : ''}</span>
                  </div>
                ))}
                <div className="dim tiny" style={{ marginTop: 4 }}>{mine.length} ITEMS{low ? `, ${low} TO REORDER` : ''}. ROOM ASSIGNMENTS ARE A STARTING GUESS, LIKE THE ROOM NAMES.</div>
              </>
            )}
            <button type="button" className="btn" style={{ marginTop: 6 }} onClick={onOpenCargo}>OPEN CARGO</button>
          </div>
        )
      })()}
    </div>
  )
}

/** DECK PLAN: the farm as a line drawing. Tap a room for its equipment, circuits, load and set points. */
export function DeckPlan({ onOpenVitals, onOpenCargo }: { onOpenVitals: () => void; onOpenCargo: () => void }) {
  const { state } = usePower()
  return (
    <div className={`deck ${state.source === 'generator' ? 'gen-mode' : ''}`}>
      <div className="deck-grid">
        <Plan />
        <RoomReadout onOpenVitals={onOpenVitals} onOpenCargo={onOpenCargo} />
      </div>
      <div className="dim tiny" style={{ marginTop: 8 }}>
        LAYOUT AND EQUIPMENT FROM YOUR ROOM LIST OF 8 NOV 2026. FRUITING IS DRAWN LIFTED UP AND RIGHT BECAUSE IT SITS ON TOP OF INCUBATION. WATTS MARKED EST ARE STILL ESTIMATES.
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

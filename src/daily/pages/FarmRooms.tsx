import { useRef, useState } from 'react'
import { usePower } from '../../power/PowerContext'
import { allCircuits, OUTLET_ROOM, type RoomId } from '../../data/power'
import { ROOMS, roomAlarms, roomById, type Room } from '../../data/rooms'
import { GLYPHS } from '../../data/planGlyphs'
import { itemWatts } from '../../lib/power'
import { PLACES } from '../../lib/sensors'
import { fmtQty } from '../../lib/cargo'
import { useMover, useMoverData, subjectKey, type Mover, type MoverData, type Subject } from '../../store/useMover'
import { cartsInRoom, LOT_ROOMS, planTokens, roomLog, roomName, stockInRoom, TOKEN_H, type PlanToken } from '../../lib/roomMoves'
import { usePlanDrag } from '../../components/usePlanDrag'
import { useToast } from '../ui/toast'
import { sectionById } from '../nav/dailyMap'
import { FormFrame, getInitials } from '../forms/frame'
import { TextField, Toggle, dayShort } from '../ui/kit'
import type { Farm } from '../data'
import { useNav } from '../nav/route'
import { Attn, Btn, Card, FilterChips, usePhone } from '../ui/kit'
import { Page } from '../ui/page'
import { plain } from '../plain'
import { Kv } from './labParts'
import { BreakerRow, warnText } from './FarmGrid'

// Farm > Rooms plan (Terminal DECK PLAN): the farm drawn to scale (46 units a metre), each machine lit when
// its breaker is on. Tap a room for its set points, climate now, machines, breakers and stock.
// Layout: src/data/rooms.ts and src/data/planGlyphs.ts, shared with the Terminal.

const kW = (w: number) => `${(w / 1000).toFixed(2)} kW`
const W = (n: number) => `${Math.round(n).toLocaleString('en-US')} W`
const roomWord = (r: Room) => (r.id === 'outside' ? 'Outside, under the roof' : plain(r.name))
const spText = (t: string) => warnText(t).replace(/(\d) c\b/gi, '$1 °C').replace(/(\d)-(\d)/g, '$1 to $2').replace(/\b(units|can) GO\b/g, '$1 go')

function useRoomWarns() {
  const { on, warns } = usePower()
  return (room: Room) => [...roomAlarms(room, on), ...warns.filter((w) => w.level === 'warn' && w.rooms.includes(room.id)).map((w) => w.text)]
}

export function RoomsPlan({ f }: { f: Farm }) {
  const p = usePower()
  const phone = usePhone()
  const nav = useNav()
  const warnsOf = useRoomWarns()
  const [sel, setSel] = useState<RoomId>(p.selectedRoom ?? 'fruiting')
  const pick = (r: RoomId) => (setSel(r), p.setSelectedRoom(r))
  const room = roomById(sel) ?? ROOMS[0]
  const gen = p.state.source === 'generator'
  const dark = ROOMS.filter((r) => roomAlarms(r, p.on).length > 0)
  const d = useMoverData()
  const mover = useMover(d)
  return (
    <Page title="Rooms plan" sub="The farm drawn to scale, with each machine lit when its breaker is on. Tap a room for its set points, climate, machines and stock." actions={<Btn kind="outline" onClick={() => nav.go('grid')}>Power</Btn>}>
      {dark.map((r) => (
        <Attn key={r.id} kind={roomWord(r)} what={spText(roomAlarms(r, p.on)[0])} action="Show" onAction={() => pick(r.id)} />
      ))}
      {phone && (
        <FilterChips
          label="Room"
          value={sel}
          onPick={pick}
          options={ROOMS.map((r) => ({ id: r.id, label: `${r.id === 'outside' ? 'Outside' : plain(r.name)} · ${(p.reading.rooms[r.id] / 1000).toFixed(1)} kW` }))}
        />
      )}
      <div className="d-planwrap">
        <Card flush>
          <Plan sel={sel} onPick={pick} warnsOf={warnsOf} d={d} mover={mover} />
          <p className="small muted" style={{ padding: '0 16px 12px', margin: 0 }}>
            {gen ? 'On the generator. ' : ''}Fruiting sits on top of incubation; it is drawn beside it so both show. Filled shapes are machines that are on. North is to the right. The small labels are carts and lots: drag one to another room to move it, or tap it. They are symbols, not to scale.
          </p>
        </Card>
        <RoomPanel room={room} f={f} warns={warnsOf(room)} onStock={() => nav.go('manifest')} d={d} mover={mover} />
      </div>
      {mover.info && <MoveSheet mover={mover} onClose={mover.cancel} />}
    </Page>
  )
}

const subjectOf = (t: PlanToken): Subject => (t.kind === 'cart' ? { kind: 'cart', cart: t.ref, from: t.room } : { kind: 'lot', lotId: t.ref })
const where = (id: string | null) => (id === 'outside' ? 'Outside' : plain(roomName(id)))

function Plan({ sel, onPick, warnsOf, d, mover }: { sel: RoomId; onPick: (r: RoomId) => void; warnsOf: (r: Room) => string[]; d: MoverData; mover: Mover }) {
  const { reading, on, config } = usePower()
  const svg = useRef<SVGSVGElement | null>(null)
  const tokens = planTokens(d.live)
  const armed = mover.subject ? subjectKey(mover.subject) : null
  const tap = (t: PlanToken) => {
    onPick(t.room as RoomId)
    if (!t.more) mover.arm(subjectOf(t))
  }
  const { drag, down, svgProps } = usePlanDrag(svg, tap, (t, room) => {
    if (t.more) return
    onPick(t.room as RoomId)
    mover.arm(subjectOf(t), room)
  })
  const owner = new Map<string, string>()
  for (const c of allCircuits(config.heater)) for (const i of c.items) owner.set(i.id, c.id)
  const lit = (item: string) => on.has(owner.get(item) ?? '')
  return (
    <svg ref={svg} viewBox="40 20 760 650" className={`d-plan${drag ? ' dragging' : ''}`} role="img" aria-label="Plan of the farm, with the load in each room. Carts and lots are drawn in their rooms; drag one to another room to move it." {...svgProps}>
      <g className="detail">
        <rect x={64} y={48} width={64} height={64} className="rack" />
        <rect x={132} y={140} width={36} height={38} className="rack" />
        {['Soy', 'Sawdust', 'Grain', 'Bags'].map((t, i) => (
          <g key={t}>
            <rect x={122} y={330 + i * 36} width={44} height={30} className="rack" />
            <text x={144} y={349 + i * 36} className="tag">
              {t}
            </text>
          </g>
        ))}
        <rect x={232} y={115} width={44} height={92} className="rack" />
        <text x={254} y={165} className="tag">
          Cart
        </text>
        {[24, 64].flatMap((y) => Array.from({ length: 8 }, (_, i) => <rect key={`i${y}${i}`} x={250 + i * 58} y={376 + y} width={50} height={22} className="rack" />))}
        {[14, 64].flatMap((y) => Array.from({ length: 7 }, (_, i) => <rect key={`f${y}${i}`} x={260 + i * 56} y={488 + y} width={48} height={26} className="rack" />))}
        <path d="M646 600H686" className="door" />
        <path d="M686 600V638A38 38 0 0 1 648 600" className="inner" />
        <text x={709} y={626} className="tag">
          Back door
        </text>
        <rect x={735} y={418} width={14} height={22} className="inner" />
        <text x={762} y={460} className="tag">
          Breakers
        </text>
        <text x={450} y={594} className="tag">
          Upper level, on top of incubation
        </text>
        <g className="side">
          <text x={290} y={70} className="tag start">
            Side view of the stack
          </text>
          <path d="M280 270H780" className="inner" />
          <rect x={290} y={185} width={80} height={85} className="inner" />
          <text x={330} y={231} className="tag">
            Lab, pack
          </text>
          <rect x={370} y={185} width={400} height={85} className="inner" />
          <text x={570} y={231} className="tag">
            Incubation, lower 40 ft
          </text>
          <rect x={370} y={100} width={400} height={85} className="inner" />
          <text x={570} y={146} className="tag">
            Fruiting, upper 40 ft
          </text>
        </g>
      </g>
      {ROOMS.map((r) => {
        const { x, y, w, h } = r.rect
        const bad = warnsOf(r).length > 0
        const drop = drag ? (drag.over === r.id ? (LOT_ROOMS.includes(r.id) && r.id !== drag.token.room ? ' drop' : ' nodrop') : '') : ''
        return (
          <g key={r.id} className={`room${r.id === 'outside' ? ' open' : ''}${sel === r.id ? ' sel' : ''}${bad ? ' bad' : ''}${drop}`} onClick={() => onPick(r.id)} role="button" tabIndex={0} aria-label={`${roomWord(r)}, ${kW(reading.rooms[r.id])}`} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(r.id))}>
            <rect x={x} y={y} width={w} height={h} className="wall" />
          </g>
        )
      })}
      <g className="glyphs" aria-hidden>
        {GLYPHS.filter((g) => owner.has(g.item)).map((g, i) => {
          const cls = `g${lit(g.item) ? ' lit' : ''}`
          if (g.kind === 'disc') return <circle key={i} cx={g.x} cy={g.y} r={g.r} className={cls} />
          if (g.kind === 'fan')
            return (
              <g key={i} className={cls}>
                <circle cx={g.x} cy={g.y} r={g.r} />
                <path d={`M${g.x - g.r!} ${g.y}H${g.x + g.r!}M${g.x} ${g.y - g.r!}V${g.y + g.r!}`} />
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
      <g className="labels" aria-hidden>
        {ROOMS.map((r) => {
          const lx = r.label?.x ?? r.rect.x + r.rect.w / 2
          const ly = r.label?.y ?? r.rect.y + r.rect.h / 2
          return (
            <g key={r.id} className={`room${sel === r.id ? ' sel' : ''}`}>
              <text x={lx} y={ly - 4} className="name">
                {r.id === 'outside' ? 'Outside' : plain(r.short === 'INCU' ? 'INCUBATION' : r.short === 'FRUIT' ? 'FRUITING' : r.short)}
              </text>
              <text x={lx} y={ly + 14} className="kw">
                {kW(reading.rooms[r.id])}
              </text>
            </g>
          )
        })}
      </g>
      <g className="tokens">
        {tokens.map((t) => (
          <g key={t.key} className={`tok${!t.more && armed === subjectKey(subjectOf(t)) ? ' armed' : ''}${t.more ? ' more' : ''}`} onPointerDown={down(t)} role="button" tabIndex={0} aria-label={t.more ? `${t.more} more in ${where(t.room)}` : `${t.kind === 'cart' ? 'Cart' : 'Lot'} ${t.text}, ${t.blocks} blocks, in ${where(t.room)}. Drag it to a room, or press Enter to move it.`} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), tap(t))}>
            <rect x={t.x} y={t.y} width={t.w} height={t.h} rx={4} />
            <text x={t.x + t.w / 2} y={t.y + TOKEN_H / 2 + 3.5} textLength={t.text.length > 6 ? t.w - 6 : undefined} lengthAdjust="spacingAndGlyphs">
              {t.text}
            </text>
          </g>
        ))}
        {drag && (
          <g className="tok ghost" aria-hidden>
            <rect x={drag.x - drag.token.w / 2} y={drag.y - drag.token.h / 2} width={drag.token.w} height={drag.token.h} rx={4} />
            <text x={drag.x} y={drag.y + 3.5}>{drag.token.text}</text>
          </g>
        )}
      </g>
      <text x={790} y={330} className="tag end">
        N ›
      </text>
    </svg>
  )
}

function RoomPanel({ room, f, warns, onStock, d, mover }: { room: Room; f: Farm; warns: string[]; onStock: () => void; d: MoverData; mover: Mover }) {
  const { config, on, reading } = usePower()
  const circuits = allCircuits(config.heater)
  const items = circuits.flatMap((c) => c.items.filter((i) => i.room === room.id).map((i) => ({ i, c })))
  const feeds = circuits.filter((c) => c.items.some((i) => i.room === room.id) || OUTLET_ROOM[c.id] === room.id)
  const places = PLACES.filter((x) => x.room === room.id && x.id !== 'outside')
  const now = f.sens.board.filter((b) => places.some((x) => x.id === b.place) && b.last !== null)
  return (
    <div className="d-roompanel">
      <Card title={roomWord(room)} right={<b className="num">{W(reading.rooms[room.id])}</b>}>
        {room.alt && <p className="small muted" style={{ marginTop: 0 }}>{plain(room.alt)}</p>}
        {warns.map((w, i) => (
          <p key={i} className="small" style={{ color: 'var(--d-soon)', fontWeight: 600 }}>
            {spText(w)}
          </p>
        ))}
        <div className="d-kv d-kv-stack">
          {room.setPoints.map((s) => (
            <Kv key={s.label} k={plain(s.label)} v={spText(s.value)} />
          ))}
        </div>
      </Card>
      {now.length > 0 && (
        <Card title="Climate now">
          <div className="d-kv">
            {now.flatMap((b) =>
              b.measures
                .filter((m) => m.value !== null)
                .map((m) => <Kv key={`${b.place}${m.measure}`} k={`${now.length > 1 ? `${plain(PLACES.find((x) => x.id === b.place)!.label)}, ` : ''}${m.measure === 'temp' ? 'temperature' : m.measure === 'rh' ? 'humidity' : 'CO2'}`} v={<span style={{ color: m.alarm ? 'var(--d-alarm)' : m.side !== 'ok' ? '#B4530A' : undefined }}>{m.measure === 'temp' ? `${m.value!.toFixed(1)} °C` : m.measure === 'rh' ? `${Math.round(m.value!)}%` : `${Math.round(m.value!).toLocaleString('en-US')} ppm`}</span>} />),
            )}
          </div>
        </Card>
      )}
      <Card title={`Machines (${items.length})`}>
        {items.length === 0 ? (
          <p className="small muted">No powered machines here.</p>
        ) : (
          <div className="d-brkitems">
            {items.map(({ i, c }) => (
              <div key={i.id} className="it" style={{ opacity: on.has(c.id) ? 1 : 0.6 }}>
                <span>
                  <b>
                    {i.qty > 1 ? `${i.qty} × ` : ''}
                    {warnText(i.name)}
                  </b>
                  <small>Breaker {c.tag}</small>
                </span>
                <b className="num">{on.has(c.id) ? W(itemWatts(i.id, i.w, config.overrides)) : 'Off'}</b>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card title="Breakers">
        <div className="d-brks one" style={{ margin: 0 }}>
          {feeds.map((c) => (
            <BreakerRow key={c.id} c={c} />
          ))}
        </div>
        {feeds.some((c) => c.items.some((i) => i.room !== room.id)) && <p className="small muted">Some breakers also feed other rooms. Switching one here switches the whole breaker.</p>}
      </Card>
      <RoomThings room={room.id} d={d} mover={mover} onStock={onStock} />
    </div>
  )
}

const n1 = (n: number) => fmtQty(Math.round(n * 1000) / 1000)

/** Carts and lots in the room, the stock kept here (and where else it sits), and what moved in or out lately. */
function RoomThings({ room, d, mover, onStock }: { room: RoomId; d: MoverData; mover: Mover; onStock: () => void }) {
  const [more, setMore] = useState(false)
  const carts = LOT_ROOMS.includes(room) ? cartsInRoom(d.live, room) : []
  const stock = stockInRoom(d.items, d.moves, room)
  const counted = new Set(d.moves.map((m) => m.item_id))
  const all = roomLog(d.log, room, 999)
  const log = all.slice(0, more ? 40 : 5)
  const blocks = carts.reduce((n, c) => n + c.blocks, 0)
  const arm = (s: Subject) => mover.arm(s)
  return (
    <>
      {LOT_ROOMS.includes(room) && (
        <Card title={`Carts and lots (${blocks} blocks)`}>
          {carts.length === 0 ? (
            <p className="small muted">No live blocks in this room.</p>
          ) : (
            <div className="d-brkitems">
              {carts.flatMap((c) =>
                c.cart
                  ? [
                      <div key={`c${c.cart}`} className="it">
                        <span>
                          <b>Cart {c.cart}</b>
                          <small>
                            {c.lots.map((l) => l.lot.lot_code).join(', ')} · {c.blocks} blocks
                            {c.rooms.length > 1 ? ` · rest of the cart in ${c.rooms.filter((r) => r !== room).map(where).join(', ').toLowerCase()}` : ''}
                          </small>
                        </span>
                        <Btn sm kind="outline" onClick={() => arm({ kind: 'cart', cart: c.cart!, from: room })}>Move</Btn>
                      </div>,
                    ]
                  : c.lots.map((l) => (
                      <div key={l.lot.id} className="it">
                        <span>
                          <b>{l.lot.lot_code}</b>
                          <small>No cart · {l.blocks} blocks · {l.lot.status === 'incubating' ? 'incubating' : 'fruiting'}</small>
                        </span>
                        <Btn sm kind="outline" onClick={() => arm({ kind: 'lot', lotId: l.lot.id })}>Move</Btn>
                      </div>
                    )),
              )}
            </div>
          )}
        </Card>
      )}
      <Card title="Stock kept here" right={<Btn sm kind="quiet" onClick={onStock}>Supplies</Btn>}>
        {stock.length === 0 ? (
          <p className="small muted">No supplies are kept here. Move some here from another room, or pick a room on an item in Supplies.</p>
        ) : (
          <div className="d-brkitems">
            {stock.map((r) => (
              <div key={r.item.id} className="it">
                <span>
                  <b>{r.item.name}</b>
                  <small>
                    {counted.has(r.item.id) ? `${n1(r.qty)} ${r.item.unit} here` : 'Not counted'}
                    {r.home ? '' : ' · kept elsewhere, some moved here'}
                    {r.elsewhere.length > 0 ? ` · also ${r.elsewhere.map((e) => `${n1(e.qty)} in ${where(e.room).toLowerCase()}`).join(', ')}` : ''}
                  </small>
                </span>
                <Btn sm kind="outline" disabled={!(r.qty > 0)} onClick={() => arm({ kind: 'stock', itemId: r.item.id, from: room })}>Move</Btn>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card title="Moved in and out">
        {log.length === 0 ? (
          <p className="small muted">Nothing has moved in or out yet.</p>
        ) : (
          <div className="d-kv">
            {log.map((l) => (
              <Kv
                key={l.id}
                k={`${dayShort(l.day)} · ${l.to_room === room ? 'in from' : 'out to'} ${where(l.to_room === room ? l.from_room : l.to_room).toLowerCase()}`}
                v={`${l.kind === 'cart' ? `Cart ${l.cart}, ` : ''}${l.kind === 'stock' ? l.label : l.label}${l.qty === null ? '' : ` · ${n1(Number(l.qty))} ${l.unit ?? ''}`}`}
              />
            ))}
          </div>
        )}
        {all.length > 5 && (
          <Btn sm kind="quiet" onClick={() => setMore(!more)}>
            {more ? 'Show fewer' : `Show all ${all.length}`}
          </Btn>
        )}
      </Card>
    </>
  )
}

/** The move: what, where to (one button per room), how much for stock, a note, then Move. One undo step. */
function MoveSheet({ mover, onClose }: { mover: Mover; onClose: () => void }) {
  const toast = useToast()
  const i = mover.info!
  const sec = sectionById('farm')
  const go = async () => {
    const msg = await mover.run(getInitials() || null)
    if (msg) toast.saved(plain(msg))
  }
  return (
    <FormFrame
      title={`Move ${plain(i.title)}`}
      section={sec}
      onClose={onClose}
      foot={
        <Btn kind="primary" big block disabled={!mover.to || mover.busy} onClick={() => void go()}>
          {mover.to ? `Move to ${where(mover.to).toLowerCase()}` : 'Pick a room'}
        </Btn>
      }
    >
      <div style={{ display: 'grid', gap: 14 }}>
        <p className="small" style={{ margin: 0 }}>
          {plain(i.what)}. Now in <b>{where(i.from).toLowerCase()}</b>.
        </p>
        <div>
          <p className="small muted" style={{ margin: '0 0 6px' }}>Move to</p>
          <div className="d-movegrid" role="radiogroup" aria-label="Move to">
            {i.rooms.map((r) => (
              <button key={r} type="button" role="radio" aria-checked={mover.to === r} disabled={r === i.from} className={`d-moveroom${mover.to === r ? ' on' : ''}`} onClick={() => mover.target(r)}>
                {where(r)}
                {r === i.from && <small>here now</small>}
              </button>
            ))}
          </div>
        </div>
        {i.stock && (
          <>
            <Toggle on={mover.all} onChange={mover.setAll} label={`All of it (${n1(i.stock.total)} ${i.stock.item.unit})`} sub={mover.to ? `Keep it in ${where(mover.to).toLowerCase()} from now on: deliveries go there too.` : 'And keep it in the new room from now on.'} />
            {!mover.all && <TextField label={`How much (${i.stock.item.unit}, up to ${n1(i.stock.here)})`} value={mover.qty} onChange={mover.setQty} decimal />}
          </>
        )}
        <TextField label="Note (optional)" value={mover.notes} onChange={mover.setNotes} placeholder="Why it moved" />
        {mover.warnings.map((w) => (
          <p key={w} className="small" style={{ margin: 0, color: 'var(--d-soon)', fontWeight: 600 }}>
            {plain(w)}
          </p>
        ))}
        {mover.error && (
          <p className="small" role="alert" style={{ margin: 0, color: 'var(--d-alarm)', fontWeight: 600 }}>
            {plain(mover.error)}
          </p>
        )}
      </div>
    </FormFrame>
  )
}

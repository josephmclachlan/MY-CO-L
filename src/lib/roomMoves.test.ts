// ROOM MOVES (Joseph, 8 Dec 2026): mock trials of moving carts, lots and stock between rooms, with history,
// undo, backup and reload checks, hand-worked numbers, and a random stress run with fixed invariants.
import { describe, expect, it } from 'vitest'
import { EDIT_LOG, MemoryBackend, Store, type Row } from './store'
import type { EditEntry } from './history'
import type { BlockLot } from './xeno'
import type { Item, Move } from './cargo'
import { onHandMap, weeklyUse } from './cargo'
import { newItem, newMove, receive, setCount, bookRun } from './cargoActions'
import { board } from './mission'
import { harvestSession, moveToFruiting, setLotPlace } from './recordsActions'
import { traceLot } from './money'
import { buildLedger, DEFAULT_LEDGER_PREFS } from './ledger'
import {
  LOT_ROOMS,
  ROOM_MOVES,
  STOCK_ROOMS,
  TRANSFER,
  blocksByRoom,
  cartsInRoom,
  deleteStockMove,
  groupCarts,
  itemRooms,
  lotAfterMove,
  lotRoom,
  lotTrail,
  moveAllStock,
  moveCart,
  moveLots,
  moveStock,
  nextMoveRef,
  planTokens,
  qtyIn,
  roomAt,
  roomLog,
  spaceWarning,
  splitText,
  stockInRoom,
  type LiveLot,
  type RoomMove,
} from './roomMoves'
import { ROOMS } from '../data/rooms'
import { rng } from './testkit'

Store.GROUP_MS = 0
const SEEDS = Number(process.env.STRESS_SEEDS ?? 3)
const STEPS = Number(process.env.STRESS_STEPS ?? 400)
const settle = () => new Promise((r) => setTimeout(r, 0))
// Undo may leave a field it added back as null; compare records without empty fields or stamps.
const clean = (r: Row) => Object.fromEntries(Object.entries(r).filter(([k, v]) => k !== 'updated_at' && k !== 'created_at' && v !== null && v !== undefined).sort(([a], [b]) => a.localeCompare(b)))
const snap = (st: Store, tables: string[]) => JSON.stringify(tables.map((t) => st.rows(t).map(clean).sort((a, b) => String(a.id).localeCompare(String(b.id)))))

const lot = (id: string, o: Partial<BlockLot> = {}): BlockLot => ({
  id,
  lot_code: id.toUpperCase(),
  species_key: 'blue-oyster',
  strain_id: null,
  grain_run_id: null,
  g2_bags_used: null,
  bag_count: 30,
  knock_date: '2026-12-01',
  status: 'incubating',
  notes: null,
  cart: null,
  room: 'incubation',
  ...o,
})

async function farm() {
  const st = new Store(new MemoryBackend())
  const lots = [
    lot('b1', { cart: 'C-07' }),
    lot('b2', { cart: 'C-07', bag_count: 20 }),
    lot('b3', { cart: 'C-08', room: 'fruiting', status: 'fruiting', to_fruiting_on: '2026-11-20', knock_date: '2026-11-01' }),
    lot('b4', { cart: null, room: null, bag_count: 12 }), // no room ever set: incubation by its stage
  ]
  const soy = newItem({ name: 'Soy hulls', unit: 'kg', room: 'packing', code: 'SOY' })
  const bags = newItem({ name: 'Grow bags', unit: 'bags', room: 'packing', code: 'BAGS' })
  const none = newItem({ name: 'Gloves', unit: 'boxes', room: null })
  await st.action('SETUP', async () => {
    await st.put('block_lots', lots)
    await st.put('items', [soy, bags, none])
  }, { undoable: false })
  for (const t of ['block_lots', 'items', 'stock_moves', ROOM_MOVES, 'harvests', 'lot_losses', EDIT_LOG]) await st.ensure(t)
  return { st, soy, bags, none }
}
const liveOf = (st: Store): LiveLot[] => board(st.rows<BlockLot>('block_lots'), [], [], '2026-12-08').map((r) => ({ lot: r.lot, blocks: r.blocks }))
const ctx = (st: Store, extra: Record<string, unknown> = {}) => ({ day: '2026-12-08', who: 'jm', log: st.rows<RoomMove>(ROOM_MOVES), moves: st.rows<Move>('stock_moves'), ...extra })
const items = (st: Store) => st.rows<Item>('items')
const it1 = (st: Store, id: string) => items(st).find((i) => i.id === id)!

describe('room moves: pure rules', () => {
  it('a lot with no room sits where its stage says', () => {
    expect(lotRoom({ room: null, status: 'incubating' })).toBe('incubation')
    expect(lotRoom({ room: null, status: 'fruiting' })).toBe('fruiting')
    expect(lotRoom({ room: 'lab', status: 'fruiting' })).toBe('lab')
  })
  it('into fruiting changes the stage once; elsewhere only the room changes', () => {
    const a = lotAfterMove(lot('x'), 'fruiting', '2026-12-08')
    expect(a).toMatchObject({ room: 'fruiting', status: 'fruiting', to_fruiting_on: '2026-12-08' })
    const b = lotAfterMove(lot('y', { status: 'fruiting', to_fruiting_on: '2026-12-01', room: 'fruiting' }), 'packing', '2026-12-08')
    expect(b).toMatchObject({ room: 'packing', status: 'fruiting', to_fruiting_on: '2026-12-01' })
    const c = lotAfterMove(lot('z', { to_fruiting_on: '2026-12-02' }), 'fruiting', '2026-12-08')
    expect(c.to_fruiting_on).toBe('2026-12-02') // a day already set is kept
  })
  it('carts group by name, loose lots last; a cart in two rooms is split', () => {
    const rows: LiveLot[] = [
      { lot: lot('a', { cart: 'C-10' }), blocks: 10 },
      { lot: lot('b', { cart: 'C-2' }), blocks: 5 },
      { lot: lot('c', { cart: 'C-2', room: 'fruiting', status: 'fruiting' }), blocks: 7 },
      { lot: lot('d'), blocks: 3 },
    ]
    const g = groupCarts(rows)
    expect(g.map((x) => x.cart)).toEqual(['C-2', 'C-10', null]) // numeric order: C-2 before C-10
    expect(g[0]).toMatchObject({ blocks: 12, rooms: ['fruiting', 'incubation'], room: 'fruiting' })
    expect(cartsInRoom(rows, 'incubation').map((x) => [x.cart, x.blocks, x.rooms.length])).toEqual([
      ['C-2', 5, 2],
      ['C-10', 10, 1],
      [null, 3, 0],
    ])
    expect(Object.fromEntries(blocksByRoom(rows))).toEqual({ incubation: 18, fruiting: 7 })
  })
  it('space warning: hand-worked (fruiting 650 spaces, 640 there, 30 coming = 20 too many)', () => {
    const there: LiveLot[] = [{ lot: lot('f', { room: 'fruiting', status: 'fruiting' }), blocks: 640 }]
    const coming: LiveLot[] = [{ lot: lot('g'), blocks: 30 }]
    expect(spaceWarning([...there, ...coming], coming, 'fruiting', { incubation: 0, fruiting: 650 })).toBe('FRUITING HOLDS 640 BLOCKS AND HAS 650 SPACES. THESE 30 MAKE 670: 20 TOO MANY.')
    expect(spaceWarning([...there, ...coming], coming, 'fruiting', { incubation: 0, fruiting: 670 })).toBeNull()
    expect(spaceWarning([...there, ...coming], coming, 'fruiting', { incubation: 0, fruiting: 0 })).toBeNull() // not set = no check
    expect(spaceWarning([...there, ...coming], coming, 'lab', { incubation: 10, fruiting: 10 })).toBeNull()
  })
  it('move references count up per day across the log and stock moves', () => {
    expect(nextMoveRef([], [], '2026-12-08')).toBe('MOVE-20261208-1')
    expect(nextMoveRef([{ batch: 'MOVE-20261208-1' }], [{ run_ref: 'MOVE-20261208-2' }, { run_ref: 'RUN-20261208-1' }], '2026-12-08')).toBe('MOVE-20261208-3')
  })
  it('stock per room: hand-worked borrow rule, parts always add to the total', () => {
    const it: Item = newItem({ name: 'Soy', unit: 'kg', room: 'packing' })
    const mv = (qty: number, room: string | null = null, reason = 'delivery'): Move => ({ ...newMove(it.id, qty, reason), room })
    // 100 in, 30 moved to the cook room, then a run takes 80 off the home room: packing 70 - 80 = -10, so it
    // borrows 10 from the cook room. Expected: packing 0, cook 20, total 20.
    const moves = [mv(100), mv(-30, 'packing', TRANSFER), mv(30, 'boiling', TRANSFER), mv(-80, null, 'run')]
    expect(itemRooms(it, moves)).toEqual([{ room: 'boiling', qty: 20 }])
    expect(onHandMap(moves).get(it.id)).toBe(20)
    // the 30 moved does not count as use
    expect(weeklyUse(it, undefined, moves, Date.parse('2026-12-08'))!.perWeek).toBeCloseTo(80, 6)
    expect(splitText(it, [mv(100), mv(-30, 'packing', TRANSFER), mv(30, 'boiling', TRANSFER)], (r) => r.slice(0, 4).toUpperCase())).toBe('PACK 70 · BOIL 30')
  })
  it('the plan marks sit inside their rooms and never overlap', () => {
    const rows: LiveLot[] = []
    for (let i = 0; i < 40; i++) rows.push({ lot: lot(`i${i}`, { cart: `C-${i}` }), blocks: 10 })
    for (let i = 0; i < 5; i++) rows.push({ lot: lot(`l${i}`, { cart: `L-${i}`, room: 'lab' }), blocks: 4 })
    const t = planTokens(rows)
    for (const k of t) {
      const r = ROOMS.find((x) => x.id === k.room)!.rect
      expect(k.x >= r.x && k.x + k.w <= r.x + r.w && k.y >= r.y && k.y + k.h <= r.y + r.h, k.key).toBe(true)
      expect(roomAt(k.x + k.w / 2, k.y + k.h / 2)).toBe(k.room)
    }
    for (let a = 0; a < t.length; a++) for (let b = a + 1; b < t.length; b++) {
      const p = t[a], q = t[b]
      expect(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, `${p.key} vs ${q.key}`).toBe(true)
    }
    // 40 carts do not fit in incubation (10 a row, 3 rows): 29 marks and a "+11"
    const inc = t.filter((k) => k.room === 'incubation')
    expect(inc.length).toBe(30)
    expect(inc.find((k) => k.more)!.more).toBe(11)
    expect(inc.reduce((n, k) => n + k.blocks, 0)).toBe(400) // the +11 mark carries their blocks
  })
})

describe('room moves: mock trial on a farm', () => {
  it('moving cart C-07 to fruiting moves both its lots, changes their stage, logs and undoes as one step', async () => {
    const { st } = await farm()
    const before = snap(st, ['block_lots'])
    await st.action('MOVE CART C-07 TO FRUITING', () => moveCart(st, liveOf(st), 'C-07', 'fruiting', ctx(st)))
    const l = (id: string) => st.rows<BlockLot>('block_lots').find((x) => x.id === id)!
    expect(l('b1')).toMatchObject({ room: 'fruiting', status: 'fruiting', to_fruiting_on: '2026-12-08' })
    expect(l('b2')).toMatchObject({ room: 'fruiting', status: 'fruiting' })
    expect(l('b4').room).toBeNull() // not on the cart
    // MISSION board: their move is DONE now
    const rows = board(st.rows<BlockLot>('block_lots'), [], [], '2026-12-08')
    expect(rows.filter((r) => r.lot.cart === 'C-07').every((r) => r.move === 'DONE')).toBe(true)
    // per room, by place: fruiting 30+20+30 = 80, incubation 12 (b4)
    expect(Object.fromEntries(blocksByRoom(liveOf(st)))).toEqual({ fruiting: 80, incubation: 12 })
    // log: one line per lot, one batch, kind cart
    const log = st.rows<RoomMove>(ROOM_MOVES)
    expect(log.map((x) => [x.label, x.kind, x.cart, x.from_room, x.to_room, x.qty, x.batch, x.who]).sort()).toEqual([
      ['B1', 'cart', 'C-07', 'incubation', 'fruiting', 30, 'MOVE-20261208-1', 'JM'],
      ['B2', 'cart', 'C-07', 'incubation', 'fruiting', 20, 'MOVE-20261208-1', 'JM'],
    ])
    // history: every write carries the one label
    await settle()
    const hist = st.rows<EditEntry>(EDIT_LOG).filter((e) => e.label === 'MOVE CART C-07 TO FRUITING')
    expect(hist.map((e) => `${e.table_name}:${e.op}`).sort()).toEqual(['block_lots:update', 'block_lots:update', 'room_moves:create', 'room_moves:create'])
    // undo: lots back, log lines gone
    expect(await st.undo()).toBe('MOVE CART C-07 TO FRUITING')
    expect(snap(st, ['block_lots'])).toBe(before)
    expect(st.rows(ROOM_MOVES)).toEqual([])
  })

  it('a lot already in the room is refused; finished lots never move; rooms without blocks are refused', async () => {
    const { st } = await farm()
    await expect(moveLots(st, liveOf(st).filter((r) => r.lot.id === 'b3'), 'fruiting', ctx(st))).rejects.toThrow(/ALREADY IN FRUITING/)
    await expect(moveLots(st, liveOf(st).filter((r) => r.lot.id === 'b1'), 'outside', ctx(st))).rejects.toThrow(/CANNOT GO TO/)
    const spent = { lot: lot('s', { status: 'spent' }), blocks: 5 }
    await expect(moveLots(st, [spent], 'lab', ctx(st))).rejects.toThrow(/ONLY LIVE LOTS/)
    await expect(moveCart(st, liveOf(st), 'C-99', 'lab', ctx(st))).rejects.toThrow(/NO LIVE LOTS/)
  })

  it('a fruiting lot taken to packing keeps its stage and pick days; its trail shows every room', async () => {
    const { st } = await farm()
    await st.action('A', () => moveLots(st, liveOf(st).filter((r) => r.lot.id === 'b3'), 'packing', ctx(st, { day: '2026-12-05' })))
    await st.action('B', () => moveLots(st, liveOf(st).filter((r) => r.lot.id === 'b3'), 'fruiting', ctx(st, { day: '2026-12-07' })))
    const b3 = st.rows<BlockLot>('block_lots').find((x) => x.id === 'b3')!
    expect(b3).toMatchObject({ status: 'fruiting', to_fruiting_on: '2026-11-20', room: 'fruiting' })
    expect(lotTrail(b3, st.rows<RoomMove>(ROOM_MOVES))).toEqual([
      { room: 'fruiting', from: '2026-11-01', to: '2026-12-05' },
      { room: 'packing', from: '2026-12-05', to: '2026-12-07' },
      { room: 'fruiting', from: '2026-12-07', to: null },
    ])
    // TRACE carries the same trail
    const t = traceLot(b3, { lots: [b3], cooks: [], grains: [], cultures: [], strains: [], harvests: [], losses: [], roomMoves: st.rows<RoomMove>(ROOM_MOVES) })
    expect(t.trail.map((x) => x.room)).toEqual(['fruiting', 'packing', 'fruiting'])
    expect(roomLog(st.rows<RoomMove>(ROOM_MOVES), 'packing').map((x) => x.to_room)).toEqual(['fruiting', 'packing'])
  })

  it('moves made elsewhere (MOVE TO FRUITING, first pick, room edit) land in the log too', async () => {
    const { st } = await farm()
    const b = (id: string) => st.rows<BlockLot>('block_lots').find((x) => x.id === id)!
    await st.action('M', () => moveToFruiting(st, b('b1'), '2026-12-08'))
    await st.action('H', () => harvestSession(st, { day: '2026-12-09', initials: 'jm', rows: [{ lot: b('b2'), kg: 3, flush: 1, grade: 'A' }] }))
    await st.action('P', () => setLotPlace(st, b('b4'), { room: 'lab' }))
    await st.action('P2', () => setLotPlace(st, b('b4'), { knocked_by: 'jm' })) // no room change: no line
    const log = st.rows<RoomMove>(ROOM_MOVES)
    expect(log.map((x) => [x.label, x.from_room, x.to_room, x.day]).sort()).toEqual([
      ['B1', 'incubation', 'fruiting', '2026-12-08'],
      ['B2', 'incubation', 'fruiting', '2026-12-09'],
      ['B4', 'incubation', 'lab', expect.any(String)],
    ])
  })

  it('an out-of-date copy of a lot never logs the same move twice', async () => {
    const { st } = await farm()
    const stale = st.rows<BlockLot>('block_lots').find((x) => x.id === 'b1')!
    await st.action('M1', () => moveToFruiting(st, stale, '2026-12-08'))
    await st.action('M2', () => moveToFruiting(st, stale, '2026-12-09')) // the screen still held the old copy
    await st.action('H', () => harvestSession(st, { day: '2026-12-10', initials: 'jm', rows: [{ lot: stale, kg: 2, flush: 1, grade: 'A' }] }))
    expect(st.rows<RoomMove>(ROOM_MOVES).filter((x) => x.ref_id === 'b1').length).toBe(1)
  })

  it('stock: deliveries land in the home room; a partial move is a zero-sum pair; uses come off home first', async () => {
    const { st, soy } = await farm()
    await st.action('IN', () => receive(st, soy.id, 200, 300, 'X'))
    await st.action('MOVE', () => moveStock(st, it1(st, soy.id), 'packing', 'boiling', 60, ctx(st)))
    const moves = () => st.rows<Move>('stock_moves')
    expect(itemRooms(it1(st, soy.id), moves())).toEqual([{ room: 'packing', qty: 140 }, { room: 'boiling', qty: 60 }])
    expect(onHandMap(moves()).get(soy.id)).toBe(200) // total unchanged
    const pair = moves().filter((m) => m.reason === TRANSFER)
    expect(pair.map((m) => [m.room, m.qty, m.run_ref])).toEqual([['packing', -60, 'MOVE-20261208-1'], ['boiling', 60, 'MOVE-20261208-1']])
    // cost of goods ignores the pair: with no lots, the only consumables cost would be the moved soy (none used)
    const led = buildLedger({ lots: [], losses: [], harvests: [], items: items(st), prices: st.rows('item_prices'), moves: moves(), cooks: [], bills: [], labour: [], prefs: DEFAULT_LEDGER_PREFS })
    expect(led.unallocated.consumables).toBe(0)
    // a run of 150 off home: packing 140 - 150 = -10 borrows 10 from the cook room
    await st.action('RUN', () => bookRun(st, 'RUN-20261208-1', [{ code: 'SOY', book: 150, unit: 'kg', qty: 150, basis: '' } as never], items(st), 'n'))
    expect(itemRooms(it1(st, soy.id), moves())).toEqual([{ room: 'boiling', qty: 50 }])
    // too much is refused, and nothing is written
    const n = moves().length
    await expect(st.action('X', () => moveStock(st, it1(st, soy.id), 'boiling', 'lab', 51, ctx(st)))).rejects.toThrow(/BOILING|COOK ROOM HAS 50/)
    expect(moves().length).toBe(n)
    // stockInRoom: packing still lists soy (its home) at 0, the cook room lists it as away
    expect(stockInRoom(items(st), moves(), 'packing').find((r) => r.item.id === soy.id)).toMatchObject({ qty: 0, home: true })
    expect(stockInRoom(items(st), moves(), 'boiling').find((r) => r.item.id === soy.id)).toMatchObject({ qty: 50, home: false })
  })

  it('move all: everything ends in the new room, it becomes the home, later deliveries go there; undo puts it all back', async () => {
    const { st, bags } = await farm()
    await st.action('IN', () => receive(st, bags.id, 500, null, null))
    await st.action('M1', () => moveStock(st, it1(st, bags.id), 'packing', 'lab', 100, ctx(st)))
    await st.action('M2', () => moveStock(st, it1(st, bags.id), 'packing', 'boiling', 50, ctx(st)))
    const was = snap(st, ['items', 'stock_moves', ROOM_MOVES])
    await st.action('ALL', () => moveAllStock(st, it1(st, bags.id), 'boiling', ctx(st)))
    const moves = () => st.rows<Move>('stock_moves')
    expect(it1(st, bags.id).room).toBe('boiling')
    expect(itemRooms(it1(st, bags.id), moves())).toEqual([{ room: 'boiling', qty: 500 }])
    const line = st.rows<RoomMove>(ROOM_MOVES).find((x) => x.batch === 'MOVE-20261208-3')!
    expect(line).toMatchObject({ qty: 500, to_room: 'boiling', kind: 'stock' })
    await st.action('IN2', () => receive(st, bags.id, 20, null, null))
    expect(qtyIn(it1(st, bags.id), moves(), 'boiling')).toBe(520)
    await st.undo()
    await st.undo()
    expect(snap(st, ['items', 'stock_moves', ROOM_MOVES])).toBe(was)
    await expect(moveAllStock(st, { ...it1(st, bags.id), room: 'boiling' }, 'boiling', ctx(st, { moves: [] }))).rejects.toThrow(/ALREADY/)
  })

  it('deleting one half of a room move deletes both, so the count never changes', async () => {
    const { st, soy } = await farm()
    await st.action('IN', () => receive(st, soy.id, 40, null, null))
    await st.action('MOVE', () => moveStock(st, it1(st, soy.id), 'packing', 'lab', 15, ctx(st)))
    const half = st.rows<Move>('stock_moves').find((m) => m.reason === TRANSFER && Number(m.qty) > 0)!
    await st.action('DEL', async () => void (await deleteStockMove(st, half, st.rows<Move>('stock_moves'))))
    expect(st.rows<Move>('stock_moves').filter((m) => m.reason === TRANSFER)).toEqual([])
    expect(onHandMap(st.rows<Move>('stock_moves')).get(soy.id)).toBe(40)
    // a plain move is deleted alone
    const use = newMove(soy.id, -5, 'use')
    await st.action('USE', () => st.put('stock_moves', use))
    expect(await deleteStockMove(st, use, st.rows<Move>('stock_moves'))).toBe(1)
  })

  it('an item with no home room: its stock sits in NO ROOM and moving all gives it a home', async () => {
    const { st, none } = await farm()
    await st.action('IN', () => receive(st, none.id, 6, null, null))
    expect(itemRooms(it1(st, none.id), st.rows<Move>('stock_moves'))).toEqual([{ room: 'none', qty: 6 }])
    await st.action('ALL', () => moveAllStock(st, it1(st, none.id), 'lab', ctx(st)))
    expect(itemRooms(it1(st, none.id), st.rows<Move>('stock_moves'))).toEqual([{ room: 'lab', qty: 6 }])
    expect(st.rows<Move>('stock_moves').filter((m) => m.reason === TRANSFER)).toEqual([]) // only the home changed
  })

  it('backup export and import, and a reload, keep every room and the move log', async () => {
    const { st, soy } = await farm()
    await st.action('IN', () => receive(st, soy.id, 90, null, null))
    await st.action('M', () => moveStock(st, it1(st, soy.id), 'packing', 'outside', 25, ctx(st)))
    await st.action('C', () => moveCart(st, liveOf(st), 'C-08', 'packing', ctx(st)))
    const json = await st.exportJson()
    const st2 = new Store(new MemoryBackend())
    await st2.importJson(json, { exact: true })
    for (const t of ['items', 'stock_moves', ROOM_MOVES, 'block_lots']) await st2.ensure(t)
    expect(itemRooms(it1(st2, soy.id), st2.rows<Move>('stock_moves'))).toEqual([{ room: 'packing', qty: 65 }, { room: 'outside', qty: 25 }])
    expect(st2.rows<RoomMove>(ROOM_MOVES).length).toBe(2)
    expect(liveOf(st2).find((r) => r.lot.id === 'b3')!.lot.room).toBe('packing')
    // reload: a new Store over the same saved data reads the same
    const be = new MemoryBackend()
    const st3 = new Store(be)
    await st3.importJson(json, { exact: true })
    const st4 = new Store(be)
    for (const t of ['items', 'stock_moves']) await st4.ensure(t)
    expect(itemRooms(it1(st4, soy.id), st4.rows<Move>('stock_moves'))).toEqual([{ room: 'packing', qty: 65 }, { room: 'outside', qty: 25 }])
  })

  it('count after moves: a count fixes the total; the parts still add up', async () => {
    const { st, soy } = await farm()
    await st.action('IN', () => receive(st, soy.id, 100, null, null))
    await st.action('M', () => moveStock(st, it1(st, soy.id), 'packing', 'lab', 30, ctx(st)))
    await st.action('COUNT', () => setCount(st, soy.id, 100, 80))
    const parts = itemRooms(it1(st, soy.id), st.rows<Move>('stock_moves'))
    expect(parts).toEqual([{ room: 'packing', qty: 50 }, { room: 'lab', qty: 30 }])
  })
})

describe('stress: random moves keep every invariant', () => {
  it.each(Array.from({ length: SEEDS }, (_, i) => 900 + i))('seed %i', async (seed) => {
    const r = rng(seed)
    const st = new Store(new MemoryBackend())
    const its: Item[] = Array.from({ length: 6 }, (_, i) => newItem({ name: `Item ${i}`, unit: 'kg', room: i === 5 ? null : r.pick(STOCK_ROOMS) }))
    const lots: BlockLot[] = Array.from({ length: 24 }, (_, i) => lot(`L${i}`, { cart: r.chance(0.8) ? `C-${r.int(8)}` : null, room: r.chance(0.2) ? null : r.pick(['incubation', 'fruiting', 'lab', 'packing']), status: r.chance(0.5) ? 'incubating' : 'fruiting', bag_count: 5 + r.int(40) })).map((l) => (l.room === 'fruiting' ? { ...l, status: 'fruiting' as const } : l))
    await st.action('SETUP', async () => {
      await st.put('items', its)
      await st.put('block_lots', lots)
    }, { undoable: false })
    for (const t of ['items', 'stock_moves', ROOM_MOVES, 'block_lots', 'harvests', 'lot_losses', EDIT_LOG]) await st.ensure(t)
    const blocksTotal = () => liveOf(st).reduce((n, x) => n + x.blocks, 0)
    const total0 = blocksTotal()
    const snaps: string[] = []
    const state = () => snap(st, ['items', 'stock_moves', ROOM_MOVES, 'block_lots'])
    const count = { lot: 0, cart: 0, stock: 0, all: 0, deliver: 0, use: 0, del: 0, undo: 0, refused: 0 }
    for (let step = 0; step < STEPS; step++) {
      const before = state()
      const c = ctx(st, { day: `2026-12-${String(1 + (step % 28)).padStart(2, '0')}` })
      const k = r.int(10)
      try {
        if (k === 0 && snaps.length) {
          await st.undo()
          const want = snaps.pop()
          if (state() !== want) throw Object.assign(new Error('undo mismatch'), { fatal: true })
          count.undo++
          continue
        }
        let did = true
        await st.action(`S${step}`, async () => {
          const it = r.pick(st.rows<Item>('items'))
          if (k === 1) await moveLots(st, [r.pick(liveOf(st))], r.pick(LOT_ROOMS), c), count.lot++
          else if (k === 2) {
            const carts = groupCarts(liveOf(st)).filter((g) => g.cart)
            if (!carts.length) throw new Error('none')
            await moveCart(st, liveOf(st), r.pick(carts).cart!, r.pick(LOT_ROOMS), c)
            count.cart++
          } else if (k === 3 || k === 4) {
            const parts = itemRooms(it, c.moves).filter((p) => p.qty > 0)
            if (!parts.length) throw new Error('none')
            const p = r.pick(parts)
            await moveStock(st, it, p.room, r.pick(STOCK_ROOMS), r.chance(0.2) ? p.qty : Math.round(r.next() * p.qty * 10) / 10 || 0.1, c)
            count.stock++
          } else if (k === 5) await moveAllStock(st, it, r.pick(STOCK_ROOMS), c), count.all++
          else if (k === 6) await st.put('stock_moves', newMove(it.id, 1 + r.int(50), 'delivery')), count.deliver++
          else if (k === 7) await st.put('stock_moves', newMove(it.id, -(1 + r.int(20)), r.pick(['use', 'run', 'count']))), count.use++
          else if (k === 8) {
            const m = st.rows<Move>('stock_moves')
            if (!m.length) throw new Error('none')
            await deleteStockMove(st, r.pick(m), m)
            count.del++
          } else did = false
        })
        if (did) {
          snaps.push(before)
          if (snaps.length > Store.UNDO_DEPTH) snaps.shift()
        }
      } catch (e) {
        if ((e as { fatal?: boolean }).fatal) expect.fail(`seed ${seed} step ${step}: UNDO did not return to the earlier state`)
        count.refused++
        expect(state(), `step ${step}: ${(e as Error).message}`).toBe(before) // a refused move writes nothing
      }
      // invariants after every step
      const moves = st.rows<Move>('stock_moves')
      const hand = onHandMap(moves)
      for (const it of st.rows<Item>('items')) {
        const parts = itemRooms(it, moves)
        const sum = Math.round(parts.reduce((n, p) => n + p.qty, 0) * 1000) / 1000
        expect(sum, `parts add up for ${it.name}`).toBeCloseTo(hand.get(it.id) ?? 0, 6)
        if ((hand.get(it.id) ?? 0) >= 0) for (const p of parts) expect(p.qty, `no room below zero for ${it.name}`).toBeGreaterThan(-0.0005)
        // transfers never count as use
        const noT = moves.filter((m) => m.reason !== TRANSFER)
        expect(weeklyUse(it, undefined, moves, Date.parse('2026-12-30'))).toEqual(weeklyUse(it, undefined, noT, Date.parse('2026-12-30')))
      }
      const byRef = new Map<string, number>()
      for (const m of moves) if (m.reason === TRANSFER) byRef.set(`${m.item_id}|${m.run_ref}`, (byRef.get(`${m.item_id}|${m.run_ref}`) ?? 0) + Number(m.qty))
      for (const [ref, s] of byRef) expect(Math.abs(s), `pair ${ref} adds to zero`).toBeLessThan(0.0005)
      expect(blocksTotal(), 'blocks are never made or lost by a move').toBe(total0)
      for (const x of liveOf(st)) expect(LOT_ROOMS).toContain(lotRoom(x.lot))
      for (const x of liveOf(st)) if (x.lot.room === 'fruiting') expect(x.lot.status).toBe('fruiting')
    }
    // the history replays to the live tables: every write of every move is in the edit log
    await settle()
    const out: Record<string, Record<string, Row>> = {}
    for (const e of st.rows<EditEntry>(EDIT_LOG)) {
      if (e.row_id === '*') continue
      const t = (out[e.table_name] ??= {})
      if (e.op === 'delete') delete t[e.row_id]
      else {
        const x: Row = e.op === 'create' ? { id: e.row_id } : { ...(t[e.row_id] ?? { id: e.row_id }) }
        for (const c of e.changes) x[c.f] = c.new
        t[e.row_id] = x
      }
    }
    for (const t of ['stock_moves', ROOM_MOVES, 'block_lots', 'items']) {
      const live = Object.fromEntries(st.rows(t).map((x) => [x.id, clean(x)]))
      const rebuilt = Object.fromEntries(Object.entries(out[t] ?? {}).map(([id, x]) => [id, clean(x)]))
      expect(rebuilt, `history replay of ${t}`).toEqual(live)
    }
    expect(count.lot + count.cart + count.stock + count.all).toBeGreaterThan(STEPS / 5)
  })
})

import { useState } from 'react'
import { moveToFruiting, setLotPlace } from '../../lib/recordsActions'
import { setLotStatus } from '../../lib/xenoActions'
import { ROOMS } from '../../data/rooms'
import { usePractice } from '../../store/usePractice'
import { useTable } from '../../store/StoreContext'
import { lotBagsLost } from '../../lib/xenoActions'
import type { LotLoss } from '../../lib/hazard'
import { LotLossForm } from '../pages/labParts'
import { SheetForm, sv } from '../ui/form'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useNav } from '../nav/route'
import { Btn, PickField, SpeciesBadge, usePhone } from '../ui/kit'
import { speciesLook } from '../species'
import { plain } from '../plain'
import { FormFrame, useSave } from './frame'

// Move a lot (spec 4.3): the lot, then a button per room with how full it is. Into fruiting uses
// moveToFruiting (the Terminal's MOVE); any other room uses setLotPlace. Also: log a pick, mark finished.

const PLACES = ROOMS.filter((r) => r.id === 'incubation' || r.id === 'fruiting' || r.id === 'lab' || r.id === 'packing')

export function MoveLotForm({ f, lotId, onClose }: { f: Farm; lotId?: string; onClose: () => void }) {
  const nav = useNav()
  const phone = usePhone()
  const sec = sectionById('grow')
  const practice = usePractice()
  const [id, setId] = useState<string | null>(lotId ?? null)
  const [act, setAct] = useState<'loss' | 'cart' | null>(null)
  const lotLoss = useTable<LotLoss>('lot_losses')
  const save = useSave()
  const row = f.rows.find((r) => r.lot.id === id) ?? null
  const used = (room: string) => f.rows.filter((r) => (r.lot.room ?? (r.lot.status === 'fruiting' ? 'fruiting' : 'incubation')) === room).reduce((n, r) => n + r.blocks, 0)
  const cap = (room: string) => (room === 'incubation' ? practice.roomIncBlocks : room === 'fruiting' ? practice.roomFruitBlocks : 0)
  const move = async (room: string) => {
    if (!row) return
    const name = plain(ROOMS.find((r) => r.id === room)?.name ?? room)
    const ok = await save.run(
      `MOVE ${row.lot.lot_code} TO ${room.toUpperCase()}`,
      async () => {
        if (room === 'fruiting' && row.lot.status === 'incubating') await moveToFruiting(save.store, row.lot, f.today)
        else await setLotPlace(save.store, row.lot, { room })
        return true
      },
      () => `${row.lot.lot_code} moved to ${name.toLowerCase()}.`,
    )
    if (ok !== null) onClose()
  }
  const finish = async () => {
    if (!row) return
    const ok = await save.run(`LOT ${row.lot.lot_code} SPENT`, () => setLotStatus(save.store, row.lot, 'spent'), () => `${row.lot.lot_code} marked finished.`)
    if (ok !== null) onClose()
  }
  return (
    <FormFrame title="Move a lot" section={sec} onClose={onClose}>
      <div style={{ display: 'grid', gap: 16 }}>
        <PickField label="Lot" value={id} options={f.rows.map((r) => ({ id: r.lot.id, label: r.lot.lot_code, sub: `${speciesLook(r.lot.species_key).name} · ${r.blocks} blocks · day ${r.days}`, lead: <SpeciesBadge species={r.lot.species_key} /> }))} onPick={setId} placeholder="Choose the lot" />
        {row && (
          <>
            <p className="small muted">
              Now in <b>{plain(ROOMS.find((r) => r.id === row.lot.room)?.name ?? row.lot.room ?? 'no room')}</b>{row.lot.cart ? <> on cart <b>{row.lot.cart}</b></> : null}, {row.lot.status === 'incubating' ? `incubating, day ${row.days}` : 'fruiting'}.
              {lotBagsLost(lotLoss, row.lot.id) > 0 ? ` ${lotBagsLost(lotLoss, row.lot.id)} of ${row.lot.bag_count} blocks lost.` : ''}{row.move === 'DUE' || row.move === 'LATE' ? ' It is ready to move to fruiting.' : ''}
            </p>
            <span className="eyebrow">Move to</span>
            <div style={{ display: 'grid', gap: 8, gridTemplateColumns: phone ? '1fr' : '1fr 1fr' }}>
              {PLACES.map((r) => {
                const c = cap(r.id)
                const u = used(r.id)
                const here = row.lot.room === r.id
                const free = c > 0 ? c - u : null
                return (
                  <button key={r.id} type="button" className="d-pagecard" disabled={here || save.busy} onClick={() => move(r.id)} style={{ opacity: here ? 0.5 : 1 }}>
                    <b>{plain(r.name)}</b>
                    <small>{here ? 'It is here now' : free === null ? 'No space count set' : free > 0 ? `${free} spaces free` : 'Full'}</small>
                    {c > 0 && (
                      <span style={{ display: 'block', height: 6, borderRadius: 6, background: 'var(--d-sunken)', overflow: 'hidden', marginTop: 6 }}>
                        <i style={{ display: 'block', height: 6, width: `${Math.min(100, (u / c) * 100)}%`, background: u > c ? 'var(--d-alarm)' : 'var(--d-sec)' }} />
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
            {save.err && <p className="small" style={{ color: 'var(--d-alarm)' }}>{save.err}</p>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Btn kind="outline" onClick={() => nav.open({ kind: 'harvest', lotId: row.lot.id })}>
                Log harvest
              </Btn>
              <Btn kind="outline" onClick={() => setAct('loss')}>
                Blocks lost
              </Btn>
              <Btn kind="quiet" onClick={() => setAct('cart')}>
                {row.lot.cart ? 'Change cart' : 'Set cart'}
              </Btn>
              <Btn kind="quiet" onClick={finish}>
                Mark finished
              </Btn>
            </div>
          </>
        )}
      </div>
      {row && act === 'loss' && <LotLossForm lot={row.lot} d={{ lotLoss }} today={f.today} section={sec} onClose={() => setAct(null)} />}
      {row && act === 'cart' && (
        <SheetForm
          title={`Cart for ${row.lot.lot_code}`}
          section={sec}
          today={f.today}
          onClose={() => setAct(null)}
          initial={{ cart: row.lot.cart ?? '' }}
          fields={[{ kind: 'text', key: 'cart', label: 'Cart', upper: true, optional: true, placeholder: 'C-07', hint: 'The code on the cart label. Scanning that label lists every lot on it.' }]}
          label={(v) => `LOT ${row.lot.lot_code} ON CART ${sv(v, 'cart').trim().toUpperCase() || 'NONE'}`}
          save={(v) => setLotPlace(save.store, row.lot, { cart: sv(v, 'cart').trim().toUpperCase() || null })}
          done={(v) => (sv(v, 'cart').trim() ? `${row.lot.lot_code} is on cart ${sv(v, 'cart').trim().toUpperCase()}.` : `${row.lot.lot_code} is off its cart.`)}
        />
      )}
    </FormFrame>
  )
}

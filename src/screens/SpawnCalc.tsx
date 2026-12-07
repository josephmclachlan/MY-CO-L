import { useEffect, useState } from 'react'
import { useApp } from '../settings/AppContext'
import { Select } from '../components/Select'
import { SPECIES } from '../data/species'
import { SOURCES, SUPPLIERS, sourceById, supplierById, type PlanLine } from '../data/spawnsources'
import { DEFAULT_LINES, setLines, setWeekLines, weekIsCustom, weekLines, type CropPlan } from '../data/cropplan'
import { addDays } from '../lib/xeno'
import { speciesSpawnBags } from '../lib/stockplan'
import {
  CART_BLOCKS,
  CART_LEVELS,
  CART_PER_LEVEL,
  PRESETS,
  addLine,
  calculate,
  changeSource,
  clampBpb,
  removeLine,
  rescale,
  sameSplit,
  setBlocks,
  snapLines,
  snapLoad,
  stepOf,
  total,
  type CalcSettings,
} from '../lib/spawncalc'

export const crc = (n: number) => `₡${Math.round(n).toLocaleString('en-US')}`
const kg = (n: number) => (Math.round(n * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 })
/** Own spawn for a line, in words: 3 G2 BAGS + 1 MASTER (0.3 lb of G2 a block, 6 lb G2 bags, one master line per species). */
const ownBags = (species: string, blocks: number) => {
  const b = speciesSpawnBags([{ key: species, bags: blocks }], 0)
  return `${b.g2} G2 BAG${b.g2 === 1 ? '' : 'S'} + ${b.g1} MASTER${b.g1 === 1 ? '' : 'S'}`
}
export const lbPerBlock = (species: string) => SPECIES.find((s) => s.id === species)?.cat?.lb ?? null
const firstPick = (species: string) => SPECIES.find((s) => s.id === species)?.cat?.d ?? null

/** A number box that keeps what you type until Enter or leaving the box. */
function NumBox({ value, onCommit, label, disabled, width = '4.5em', min = 0 }: { value: number; onCommit: (n: number) => void; label: string; disabled?: boolean; width?: string; min?: number }) {
  const [text, setText] = useState(String(value))
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    if (!editing) setText(String(value))
  }, [value, editing])
  const commit = () => {
    setEditing(false)
    const n = Number(text)
    if (text.trim() === '' || !Number.isFinite(n)) return setText(String(value))
    onCommit(Math.max(min, n))
  }
  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label={label}
      min={min}
      value={editing ? text : String(value)}
      disabled={disabled}
      style={{ width }}
      onFocus={() => setEditing(true)}
      onChange={(e) => (setEditing(true), setText(e.target.value))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur()
      }}
    />
  )
}

/** Six levels of 25, filled in line order. */
function CartLevels({ blocks }: { blocks: number }) {
  const n = Math.min(blocks, CART_BLOCKS)
  return (
    <div className="sc-cart" aria-label={`${n} of ${CART_BLOCKS} cart places used`} role="img">
      {Array.from({ length: CART_LEVELS }).map((_, lv) => {
        const inLevel = Math.max(0, Math.min(CART_PER_LEVEL, n - (CART_LEVELS - 1 - lv) * CART_PER_LEVEL))
        return (
          <div key={lv} className="sc-level">
            {Array.from({ length: CART_PER_LEVEL }).map((__, k) => <i key={k} className={k < inLevel ? 'on' : ''} />)}
          </div>
        )
      })}
    </div>
  )
}

export function SpawnCalc({ lines, settings, plan, knockDay, lock, onChange }: {
  lines: PlanLine[]
  settings: CalcSettings
  plan: CropPlan
  knockDay: string
  lock: boolean
  onChange: (lines: PlanLine[] | null, settings?: CalcSettings) => void
}) {
  const { sound } = useApp()
  const [addSrc, setAddSrc] = useState('own-comb-tooth')
  const [addN, setAddN] = useState(clampBpb(settings.blocksPerBag) * 5)
  const [weekPick, setWeekPick] = useState(knockDay)
  const [said, setSaid] = useState('')
  const bpb = clampBpb(settings.blocksPerBag)
  const step = stepOf(settings)
  const c = calculate(lines, settings, lbPerBlock)
  const load = total(lines)
  const usual = sameSplit(lines, plan.lines)
  const weeks = [0, 1, 2, 3, 4, 5].map((k) => addDays(knockDay, 7 * k))
  const draftIsWeek = weeks.find((d) => weekIsCustom(d, plan) && sameSplit(lines, weekLines(d, plan)))

  const set = (ls: PlanLine[], msg?: string) => {
    sound.chirp()
    setSaid(msg ?? '')
    onChange(ls)
  }
  const setS = (s: Partial<CalcSettings>) => {
    sound.chirp()
    onChange(lines, { ...settings, ...s })
  }
  const toLoad = (n: number) => {
    const target = settings.snap ? snapLoad(n, bpb) : Math.max(0, Math.floor(n))
    set(rescale(lines, target, bpb, settings.snap), target !== Math.floor(n) ? `${Math.floor(n)} IS NOT A WHOLE NUMBER OF BAGS AT ${bpb} BLOCKS A BAG. SET TO ${target}.` : '')
  }

  const used = new Set(lines.map((l) => l.source))
  const addable = SOURCES.filter((s) => !used.has(s.id))

  return (
    <div className="sc">
      <div className="section-title">SPAWN SPLIT CALCULATOR // {load} BLOCKS</div>
      <div className="tiny dim">
        SET THE CART LOAD AND EVERY SPECIES' BLOCKS. CHANGE THE LOAD AND THE SPLIT RESCALES, KEEPING EACH SPECIES' SHARE. CHANGE A SPECIES AND THE LOAD FOLLOWS. ADD OR REMOVE SPECIES BELOW. THE SPAWN ORDER, COST, CART LEVELS AND HARVEST UPDATE AS YOU GO. NOTHING CHANGES THE WEEKLY PLAN UNTIL YOU SAVE IT.
      </div>

      <div className="sc-row">
        <span className="sc-lbl">CART LOAD</span>
        <button type="button" disabled={lock || load < step} aria-label="Fewer blocks" onClick={() => toLoad(load - step)}>-{step}</button>
        <NumBox label="Cart load in blocks" value={load} disabled={lock} onCommit={toLoad} />
        <button type="button" disabled={lock} aria-label="More blocks" onClick={() => toLoad(load + step)}>+{step}</button>
        <span className="tiny dim">BLOCKS</span>
      </div>
      <div className="pl-pick sc-presets">
        {PRESETS.map((p) => (
          <button key={p} type="button" disabled={lock} className={load === p ? 'sel' : ''} aria-pressed={load === p} data-tip={`Split ${p} blocks by the current shares.`} onClick={() => toLoad(p)}>
            {p}{p === 130 ? ' STANDARD' : p === CART_BLOCKS ? ' FULL CART' : ''}
          </button>
        ))}
      </div>
      <div className="sc-cartrow">
        <CartLevels blocks={load} />
        <div className="tiny">
          <div>CART: <b>{c.cart.text}</b> ({CART_LEVELS} LEVELS X {CART_PER_LEVEL} = {CART_BLOCKS})</div>
          {c.cart.over ? <div className="warn">OVER ONE CART: {load - CART_BLOCKS} BLOCKS NEED A SECOND STEAM RUN.</div> : <div className="dim">{CART_BLOCKS - load} PLACES FREE.</div>}
        </div>
      </div>

      <div className="sc-row">
        <span className="sc-lbl">BLOCKS PER 500 G BAG</span>
        <button type="button" disabled={lock || bpb <= 1} aria-label="Fewer blocks per bag" onClick={() => setS({ blocksPerBag: bpb - 1 })}>-</button>
        <b className="sc-n">{bpb}</b>
        <button type="button" disabled={lock || bpb >= 12} aria-label="More blocks per bag" onClick={() => setS({ blocksPerBag: bpb + 1 })}>+</button>
        <span className="tiny dim">= {Math.round(c.gPerBlock)} G SPAWN A BLOCK, {c.pctOfBlock.toFixed(1)}% OF A 10 LB BLOCK</span>
      </div>
      <div className="sc-row">
        <button type="button" disabled={lock} className={settings.snap ? 'sel' : ''} aria-pressed={settings.snap} data-tip="Keep every species a whole number of bags when the load changes, so no spawn is left over." onClick={() => setS({ snap: !settings.snap })}>
          {settings.snap ? '[X]' : '[ ]'} WHOLE BAGS ONLY
        </button>
        <span className="sc-lbl">SALE PRICE</span>
        <NumBox label="Sale price in colones per kg" value={settings.salePerKg} disabled={lock} width="6em" onCommit={(n) => setS({ salePerKg: Math.round(n) })} />
        <span className="tiny dim">₡ / KG</span>
      </div>

      <div className="sc-lines">
        {c.lines.map((x, i) => {
          const sup = supplierById(x.supplier)
          const fp = firstPick(x.species)
          return (
            <div key={x.line.id} className="sc-line">
              <div className="sc-name">
                <b>{x.label}</b>
                <span className="dim tiny"> {sup.name}{x.species === 'blue-oyster' ? ' // P. OSTREATUS' : ''}</span>
              </div>
              <div className="sc-ctl">
                <button type="button" disabled={lock || x.line.blocks <= 0} aria-label={`Fewer ${x.label}`} onClick={() => set(setBlocks(lines, x.line.id, x.line.blocks - step))}>-{step}</button>
                <NumBox label={`${x.label} blocks`} value={x.line.blocks} disabled={lock} onCommit={(n) => set(setBlocks(lines, x.line.id, n))} />
                <button type="button" disabled={lock} aria-label={`More ${x.label}`} onClick={() => set(setBlocks(lines, x.line.id, x.line.blocks + step))}>+{step}</button>
                <span className="dim tiny">{load ? Math.round((x.line.blocks / load) * 100) : 0}%</span>
                <button type="button" className="sc-x" disabled={lock} aria-label={`Remove ${x.label}`} data-tip="Take this species out of the split." onClick={() => set(removeLine(lines, x.line.id))}>REMOVE</button>
              </div>
              <div className="sc-facts tiny">
                <span>{x.own ? 'MADE HERE' : x.supplier === 'funguslab' ? `${x.bags} BAG${x.bags === 1 ? '' : 'S'}` : `${kg(x.orderKg)} KG`}</span>
                <span>{x.own ? <span className="dim">GRAIN + BAGS</span> : x.cost == null ? <span className="warn">NO PRICE</span> : crc(x.cost)}</span>
                <span>{x.harvestKg == null ? <span className="warn">NO YIELD DATA</span> : `≈ ${kg(x.harvestKg)} KG`}</span>
                <span>{x.sales == null ? '' : crc(x.sales)}</span>
                {fp != null && <span className="dim">1ST PICK {fp} D</span>}
                {x.spareBlocks > 0 && <span className="warn">{x.spareBlocks} BLOCK{x.spareBlocks > 1 ? 'S\'' : '\'S'} SPAWN SPARE</span>}
              </div>
              <label className="sc-src">
                <span className="tiny dim">SOURCE</span>
                <Select aria-label={`Spawn source for line ${i + 1}`} value={x.line.source} disabled={lock} onChange={(e) => set(changeSource(lines, x.line.id, e.target.value))}>
                  {SUPPLIERS.map((sp) => (
                    <optgroup key={sp.id} label={sp.name}>
                      {SOURCES.filter((s) => s.supplier === sp.id && (s.id === x.line.source || !used.has(s.id))).sort((a, b) => Number(b.species === x.species) - Number(a.species === x.species)).map((s) => <option key={s.id} value={s.id}>{s.label} // {sp.name}</option>)}
                    </optgroup>
                  ))}
                </Select>
                {x.own ? (
                  <span className="tiny dim">OWN SPAWN: {ownBags(x.species, x.line.blocks)}. NOTHING TO ORDER.</span>
                ) : x.supplier === 'other' || settings.prices[x.line.source] != null ? (
                  <>
                    <NumBox label={`${x.label} price per kg`} value={x.perKg ?? 0} disabled={lock} width="6em" onCommit={(n) => setS({ prices: { ...settings.prices, [x.line.source]: Math.round(n) } })} />
                    <span className="tiny dim">₡ / KG{sup.delivered ? ' DELIVERED' : ' + IVA'}</span>
                    {settings.prices[x.line.source] != null && x.supplier !== 'other' && (
                      <button type="button" disabled={lock} onClick={() => { const p = { ...settings.prices }; delete p[x.line.source]; setS({ prices: p }) }}>LIST PRICE</button>
                    )}
                  </>
                ) : (
                  <button type="button" disabled={lock} data-tip="Type a different price per kg for this source." onClick={() => setS({ prices: { ...settings.prices, [x.line.source]: x.perKg } })}>
                    {crc(x.perKg ?? 0)} / KG{sup.delivered ? ' DELIVERED' : ' + IVA'}: CHANGE
                  </button>
                )}
              </label>
            </div>
          )
        })}
        {!lines.length && <div className="warn">NO SPECIES. ADD ONE BELOW.</div>}
      </div>

      <div className="sc-row sc-add">
        <span className="sc-lbl">ADD SPECIES</span>
        <Select aria-label="Species to add" value={addable.some((s) => s.id === addSrc) ? addSrc : addable[0]?.id ?? ''} disabled={lock || !addable.length} onChange={(e) => setAddSrc(e.target.value)}>
          {SUPPLIERS.map((sp) => (
            <optgroup key={sp.id} label={sp.name}>
              {addable.filter((s) => s.supplier === sp.id).map((s) => <option key={s.id} value={s.id}>{s.label} // {sp.name}</option>)}
            </optgroup>
          ))}
        </Select>
        <NumBox label="Blocks to add" value={addN} disabled={lock} onCommit={(n) => setAddN(Math.floor(n))} />
        <button
          type="button"
          disabled={lock || !addable.length}
          onClick={() => {
            const src = addable.some((s) => s.id === addSrc) ? addSrc : addable[0]?.id
            if (src) set(addLine(lines, src, addN), `${sourceById(src)?.label} ADDED. THE LOAD IS NOW ${load + Math.max(0, addN)}.`)
          }}
        >
          ADD
        </button>
      </div>

      {(said || c.offBag.length > 0 || c.missingYield.length > 0 || c.missingPrice) && (
        <div className="tiny sc-notes">
          {said && <div>{said}</div>}
          {c.offBag.length > 0 && (
            <div className="warn">
              NOT WHOLE BAGS: {c.offBag.map((x) => `${x.label} ${x.line.blocks} (${x.spareBlocks} SPARE)`).join(', ')}. EACH BAG FEEDS {bpb} BLOCKS.{' '}
              <button type="button" disabled={lock} onClick={() => set(snapLines(lines, bpb), 'EVERY SPECIES ROUNDED TO WHOLE BAGS.')}>ROUND TO WHOLE BAGS</button>
            </div>
          )}
          {c.missingPrice && <div className="warn">A SOURCE HAS NO PRICE: THE COST LEAVES IT OUT. TYPE ITS PRICE PER KG.</div>}
          {c.missingYield.length > 0 && <div className="warn">NO CATAWBA YIELD FOR: {c.missingYield.join(', ')}. THE HARVEST LEAVES IT OUT.</div>}
        </div>
      )}

      <div className="section-title" style={{ marginTop: 10 }}>SPAWN ORDER BY SUPPLIER</div>
      <div className="sc-sups">
        {c.suppliers.map((s) => (
          <div key={s.supplier} className="sc-sup">
            <div><b>{s.name}</b> <span className="dim tiny">{s.blocks} BLOCKS</span></div>
            {s.supplier === 'own' ? s.lines.map((x) => (
              <div key={x.line.id} className="tiny">{x.label}: {ownBags(x.species, x.line.blocks)} FOR {x.line.blocks} BLOCKS</div>
            )) : s.lines.map((x) => (
              <div key={x.line.id} className="tiny">
                {x.label}: {s.sells === 'bags' ? `${x.bags} X 500 G BAG${x.bags === 1 ? '' : 'S'} (${kg(x.orderKg)} KG)` : `${kg(x.orderKg)} KG`} // {x.cost == null ? 'NO PRICE' : crc(x.cost)}
              </div>
            ))}
            {s.supplier === 'own' ? <div className="tiny">TOTAL: <b>{kg(s.lines.reduce((n, x) => n + x.spawnG, 0) / 1000)} KG OF G2 SPAWN</b> <span className="dim">GRAIN AND SPAWN BAGS COME OUT OF CARGO ON COMMIT RUN</span></div> : <div className="tiny">
              TOTAL: <b>{s.sells === 'bags' ? `${s.bags} BAGS, ` : ''}{kg(s.orderKg)} KG // {crc(s.cost)}{s.missingPrice ? ' + UNPRICED' : ''}</b>
              {s.supplier === 'funguslab' ? <span className="dim"> INCL. 13% IVA, PLUS SHIPPING</span> : s.supplier === 'biosmatter' ? <span className="dim"> DELIVERED (20 KG PRICE; SMALL ORDERS MAY COST MORE)</span> : null}
            </div>}
            {s.orderWeeks > 1 && <div className="tiny">ONE ORDER FOR {s.orderWeeks} KNOCKS OF THIS SPLIT: <b>{kg(s.perOrderKg)} KG</b></div>}
            <div className="tiny dim">{s.cadence}</div>
          </div>
        ))}
      </div>

      <table className="pl-table sc-total">
        <tbody>
          <tr><td>BLOCKS</td><td>{c.blocks}</td></tr>
          <tr><td>SPAWN NEEDED / ORDERED</td><td>{kg(c.spawnKg)} KG / {kg(c.orderKg)} KG</td></tr>
          <tr><td>SPAWN COST</td><td>{crc(c.cost)}{c.missingPrice ? ' + UNPRICED' : ''}{c.costPerBlock != null ? ` (${crc(c.costPerBlock)} A BLOCK)` : ''}{c.ownBlocks > 0 ? ` // BOUGHT SPAWN ONLY: ${c.ownBlocks} BLOCKS ARE ON OWN SPAWN (GRAIN AND BAGS, IN CARGO)` : ''}</td></tr>
          <tr><td>CART</td><td>{c.cart.text}</td></tr>
          <tr><td>EXPECTED HARVEST</td><td>≈ {kg(c.harvestKg)} KG</td></tr>
          <tr className="pl-total"><td>EXPECTED SALES</td><td>≈ {crc(c.sales)}</td></tr>
        </tbody>
      </table>
      <div className="tiny dim">
        HARVEST USES CATAWBA'S REAL LB PER BLOCK (OYSTER {lbPerBlock('blue-oyster')}, LION'S MANE {lbPerBlock('lions-mane')}, GOLDEN {lbPerBlock('golden-oyster')}, PINK {lbPerBlock('pink-oyster')}) AT {crc(settings.salePerKg)} A KG, BEFORE WASTE. SPAWN PRICES: FUNGUSLAB CATALOGUE 2026 PER KG + 13% IVA; BIOSMATTER {crc(4600)} A KG DELIVERED (LAST 20 KG ORDER). SPAWN KEEPS ABOUT 2 WEEKS AT 1-2 C.
      </div>

      <div className="section-title" style={{ marginTop: 10 }}>WEEKLY PLAN</div>
      <div className="tiny">
        {usual ? <span>THIS SPLIT IS THE WEEKLY PLAN. SPECIMEN FILES, XENOGENETICS, MISSION, LEDGER, MONEY AND CARGO FOLLOW IT.</span> : draftIsWeek ? <span>THIS SPLIT IS SAVED FOR KNOCK {draftIsWeek} ONLY.</span> : <span className="warn">NOT SAVED. THE OTHER SCREENS STILL USE THE WEEKLY PLAN ({total(plan.lines)} BLOCKS).</span>}
      </div>
      <div className="seq-go">
        <button type="button" className={usual ? '' : 'on'} disabled={lock || usual || !load} onClick={() => { sound.granted(); setLines(lines); setSaid('SAVED AS THE WEEKLY PLAN.') }}>SAVE AS WEEKLY PLAN</button>
        <button type="button" disabled={lock || usual} onClick={() => { sound.chirp(); setSaid('WEEKLY PLAN LOADED.'); onChange(null) }}>LOAD WEEKLY PLAN</button>
        <button type="button" disabled={lock} onClick={() => set(DEFAULT_LINES.map((x) => ({ ...x })), 'DECIDED 130-BLOCK SPLIT LOADED (26 WHITE, 26 GREY, 46 LION\'S MANE, 16 GOLDEN, 16 PINK). SAVE IT TO USE IT.')}>DECIDED 130 SPLIT</button>
      </div>
      <div className="sc-row">
        <span className="sc-lbl">ONE KNOCK ONLY</span>
        <Select aria-label="Knock week" value={weekPick} disabled={lock} onChange={(e) => setWeekPick(e.target.value)}>
          {weeks.map((d, k) => <option key={d} value={d}>KNOCK {d}{k === 0 ? ' (NEXT)' : ''}</option>)}
        </Select>
        <button type="button" disabled={lock || !load} onClick={() => { sound.granted(); setWeekLines(weekPick, lines); setSaid(`SAVED FOR KNOCK ${weekPick} ONLY.`) }}>SAVE FOR THIS KNOCK</button>
      </div>
      <ul className="sc-weeks">
        {weeks.map((d, k) => {
          const own = weekIsCustom(d, plan)
          const n = total(weekLines(d, plan))
          return (
            <li key={d}>
              <span>KNOCK {d}{k === 0 ? ' (NEXT)' : ''}</span>
              <span className={own ? '' : 'dim'}>{own ? `OWN SPLIT, ${n} BLOCKS` : `WEEKLY PLAN, ${n} BLOCKS`}</span>
              {own && (
                <span className="sc-wk-btn">
                  <button type="button" disabled={lock} onClick={() => set(weekLines(d, plan).map((x) => ({ ...x })), `KNOCK ${d} LOADED.`)}>LOAD</button>
                  <button type="button" disabled={lock} onClick={() => { sound.chirp(); setWeekLines(d, null); setSaid(`KNOCK ${d} BACK TO THE WEEKLY PLAN.`) }}>CLEAR</button>
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

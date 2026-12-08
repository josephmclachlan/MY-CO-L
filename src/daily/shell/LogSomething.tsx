import { useNav, type FormKind } from '../nav/route'
import { sectionById, type SectionId } from '../nav/dailyMap'
import { Overlay, usePhone } from '../ui/kit'
import { Icon } from '../ui/icons'
import { NATIVE } from '../pages/registry'

// "What happened?" (spec 3, Log something). The big four first, then the section you are in, then the rest.
// An entry is a quick form, or the page where that record is typed.

interface Entry {
  label: string
  sub: string
  section: SectionId
  form?: FormKind
  station?: string
}

const BIG: Entry[] = [
  { label: 'Harvest', sub: 'Kilos picked from a lot', section: 'grow', form: 'harvest' },
  { label: 'Sale', sub: 'A buyer, kilos and the price', section: 'sell', form: 'sale' },
  { label: 'New block lot', sub: 'Blocks just inoculated', section: 'grow', form: 'newlot' },
  { label: 'Spending', sub: 'Money paid out', section: 'money', form: 'spend' },
]
const REST: Entry[] = [
  { label: 'Move a lot', sub: 'Into fruiting, or to another room', section: 'grow', form: 'move' },
  { label: 'Steam cook', sub: 'Start a cook or add a reading', section: 'grow', station: 'cooks' },
  { label: 'Blocks lost or contaminated', sub: 'Take blocks off a lot', section: 'grow', station: 'lots' },
  { label: 'Supplies received', sub: 'A delivery into stock', section: 'stock', station: 'manifest' },
  { label: 'Surplus or waste', sub: 'Dried, donated, composted', section: 'stock', station: 'waste' },
  { label: 'Payment received', sub: 'A buyer paid what they owed', section: 'sell', form: 'payment' },
  { label: 'Market day', sub: 'Kilos taken and brought back', section: 'sell', station: 'market' },
  { label: 'Buyer contact', sub: 'A call, a visit, a sample', section: 'sell', station: 'buyers' },
  { label: 'Hours worked', sub: 'Quarter hours, by task', section: 'money', station: 'labour' },
  { label: 'Trip', sub: 'Kilometres driven', section: 'money', station: 'trips' },
  { label: 'Climate reading', sub: 'Temperature and humidity by hand', section: 'farm', station: 'life' },
  { label: 'Power cut', sub: 'When it went off and came back', section: 'farm', station: 'cuts' },
  { label: 'Water test', sub: 'A test result', section: 'farm', station: 'water' },
  { label: 'Cleaning or upkeep done', sub: 'Tick off a job', section: 'farm', station: 'upkeep' },
  { label: 'Incident', sub: 'Something went wrong', section: 'farm', station: 'safety' },
  { label: 'Improvement idea', sub: 'Something that wastes time, kilos or blocks', section: 'today', station: 'improve' },
]

export function LogSomething({ onClose }: { onClose: () => void }) {
  const nav = useNav()
  const phone = usePhone()
  const here = nav.section.id
  const rest = [...REST.filter((e) => e.section === here), ...REST.filter((e) => e.section !== here)]
  const run = (e: Entry) => {
    onClose()
    if (e.form) nav.open(e.form)
    else if (e.station) nav.go(e.station, 'add')
  }
  const Row = ({ e }: { e: Entry }) => {
    const s = sectionById(e.section)
    return (
      <button type="button" className="d-row" onClick={() => run(e)}>
        <span className="d-ico-tile" style={{ background: s.color, width: 36, height: 36, borderRadius: 9, display: 'grid', placeItems: 'center', color: '#fff', flex: 'none' }}>
          <Icon name={e.form || (e.station && NATIVE[e.station]) ? 'plus' : 'terminal'} size={18} />
        </span>
        <span className="main">
          <b>{e.label}</b>
          <small>{e.sub}</small>
        </span>
        <span className="end">
          <Icon name="next" size={18} />
        </span>
      </button>
    )
  }
  return (
    <Overlay title="What happened?" onClose={onClose} narrow={!phone}>
      {phone ? null : (
        <div className="d-tiles" style={{ marginBottom: 14 }}>
          {BIG.map((e) => (
            <button key={e.label} type="button" className="d-tile" style={{ background: sectionById(e.section).color, minHeight: 92 }} onClick={() => run(e)}>
              <Icon name="plus" size={22} />
              <span>
                {e.label}
                <small style={{ display: 'block', fontSize: 13, fontWeight: 500, opacity: 0.85 }}>{e.sub}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="d-list">
        {phone && BIG.map((e) => <Row key={e.label} e={e} />)}
        {rest.map((e) => (
          <Row key={e.label} e={e} />
        ))}
      </div>
    </Overlay>
  )
}

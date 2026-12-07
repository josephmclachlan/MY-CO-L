import { useRef, useState } from 'react'
import { useTable } from '../../store/StoreContext'
import { MAX_PER_RECORD, addPhoto, photosOf, shrinkImage, type Photo, type PhotoTable } from '../../lib/photos'
import { useSave } from '../forms/frame'
import { Btn, dayShort } from './kit'
import { TwoTap } from './twotap'

/** Photos on a record (a receipt on spending, a plate, a lot). Shrunk before saving; kept in the backup. */
export function Photos({ table, id, title = 'Photos', add = 'Add a photo' }: { table: PhotoTable; id: string; title?: string; add?: string }) {
  const all = useTable<Photo>('photos')
  const mine = photosOf(all, table, id)
  const file = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState<string | null>(null)
  const s = useSave()
  const big = mine.find((p) => p.id === open) ?? null
  const pick = async (f: File | undefined) => {
    if (!f) return
    try {
      const img = await shrinkImage(f)
      await s.run('ADD PHOTO', () => addPhoto(s.store, table, id, img, all), () => 'Photo saved.')
    } finally {
      if (file.current) file.current.value = ''
    }
  }
  return (
    <div className="d-photos">
      <div className="d-photos-head">
        <b className="small">
          {title} ({mine.length})
        </b>
        <Btn sm kind="outline" disabled={s.busy || mine.length >= MAX_PER_RECORD} onClick={() => file.current?.click()}>
          {s.busy ? 'Saving...' : add}
        </Btn>
        <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      </div>
      {mine.length > 0 && (
        <div className="d-photos-row">
          {mine.map((p) => (
            <button key={p.id} type="button" className={`d-thumb${open === p.id ? ' on' : ''}`} aria-label={`Photo from ${dayShort(p.taken_at.slice(0, 10))}${p.caption ? `: ${p.caption}` : ''}`} onClick={() => setOpen(open === p.id ? null : p.id)}>
              <img src={p.data_url} alt="" />
            </button>
          ))}
        </div>
      )}
      {big && (
        <figure className="d-photo-big">
          <img src={big.data_url} alt={big.caption ?? 'Photo'} />
          <figcaption className="small muted">
            {dayShort(big.taken_at.slice(0, 10))}
            {big.caption ? ` · ${big.caption}` : ''}
            {big.bytes ? ` · ${Math.round(big.bytes / 1024)} KB` : ''}
          </figcaption>
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn sm kind="quiet" onClick={() => setOpen(null)}>
              Close
            </Btn>
            <TwoTap onYes={() => void s.run('DELETE PHOTO', () => s.store.del('photos', big.id).then(() => true), () => 'Photo deleted.').then(() => setOpen(null))}>Delete photo</TwoTap>
          </div>
        </figure>
      )}
      {s.err && (
        <p className="small" role="alert" style={{ color: 'var(--d-alarm)' }}>
          {s.err}
        </p>
      )}
    </div>
  )
}

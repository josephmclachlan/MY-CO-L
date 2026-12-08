import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useApp } from '../../settings/AppContext'
import { useRole } from '../../settings/RoleContext'
import { useStore } from '../../store/StoreContext'
import { useSheetSync } from '../../store/useSheetSync'
import { bumpNag, useNag } from '../../store/useBackupNag'
import { EXPORT_TABLES, buildExportZip, markBackup, readBackupFile, stamp, tableCsv, BACKUP_STALE_DAYS, type ExportSummary } from '../../lib/dataExport'
import { canShareFile, downloadFile, shareFile } from '../../lib/download'
import { tableName } from '../../lib/history'
import type { BackupPreview } from '../../lib/store'
import { checkUrl } from '../../lib/sheets/client'
import { SHEET_TABLES } from '../../lib/sheets/schema'
import { newKey, scriptWithKey } from '../../lib/sheets/state'
import type { SyncNote } from '../../lib/sheets/engine'
import { PAGES, ownerOnly } from '../nav/dailyMap'
import { PIN_MAX, PIN_MIN, validPin } from '../../lib/roles'
import { dbLinked } from '../../lib/supabase'
import { DATA_GUESSES } from '../../screens/Data'
import { STAFF_GUESSES } from '../../screens/Staff'
import type { Farm } from '../data'
import { useIntent } from '../nav/route'
import { Attn, Btn, Card, CheckRow, Kpi, Segmented, Tabs, TextField } from '../ui/kit'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { TwoTap } from '../ui/twotap'
import { useToast } from '../ui/toast'
import { copyText } from '../ui/copy'
import { plain } from '../plain'
import { sectionById } from '../nav/dailyMap'

// Settings > Backup and sync (Terminal DATA) and People and access (Terminal STAFF).
// Same lib calls as the Terminal: dataExport, store.previewBackup/importJson, the sheet controller, the role lock.

const GREY = sectionById('settings').color
const ago = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-')
const errText = (e: unknown) => plain(e instanceof Error ? e.message : String(e))

function useCounts() {
  const store = useStore()
  const v = useSyncExternalStore(store.subscribe, store.version)
  useEffect(() => {
    for (const t of EXPORT_TABLES) void store.ensure(t)
  }, [store])
  return useMemo(() => EXPORT_TABLES.map((t) => ({ table: t, rows: store.rows(t).length })).filter((c) => c.rows > 0), [store, v]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** Runs a job, shows a toast on success and keeps the error in words. */
function useJob() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const run = async (fn: () => Promise<string | null>) => {
    setBusy(true)
    setErr(null)
    try {
      const t = await fn()
      if (t) toast.saved(t)
      return true
    } catch (e) {
      setErr(errText(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { run, busy, err, setErr }
}

type VTab = 'backup' | 'export' | 'restore' | 'sheet' | 'guesses'

export function Vault(_: { f: Farm }) {
  const intent = useIntent()
  const { role } = useRole()
  const [tab, setTab] = useState<VTab>(intent === 'tab:restore' ? 'restore' : intent === 'tab:sheet' ? 'sheet' : 'backup')
  const nag = useNag()
  const store = useStore()
  const counts = useCounts()
  const total = counts.reduce((n, c) => n + c.rows, 0)
  const { status } = useSheetSync()
  if (role !== 'owner')
    return (
      <Page title="Backup and sync">
        <Card>
          <p>Backup, restore and the Google Sheet are for the owner.</p>
        </Card>
      </Page>
    )
  return (
    <Page title="Backup and sync" sub={store.backend.kind === 'local' ? 'Every record lives in this one browser. A backup file is the only copy that survives a lost phone.' : 'The database keeps the records. A backup file is a second copy you hold.'}>
      {nag.warn && <Attn kind="Backup" what={`${plain(nag.text)}. Back up at least every ${BACKUP_STALE_DAYS} days.`} action="Back up now" onAction={() => setTab('backup')} />}
      <div className="d-grid kpi">
        <Kpi label="Last backup" value={plain(nag.text).replace(/^Last backup /, '').replace(/^No backup made on this device yet$/, 'Never')} color={nag.warn ? 'var(--d-soon)' : GREY} sentence="On this device." />
        <Kpi label="Records" value={total.toLocaleString('en-US')} color={GREY} sentence={`In ${counts.length} tables.`} />
        <Kpi label="Google Sheet" value={checkUrl(status.settings.url) ? 'Not linked' : 'Linked'} color={GREY} sentence={status.lastRun ? `Last sync ${ago(status.lastRun.at)}.` : 'Not synced yet.'} onClick={() => setTab('sheet')} />
      </div>
      <Tabs
        value={tab}
        onPick={setTab}
        options={[
          { id: 'backup', label: 'Back up' },
          { id: 'export', label: 'Spreadsheets' },
          { id: 'restore', label: 'Restore' },
          { id: 'sheet', label: 'Google Sheet' },
          { id: 'guesses', label: 'Assumptions' },
        ]}
      />
      {tab === 'backup' && <BackupTab counts={counts} />}
      {tab === 'export' && <ExportTab counts={counts} />}
      {tab === 'restore' && <RestoreTab />}
      {tab === 'sheet' && <SheetTab />}
      {tab === 'guesses' && (
        <Card title="Guesses waiting for review">
          <ul className="d-bullets">
            {DATA_GUESSES.map((g) => (
              <li key={g} className="small">
                {plain(g)}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </Page>
  )
}

function CountTable({ counts, csv }: { counts: { table: string; rows: number }[]; csv?: (t: string) => void }) {
  return (
    <RecordTable
      rows={counts}
      rowKey={(c) => c.table}
      noun="tables"
      title={(c) => plain(tableName(c.table, 2))}
      onRow={csv ? (c) => csv(c.table) : undefined}
      cols={[
        { key: 't', label: 'Records of', cell: (c) => plain(tableName(c.table, 2)), val: (c) => tableName(c.table, 2) },
        { key: 'n', label: 'How many', cell: (c) => c.rows.toLocaleString('en-US'), val: (c) => c.rows, right: true },
        ...(csv ? [{ key: 'd', label: '', cell: () => <span className="small" style={{ color: 'var(--d-sec-deep)' }}>Download CSV</span>, val: () => 0 }] : []),
      ]}
    />
  )
}

function BackupTab({ counts }: { counts: { table: string; rows: number }[] }) {
  const store = useStore()
  const j = useJob()
  const [sum, setSum] = useState<ExportSummary | null>(null)
  const zipName = `mycol-export-${stamp()}.zip`
  const canShare = useMemo(() => canShareFile(zipName, 'application/zip'), [zipName])
  const done = () => (markBackup(), bumpNag())
  return (
    <>
      <Card title="Back up everything">
        <p className="small muted" style={{ marginTop: 0 }}>The ZIP holds the backup file, one spreadsheet per table and a short read-me. Restore takes the ZIP or the backup file.</p>
        <div className="d-actions">
          <Btn kind="primary" big disabled={j.busy} onClick={() => void j.run(async () => { const { zip, summary } = await buildExportZip(store); downloadFile(zipName, zip, 'application/zip'); done(); setSum(summary); return 'Everything saved in one ZIP.' })}>
            Save everything (ZIP)
          </Btn>
          {canShare && (
            <Btn kind="outline" disabled={j.busy} onClick={() => void j.run(async () => { const { zip, summary } = await buildExportZip(store); if (await shareFile(zipName, zip, 'application/zip')) { done(); setSum(summary); return 'Backup sent.' } return null })}>
              Send to Drive, WhatsApp or e-mail
            </Btn>
          )}
          <Btn kind="outline" disabled={j.busy} onClick={() => void j.run(async () => { downloadFile(`mycol-backup-${stamp()}.json`, await store.exportJson(), 'application/json'); done(); return 'Backup file saved.' })}>
            Backup file only
          </Btn>
        </div>
        {sum && <p className="small">Saved: {sum.files} files, {sum.rows.toLocaleString('en-US')} records, {Math.max(1, Math.round(sum.bytes / 1024))} KB.</p>}
        {j.err && <p className="small" style={{ color: 'var(--d-alarm)' }}>{j.err}</p>}
        <p className="small muted">Climate readings go in the ZIP's spreadsheets, not in the backup file, because they grow without end.</p>
      </Card>
      <CountTable counts={counts} />
    </>
  )
}

function ExportTab({ counts }: { counts: { table: string; rows: number }[] }) {
  const store = useStore()
  const j = useJob()
  const csv = (t: string) => void j.run(async () => { const { csv } = await tableCsv(store, t); downloadFile(`mycol-${t}-${stamp()}.csv`, csv, 'text/csv'); return `${plain(tableName(t, 2))} saved as a spreadsheet.` })
  return (
    <>
      <p className="small muted">Tap a table to download it as a spreadsheet (CSV) that opens in Excel, Google Sheets or Numbers. Where a table only holds long ids, a code or name column is added at the end.</p>
      {j.err && <p className="small" style={{ color: 'var(--d-alarm)' }}>{j.err}</p>}
      <CountTable counts={counts} csv={csv} />
    </>
  )
}

function RestoreTab() {
  const store = useStore()
  const j = useJob()
  const file = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [text, setText] = useState<string | null>(null)
  const [mode, setMode] = useState<'merge' | 'exact'>('merge')
  const [pre, setPre] = useState<BackupPreview | null>(null)
  const [safe, setSafe] = useState(true)
  const load = async (f: File | undefined) => {
    j.setErr(null)
    setPre(null)
    setText(null)
    if (!f) return
    setName(f.name)
    try {
      const { text: tx } = await readBackupFile(new Uint8Array(await f.arrayBuffer()))
      setText(tx)
      setPre(await store.previewBackup(tx, mode === 'exact'))
    } catch (e) {
      j.setErr(errText(e))
    }
  }
  const pickMode = async (m: 'merge' | 'exact') => {
    setMode(m)
    if (text) setPre(await store.previewBackup(text, m === 'exact').catch(() => null))
  }
  const go = () =>
    text &&
    void j
      .run(async () => {
        if (mode === 'exact' && safe) {
          downloadFile(`mycol-before-restore-${stamp()}.json`, await store.exportJson(), 'application/json')
          markBackup()
          bumpNag()
        }
        await store.action(mode === 'exact' ? 'RESTORED AS AN EXACT COPY' : 'BACKUP RESTORED', () => store.importJson(text, { exact: mode === 'exact' }))
        return mode === 'exact' ? 'Restored as an exact copy of the file.' : 'Backup restored.'
      })
      .then((ok) => {
        if (ok) (setText(null), setPre(null), setName(''), file.current && (file.current.value = ''))
      })
  const nothing = pre && pre.add === 0 && pre.change === 0 && pre.remove === 0
  return (
    <>
      <Card title="Restore from a file">
        <p className="small muted" style={{ marginTop: 0 }}>Pick a ZIP made by this app, or its backup file. Nothing changes until you press Restore; first you see what would change.</p>
        <div className="d-actions" style={{ alignItems: 'center' }}>
          <Btn kind="outline" onClick={() => file.current?.click()}>Choose a file</Btn>
          <span className="small muted">{name || 'No file chosen'}</span>
          <input ref={file} type="file" hidden aria-label="Backup file" accept=".zip,.json,application/zip,application/json" onChange={(e) => void load(e.target.files?.[0])} />
        </div>
        {j.err && <p className="small" style={{ color: 'var(--d-alarm)' }}>{j.err}</p>}
      </Card>
      {pre && (
        <Card title="What restore would do">
          <Segmented label="Mode" value={mode} onPick={(m) => void pickMode(m)} options={[{ id: 'merge', label: 'Add and update' }, { id: 'exact', label: 'Exact copy of the file' }]} />
          <p className="small muted">{mode === 'merge' ? 'Records in the file are added, or overwritten by their id. Records only on this device stay.' : 'This device ends up with exactly the file. Records only on this device are removed.'}</p>
          <RecordTable
            rows={[...pre.tables]}
            rowKey={(r) => r.table}
            noun="tables"
            title={(r) => plain(tableName(r.table, 2))}
            cols={[
              { key: 't', label: 'Records of', cell: (r) => plain(tableName(r.table, 2)), val: (r) => r.table },
              { key: 'a', label: 'New', cell: (r) => r.add, val: (r) => r.add, right: true },
              { key: 'c', label: 'Changed', cell: (r) => r.change, val: (r) => r.change, right: true },
              { key: 's', label: 'Same', card: false, cell: (r) => r.same, val: (r) => r.same, right: true },
              ...(mode === 'exact' ? [{ key: 'r', label: 'Removed', cell: (r: (typeof pre.tables)[number]) => <span style={{ color: r.remove ? 'var(--d-soon)' : undefined }}>{r.remove}</span>, val: (r: (typeof pre.tables)[number]) => r.remove, right: true }] : []),
            ]}
          />
          {mode === 'exact' && (
            <CheckRow on={safe} onChange={setSafe} label="Save a backup of what is here first" />
          )}
          {nothing ? <p className="small muted">The file has nothing new. This device already has all of it.</p> : <TwoTap kind="outline" sm={false} disabled={j.busy} onYes={go}>{`Restore (${pre.add + pre.change + pre.remove} changes)`}</TwoTap>}
          <p className="small muted">Restore is one Undo step until the app is reloaded.</p>
        </Card>
      )}
    </>
  )
}

const NOTE_WORD: Record<SyncNote['kind'], string> = { conflict: 'Both changed', refused: 'Refused', put_back: 'Put back', deleted_in_app: 'Deleted in the app', needs: 'Waiting', restored_row: 'Row put back' }

function SheetTab() {
  const store = useStore()
  const { c, status } = useSheetSync()
  const j = useJob()
  const s = status.settings
  const [url, setUrl] = useState(s.url)
  useEffect(() => setUrl(s.url), [s.url])
  const v = useSyncExternalStore(store.subscribe, store.version)
  useEffect(() => {
    for (const x of SHEET_TABLES) void store.ensure(x.table)
  }, [store])
  const counts = useMemo(() => SHEET_TABLES.map((x) => ({ ...x, n: store.rows(x.table).length })), [store, v]) // eslint-disable-line react-hooks/exhaustive-deps
  const linked = !checkUrl(s.url)
  const bad = url.trim() ? checkUrl(url) : null
  const last = status.lastRun
  const notes = status.state?.notes ?? []
  return (
    <>
      <Card title={linked ? `Linked${status.linkedTo ? ` to ${status.linkedTo}` : ''}` : 'Not linked yet'}>
        <p className="small muted" style={{ marginTop: 0 }}>Every record in one Google Sheet, one tab per kind of record. Edits typed in the sheet come back into the app; each sync is one Undo step, signed Google Sheet in History.</p>
        {status.error && <p className="small" style={{ color: 'var(--d-soon)' }}>{plain(status.error)}</p>}
        <p className="small">{last ? `Last sync ${ago(last.at)}: ${last.added} added, ${last.changed} changed, ${last.deleted} deleted in the app; ${last.pushed} rows written, ${last.removed} removed in the sheet.` : 'Not synced yet.'}</p>
        <div className="d-actions">
          <Btn kind="primary" disabled={!linked || status.running || j.busy} onClick={() => void j.run(async () => { const r = await c.run(true); return r ? `Synced: ${r.added} added, ${r.changed} changed, ${r.pushed + r.removed} rows written.` : 'Synced.' })}>
            {status.running ? 'Syncing…' : 'Sync now'}
          </Btn>
          <Btn kind="outline" disabled={!linked || j.busy} onClick={() => void j.run(async () => `The link works: ${await c.test()}.`)}>
            Test the link
          </Btn>
        </div>
        <div className="d-formgrid" style={{ marginTop: 12 }}>
          <div>
            <div className="d-subhead">Sync by itself</div>
            <Segmented label="Sync by itself" value={s.auto ? 'on' : 'off'} onPick={(x) => c.update({ auto: x === 'on' })} options={[{ id: 'on', label: `Every ${s.everyMin} min` }, { id: 'off', label: 'Only when I press' }]} />
          </div>
          <div>
            <div className="d-subhead">Climate readings tab</div>
            <Segmented label="Climate readings tab" value={s.readings ? 'on' : 'off'} onPick={(x) => c.update({ readings: x === 'on' })} options={[{ id: 'off', label: 'Off' }, { id: 'on', label: 'Last 14 days' }]} />
          </div>
        </div>
        {j.err && <p className="small" style={{ color: 'var(--d-alarm)' }}>{j.err}</p>}
      </Card>
      <Card title="Set up, once">
        <ol className="d-olist">
          <li>
            Make a new Google Sheet: <a className="d-link" href="https://sheets.new" target="_blank" rel="noreferrer">sheets.new</a>
          </li>
          <li>In the sheet: Extensions &gt; Apps Script. Delete what is there, press Copy the script here, paste it in, press Save.</li>
          <li>Deploy &gt; New deployment &gt; Web app. Execute as: Me. Who has access: Anyone. Press Deploy, then Allow (Advanced &gt; Go to project if Google warns you: it is your own script).</li>
          <li>Copy the web app address (it ends in /exec), paste it below and press Save.</li>
          <li>Press Sync now. The first sync makes every tab.</li>
        </ol>
        <div className="d-actions">
          <Btn kind="outline" onClick={() => void j.run(async () => ((await copyText(scriptWithKey(s.key))) ? 'Script copied. Paste it into the sheet: Extensions > Apps Script.' : (j.setErr('Copy did not work here. Use Download the script.'), null)))}>Copy the script</Btn>
          <Btn kind="quiet" onClick={() => downloadFile('mycol-sheet-script.gs', scriptWithKey(s.key), 'text/plain')}>Download the script</Btn>
        </div>
        <TextField label="Sheet address (web app URL)" value={url} onChange={setUrl} placeholder="https://script.google.com/macros/s/…/exec" err={bad ? plain(bad) : null} />
        <div className="d-actions">
          <Btn kind="primary" disabled={!url.trim() || !!bad || j.busy} onClick={() => (c.update({ url }), void j.run(async () => `Linked to ${await c.test()}.`))}>Save</Btn>
          <TwoTap onYes={() => (c.update({ key: newKey() }), j.setErr('New key made. Copy the script again, paste it into the sheet, then deploy a new version.'))}>Make a new key</TwoTap>
          <TwoTap onYes={() => void j.run(async () => (await c.forget(), 'Sync memory cleared. The next sync writes every record again.'))}>Start over with a new sheet</TwoTap>
        </div>
        <p className="small muted">The address and the key together let anyone change farm records. Keep them private, and share the sheet only with people who could use the app. In local mode, sync from one device only: the one that holds the records.</p>
      </Card>
      {notes.length > 0 && (
        <RecordTable
          rows={notes.slice(0, 60)}
          rowKey={(n) => `${n.at}${n.text}`}
          noun="sync notes"
          title={(n) => NOTE_WORD[n.kind]}
          cols={[
            { key: 'w', label: 'When', cell: (n) => ago(n.at), val: (n) => n.at },
            { key: 'k', label: 'What', cell: (n) => <span style={{ color: n.kind === 'refused' || n.kind === 'deleted_in_app' ? 'var(--d-soon)' : undefined }}>{NOTE_WORD[n.kind]}</span>, val: (n) => n.kind },
            { key: 'd', label: 'Detail', cell: (n) => plain(n.text), val: (n) => n.text },
          ]}
        />
      )}
      <RecordTable
        rows={counts.filter((x) => x.table !== 'sensor_readings' || s.readings)}
        rowKey={(x) => x.table}
        noun="tabs"
        title={(x) => x.tab}
        cols={[
          { key: 't', label: 'Tab', cell: (x) => x.tab, val: (x) => x.tab },
          { key: 'g', label: 'Group', cell: (x) => plain(x.group), val: (x) => x.group },
          { key: 'n', label: 'Records', cell: (x) => x.n.toLocaleString('en-US'), val: (x) => x.n, right: true },
          { key: 'e', label: 'Edit in the sheet', cell: (x) => (x.readOnly ? 'Read only' : 'Yes'), val: (x) => (x.readOnly ? 0 : 1) },
        ]}
      />
    </>
  )
}

// ---------- people and access ----------

const SQL_STAFF = `-- Run once in Supabase > SQL Editor, after migration 0016.
update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"staff"}'::jsonb
 where email = 'helper@example.com';
insert into public.staff_members (user_id)
select id from auth.users where email = 'helper@example.com'
on conflict do nothing;`

export function Crew(_: { f: Farm }) {
  const { session } = useApp()
  const r = useRole()
  const toast = useToast()
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [tryPin, setTryPin] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, PIN_MAX)
  const savePin = async () => {
    if (!validPin(pin)) return setMsg(`The PIN is ${PIN_MIN} digits.`)
    if (pin !== pin2) return setMsg('The two PINs do not match.')
    try {
      await r.setPin(pin)
      setPin('')
      setPin2('')
      setMsg(null)
      toast.saved('Owner PIN saved on this device.')
    } catch (e) {
      setMsg(errText(e))
    }
  }
  const unlock = async () => {
    const res = await r.unlock(tryPin)
    setTryPin('')
    if (res.ok) (setMsg(null), toast.saved('Owner access back on this device.'))
    else setMsg(res.wait ? `Too many wrong tries. Wait ${res.wait} seconds.` : res.left ? `Wrong PIN. ${res.left} tries left.` : 'Wrong PIN.')
  }
  return (
    <Page title="People and access" sub="Who is using this device, and what each role can open. Today only Joseph and his wife use the app, so nothing is locked.">
      <div className="d-grid kpi">
        <Kpi label="You are" value={r.role === 'owner' ? 'Owner' : 'Staff'} color={GREY} sentence={r.source === 'login' ? `From the login${session?.user.email ? ` ${session.user.email}` : ''}.` : 'From the lock on this device.'} />
        <Kpi label="Device lock" value={r.hasPin ? 'PIN set' : 'No PIN'} color={GREY} sentence={r.role === 'staff' ? 'Locked to staff.' : 'Open.'} />
      </div>
      {r.source === 'device' && r.role === 'staff' && (
        <Card title="Owner: unlock this device">
          <div className="d-formgrid">
            <PinField label="Owner PIN" value={tryPin} onChange={(v) => setTryPin(digits(v))} />
          </div>
          <Btn kind="primary" disabled={!tryPin} onClick={() => void unlock()}>Unlock</Btn>
          {msg && <p className="small" style={{ color: 'var(--d-soon)' }}>{msg}</p>}
        </Card>
      )}
      {r.source === 'device' && r.role === 'owner' && (
        <Card title="Lock this device for staff">
          <p className="small" style={{ marginTop: 0, color: 'var(--d-soon)' }}>This lock only hides the money pages on this device. It is not a safe: the data still sits in this browser. A real lock needs the database login.</p>
          <p className="small muted">1. Set an owner PIN. 2. Lock. To get owner access back, open this page and type the PIN.</p>
          <div className="d-formgrid">
            <PinField label={`${r.hasPin ? 'New owner PIN' : 'Owner PIN'} (${PIN_MIN} digits)`} value={pin} onChange={(v) => setPin(digits(v))} />
            <PinField label="Type it again" value={pin2} onChange={(v) => setPin2(digits(v))} />
          </div>
          <div className="d-actions">
            <Btn kind="outline" disabled={!pin} onClick={() => void savePin()}>{r.hasPin ? 'Change the PIN' : 'Save the PIN'}</Btn>
            <TwoTap kind="outline" sm={false} disabled={!r.hasPin} onYes={() => { try { r.lockStaff(); toast.saved('This device is now locked to staff.') } catch (e) { setMsg(errText(e)) } }}>Lock this device to staff</TwoTap>
          </div>
          {!r.hasPin && <p className="small muted">Save a PIN first: without one nobody could unlock the device.</p>}
          {msg && <p className="small" style={{ color: 'var(--d-soon)' }}>{msg}</p>}
        </Card>
      )}
      {r.source === 'login' && r.role === 'owner' && dbLinked && (
        <Card title="Add a staff login">
          <p className="small muted" style={{ marginTop: 0 }}>Make the login on the Supabase dashboard, then run this once with that e-mail. The database keeps the role, not this app.</p>
          <pre className="d-code">{SQL_STAFF}</pre>
          <Btn kind="outline" onClick={() => void copyText(SQL_STAFF).then((ok) => (ok ? toast.saved('SQL copied.') : setMsg('Could not copy here.')))}>Copy the SQL</Btn>
        </Card>
      )}
      <div className="d-twocol">
        <Card title="Staff can open">
          <p className="small">{pagesFor(false)}.</p>
          <p className="small muted">No prices, costs, sales or money owed anywhere.</p>
        </Card>
        <Card title="Owner only">
          <p className="small">{pagesFor(true)}.</p>
          <p className="small muted">A staff device hides these pages, in Daily and in the Terminal.</p>
        </Card>
      </div>
      <Card title="Guesses waiting for review">
        <ul className="d-bullets">
          {STAFF_GUESSES.map((g) => (
            <li key={g} className="small">
              {plain(g)}
            </li>
          ))}
        </ul>
      </Card>
    </Page>
  )
}

function PinField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="d-field">
      <span className="lab">{label}</span>
      <input className="d-input" type="password" inputMode="numeric" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

/** Daily page titles staff can open (owner=false) or only the owner can (owner=true). */
function pagesFor(owner: boolean): string {
  return PAGES.filter((p) => p.station !== 'today' && ownerOnly(p.station) === owner).map((p) => p.title).join(', ')
}

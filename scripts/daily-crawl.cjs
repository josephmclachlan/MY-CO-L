// Screenshot Daily pages on desktop and phone against `vite preview`, with a mock farm loaded.
//   SEED_OUT=/tmp/farm.json npx vitest run src/daily/__tests__/seed.test.ts
//   npm run build && npx vite preview --port 4173 &
//   node scripts/daily-crawl.cjs http://localhost:4173/ /tmp/farm.json manifest,waste [desk|phone]
// Shots land in /tmp/shots/<view>-<page>.png. Prints page errors, or "no errors".
const { chromium } = require('playwright')
const fs = require('fs')
;(async () => {
  const [url, farm, pages, only] = process.argv.slice(2)
  const tables = JSON.parse(fs.readFileSync(farm, 'utf8')).tables
  const b = await chromium.launch()
  const errs = []
  fs.mkdirSync('/tmp/shots', { recursive: true })
  for (const vp of [{ w: 1440, h: 900, n: 'desk' }, { w: 390, h: 844, n: 'phone' }]) {
    if (only && only !== vp.n) continue
    const ctx = await b.newContext({ viewport: { width: vp.w, height: vp.h }, serviceWorkers: 'block' })
    const p = await ctx.newPage()
    p.on('pageerror', (e) => errs.push(`${vp.n} pageerror: ${e.message}`))
    p.on('console', (m) => m.type() === 'error' && errs.push(`${vp.n} console: ${m.text()}`))
    await p.goto(url + 'favicon.svg')
    await p.evaluate(async (tables) => {
      localStorage.setItem('mycol.settings.v1', JSON.stringify({ face: 'DAILY', bootSeen: true }))
      localStorage.setItem('mycol.initials.v1', 'JM')
      const db = await new Promise((res, rej) => {
        const r = indexedDB.open('mycol-local', 1)
        r.onupgradeneeded = () => r.result.createObjectStore('rows', { keyPath: ['t', 'id'] }).createIndex('t', 't')
        r.onsuccess = () => res(r.result)
        r.onerror = () => rej(r.error)
      })
      const tx = db.transaction('rows', 'readwrite')
      for (const [t, rows] of Object.entries(tables)) for (const r of rows) tx.objectStore('rows').put({ ...r, t })
      await new Promise((res, rej) => ((tx.oncomplete = res), (tx.onerror = () => rej(tx.error))))
      db.close()
    }, tables)
    for (const pg of pages.split(',')) {
      const [page, click] = pg.split('@')
      await p.evaluate((page) => sessionStorage.setItem('mycol.daily.page', page), page)
      await p.goto(url)
      await p.waitForSelector('.dly', { timeout: 15000 })
      await p.waitForTimeout(700)
      if (click) {
        await p.locator('.d-main').getByText(click.replace(/_/g, ' '), { exact: false }).first().click().catch((e) => errs.push(`${vp.n} ${pg}: click failed ${e.message.split('\n')[0]}`))
        await p.waitForTimeout(400)
      }
      await p.screenshot({ path: `/tmp/shots/${vp.n}-${pg.replace(/[^a-z0-9@_-]/gi, '')}.png`, fullPage: !click })
    }
    await ctx.close()
  }
  console.log(errs.join('\n') || 'no errors')
  await b.close()
})().catch((e) => { console.error('FAILED', e.message); process.exit(1) })

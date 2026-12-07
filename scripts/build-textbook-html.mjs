// Brings the reading copy of the textbook (zero-to-pro-textbook.html) up to date with the chapter files.
//
// The chapters (Markdown) are the source. The HTML reading copy was made once by a build that is not in this
// repository, so this script PATCHES it instead of rebuilding it: every block of a chapter whose words have not
// changed is kept exactly as it was (figures, links, source chips and all); a block that is new or changed is
// rendered fresh from the Markdown, with its source chips looked up in the fact ledger. The chapter list on the
// left is rebuilt from the headings, and index entries that point at a section that no longer exists are dropped.
//
// Usage:  node scripts/build-textbook-html.mjs            (writes the HTML next to the chapters)
//         node scripts/build-textbook-html.mjs --report   (says what would change, writes nothing)
// Paths:  MANUAL_SRC = the textbook folder (chapters/, figures/, zero-to-pro-textbook.html)
//         LEDGER_DIR = the folder with D1-textbook-fact-ledger.md and D2-ledger-additions-*.md
//         OUT        = where to write (default: MANUAL_SRC/zero-to-pro-textbook.html)
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { marked } from 'marked'

const SRC = process.env.MANUAL_SRC || '/mnt/project-files/knowledge/01-core-knowledge/textbook'
const LEDGER = process.env.LEDGER_DIR || '/mnt/project-files/knowledge/02-transcripts-and-notes'
const BASE = process.env.BASE || join(SRC, 'zero-to-pro-textbook.html')
const OUT = process.env.OUT || join(SRC, 'zero-to-pro-textbook.html')
const REPORT = process.argv.includes('--report')

if (!existsSync(join(SRC, 'chapters')) || !existsSync(BASE)) {
  console.error(`Textbook not found at ${SRC} (need chapters/ and ${BASE}).`)
  process.exit(1)
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')

let html = readFileSync(BASE, 'utf8')

// ---------- the fact ledger: fact id -> [{ key, ts }] ----------

const ledger = new Map()
for (const f of readdirSync(LEDGER).filter((x) => /^D\d-.*ledger.*\.md$/.test(x)).sort()) {
  for (const line of readFileSync(join(LEDGER, f), 'utf8').split('\n')) {
    const m = /^(F\d\d-\d{4}) :: (.*)$/.exec(line)
    if (!m) continue
    const refs = []
    for (const s of m[2].matchAll(/<sup>\[([^\]]*)\]<\/sup>/g)) {
      for (const part of s[1].split(';')) {
        // "pod-46 1:03:59", "facility-review p1", "avery-clips c3 1:07". A part with no source name is skipped.
        const p = /^\s*([a-z0-9][a-z0-9-]*[a-z][a-z0-9-]*|\d\d-[a-z0-9-]+)\s+(\S.*?)\s*$/.exec(part)
        if (p) refs.push({ key: p[1], ts: p[2] })
      }
    }
    if (refs.length) ledger.set(m[1], [...(ledger.get(m[1]) ?? []), ...refs])
  }
}

// Source titles as the reading copy already prints them: <h3 id="src-pod-46">Podcast 46: Mighty Cap Mushrooms</h3>
const srcTitle = new Map()
for (const m of html.matchAll(/<h[2-4] id="src-([a-z0-9-]+)">(.*?)<\/h[2-4]>/g)) srcTitle.set(m[1], m[2].replace(/<[^>]+>/g, ''))
for (const m of html.matchAll(/<a class="src" href="#src-([a-z0-9-]+)">(.*?) <b>/g)) if (!srcTitle.has(m[1])) srcTitle.set(m[1], m[2])

function chips(ids) {
  const seen = new Set()
  let out = ''
  for (const id of ids) {
    for (const r of ledger.get(id) ?? []) {
      const k = `${r.key} ${r.ts}`
      if (seen.has(k)) continue
      seen.add(k)
      const title = srcTitle.get(r.key)
      out += title ? `<a class="src" href="#src-${r.key}">${title} <b>${r.ts}</b></a>` : `<a class="src">${esc(r.key)} <b>${r.ts}</b></a>`
    }
  }
  return out ? `<span class="srcs">${out}</span>` : ''
}

// ---------- splitting HTML into its top-level blocks ----------

const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'col', 'wbr', 'source', 'area', 'base', 'embed', 'track'])
/** Top-level elements of an HTML fragment, each with its tag and full outer HTML. Text between them is dropped. */
function blocks(frag) {
  const out = []
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9:]*)\b[^>]*?(\/?)>/g
  let depth = 0
  let start = -1
  let tag = ''
  let m
  while ((m = re.exec(frag))) {
    const name = m[2].toLowerCase()
    if (VOID.has(name) || m[3] === '/') {
      if (depth === 0) out.push({ tag: name, html: m[0] })
      continue
    }
    if (!m[1]) {
      if (depth === 0) {
        start = m.index
        tag = name
      }
      depth++
    } else {
      depth--
      if (depth === 0 && start >= 0) {
        out.push({ tag, html: frag.slice(start, re.lastIndex) })
        start = -1
      }
      if (depth < 0) depth = 0
    }
  }
  return out
}
const inner = (b) => b.html.slice(b.html.indexOf('>') + 1, b.html.lastIndexOf('</'))
const openTag = (b) => b.html.slice(0, b.html.indexOf('>') + 1)

/** The words of a block, for comparing old with new: no tags, no source chips, no case, single spaces. */
function key(b) {
  if (b.tag === 'figure') return 'figure:' + (/id="([^"]+)"/.exec(openTag(b))?.[1] ?? '')
  const text = unesc(
    b.html
      .replace(/<span class="srcs">.*?<\/span>(?=\s*(<\/|<span class="srcs">|$|[^<]))/gs, (s) => (/<span class="srcs">(<a class="src"[^>]*>.*?<\/a>)+<\/span>/s.test(s) ? '' : s))
      .replace(/<span class="fm"[^>]*><\/span>/g, '')
      .replace(/<[^>]+>/g, ' '),
  )
  return b.tag[0] + ':' + text.toLowerCase().replace(/[\s ]+/g, ' ').replace(/ ([.,;:)])/g, '$1').trim()
}

// ---------- Markdown chapter -> blocks in the reading copy's own markup ----------

const labelCase = (l) => (l === 'AT A GLANCE' ? 'At a glance' : l.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()))

function renderChapter(file) {
  let md = readFileSync(join(SRC, 'chapters', file), 'utf8').replace(/\r/g, '')
  md = md.replace(/\n## Omitted from v1[\s\S]*$/, '\n')
  const id = file.slice(0, 3)
  const num = Number(id.slice(1))
  const toc = []
  let title = file
  let figN = 0
  const out = []
  const lines = md.split('\n')
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]
    if (line.startsWith('```figure')) {
      const spec = {}
      i++
      while (i < lines.length && !lines[i].startsWith('```')) {
        const m = /^(\w+):\s*(.*)$/.exec(lines[i])
        if (m) spec[m[1]] = m[2]
        i++
      }
      figN++
      const fid = spec.id || ''
      const svgFile = join(SRC, 'figures', fid + '.svg')
      let svg = ''
      if (fid && existsSync(svgFile)) svg = readFileSync(svgFile, 'utf8').replace(/<\?xml[^>]*\?>/, '').replace(/\s*\n\s*/g, ' ').trim().replace(/<svg /, '<svg role="img" ')
      const cap = `<figcaption><b>Figure ${num}.${figN}</b> ${esc(spec.title || '')}. <span>${esc(spec.caption || '')}</span></figcaption>`
      out.push('', `<figure class="fig" id="${fid}">${svg}${cap}</figure>`, '')
      continue
    }
    const h = /^(#{1,4}) (.*?)\s*\{#([a-z0-9-]+)\}\s*$/.exec(line)
    if (h) {
      const level = h[1].length
      if (level === 1) {
        title = h[2].replace(/\*+/g, '')
        out.push('', `<h1 id="${h[3]}"><span class="chnum">Chapter ${num}</span>${marked.parseInline(h[2])}</h1>`, '')
      } else {
        if (level === 2) toc.push({ id: h[3], title: marked.parseInline(h[2]) })
        out.push('', `<h${level} id="${h[3]}">${marked.parseInline(h[2])}</h${level}>`, '')
      }
      continue
    }
    line = line.replace(/\{\{omit[^}]*\}\}/g, '').replace(/ ?\{\{([^}]*)\}\}/g, (_, ids) => {
      const list = ids.trim().split(/\s+/).filter((x) => /^F\d\d-\d{4}$/.test(x))
      return list.length ? `<span class="fm" data-f="${list.join(' ')}"></span>` : ''
    })
    out.push(line)
  }
  let body = marked.parse(out.join('\n'), { gfm: true, breaks: false })
  body = body.replace(/<blockquote>\s*<p><strong>([A-Z ]+):<\/strong>/g, (_, label) => `<blockquote class="co co-${label.toLowerCase().replace(/\s+/g, '-')}"><p><strong class="lab">${labelCase(label)}</strong>`)
  body = body.replace(/<table>/g, '<div class="tw"><table>').replace(/<\/table>/g, '</table></div>')
  return { id, num, title, toc, body }
}

const withChips = (h) => h.replace(/<span class="fm" data-f="([^"]*)"><\/span>/g, (_, ids) => chips(ids.split(' ')))

// ---------- patch each chapter ----------

// --check-chips: for blocks that did not change, do the chips this script would make equal the ones already there?
const CHECK = process.argv.includes('--check-chips')
const chipStat = { same: 0, differ: 0, examples: [] }
function chipCheck(oldHtml, newHtml) {
  const list = (h) => [...h.matchAll(/<a class="src"(?: href="#src-([^"]*)")?>.*? <b>(.*?)<\/b><\/a>/g)].map((m) => `${m[1]} ${m[2]}`).join(' | ')
  const a = list(oldHtml)
  const b = list(newHtml)
  if (!a && !b) return
  if (a === b) chipStat.same++
  else if (chipStat.differ++ < 4000) chipStat.examples.push(`OLD ${a.slice(0, 150)}\n      NEW ${b.slice(0, 150)} :: ${[...newHtml.matchAll(/data-f="([^"]*)"/g)].map((m) => m[1]).join(',')} :: ${b ? '' : unesc(oldHtml.replace(/<[^>]+>/g, ' ')).slice(0, 80)}`)
}

const files = readdirSync(join(SRC, 'chapters')).filter((f) => /^t\d\d-.*\.md$/.test(f)).sort()
const stats = []
const changed = []

for (const file of files) {
  const ch = renderChapter(file)
  const open = `<section class="chapter" id="sec-${ch.id}">`
  const a = html.indexOf(open)
  if (a < 0) {
    console.error(`No section for ${ch.id} in the reading copy: skipped.`)
    continue
  }
  const z = html.indexOf('</section>', a)
  const oldBlocks = blocks(html.slice(a + open.length, z))
  const pool = new Map() // key -> queue of old blocks
  const items = new Map() // key -> old <li> or <tr> html
  const push = (m, k, v) => (m.get(k) ?? m.set(k, []).get(k)).push(v)
  for (const b of oldBlocks) {
    push(pool, key(b), b)
    if (b.tag === 'ul' || b.tag === 'ol') for (const li of blocks(inner(b))) push(items, key(li), li.html)
    if (b.tag === 'div' && /class="tw"/.test(openTag(b))) for (const tr of b.html.matchAll(/<tr>[\s\S]*?<\/tr>/g)) push(items, key({ tag: 'tr', html: tr[0] }), tr[0])
  }
  const st = { id: ch.id, blocks: 0, kept: 0, merged: 0, fresh: 0 }
  const outBlocks = []
  for (const b of blocks(ch.body)) {
    st.blocks++
    const k = key(b)
    const q = pool.get(k)
    if (q?.length) {
      const old = q.shift().html
      if (CHECK) chipCheck(old, b.html.replace(/<span class="fm" data-f="([^"]*)"><\/span>/g, (m, ids) => m + chips(ids.split(' '))))
      outBlocks.push(old)
      st.kept++
      continue
    }
    // A list or a table with some lines changed: keep the lines that did not change, render the rest.
    if (b.tag === 'ul' || b.tag === 'ol') {
      let kept = 0
      const lis = blocks(inner(b)).map((li) => {
        const old = items.get(key(li))
        if (old?.length) return kept++, old.shift()
        changed.push(`${ch.id}: ${unesc(li.html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 110)}`)
        return withChips(li.html)
      })
      outBlocks.push(`${openTag(b)}\n${lis.join('\n')}\n</${b.tag}>`)
      kept ? st.merged++ : st.fresh++
      continue
    }
    if (b.tag === 'div' && /class="tw"/.test(openTag(b))) {
      let kept = 0
      const table = b.html.replace(/<tr>[\s\S]*?<\/tr>/g, (tr) => {
        const old = items.get(key({ tag: 'tr', html: tr }))
        if (old?.length) return kept++, old.shift()
        changed.push(`${ch.id}: table row: ${unesc(tr.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 100)}`)
        return withChips(tr)
      })
      outBlocks.push(table)
      kept ? st.merged++ : st.fresh++
      continue
    }
    changed.push(`${ch.id}: ${b.tag}: ${unesc(b.html.replace(/<svg[\s\S]*?<\/svg>/g, '[figure]').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 110)}`)
    outBlocks.push(withChips(b.html))
    st.fresh++
  }
  st.dropped = [...pool.values()].reduce((n, q) => n + q.length, 0)
  stats.push(st)
  html = html.slice(0, a + open.length) + outBlocks.join('\n') + '\n' + html.slice(z)

  // The chapter's entry in the list on the left.
  const rail = new RegExp(`(<summary><a href="#${ch.id}">.*?</summary><ul>).*?(</ul></details>)`, 's')
  if (rail.test(html)) html = html.replace(rail, (_, x, y) => x + ch.toc.map((t) => `<li><a href="#${t.id}">${t.title}</a></li>`).join('') + y)
}

// ---------- index and dead links ----------

const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))
let dropped = 0
const ix = html.indexOf('<section class="chapter" id="sec-index">')
if (ix >= 0) {
  const end = html.indexOf('</section>', ix)
  const fixed = html.slice(ix, end).replace(/<li(?: class="ixterm")?>.*?<\/li>/gs, (li) => {
    const first = /href="#([^"]+)"/.exec(li)?.[1]
    if (first && !ids.has(first)) return dropped++, ''
    // Later links in the same entry: unlink the dead ones, keep the words.
    return li.replace(/<a href="#([^"]+)">(.*?)<\/a>/gs, (a, id, t) => (ids.has(id) ? a : t))
  })
  html = html.slice(0, ix) + fixed + html.slice(end)
}
const dead = new Map()
for (const m of html.matchAll(/href="#([^"]+)"/g)) if (!ids.has(m[1])) dead.set(m[1], (dead.get(m[1]) ?? 0) + 1)

// ---------- report ----------

const tot = stats.reduce((t, s) => ({ blocks: t.blocks + s.blocks, kept: t.kept + s.kept, merged: t.merged + s.merged, fresh: t.fresh + s.fresh, dropped: t.dropped + s.dropped }), { blocks: 0, kept: 0, merged: 0, fresh: 0, dropped: 0 })
for (const s of stats) if (s.merged || s.fresh || s.dropped) console.log(`${s.id}: ${s.blocks} blocks, ${s.kept} kept, ${s.merged} part-kept, ${s.fresh} new or changed, ${s.dropped} old blocks gone`)
console.log(`TOTAL: ${tot.blocks} blocks, ${tot.kept} kept as they were, ${tot.merged} lists or tables with some lines changed, ${tot.fresh} new or changed, ${tot.dropped} old blocks gone`)
console.log(`${changed.length} changed lines; index entries dropped: ${dropped}; links to a missing section: ${[...dead.values()].reduce((a, b) => a + b, 0)}${dead.size ? ' (' + [...dead.keys()].slice(0, 12).join(', ') + ')' : ''}`)
if (CHECK) console.log(`chips on unchanged blocks: ${chipStat.same} the same, ${chipStat.differ} differ\n  ` + chipStat.examples.filter((e) => /NEW  ::/.test(e)).slice(0, 12).join('\n  '))
if (process.argv.includes('--list')) for (const c of changed) console.log('  ' + c)
if (!REPORT) {
  writeFileSync(OUT, html)
  console.log(`written: ${OUT} (${Math.round(html.length / 1024)} KB)`)
}

// The web's chat panel (ChatButton.tsx) and player card (player-card.ts) mounted by esbuild on the dev
// server's /museum page, fed through room-events.ts as join-room.ts feeds them, screenshotted at 390x844
// DPR 3 with the boxes of their parts (getBoundingClientRect) as the reference for main/presence/.
// Read-only against the dev server: /api/rooms/* answers for the card are intercepted here.
// Usage (from apps/visitor-defold, web dev server up): node tools/presence-web-ref.mjs [out-dir]
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const web = join(repo, 'apps/web/src')
const ORIGIN = process.env.WEB ?? 'http://localhost:3000'
const out = process.argv[2] ?? join(app, 'out/presence-web')
mkdirSync(out, { recursive: true })

const entry = `
import { createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import ChatButton from '@/features/presence/components/ChatButton'
import * as events from '@/features/presence/lib/room-events'
import { createPlayerCard } from '@/features/presence/scene/player-card'
window.__events = events
window.__mount = () => {
  const screen = document.getElementById('tm-ref')
  const dock = document.createElement('div')
  dock.className = 'chat-dock'
  screen.append(dock)
  createRoot(dock).render(h(ChatButton))
  window.__card = createPlayerCard(screen)
}`
const bundle = await build({
  stdin: { contents: entry, resolveDir: web, loader: 'ts' },
  bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
  alias: { '@': web }, nodePaths: [join(repo, 'node_modules')],
  define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
})

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
// The card's room: open, pink-stripes wallpaper and the short baseboard (6 points: one heart of five).
await page.route('**/api/rooms/lab-room1', (route) => route.fulfill({
  status: 200, contentType: 'application/json',
  body: JSON.stringify({ open: true, published: [{ id: 'wall1', kind: 'finish', ref: 'wallpaper-pink-stripes', zone: 'wallpaper', x: 0 }, { id: 'base1', kind: 'finish', ref: 'baseboard-short', zone: 'baseboard', x: 0 }] }),
}))
await page.route('**/api/rooms/lab-shut1', (route) => route.fulfill({
  status: 200, contentType: 'application/json', body: JSON.stringify({ open: false }),
}))
await page.goto(`${ORIGIN}/museum`)
await page.waitForTimeout(4000)
await page.evaluate(() => {
  const style = document.createElement('style')
  style.textContent = 'body > *:not(#tm-ref) { visibility: hidden !important } #tm-ref { position: fixed; inset: 0; z-index: 9999; background: #8a6a58; --screen-width: 390px; --vh: 8.44px }'
  document.head.append(style)
  const root = document.createElement('div')
  root.id = 'tm-ref'
  document.body.append(root)
})
await page.addScriptTag({ content: bundle.outputFiles[0].text })
await page.evaluate(() => {
  window.__mount()
  const e = window.__events
  e.setRoom('hall-e0')
  e.setInRoom(true)
  e.setPeople([{ pid: 'p-a', name: 'Plum Otter' }, { pid: 'p-b', name: 'Mossy Wren' }])
  e.recordMessage('p-a', 'Plum Otter', 'Hello from the bench!')
  e.recordMessage('self', 'You', 'Hi there')
})
await page.waitForTimeout(500)

const boxes = {}
async function measure(name) {
  boxes[name] = await page.evaluate(() => {
    const r = {}
    for (const sel of ['.chat-toggle', '.chat-count', '.chat-panel', '.chat-head', '.chat-here', '.chat-mute-all', '.chat-history',
      '.chat-line', '.chat-form', '.chat-input', '.chat-send', '.chat-note', '.chat-people', '.chat-people li', '.chat-mute',
      '.walk-alone', '.walk-alone-switch', '.walk-alone-hint', '.player-card', '.player-card-window', '.player-card-name',
      '.player-card-hearts', '.player-card-hearts span', '.player-card-door']) {
      const all = [...document.querySelectorAll(`#tm-ref ${sel}`)].filter((n) => !n.hidden && n.getClientRects().length)
      if (all.length) r[sel] = all.map((n) => { const b = n.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map((v) => Math.round(v * 10) / 10) })
    }
    return r
  })
}

await page.click('#tm-ref .chat-toggle', { force: true })
await page.waitForTimeout(400)
await measure('panel')
await page.screenshot({ path: join(out, 'web-chat-panel.png') })

await page.keyboard.type('Hello everyone')
await page.waitForTimeout(200)
await page.screenshot({ path: join(out, 'web-chat-typed.png') })
await page.fill('#tm-ref .chat-input', '')

// Refusals the panel shows itself (the room's own arrive the same way, through reportSay).
for (const [reason, file] of [['empty', 'web-chat-note-empty.png'], ['too-soon', 'web-chat-note-too-soon.png'], ['contact', 'web-chat-note-contact.png']]) {
  await page.evaluate((reason) => window.__events.reportSay({ ok: false, reason }), reason)
  await page.waitForTimeout(250)
  if (reason === 'empty') await measure('note')
  await page.screenshot({ path: join(out, file) })
}
const notes = await page.evaluate(async () => {
  const text = {}
  for (const reason of ['empty', 'long', 'contact', 'blocked', 'too-soon', 'closed']) {
    window.__events.reportSay({ ok: false, reason })
    await new Promise((r) => setTimeout(r, 50))
    text[reason] = document.querySelector('#tm-ref .chat-note').textContent
  }
  return text
})
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

await page.evaluate(() => { window.__card.toggle('p-a', 'Plum Otter', 'lab-room1'); window.__card.place('p-a', 195, 420, 390) })
await page.waitForTimeout(1500)
await page.evaluate(() => window.__card.place('p-a', 195, 420, 390))
await measure('card')
await page.screenshot({ path: join(out, 'web-card-open.png') })
await page.evaluate(() => { window.__card.hide(); window.__card.toggle('p-b', 'Mossy Wren', 'lab-shut1'); window.__card.place('p-b', 60, 420, 390) })
await page.waitForTimeout(1500)
await page.evaluate(() => window.__card.place('p-b', 60, 420, 390))
await measure('card-closed')
await page.screenshot({ path: join(out, 'web-card-closed.png') })

writeFileSync(join(out, 'boxes.json'), JSON.stringify({ boxes, notes }, null, 1))
await browser.close()
console.log(`ok: ${out}`)

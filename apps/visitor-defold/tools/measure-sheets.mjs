// The web's settings panel and card sheets measured at 390x844 DPR 3 (getBoundingClientRect), with
// screenshots, from the dev server at http://localhost:3000 (read only; a signed-in member is stood in
// by intercepting /api/me). Feeds test/sheet_test.lua. Usage: node tools/measure-sheets.mjs settings|account|create|bug|member
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
const out = new URL('../out/web/', import.meta.url).pathname
mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
if (process.argv[2] === 'member') {
  const id = '11111111-2222-4333-8444-555555555555'
  await page.route('**/api/me', (r) => r.fulfill({ json: { member: { id, email: 'visitor@example.com' } } }))
  await page.route('**/api/me/name', (r) => r.fulfill({ json: { name: 'Mossy Duckling', chosen: false } }))
  await page.addInitScript((id) => localStorage.setItem('tm_member', id), id)
  await page.route('**/api/me/slots**', (r) => r.fulfill({ json: { slots: {} } }))
}
await page.goto('http://localhost:3000/museum', { waitUntil: 'load' })
await page.waitForTimeout(3000)
const boxes = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => {
  const r = e.getBoundingClientRect(); const cs = getComputedStyle(e)
  return { sel, cls: e.className?.baseVal ?? e.className, text: (e.innerText || e.placeholder || '').slice(0, 60), x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), fs: cs.fontSize, lh: cs.lineHeight, ff: cs.fontFamily.slice(0, 30), color: cs.color, bg: cs.backgroundColor }
}), sel)
const dump = async (name, sel) => { const b = await boxes(sel); console.log('== ' + name); for (const x of b) console.log(JSON.stringify(x)) }
const what = process.argv[2]
if (what === 'settings') {
  await page.evaluate(() => document.querySelector('.settings-toggle').click()); await page.waitForTimeout(500)
  await page.screenshot({ path: out + 'settings.png' })
  await dump('settings', '.settings-panel, .settings-heading, .settings-row, .settings-row svg, .settings-row span, .settings-panel *')
}
if (what === 'account' || what === 'create') {
  await page.evaluate((m) => window.dispatchEvent(new CustomEvent('tiny:open-account', { detail: m })), what === 'create' ? 'create' : 'sign-in')
  await page.waitForTimeout(1200)
  await page.screenshot({ path: out + what + '.png' })
  await dump(what, '.bug-report-card, .bug-report-card > *, .bug-report-card .button, .bug-report-card button')
}
if (what === 'bug') {
  await page.evaluate(() => window.dispatchEvent(new Event('tiny:report-bug')))
  await page.waitForTimeout(1200)
  await page.blur?.('textarea').catch(() => {})
  await page.screenshot({ path: out + 'bug.png' })
  await dump('bug', '.bug-report-card, .bug-report-card > *, .bug-report-card .button')
}
if (what === 'member') {
  for (const view of ['menu', 'Change name', 'Change password', 'Delete account']) {
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('tiny:open-account', { detail: 'sign-in' })))
    await page.waitForTimeout(1500)
    if (view !== 'menu') { await page.evaluate((v) => [...document.querySelectorAll('.bug-report-card button')].find((b) => b.innerText.trim().toLowerCase() === v.toLowerCase()).click(), view); await page.waitForTimeout(600) }
    await page.evaluate(() => document.activeElement?.blur())
    const f = 'member-' + view.split(' ').pop().toLowerCase()
    await page.screenshot({ path: out + f + '.png' })
    await dump(f, '.bug-report-card, .bug-report-card > *, .bug-report-card form > *, .account-actions > *')
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  }
}
await browser.close()

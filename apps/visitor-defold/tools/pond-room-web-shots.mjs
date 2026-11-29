// The web pond room's reference screenshots and DOM boxes for the Defold port (P2b): the loading curtain,
// the room HUD (pearl purse, ticker) and every prop panel, from the dev server (read-only), 390x844 at DPR 3.
// A member is faked in the browser (localStorage tm_member and mocked /api/*); writes never reach the server.
// Usage: node tools/pond-room-web-shots.mjs [out-dir] [only-state]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { FIX } from '../scripts/pond-fixture.mjs'

const out = process.argv[2] ?? 'out/p2b/web'
const only = process.argv[3]
mkdirSync(out, { recursive: true })
const MEASURE = ['.pond-room-panel-card', '.pond-room-panel-header', '.pond-room-panel-subtitle', '.pond-room-panel-title', '.pond-room-panel-intro',
  '.pond-room-panel-close', '.pond-notice-tabs', '.pond-notice-tabs button', '.pond-room-panel-body', '.pond-room-panel-footer', '.pond-room-panel-footer button',
  '.pond-room-bounty-meta', '.pond-room-bounty', '.pond-room-bounty-text', '.pond-room-bounty-reward', '.pond-room-meter', '.pond-room-bounty-foot',
  '.pond-room-bounty-claim', '.pond-room-bounty-done', '.pond-room-bounty-pending', '.pond-room-notice', '.pond-room-tabs', '.pond-room-tab', '.pond-room-periods',
  '.pond-room-period', '.pond-room-board-reset', '.pond-room-board-row', '.pond-room-board-medal', '.pond-room-board-name', '.pond-room-board-catch',
  '.pond-room-board-value', '.pond-room-board-you', '.pond-room-board-you-head', '.pond-room-board-above li', '.pond-room-board-pass', '.pond-room-board-signin',
  '.pond-rules', '.pond-rules-place', '.pond-rules-sign', '.pond-rules-art', '.pond-rules-board', '.pond-rules-title', '.pond-rules-list li',
  '.pond-rules-number', '.pond-rules-special', '.pond-rules-today', '.pond-rules-today img', '.pond-rules-button', '.pond-rules-notice', '.pond-rules-close',
  '.pond-journal-card', '.pond-journal-head', '.pond-journal-place', '.pond-journal-title', '.pond-journal-intro', '.pond-journal-progress', '.pond-journal-bar',
  '.pond-journal-close', '.pond-journal-body', '.pond-journal-grid', '.pond-journal-pill', '.pond-journal-family', '.pond-journal-family-name', '.pond-journal-cell',
  '.pond-journal-art img', '.pond-journal-stat', '.pond-journal-special', '.pond-journal-foot', '.pond-journal-back', '.pond-journal-notice',
  '.pond-merchant-welcome', '.pond-room-bait', '.pond-room-bait-emoji', '.pond-room-bait-name', '.pond-room-bait-favours', '.pond-room-bait-meta',
  '.pond-room-bait-buy', '.pond-room-bait-free', '.pond-room-bait-owned', '.pond-room-fineprint', '.pond-room-note', '.pond-room-exchange-head',
  '.pond-room-exchange-balance', '.pond-room-stepper', '.pond-room-stepper-button', '.pond-room-stepper-readout', '.pond-room-exchange-actions button',
  '.pond-room-odds-head', '.pond-room-odds-title', '.pond-room-odds-bait', '.pond-room-tier', '.pond-room-odds-heading', '.pond-room-variant-row',
  '.pond-room-variant-swatch', '.pond-room-odds-copy', '.pond-room-empty',
  '.pond-room-pearls', '.pond-room-pearls-count', '.pond-room-toast', '.pond-room-toast img', '.pond-room-loading', '.pond-room-loading-flower',
  '.pond-room-loading-title', '.pond-room-loading-note', '.pond-landmark.is-bounties', '.pond-room-ripple', '.hall-bunny-rig']

const browser = await chromium.launch()
const all = {}

async function run(name, { member = true, state = FIX.state(), prep, steps, feed = FIX.feed() }) {
  if (only && only !== name) return
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  let pond = state
  let bounties = FIX.bounties()
  await page.route('**/api/**', async (r) => {
    const req = r.request()
    const url = new URL(req.url())
    const path = url.pathname
    if (process.env.LOG) console.log(req.method(), path)
    if (path === '/api/pond/feed') return r.fulfill({ json: feed })
    if (path === '/api/pond/special') return r.fulfill({ json: FIX.special })
    if (path === '/api/pond/leaderboard') return r.fulfill({ json: FIX.leaderboard(url.searchParams.get('board'), url.searchParams.get('period'), member) })
    if (member && path === '/api/me/slots') return r.fulfill({ json: { slots: {} } })
    if (member && path === '/api/me') return r.fulfill({ json: { member: { id: 'm-1', email: 'a@b.c' } } })
    if (member && path === '/api/wallet') return r.fulfill({ json: { balance: 5, items: ['keepsake:camera', 'keepsake:mp3-player'], bait: {}, today: {} } })
    if (member && path === '/api/pond/state') return r.fulfill({ json: pond })
    if (member && path === '/api/pond/bounties') return r.fulfill({ json: bounties })
    if (member && path === '/api/pond/bounties/claim') { const c = FIX.claim(bounties, pond); bounties = c.bounties; pond = c.state; return r.fulfill({ json: c }) }
    if (member && path === '/api/pond/dex') return r.fulfill({ json: FIX.dex })
    if (member && path === '/api/pond/photos' && req.method() === 'GET') return r.fulfill({ json: { photos: FIX.photos } })
    if (member && path === '/api/pond/bait') { pond = { ...pond, pearls: pond.pearls - 20, bait: { ...pond.bait, shrimp: (pond.bait.shrimp ?? 0) + 5 } }; return r.fulfill({ json: { state: pond } }) }
    if (member && path === '/api/pond/exchange') { pond = { ...pond, pearls: pond.pearls - 10 }; return r.fulfill({ json: { state: pond, balance: 6, granted: 1, capped: false } }) }
    if (req.method() !== 'GET') return r.fulfill({ status: 403, json: { error: 'read_only' } })
    if (/^\/api\/(me|wallet|pond)/.test(path)) return r.fulfill({ status: 401, json: { error: 'signed_out' } })
    return r.fallback()
  })
  await page.addInitScript((m) => { if (m) localStorage.setItem('tm_member', 'm-1') }, member)
  if (prep) await page.addInitScript(prep)
  const shoot = async (label) => {
    await page.screenshot({ path: join(out, `${name}-${label}.png`) })
    all[`${name}-${label}`] = await page.evaluate((sels) => {
      const o = {}
      for (const s of sels) {
        const els = [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length)
        if (!els.length) continue
        o[s] = els.slice(0, 8).map((e) => {
          const r = e.getBoundingClientRect(), c = getComputedStyle(e)
          return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), text: (e.innerText ?? '').slice(0, 90),
            font: `${c.fontWeight} ${c.fontSize}/${c.lineHeight} ${c.fontFamily.split(',')[0]}`, color: c.color, bg: c.backgroundColor,
            bgi: c.backgroundImage.slice(0, 120), border: `${c.borderTopWidth} ${c.borderTopStyle} ${c.borderTopColor}`, radius: c.borderTopLeftRadius,
            shadow: c.boxShadow.slice(0, 80), pad: c.padding }
        })
      }
      return o
    }, MEASURE)
  }
  await steps(page, shoot)
  await ctx.close()
}
const goPond = async (page) => {
  await page.goto('http://localhost:3000/museum/pond', { waitUntil: 'networkidle' })
  await page.waitForTimeout(2500)
}
const click = (page, sel) => page.$eval(sel, (e) => e.click())
const panel = async (page, kind) => {
  await click(page, `.pond-landmark.is-${kind}`)
  await page.waitForSelector('.pond-room-panel', { timeout: 20000 })
  await page.waitForTimeout(900)
}
const closed = (page) => page.waitForSelector('.pond-room-panel', { state: 'detached', timeout: 10000 })

await run('loading', { member: false, steps: async (page, shoot) => {
  page.goto('http://localhost:3000/museum/pond').catch(() => {})
  await page.waitForSelector('.pond-room-loading', { timeout: 20000 })
  await shoot('curtain')
} })
await run('room', { feed: FIX.feed(true), steps: async (page, shoot) => { await goPond(page); await shoot('hud'); await page.waitForTimeout(1200); await shoot('ticker') } })
await run('member', { steps: async (page, shoot) => {
  await goPond(page)
  await panel(page, 'bounties'); await shoot('rules')
  await click(page, '.pond-rules-notice'); await page.waitForTimeout(800); await shoot('bounties')
  await click(page, '.pond-room-bounty-claim'); await page.waitForTimeout(800); await shoot('claimed')
  await click(page, '#pond-notice-tab-leaderboard'); await page.waitForTimeout(800); await shoot('leaderboard')
  await click(page, '.pond-room-tab:nth-child(3)'); await page.waitForTimeout(800); await shoot('rarest')
  await click(page, '.pond-room-panel-close'); await closed(page)
  await panel(page, 'fishdex'); await shoot('journal')
  await click(page, '.pond-journal-close'); await closed(page)
  await panel(page, 'fishmonger'); await shoot('shop')
  await click(page, '.pond-room-bait-buy:not(:disabled)'); await page.waitForTimeout(700); await shoot('bought')
  await click(page, '.pond-room-tab:nth-child(2)'); await page.waitForTimeout(700); await shoot('exchange')
  await click(page, '.pond-room-exchange-actions button'); await page.waitForTimeout(800); await shoot('exchanged')
  await click(page, '.pond-room-tab:nth-child(3)'); await page.waitForTimeout(900); await shoot('odds')
} })
await run('guest', { member: false, steps: async (page, shoot) => {
  await goPond(page)
  await panel(page, 'bounties'); await shoot('rules')
  await click(page, '.pond-rules-notice'); await page.waitForTimeout(800); await shoot('bounties')
  await click(page, '#pond-notice-tab-leaderboard'); await page.waitForTimeout(800); await shoot('leaderboard')
  await click(page, '.pond-room-panel-close'); await closed(page)
  await panel(page, 'fishdex'); await shoot('journal')
  await click(page, '.pond-journal-close'); await closed(page)
  await panel(page, 'fishmonger'); await shoot('shop')
  await click(page, '.pond-room-tab:nth-child(3)'); await page.waitForTimeout(700); await shoot('odds')
} })
writeFileSync(join(out, only ? `boxes-${only}.json` : 'boxes.json'), JSON.stringify(all, null, 1))
await browser.close()
console.log('wrote', out)

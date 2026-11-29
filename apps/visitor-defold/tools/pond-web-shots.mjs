// The web fishing view's reference screenshots and DOM boxes for the Defold port (P2a), from the dev server
// (read-only): 390x844 at DPR 3, a phone held upright. A member is faked in the browser (localStorage
// tm_member and mocked /api/me, /api/wallet, /api/pond/*), so nothing reaches the server's data; every other
// write to /api is refused in the browser.
// Usage: node tools/pond-web-shots.mjs [out-dir] [only-state]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const out = process.argv[2] ?? 'out/p2a/web'
const only = process.argv[3]
mkdirSync(out, { recursive: true })
const ODDS = { tiers: { common: 0.6, uncommon: 0.3, rare: 0.07, legendary: 0.03 }, payouts: { common: 1.4, uncommon: 2.8, rare: 12, legendary: 24 } }
const base = () => ({ pearls: 230, bait: { worm: 0, shrimp: 3, berry: 0, cupcake: 1 }, streak: 3, chain: { level: 0, pot: 0 }, lucky: 2, pity: 0,
  wageredToday: 20, moon: 'other', ownsNet: true, odds: ODDS })
const CATCH = { id: 'c-1', species: 'crab', tier: 'uncommon', variant: 'shiny', sizeCm: 9.4, trophy: false, pearls: 7,
  breakdown: { base: 4, size: 1.1, variant: 2, streak: 1.25 }, isNewSpecies: true, isNewVariant: true, personalBest: true }

const MEASURE = ['.pond-hud-left', '.pond-pearls', '.pond-pearls-count', '.pond-chip', '.pond-icon-button', '.pond-settings', '.pond-settings-row',
  '.pond-settings-row small', '.pond-settings-note', '.pond-panel', '.pond-panel-bar', '.pond-panel-instruction', '.pond-panel-body',
  '.pond-free-bait', '.pond-bait-pouch > summary', '.pond-bait-options', '.pond-bait-tile', '.pond-bait-glyph', '.pond-bait-name', '.pond-bait-badge',
  '.pond-shot', '.pond-tool-toggle', '.pond-tool', '.pond-action', '.pond-action-label', '.pond-action-sub', '.pond-wager-picker', '.pond-wager-head',
  '.pond-wager-close', '.pond-wager-note', '.pond-wager-row', '.pond-wager-tier', '.pond-wager-prob', '.pond-wager-payout', '.pond-wager-stake',
  '.pond-wager-step', '.pond-wager-stake-value', '.pond-wager-left', '.pond-wager-cancel', '.pond-wager-lock', '.pond-hook-tip', '.pond-reel-meter',
  '.pond-reel-status', '.pond-reel-fish', '.pond-reel-goal', '.pond-reel-progress', '.pond-shadow', '.pond-splash', '.pond-bucket', '.pond-bucket-catch img',
  '.pond-scoop-spot', '.pond-net-art', '.pond-reveal-card', '.pond-wager-burst', '.pond-chain-burst', '.pond-reveal-extra', '.pond-reveal-room',
  '.pond-chain-line', '.pond-reveal-button', '.pond-reveal-close-hint', '.pond-keepsake-found', '.pond-keepsake-kicker', '.pond-keepsake-found img',
  '.pond-keepsake-found h2', '.pond-keepsake-found p', '.pond-keepsake-button', '.pond-treasure-bubble', '.pond-chest-fly']

const browser = await chromium.launch()
const all = {}

async function run(name, { member = true, state = base(), reel = null, prep, steps }) {
  if (only && only !== name) return
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  let pond = state
  await page.route('**/api/**', async (r) => {
    const req = r.request()
    const path = new URL(req.url()).pathname
    if (process.env.LOG) console.log(req.method(), path)
    if (member && path === '/api/me/slots') return r.fulfill({ json: { slots: {} } })
    if (member && path === '/api/me') return r.fulfill({ json: { member: { id: 'm-1', email: 'a@b.c' } } })
    if (member && path === '/api/wallet') return r.fulfill({ json: { balance: 5, items: [], bait: {}, today: {} } })
    if (member && path === '/api/pond/state') return r.fulfill({ json: pond })
    if (member && path === '/api/pond/cast') {
      const body = JSON.parse(req.postData() ?? '{}')
      return r.fulfill({ json: { ticket: 't-1', shadow: 'big', nibbles: 0, fight: 0, treasure: false,
        wager: body.wager ? { ...body.wager, multiplier: ODDS.payouts[body.wager.tier] } : null, state: pond } })
    }
    if (member && path === '/api/pond/reel') return r.fulfill({ json: { ...reel, state: pond } })
    if (member && path === '/api/pond/bait') { pond = { ...pond, pearls: pond.pearls - 20, bait: { ...pond.bait, berry: 5 } }; return r.fulfill({ json: { state: pond } }) }
    if (member && path === '/api/pond/bait-chain') { pond = { ...pond, chain: { level: 1, pot: 7 } }; return r.fulfill({ json: { state: pond } }) }
    if (member && path === '/api/pond/scoop') return r.fulfill({ json: { catch: { ...CATCH, species: 'star-snapper', tier: 'common', variant: 'normal' }, treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false, state: pond } })
    if (req.method() !== 'GET') return r.fulfill({ status: 403, json: { error: 'read_only' } })
    if (/^\/api\/(me|wallet|pond)/.test(path)) return r.fulfill({ status: 401, json: { error: 'signed_out' } })
    return r.fallback()
  })
  await page.addInitScript((m) => {
    if (m) localStorage.setItem('tm_member', 'm-1')
    localStorage.setItem('tm:pond:hook-tip', localStorage.getItem('tm:pond:hook-tip') ?? '')
  }, member)
  if (prep) await page.addInitScript(prep)
  await page.goto('http://localhost:3000/museum/pond', { waitUntil: 'networkidle' })
  await page.waitForTimeout(2500)
  await page.evaluate(() => document.querySelector('.pond-room-ripple[data-spot="1"]').click())
  await page.waitForSelector('.pond-fishing', { timeout: 20000 })
  await page.waitForTimeout(2000)
  const shoot = async (label) => {
    await page.screenshot({ path: join(out, `${name}-${label}.png`) })
    all[`${name}-${label}`] = await page.evaluate((sels) => {
      const o = {}
      for (const s of sels) {
        const els = [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length)
        if (!els.length) continue
        o[s] = els.slice(0, 6).map((e) => {
          const r = e.getBoundingClientRect(), c = getComputedStyle(e)
          return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), text: (e.innerText ?? '').slice(0, 80),
            font: `${c.fontWeight} ${c.fontSize}/${c.lineHeight} ${c.fontFamily.split(',')[0]}`, color: c.color, bg: c.backgroundColor,
            bgi: c.backgroundImage.slice(0, 120), border: `${c.borderTopWidth} ${c.borderTopStyle} ${c.borderTopColor}`, radius: c.borderTopLeftRadius,
            shadow: c.boxShadow.slice(0, 80), opacity: c.opacity, mask: (c.maskImage || c.webkitMaskImage || '').slice(0, 60) }
        })
      }
      return o
    }, MEASURE)
  }
  await steps(page, shoot)
  await ctx.close()
}

const click = (page, sel) => page.$eval(sel, (e) => e.click())
const tap = (page, x, y) => page.touchscreen.tap(x, y)
// Reels a hooked fish like a careful player: hold below the green band's top, let go on a run.
async function reelIn(page) {
  const end = Date.now() + 30000
  let down = false
  while (Date.now() < end) {
    const s = await page.evaluate(() => {
      const m = document.querySelector('.pond-reel-marker')
      const meter = document.querySelector('.pond-reel-meter')
      return m ? { t: parseFloat(m.style.left) / 100, run: meter.classList.contains('is-run') } : null
    })
    if (!s) break
    const want = !s.run && s.t < 0.62
    if (want && !down) { await page.mouse.move(195, 380); await page.mouse.down(); down = true }
    if (!want && down) { await page.mouse.up(); down = false }
    await page.waitForTimeout(40)
  }
  if (down) await page.mouse.up()
}
async function castAndHook(page, shoot, label) {
  await tap(page, 195, 380)
  await page.waitForTimeout(500)
  for (let i = 0; i < 40; i++) {
    const sweet = await page.evaluate(() => document.querySelector('.pond-action')?.classList.contains('is-sweet'))
    if (sweet) break
    await page.waitForTimeout(15)
  }
  await tap(page, 195, 380)
  await page.waitForTimeout(900)
  if (label) await shoot(label)
  await page.waitForSelector('.pond-fishing.is-bite', { timeout: 15000 })
  await page.mouse.move(195, 380)
  await page.mouse.down()
  await page.waitForTimeout(500)
}

await run('guest', { member: false, steps: async (page, shoot) => { await shoot('idle') } })
await run('member', {
  steps: async (page, shoot) => {
    await shoot('idle')
    await click(page, '.pond-bait-pouch > summary')
    await page.waitForTimeout(400)
    await shoot('pouch')
    await click(page, '.pond-shot')
    await click(page, '.pond-bait-pouch > summary')
    await page.waitForTimeout(400)
    await shoot('wager')
    await click(page, '.pond-wager-lock')
    await page.waitForTimeout(400)
    await shoot('locked')
    await click(page, '.pond-icon-button[aria-label="Fishing settings"]')
    await page.waitForTimeout(300)
    await shoot('settings')
    await click(page, '.pond-icon-button[aria-label="Fishing settings"]')
    await click(page, '.pond-tool:nth-child(2)')
    await page.waitForTimeout(1200)
    await shoot('net')
  },
})
await run('buy', {
  steps: async (page, shoot) => {
    await click(page, '.pond-bait-pouch > summary')
    await page.waitForTimeout(300)
    await click(page, '.pond-bait-tile:nth-child(3)')
    await page.waitForTimeout(600)
    await shoot('bought')
  },
})
await run('reel', {
  state: { ...base(), chain: { level: 1, pot: 12 } },
  reel: { catch: { ...CATCH, tier: 'legendary', species: 'blobfish', variant: 'normal', pearls: 60 }, treasure: { kind: 'pearls', pearls: 25 },
    special: { pearls: 30 }, keepsake: 'camera', wagerWon: 96, chainPaid: 24, trophyCollected: true },
  prep: () => localStorage.removeItem('tm:pond:hook-tip'),
  steps: async (page, shoot) => {
    await click(page, '.pond-bait-pouch > summary')
    await click(page, '.pond-shot')
    await click(page, '.pond-wager-row:nth-child(4)')
    await click(page, '.pond-wager-lock')
    await castAndHook(page, shoot, 'waiting')
    await shoot('hooktip')
    await page.mouse.up()
    await reelIn(page)
    await page.waitForSelector('.pond-reveal', { timeout: 15000 })
    await page.waitForTimeout(5000)
    await shoot('reveal')
    await click(page, '.pond-reveal')
    await page.waitForTimeout(800)
    await shoot('special')
    await click(page, '.pond-keepsake-button')
    await page.waitForTimeout(800)
    await shoot('keepsake')
    await click(page, '.pond-keepsake-button')
    await page.waitForTimeout(800)
    await shoot('bucket')
  },
})
await run('chain', {
  reel: { catch: { ...CATCH, tier: 'common', species: 'star-snapper', variant: 'normal' }, treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false },
  steps: async (page, shoot) => {
    await castAndHook(page, shoot)
    await page.mouse.up()
    await reelIn(page)
    await page.waitForSelector('.pond-reveal', { timeout: 15000 })
    await page.waitForTimeout(2500)
    await shoot('reveal')
    await click(page, '.pond-reveal-button.is-bait')
    await page.waitForTimeout(700)
    await shoot('chained')
  },
})
writeFileSync(join(out, only ? `boxes-${only}.json` : 'boxes.json'), JSON.stringify(all, null, 1))
await browser.close()
console.log(Object.keys(all).join(' '))

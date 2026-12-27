// A visitor for the character labs: a staged test-hook bundle (scripts/stage-amplify-web.mjs) in Chromium, signed in
// as a pretend member who owns everything and wears `look`, or a guest. Nothing is written anywhere.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'

const PIECES = ['kiki', 'cardigan-red', 'blue-floral', 'flower-crown', 'gold-sequin', 'gold-cape', 'hibiscus-blue', 'hibiscus-yellow', 'hibiscus-pink',
  'blue-cap', 'daisy-clip', 'tutu', 'shirt-yellow', 'scarf-purple', 'bow-purple', 'sweater-carrot', 'sweater-bear', 'cheese-outfit', 'fish-cap', 'cowboy-boots', 'lure-hat']
const ITEMS = [...PIECES.flatMap((id) => [`costume:${id}`, `bow:${id}`]), ...['bunny', 'cat', 'otter', 'bruce', 'cheese'].map((k) => `character:${k}`)]
export const doc = (look) => ({ character: { v: look.kind ?? 'bunny', at: 1 }, costume: { v: look.costume ?? null, at: 1 }, bow: { v: look.bow ?? null, at: 1 },
  top: { v: look.top ?? null, at: 1 }, shoes: { v: look.shoes ?? null, at: 1 } })

/** o: { width, height, touch, guest, look, profile (kept between visits), path, slow (Mbit/s down) }. One visit at a time on a
 *  site (scripts/staged-server.mjs), whose answers are this visitor's. */
export async function open(site, o = {}) {
  const profile = o.profile ?? mkdtempSync(join(tmpdir(), 'character-'))
  const ctx = await chromium.launchPersistentContext(profile, { channel: 'chromium', viewport: { width: o.width ?? 1366, height: o.height ?? 768 },
    deviceScaleFactor: o.scale ?? 1, hasTouch: !!o.touch, isMobile: !!o.touch,
    args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] })
  const visit = { lines: [], errors: [], saved: o.look && doc(o.look), ctx }
  await ctx.addInitScript(() => { sessionStorage.setItem('tiny-museum:peanut-welcome', '1'); localStorage.setItem('tm.account.nudge', '1') })
  // The site's own server answers for the member (not Playwright's router, which turns the browser's cache off).
  site.api = async (path, request) => {
    const own = await o.api?.(path, request)
    if (own) return own
    if (path === '/api/me') return [200, { member: o.guest ? null : { id: 'lab-member', name: 'Lab' } }]
    if (path === '/api/wallet') return [200, { is_member: !o.guest, balance: 500, items: o.guest ? [] : ITEMS, bait: {}, today: { coin: 0, games: 0, note: 0 } }]
    if (path === '/api/me/slots') return o.guest ? [409, {}] : [200, { slots: visit.saved ? { outfit: { version: 4, doc: visit.saved } } : {} }]
    if (path === '/api/me/slots/outfit' && request.method === 'PUT') {
      const chunks = []
      for await (const c of request) chunks.push(c)
      visit.saved = JSON.parse(Buffer.concat(chunks)).doc
      return [200, { doc: visit.saved }]
    }
    if (/^\/api\/(me|presence|hunt|quests)(\/|$)/.test(path)) return [404, { error: 'off' }]
  }
  visit.page = ctx.pages()[0] ?? await ctx.newPage()
  if (o.slow) {
    const net = await ctx.newCDPSession(visit.page)
    await net.send('Network.enable')
    await net.send('Network.emulateNetworkConditions', { offline: false, latency: 100, downloadThroughput: o.slow * 125000, uploadThroughput: 125000 })
  }
  visit.start = Date.now()
  visit.page.on('pageerror', (e) => visit.errors.push(String(e)))
  visit.page.on('console', (m) => {
    const t = m.text().trim()
    if (/^TM_/.test(t)) visit.lines.push({ t, at: Date.now() - visit.start })
    else if (/^ERROR|ERROR:/.test(t)) visit.errors.push(t)
  })
  visit.wait = async (re, ms = 30000, from = 0) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const l = visit.lines.slice(from).find((x) => re.test(x.t)); if (l) return l; await visit.page.waitForTimeout(30) }
    return null
  }
  visit.close = async () => { await ctx.close(); if (!o.profile) rmSync(profile, { recursive: true, force: true }) }
  await visit.page.goto(site.base + (o.path ?? '/museum'), { waitUntil: 'commit' })
  return visit
}

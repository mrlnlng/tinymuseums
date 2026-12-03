// Pond fixture + entry shared by areas/pond.mjs. The fixture API is the audit's (scripts/pond-fixture.mjs),
// routed into BOTH sides the same way; nothing touches a live service.
import { FIX } from '../pond-fixture.mjs'
import { sleep, load, waitLine, walkTo, tapW, touchOrMouse, lines } from './lib-a3.mjs'

export function fixture({ member = true, state = {}, catchOver = {}, cast = {}, reelExtra = {} } = {}) {
  const f = { member, state: FIX.state(state), bounties: FIX.bounties(), wallet: 5, wager: null }
  const ODDS = f.state.odds
  f.answer = (method, url, body) => {
    const u = new URL(url, 'http://x'), p = u.pathname, q = u.searchParams
    const ok = (j, s = 200) => ({ status: s, json: j })
    if (p === '/api/events') return { status: 204 }
    if (p === '/api/pond/special') return ok(FIX.special)
    if (p === '/api/pond/feed') return ok({ catches: FIX.feed(true) })
    if (p === '/api/pond/leaderboard') return ok(FIX.leaderboard(q.get('board'), q.get('period'), f.member))
    if (p === '/api/me') return ok({ member: f.member ? { id: 'm-1', email: 'a@b.c' } : null })
    if (!f.member) return p.startsWith('/api/pond') || p === '/api/wallet' || p.startsWith('/api/me/') ? ok({ error: 'signed_out' }, 401) : null
    if (p === '/api/me/slots') return ok({ slots: {} })
    if (p === '/api/wallet') return ok({ balance: f.wallet, items: ['keepsake:camera', 'keepsake:mp3-player'], bait: { shrimp: 0, berry: 0, cupcake: 0 }, today: { coin: 0, games: 0, note: 0 } })
    if (p === '/api/pond/state') return ok(f.state)
    if (p === '/api/pond/bounties') return ok(f.bounties)
    if (p === '/api/pond/bounties/claim') { const c = FIX.claim(f.bounties, f.state); f.bounties = c.bounties; f.state = c.state; return ok(c) }
    if (p === '/api/pond/dex') return ok(FIX.dex)
    if (p === '/api/pond/photos' && method === 'GET') return ok({ photos: [] })
    if (p === '/api/pond/bait') { f.state = { ...f.state, pearls: f.state.pearls - 20, bait: { ...f.state.bait, shrimp: f.state.bait.shrimp + 5 } }; return ok({ state: f.state }) }
    if (p === '/api/pond/net') { f.state = { ...f.state, pearls: f.state.pearls - 100, ownsNet: true }; return ok({ state: f.state }) }
    if (p === '/api/pond/exchange') { f.state = { ...f.state, pearls: f.state.pearls - 10 }; f.wallet++; return ok({ state: f.state, balance: f.wallet, granted: 1, capped: false }) }
    if (p === '/api/pond/bait-chain') { f.state = { ...f.state, chain: { level: 1, pot: 7 } }; return ok({ state: f.state }) }
    if (p === '/api/pond/cast') { f.wager = body?.wager ? { ...body.wager, multiplier: ODDS.payouts[body.wager.tier] } : null; return ok({ ticket: 't-1', shadow: 'big', nibbles: 1, fight: 0, treasure: false, wager: f.wager, state: f.state, ...cast }) }
    const aCatch = { id: 'c-1', species: 'crab', tier: 'uncommon', variant: 'shiny', sizeCm: 9.4, trophy: false, pearls: 7, breakdown: { base: 4, size: 1.1, variant: 2, streak: 1.25 }, isNewSpecies: true, isNewVariant: true, personalBest: true, ...catchOver }
    if (p === '/api/pond/reel' && body && body.landed === false) return ok({ lost: true, state: f.state })
    if (p === '/api/pond/reel' || p === '/api/pond/scoop') return ok({ catch: aCatch, treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false, state: f.state, ...reelExtra })
    if (p.startsWith('/api/pond/')) return ok({ error: 'not_found' }, 404)
    return null
  }
  return f
}
// Route the fixture into this page's context (both sides), then reload into the pond.
export async function pondOn(P, opts = {}) {
  const f = fixture(opts)
  await P.ctx.route(/\/api\//, async (route) => {
    const q = route.request(); let body = null; try { body = q.postDataJSON() } catch {}
    // Defold builds call the API same-origin under /__defold/api/ (or on 192.168.1.66, cross-origin): answer both as /api/.
    const url = q.url().replace('/__defold/api/', '/api/'), path = new URL(url).pathname
    if (path === '/api/bootstrap' || path === '/api/hall' || path.startsWith('/api/media/')) return route.fallback()
    const a = f.answer(q.method(), url, body)
    if (a) return route.fulfill({ status: a.status, headers: { 'access-control-allow-origin': '*' }, ...(a.json ? { json: a.json } : { body: '' }) })
    return route.fallback()
  })
  if (f.member) await P.ctx.addInitScript(() => localStorage.setItem('tm_member', 'm-1'))
  P.fx = f
  return f
}
export async function enterPond(P, reload = true) {
  if (P.side === 'web') { await load(P, '/museum/pond', '', 12000); return }
  if (reload) await load(P, '', '', 3000)
  await waitLine(P, /^TM_RIG ready/, 30000)
  await walkTo(P, 17.3, 40)
  // The pond door is kept by Moss the frog: tap the frog, then the dialog's Next until the pond opens.
  await tapW(P, 17.85, 0.45, 150); await sleep(2500)
  for (let i = 0; i < 8 && !lines(P).some((t) => /^TM_ROOM enter pond/.test(t)); i++) {
    await touchOrMouse(P, P.W * (P.vp === 'd1080' ? 0.583 : 0.83), P.H * (P.vp === 'd1080' ? 0.92 : 0.93), 120); await sleep(2500)
  }
  await waitLine(P, /^TM_ROOM enter pond/, 20000)
  await sleep(4000)
}

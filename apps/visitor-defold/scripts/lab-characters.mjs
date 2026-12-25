// The characters and costumes as downloads of their own (main/doll.lua, lua/character_packs.lua), on a staged
// test-hook bundle (scripts/stage-amplify-web.mjs). Parts, each a run of its own with ONLY=:
//   path    a plain bunny puts the carrot sweater on in the wardrobe, leaves, and comes back wearing it
//   change  clothes changed twice while both download, on the move and in the air; every piece in step with the body
//   fail    downloads refused, then allowed: something always stands, the choice is kept, it comes by itself
//   leave   a room left in the middle of a download; the atelier's mirror; every other room opened first
//   otter   an otter comes in as the otter, and fishes in its clothes
// Usage: node scripts/lab-characters.mjs <staged> [<shots dir>]
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { serve } from './staged-server.mjs'
import { open } from './character-visit.mjs'

const [bundle, shots = 'out/lab-characters'] = process.argv.slice(2)
if (!bundle) throw new Error('usage: lab-characters.mjs <staged> [<shots dir>]')
mkdirSync(shots, { recursive: true })
const site = await serve(bundle)
let failed = 0
const check = (ok, line) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`) }
const clean = (v, name) => { const e = v.errors.filter((x) => !/Empty resource path/.test(x)); check(!e.length, `${name}: no errors${e.length ? ' ' + e[0].slice(0, 300) : ''}`) }
const lists = Object.fromEntries(['bunny', 'cat', 'otter', 'bruce', 'cheese'].map((k) => [k, JSON.parse(readFileSync(join(bundle, 'packs', `characters-${k}.json`), 'utf8'))]))
const files = (pack) => { const list = lists[pack.split('-')[0]]; return list.packs[pack].parts.map((i) => list.pieces[i]) }
// The pieces only this pack has: the ones a rule can hold back without touching another pack.
const own = (pack) => files(pack).filter((f) => !Object.values(lists).some((l) => Object.keys(l.packs).some((p) => p !== pack && files(p).includes(f))))
const asked = (pack) => site.requests.filter((r) => own(pack).some((f) => r.endsWith(f))).length
const hook = (v, name, value) => v.page.evaluate(([n, x]) => { window[n] = x }, [name, value])
const stage = (v) => v.page.evaluate(() => { const c = document.querySelector('canvas').getBoundingClientRect(); return [c.x + c.width / 2, c.bottom] })
const shot = async (v, name) => { const [x, y] = await stage(v); await v.page.screenshot({ path: join(shots, `${name}.png`), clip: { x: Math.round(x - 130), y: Math.round(y - 300), width: 260, height: 270 } }) }
const last = (v, re) => v.lines.filter((l) => re.test(l.t)).at(-1)?.t
const step = async (v) => { const from = v.lines.length; await hook(v, '__tmHook', 'step'); return (await v.wait(/^TM_STEP/, 3000, from))?.t ?? 'no answer' }

const parts = {
  async path() {
    const profile = mkdtempSync(join(tmpdir(), 'character-'))
    let v = await open(site, { look: {}, profile })
    await v.wait(/^TM_RIG ready bunny/)
    await v.page.waitForTimeout(1500)
    check(!site.requests.some((r) => Object.values(lists).some((l) => l.pieces.some((f) => r.endsWith(f)))), 'a plain bunny asks for no costume and no other body')
    await hook(v, '__tmRoom', 'atelier')
    await v.wait(/^TM_RIG ready atelier/)
    await v.page.waitForTimeout(1200)
    await hook(v, '__tmAtelier', 'closet')
    await v.wait(/^TM_ATELIER open closet/)
    // The third piece along (the dress, the cardigan, the sweater); a top goes on when it is pressed, then Done.
    for (let i = 0; i < 3; i++) { await v.page.keyboard.press('ArrowRight', { delay: 60 }); await v.page.waitForTimeout(400) }
    const press = async (id) => {
      for (let i = 0; i < 16; i++) {
        const from = v.lines.length
        await v.page.keyboard.press('Tab')
        if (id.test((await v.wait(/^TM_FOCUS/, 1500, from))?.t ?? '')) { await v.page.keyboard.press('Enter'); return true }
      }
      console.log(v.lines.filter((l) => /^TM_FOCUS/.test(l.t)).map((l) => l.t.split(' ').slice(0, 4).join(' ')).join(', '))
    }
    let worn = v.lines.length
    await press(/ bubble /)
    check(await v.wait(/^TM_RIG outfit \S+ \S+ sweater-carrot/, 4000, worn), 'the wardrobe shows the carrot sweater on')
    worn = v.lines.length
    await press(/ done /)
    check(await v.wait(/^TM_ATELIER wear bunny \S+ \S+ sweater-carrot/, 3000, worn), 'and it is put on')
    await v.page.waitForTimeout(700)
    await v.page.screenshot({ path: join(shots, 'path-1-wardrobe.png') })
    let from = v.lines.length
    await hook(v, '__tmRoom', 'hall')
    check(await v.wait(/^TM_RIG outfit \S+ \S+ sweater-carrot/, 20000, from), 'the hall shows it')
    const bare = v.lines.slice(from).filter((l) => /^TM_RIG outfit - - -/.test(l.t)).length
    check(bare === 0, 'the hall never shows a bare bunny on the way')
    await v.page.waitForTimeout(800); await shot(v, 'path-2-hall')
    const saved = v.saved
    clean(v, 'path')
    await v.page.waitForTimeout(500); await v.ctx.close()
    for (const [name, o] of [['return', { profile }], ['a new device', {}]]) {
      site.requests.length = 0
      v = await open(site, { ...o, look: { top: 'sweater-carrot', costume: saved.costume?.v, bow: saved.bow?.v } })
      // Every frame the browser paints, from the first.
      const cdp = await v.ctx.newCDPSession(v.page), frames = []
      cdp.on('Page.screencastFrame', (f) => { frames.push(Buffer.from(f.data, 'base64')); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}) })
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 1366, maxHeight: 768 })
      const first = await v.wait(/^TM_RIG outfit/)
      check(/sweater-carrot/.test(first?.t), `${name}: the first character shown wears the sweater (${first?.t} at ${first?.at} ms)`)
      check(v.lines.filter((l) => /^TM_RIG ready/.test(l.t)).length === 1, `${name}: one body, once`)
      await v.page.waitForTimeout(600); await shot(v, `path-3-${name.replace(/ /g, '-')}`)
      check(asked('bunny-sweater-carrot') <= 1, `${name}: the sweater is asked for once at most (${asked('bunny-sweater-carrot')})`)
      clean(v, name)
      await v.close()
    }
    rmSync(profile, { recursive: true, force: true })
  },

  async change() {
    const v = await open(site, { look: {} })
    await v.wait(/^TM_RIG ready bunny/)
    await v.page.waitForTimeout(1200)
    const slow = own('bunny-gold-sequin'), slower = own('bunny-sweater-carrot')
    site.rule = (path) => (slow.some((f) => path.endsWith(f)) ? { wait: 2500 } : slower.some((f) => path.endsWith(f)) ? { wait: 1200 } : null)
    let from = v.lines.length
    await hook(v, '__tmHook', 'wear:bunny,gold-sequin,-,-,-'); await v.page.waitForTimeout(500)
    await hook(v, '__tmHook', 'wear:bunny,-,-,sweater-carrot,-'); await v.page.waitForTimeout(300)
    await v.page.keyboard.down('ArrowRight'); await v.page.waitForTimeout(250); await shot(v, 'change-1-waiting')
    check(!v.lines.slice(from).some((l) => /^TM_RIG outfit/.test(l.t)), 'the old look stays while both download')
    const got = await v.wait(/^TM_RIG outfit/, 6000, from)
    check(/sweater-carrot/.test(got?.t), `the later choice is the one that shows (${got?.t})`)
    let s = await step(v)
    check(/walk/.test(s) && /drift=0\.000000/.test(s), `walking: ${s}`)
    await v.page.waitForTimeout(2500); await v.page.keyboard.up('ArrowRight')
    check(!v.lines.slice(from).some((l) => /outfit gold-sequin/.test(l.t)), 'the earlier choice never shows, though it arrived later')
    // Skinned clothes put on standing, walking and in the air.
    for (const [name, look, act] of [['standing', 'bunny,kiki,kiki,-,-'], ['walking', 'bunny,tutu,flower-crown,cardigan-red,-', 'ArrowLeft'], ['jumping', 'bunny,gold-cape,-,-,cowboy-boots', 'Space'], ['turning', 'bunny,blue-floral,blue-cap,-,-', 'ArrowRight']]) {
      await hook(v, '__tmHook', 'goto:14'); await v.page.waitForTimeout(500)
      from = v.lines.length
      if (act) await v.page.keyboard.down(act)
      await hook(v, '__tmHook', `wear:${look}`)
      const worn = await v.wait(/^TM_RIG outfit/, 8000, from)
      s = await step(v); await shot(v, `change-2-${name}`)
      if (act) await v.page.keyboard.up(act)
      await v.page.waitForTimeout(900)
      const rest = await step(v); await shot(v, `change-3-${name}`)
      check(worn && /drift=0\.0000/.test(s) && /drift=0\.0000/.test(rest), `${name}: ${s} | after ${rest}`)
    }
    await hook(v, '__tmHook', 'goto:14'); await v.page.waitForTimeout(500)
    // Another body: the bunny stands until the cat is here.
    from = v.lines.length
    site.rule = (path) => (own('cat').some((f) => path.endsWith(f)) ? { wait: 1500 } : null)
    await hook(v, '__tmHook', 'wear:cat,gold-cape,-,-,-'); await v.page.waitForTimeout(900); await shot(v, 'change-4-cat-waiting')
    check(!v.lines.slice(from).some((l) => /^TM_RIG ready/.test(l.t)), 'the bunny stands while the cat downloads')
    check(await v.wait(/^TM_RIG ready cat/, 8000, from), 'the cat takes its place'); await v.page.waitForTimeout(400); await shot(v, 'change-5-cat')
    const shared = files('cat-gold-cape').filter((f) => files('cat-gold-sequin').includes(f))
    const before = site.requests.length
    from = v.lines.length
    await hook(v, '__tmHook', 'wear:cat,gold-sequin,-,-,-')
    await v.wait(/^TM_RIG outfit gold-sequin/, 8000, from)
    check(shared.length > 1 && !site.requests.slice(before).some((r) => shared.some((f) => r.endsWith(f))), `the gold dress already came with the gold cape (${shared.length} shared pieces, none asked for again)`)
    clean(v, 'change')
    await v.close()
  },

  async fail() {
    const sweater = own('bunny-sweater-carrot')
    site.rule = (path) => (sweater.some((f) => path.endsWith(f)) ? { status: 503 } : null)
    let v = await open(site, { look: { top: 'sweater-carrot' } })
    check(await v.wait(/^TM_RIG ready bunny/, 8000), 'with the sweater refused, the plain bunny stands in')
    await v.page.waitForTimeout(800); await shot(v, 'fail-1-refused')
    check(await v.page.evaluate(() => /sweater-carrot/.test(localStorage.getItem('tm.look') ?? '')) && v.saved.top.v === 'sweater-carrot', 'the choice is kept')
    site.rule = null
    check(await v.wait(/^TM_RIG outfit - - sweater-carrot/, 15000), 'it comes by itself once it can'); await v.page.waitForTimeout(300); await shot(v, 'fail-2-came')
    clean(v, 'fail'); await v.close()
    site.rule = (path) => (/characters-(otter)\.json|characters-otter/.test(path) || lists.otter.pieces.some((f) => path.endsWith(f)) ? { status: 404 } : null)
    v = await open(site, { look: { kind: 'otter', costume: 'kiki' } })
    check(await v.wait(/^TM_RIG ready bunny/, 10000), 'with the whole otter refused, the bunny stands in')
    site.rule = null
    check(await v.wait(/^TM_RIG ready otter/, 25000), 'the otter comes once it can')
    clean(v, 'fail otter'); await v.close()
  },

  async leave() {
    const v = await open(site, { look: { kind: 'cat', bow: 'daisy-clip' } })
    await v.wait(/^TM_RIG ready cat/)
    site.rule = (path) => (own('bruce').some((f) => path.endsWith(f)) ? { wait: 3000 } : null)
    await hook(v, '__tmHook', 'wear:bruce,tutu,-,-,-'); await v.page.waitForTimeout(700)
    let from = v.lines.length
    await hook(v, '__tmRoom', 'atelier')
    check(await v.wait(/^TM_RIG ready atelier/, 25000, from), 'the atelier opens with the download still going')
    check(!v.lines.slice(from).some((l) => /TM_RIG ready bruce/.test(l.t)), 'what the hall was waiting for does not follow')
    await v.page.waitForTimeout(3500)
    await hook(v, '__tmAtelier', 'warp -3'); await v.page.waitForTimeout(500)
    for (const look of ['cat - daisy-clip - -', 'cheese gold-sequin fish-cap - -', 'otter kiki kiki sweater-bear -']) {
      from = v.lines.length
      if (!look.startsWith('cat')) { await hook(v, '__tmAtelier', `wear ${look}`); await v.wait(new RegExp(`^TM_RIG ready ${look.split(' ')[0]}`), 10000, from) }
      await v.page.waitForTimeout(900)
      await v.page.screenshot({ path: join(shots, `leave-atelier-${look.split(' ')[0]}.png`) })
    }
    from = v.lines.length
    await hook(v, '__tmAtelier', 'mirror'); await v.wait(/^TM_ATELIER open mirror/, 5000, from); await v.page.waitForTimeout(3000)
    await v.page.screenshot({ path: join(shots, 'leave-mirror.png') })
    clean(v, 'leave'); await v.close()
    for (const [name, path] of [['pond', '/museum/pond'], ['atelier', '/museum/atelier']]) {
      const w = await open(site, { look: { kind: 'cheese', costume: 'tutu' }, path })
      const first = await w.wait(/^TM_RIG outfit (?!marlow)/, 30000)
      check(/outfit tutu/.test(first?.t), `${name}, opened first by a new device: the first character shown is theirs (${first?.t})`)
      await w.page.waitForTimeout(2500); await w.page.screenshot({ path: join(shots, `first-${name}.png`) })
      clean(w, name); await w.close()
    }
  },

  async otter() {
    const v = await open(site, { look: { kind: 'otter', costume: 'blue-floral', top: 'cardigan-red', bow: 'flower-crown' } })
    const first = await v.wait(/^TM_RIG ready/)
    check(first?.t === 'TM_RIG ready otter', `the first character shown is the otter (${first?.t})`)
    await v.page.waitForTimeout(1000); await shot(v, 'otter-hall')
    const from = v.lines.length
    await hook(v, '__tmRoom', 'pond')
    check(await v.wait(/^TM_RIG ready pond otter/, 30000, from), 'the otter is at the pond')
    check(await v.wait(/^TM_POND marlow ready/, 15000, from), 'Marlow is at the shop')
    check(await v.wait(/^TM_POND marlow outfit apron=true rod=true hat=true/, 2000, from), 'Marlow has his apron, rod and hat')
    await v.page.waitForTimeout(1500); await v.page.screenshot({ path: join(shots, 'otter-pond.png') })
    await hook(v, '__tmPond', 'spot 1')
    const fish = await v.wait(/^TM_FISH angler_layers/, 20000, from)
    check(/kind=otter costume=blue-floral bow=flower-crown top=cardigan-red.* n=[4-9]/.test(fish?.t), `it fishes in its clothes (${fish?.t?.slice(0, 120)})`)
    await v.page.waitForTimeout(1200); await v.page.screenshot({ path: join(shots, 'otter-fishing.png') })
    clean(v, 'otter'); await v.close()
  },
}
const only = process.env.ONLY?.split(',') ?? Object.keys(parts)
for (const name of only) { site.rule = null; site.requests.length = 0; console.log(`-- ${name}`); await parts[name]() }
site.close()
console.log(failed ? `FAILED ${failed}` : 'all ok')
process.exit(failed ? 1 : 0)

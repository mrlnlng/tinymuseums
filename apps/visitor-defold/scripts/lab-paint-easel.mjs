// Focused paint easel lab for a test-hooks bundle. Runs on the shared browser gate.
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from "sharp"
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-paint-easel')
await mkdir(out, { recursive: true })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' }
const pieceDirs = [join(app, 'out/fixture-media/pieces'), join(app, 'assets/pieces')]
const pieceMap = Object.fromEntries(pieceDirs.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))

let basketOrders = []
let seq = 0, writes = 0, mixes = 0, kit = false, signedWall = null, signedTitle = null
let roomBatches = []
let originalOrders = []
const roomArt = await sharp({
  create: { width: 160, height: 120, channels: 3, background: "#87a8ad" },
}).png().toBuffer()
const pots = { 0: { recipe: [[0, 1], [2, 1]] }, 2: { recipe: [[3, 1]] } }
// PALETTE plays "Mix a color": it owns eight paints; COLORS=n starts with a palette of n colors.
if (process.env.COLORS) for (let i = 0; i < Number(process.env.COLORS); i++) pots[i] = { recipe: [[1000 + ((i * 7 % 72) * 21 + 16) * 13 + 4 + i % 5, 1]] }
const ownTubes = process.env.PALETTE ? { 0: 5, 1: 5, 2: 5, 3: 5, 4: 5, 9: 5, 13: 5, 17: 5, 18: 5, 2432: 5 } : { 0: 5, 2: 5, 7: 5 }
const sizeId = process.env.PALETTE ? "gallery2" : "postcard"
let lastMix = null
const visits = []
const events = []
// The fixture's doors, the pond door kept by a guide and named, so the guide and the plaque show.
const doors = JSON.parse(bootstrap()).doors.map((d) => (d.to === 'pond'
  ? { ...d, label: 'The pond', guide: { npc: 'percy', lines: ['The pond is just through here.', 'Mind the frogs!'] } }
  : d))
const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const read = async () => { let b = ''; for await (const c of req) b += c; try { return JSON.parse(b) } catch { return null } }
  if (path === '/api/bootstrap') {
    if (u.searchParams.get("room") === "r-paintlab") return json(200, {
      v: 1, doors,
      room: {
        slug: "r-paintlab", theme: "cozy", ownerName: "Rose", open: false, canEdit: true, width: 12, dust: [],
        placements: [{ id: "fixture-art", kind: "painting", ref: "art:fixture-art", zone: "wall", x: 6, y: 1.9 }],
      },
    })
    return json(200, { v: 1, doors })
  }
  if (path === "/api/art/fixture-art/image") return res.writeHead(200, { "content-type": "image/png" }).end(roomArt)
  if (path === "/api/paint") return json(200, {
    tubes: ownTubes, pots, canvases: { gallery2: 4 },
    slots: { total: 2, used: 1 }, active: [{ id: "canvas", canvasId: sizeId }],
    portfolio: process.env.ROOMCAP ? Array.from({ length: 23 }, (_, n) => ({
      id: "kept-" + n, canvasId: "postcard", status: "signed",
    })) : [], pigmentsVersion: 1, starterKitClaimed: kit,
  })
  if (path === "/api/paint/pots/mix") {
    const body = await read()
    if (pots[body.well]) return json(400, { error: "taken" }) // a new color never replaces one
    mixes++
    lastMix = body
    pots[body.well] = { recipe: body.recipe }
    return json(200, { tubes: ownTubes, pots })
  }
  if (path === "/api/paint/paintings/canvas") return json(200, {
    painting: { id: "canvas", canvasId: sizeId, status: "active", bytes: 0, undoFloor: 0 },
    batches: roomBatches,
  })
  if (path === "/api/paint/paintings/canvas/sign") {
    const body = await read()
    if (!body.wall) return json(409, { error: "choose_wall_spot" })
    signedWall = body.wall
    signedTitle = body.title
    return json(200, { ok: true, status: "appraising" })
  }
  if (path === "/api/paint/paintings/canvas/strokes") {
    const body = await read()
    if (body.truncateTo !== undefined) return json(200, { seq: --seq, pots, strokeCount: 0 })
    if (process.env.ROOMCAP) roomBatches.push({ seq, data: body.data, recipes: { 0: pots[0].recipe } })
    writes++
    return json(200, { seq: ++seq, pots, strokeCount: writes })
  }
  if (path === "/api/paint/starter-kit") {
    kit = true
    return json(200, { tubes: { 0: 5, 1: 5, 2: 5, 3: 5, 4: 5 }, pots, canvases: { gallery2: 1 }, starterKitClaimed: true, easelSlots: 2 })
  }
  if (path === "/api/paint/buy-basket") {
    const order = await read()
    if (!Array.isArray(order?.items) || !order.items.length) return json(400, { error: "bad_items" })
    basketOrders.push(order)
    return json(200, { tubes: { 0: 5, 1: 5 }, pots, canvases: { gallery2: 3 }, starterKitClaimed: kit, balance: 400 })
  }
  if (path === "/api/wallet") return json(200, {
    balance: 1000 - originalOrders.reduce((sum, item) => sum + item.maxPrice, 0),
    items: originalOrders.flatMap((item) => item.itemIds), bait: {}, today: {},
  })
  if (path === "/api/wallet/buy" && process.env.ORIGINALS) {
    const order = await read()
    if (order.itemIds?.[0] !== "prop:original-meadow-gold" || order.maxPrice !== 340) return json(400, { error: "unknown_item" })
    originalOrders.push(order)
    return json(200, { balance: 660, items: order.itemIds, bait: {} })
  }
  if (path === '/api/me') return json(200, {
    member: (process.env.SHOP || process.env.ORIGINALS || process.env.ROOMPAINT) ? { id: "fixture-painter" } : null,
  })
  if (path === '/api/guestboard') return json(200, guestNotes())
  if (path === '/api/visit') { visits.push(await read()); return res.writeHead(204).end() }
  if (path === '/api/events') { events.push(await read()); return res.writeHead(204).end() }
  if (path === '/api/presence/ticket') return json(404, { error: 'off' })
  if (path === '/api/wallet/claim') { await read(); return res.writeHead(401).end() }
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end() }
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) { const body = artistPieces(artist[1]); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end() }
  try {
    const file = path.startsWith('/pieces/') ? pieceMap[path] : join(root, path)
    if (!file) throw new Error('not mapped')
    const data = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(data)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const SIZES = [
  [375, 667], [390, 844], [430, 932], [828, 309], [757, 283], [820, 1180], [1440, 900],
  [844, 280], [844, 390], [667, 375], [1180, 820], [1024, 768], [1366, 768], [1920, 1080],
].filter(([w, h]) => !process.env.ONLY || process.env.ONLY === `${w}x${h}`)
if (!SIZES.length) throw new Error("ONLY names a size this lab does not have: " + process.env.ONLY)
let failed = false
for (const [width, height] of SIZES) {
  const label = `${width}x${height}`
  const touch = width < 1000
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch })
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e)))
  page.on("console", (m) => {
    const line = m.text()
    if (process.env.LAB_DEBUG && /TM_EASEL_INPUT|TM_PALETTE_INPUT/.test(line)) console.log(line)
    if (/ERROR:SCRIPT|ERROR:RESOURCE:.*easel|stack traceback/.test(line)) errors.push(line)
  })
  await page.addInitScript(() => {
    for (const key of ["swipe-hint", "peanut-welcome", "keep-sideways"]) {
      sessionStorage.setItem("tiny-museum:" + key, "1")
    }
  })
  try {
    const insets = touch && width > height ? "&insets=47,47,0,21" : ""
    kit = false
    signedWall = signedTitle = null
    roomBatches = []
    originalOrders = []
    const shop = process.env.SHOP || process.env.ORIGINALS
    await page.goto(`http://127.0.0.1:${server.address().port}/?tm=1&nodebug=1${insets}${shop ? "&talk=bun" : ""}${process.env.ROOMPAINT ? "&room=r-paintlab&paint_room=1" : ""}`)
    await page.waitForFunction(() => window.__tmLayout?.w > 0, undefined, { timeout: 25000 })
    const touchInput = touch ? await page.context().newCDPSession(page) : null
    const tap = async (x, y) => {
      if (touchInput) {
        await touchInput.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] })
        await page.waitForTimeout(90)
        await touchInput.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
      } else {
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.waitForTimeout(90)
        await page.mouse.up()
      }
    }
    if (process.env.PRACTICE) {
      // A guest's practice easel: local store, no /api/paint calls. Menu, then a created Postcard.
      await page.evaluate(() => { window.__tmPaintOpen = "practice" })
      await page.waitForFunction(() => window.__tmPaintCreate?.x > 0, undefined, { timeout: 10000 })
      await page.waitForTimeout(400)
      await page.screenshot({ path: join(out, label + "-practice-menu.png") })
      const create = await page.evaluate(() => {
        const r = document.querySelector("canvas").getBoundingClientRect()
        return { x: r.x + window.__tmPaintCreate.x * r.width / window.__tmLayout.w, y: r.y + window.__tmPaintCreate.y * r.height / window.__tmLayout.h }
      })
      await tap(create.x, create.y)
      await page.waitForFunction(() => window.__tmPaintCanvas?.w > 0, undefined, { timeout: 10000 })
      await page.waitForTimeout(500)
      await page.screenshot({ path: join(out, label + "-practice-canvas.png") })
      if (errors.length) throw new Error(errors.join(" | "))
      console.log("PASS", label)
      continue
    }
    if (process.env.ROOMPAINT) {
      await page.waitForFunction(() => window.__tmRoomEasel?.x, undefined, { timeout: 25000 })
      const visible = () => page.evaluate(() => {
        const r = document.querySelector("canvas").getBoundingClientRect()
        const p = window.__tmRoomEasel
        const l = window.__tmLayout
        return {
          x: r.x + p.x * r.width / l.w, y: r.y + p.y * r.height / l.h,
          visible: p.x > 15 && p.x < l.w - 30,
        }
      })
      let easel = await visible()
      if (!easel.visible) {
        await page.keyboard.down("ArrowRight")
        await page.waitForTimeout(1200)
        await page.keyboard.up("ArrowRight")
        await page.waitForTimeout(600)
        easel = await visible()
      }
      if (!easel.visible) throw new Error("could not reach the room easel")
      await page.waitForTimeout(400)
      await page.screenshot({ path: join(out, label + "-room.png") })
      await tap(easel.x, easel.y)
      await page.waitForFunction(() => window.__tmPaintView === "easels" && window.__tmPaintResume, undefined, { timeout: 8000 })
      await page.screenshot({ path: join(out, label + "-room-easel.png") })
      if (process.env.ROOMCAP) {
        const probe = (name) => page.evaluate((name) => {
          const r = document.querySelector("canvas").getBoundingClientRect()
          const p = window[name]
          const l = name === "__tmPaintResume" && window.__tmStudio || window.__tmLayout
          return { x: r.x + p.x * r.width / l.w, y: r.y + p.y * r.height / l.h }
        }, name)
        const tapProbe = async (name) => {
          let p = await probe(name)
          for (let i = 0; i < 12 && p.y > height - 30; i++) { // further down My Studio's list
            await page.mouse.move(width / 2, height / 2)
            await page.mouse.wheel(0, 120)
            await page.waitForTimeout(100)
            p = await probe(name)
          }
          await tap(p.x, p.y)
        }
        const view = (name) => page.waitForFunction((expected) => window.__tmPaintView === expected, name, { timeout: 8000 })
        await tapProbe("__tmPaintResume")
        await view("canvas")
        const canvas = await page.evaluate(() => {
          const r = document.querySelector("canvas").getBoundingClientRect()
          const p = window.__tmPaintCanvas
          return { x: r.x + (p.x + p.w / 2) * r.width / window.__tmLayout.w,
            y: r.y + (p.y + p.h / 2) * r.height / window.__tmLayout.h }
        })
        await tap(canvas.x, canvas.y)
        await tapProbe("__tmPaintDone")
        await view("finish")
        await page.waitForTimeout(150)
        const preview = await page.screenshot({ path: join(out, label + "-finish.png") })
        if (height >= 540) {
          const { data, info } = await sharp(preview).raw().toBuffer({ resolveWithObject: true })
          let painted = false
          for (let y = Math.floor(info.height * 0.19); y < info.height * 0.35 && !painted; y++) {
            for (let x = Math.floor(info.width * 0.47); x < info.width * 0.53; x++) {
              const i = (y * info.width + x) * info.channels
              if (data[i + 1] - data[i] > 35 && data[i + 1] - data[i + 2] > 35) {
                painted = true
                break
              }
            }
          }
          if (!painted) throw new Error("The framed preview did not show the brush stroke")
        }
        await tapProbe("__tmPaintKeep")
        await view("canvas")
        if (signedWall) throw new Error("Keep painting committed the painting")
        await tapProbe("__tmPaintBack")
        await view("easels")
        if (roomBatches.length !== 1) throw new Error("Going back did not save the new brush stroke")
        await tapProbe("__tmPaintResume")
        await view("canvas")
        await tapProbe("__tmPaintDone")
        await view("finish")
        if (!touch) {
          await tapProbe("__tmPaintTitle")
          await page.keyboard.type("1234567890123456789012345", { delay: 35 })
          await page.keyboard.press("Enter")
        }
        await tapProbe("__tmPaintConfirm")
        await page.waitForTimeout(500)
        await page.screenshot({ path: join(out, label + "-choose-wall.png") })
        await tap(easel.x - 40, easel.y - Math.min(190, height * 0.24)) // clear of the easel and the painting already up
        await page.waitForFunction(() => window.__tmPaintConfirm?.wall === true, undefined, { timeout: 8000 })
        await tapProbe("__tmPaintConfirm")
        await view("easels")
        if (!signedWall || signedWall.x < 0.9 || signedWall.y < 0.25) throw new Error("wall spot was not sent when signing")
        if (!touch && signedTitle !== "123456789012345678901234") {
          throw new Error("the painting title did not retain exactly 24 characters: " + JSON.stringify(signedTitle))
        }
      }
      if (errors.length) throw new Error(errors.join(" | "))
      console.log("PASS", label)
      continue
    }
    if (shop) {
      await page.waitForFunction(() => window.__tmOchreShop?.x > 0, undefined, { timeout: 10000 })
      const ochre = await page.evaluate(() => {
        const r = document.querySelector("canvas").getBoundingClientRect()
        return { x: r.x + window.__tmOchreShop.x * r.width / window.__tmLayout.w,
          y: r.y + window.__tmOchreShop.y * r.height / window.__tmLayout.h }
      })
      await tap(ochre.x, ochre.y)
      await page.waitForFunction(() => window.__tmArtStore?.page === "start", undefined, { timeout: 8000 })
      const tapStore = async (key, index) => {
        const point = await page.evaluate(({ key, index }) => {
          const store = window.__tmArtStore
          const p = index === undefined ? store[key] : store[key][index]
          const r = document.querySelector("canvas").getBoundingClientRect()
          return { x: r.x + p.x * r.width / store.w, y: r.y + p.y * r.height / store.h }
        }, { key, index })
        if (process.env.LAB_DEBUG) console.log("Art store tap", key, index, point, await page.evaluate(() => window.__tmArtStore))
        await tap(point.x, point.y)
      }
      if (process.env.ORIGINALS) {
        await page.screenshot({ path: join(out, label + "-store.png") })
        await tapStore("originals")
        await page.waitForFunction(() => window.__tmArtStore?.page === "originals")
        await tapStore("frames", 2)
        await page.waitForFunction(() => window.__tmArtStore?.item === "prop:original-meadow-gold")
        await tapStore("paintings", 3)
        await page.waitForFunction(() => window.__tmArtStore?.item === "prop:original-sparkler-wood" && !window.__tmArtStore.owned)
        await tapStore("paintings", 0)
        await page.waitForFunction(() => window.__tmArtStore?.item === "prop:original-meadow-wood")
        await tapStore("frames", 2)
        await page.waitForFunction(() => window.__tmArtStore?.item === "prop:original-meadow-gold")
        await page.screenshot({ path: join(out, label + "-originals.png") })
        await tapStore("buy")
        await page.waitForFunction(() => window.__tmArtStore?.owned)
        await tapStore("buy")
        await page.waitForTimeout(250)
        if (originalOrders.length !== 1) throw new Error("The original should only be bought once")
        await page.screenshot({ path: join(out, label + "-owned.png") })
        if (errors.length) throw new Error(errors.join(" | "))
        console.log("PASS", label)
        continue
      }
      // Ochre's "Paint your own": step 1, step 2 (primary, designer, iridescent), then one Buy request.
      const tapPath = async (...keys) => {
        const point = await page.evaluate((keys) => {
          const store = window.__tmArtStore
          let p = store
          for (const key of keys) p = p[key]
          const r = document.querySelector("canvas").getBoundingClientRect()
          return { x: r.x + p.x * r.width / store.w, y: r.y + p.y * r.height / store.h }
        }, keys)
        if (process.env.LAB_DEBUG) console.log("tap", keys.join("."), point)
        await tap(point.x, point.y)
        await page.waitForTimeout(350)
      }
      const shot = (name) => page.screenshot({ path: join(out, label + "-" + name + ".png") })
      const summary = () => page.evaluate(() => window.__tmArtStore?.summary)
      basketOrders = []
      await tapStore("supplies")
      await page.waitForFunction(() => window.__tmArtStore?.page === "paint1", undefined, { timeout: 10000 })
      await page.waitForTimeout(450)
      await shot("step1")
      await tapPath("canvas", "plus")
      // Short sideways phones drop the Next button; the step bar jumps to Paints instead.
      if (await page.evaluate(() => !!window.__tmArtStore.next)) await tapStore("next")
      else await tapStore("steps", 1)
      await page.waitForFunction(() => window.__tmArtStore?.page === "paint2" && window.__tmArtStore?.paints?.tubes?.length === 5, undefined, { timeout: 8000 })
      await tapPath("paints", "tubes", 0)
      await tapPath("paints", "tubes", 1) // already owned: stays out of the basket
      await tapPath("paints", "tubes", 3)
      await page.waitForTimeout(250)
      await shot("primary")
      await tapPath("paints", "tabs", "designer")
      await page.waitForFunction(() => window.__tmArtStore?.paints?.wheel, undefined, { timeout: 8000 })
      const wheel = await page.evaluate(() => window.__tmArtStore.paints.wheel)
      await page.evaluate((w) => { window.__tmArtStore.paints.wheel = { x: w.x + w.r * 0.45, y: w.y + w.r * 0.35 } }, wheel)
      await tapPath("paints", "wheel")
      await page.waitForFunction(() => window.__tmArtStore?.paints?.wheel, undefined, { timeout: 8000 })
      // Short sideways phones show the swatches on their own pane behind a "Swatches" button.
      if (await page.evaluate(() => !!window.__tmArtStore.paints.swatch_toggle)) {
        await tapPath("paints", "swatch_toggle")
        await page.waitForFunction(() => window.__tmArtStore?.paints?.swatches?.length === 13, undefined, { timeout: 8000 })
        await shot("designer-swatches")
      }
      await tapPath("paints", "swatches", 3)
      await tapPath("paints", "add")
      await page.waitForFunction(() => window.__tmArtStore?.paints?.dots?.length === 1, undefined, { timeout: 8000 })
      await shot("designer")
      await tapPath("paints", "tabs", "iridescent")
      await page.waitForFunction(() => window.__tmArtStore?.paints?.tubes?.length === 6, undefined, { timeout: 8000 })
      await tapPath("paints", "tubes", 0)
      await page.waitForTimeout(250)
      await shot("iridescent")
      const text = await summary()
      if (!text?.startsWith("Basket: 1 canvas · 4 paints")) throw new Error("basket summary was " + JSON.stringify(text))
      await tapStore("buy")
      await page.waitForFunction(() => !window.__tmArtStore || window.__tmArtStore.page !== "paint2", undefined, { timeout: 8000 }).catch(() => {})
      await page.waitForTimeout(500)
      if (basketOrders.length !== 1) throw new Error("expected one buy-basket request, saw " + basketOrders.length)
      const items = basketOrders[0].items.map((i) => i.item)
      if (items.length !== 5 || items[0] !== "canvas:gallery2" || !items.includes("tube:17")
        || !items.some((i) => /^tube:\d{4,}$/.test(i))) throw new Error("unexpected basket request " + JSON.stringify(items))
      if (errors.length) throw new Error(errors.join(" | "))
      console.log("PASS", label)
      continue
    }
    await page.evaluate(() => { window.__tmPaintOpen = "fixture-painter" })
    await page.waitForFunction(() => window.__tmPaintCanvas?.w > 0, undefined, { timeout: 10000 })
    const canvas = await page.evaluate(() => {
      const r = document.querySelector("canvas").getBoundingClientRect()
      const { x, y, w, h } = window.__tmPaintCanvas
      const scaleX = r.width / window.__tmLayout.w
      const scaleY = r.height / window.__tmLayout.h
      return { x: r.x + x * scaleX, y: r.y + y * scaleY, w: w * scaleX, h: h * scaleY }
    })
    if (process.env.PALETTE) {
      const view = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 8000 })
      const place = (pick, onPage) => page.evaluate(({ pick, onPage }) => {
        const r = document.querySelector("canvas").getBoundingClientRect()
        const p = pick.split(".").reduce((v, k) => v[k], window)
        const w = onPage ? window.__tmPalette.layoutW : window.__tmLayout.w
        const h = onPage ? window.__tmPalette.layoutH : window.__tmLayout.h
        return { x: r.x + p.x * r.width / w, y: r.y + p.y * r.height / h }
      }, { pick, onPage })
      const press = async (pick, onPage) => {
        const p = await place(pick, onPage)
        await tap(p.x, p.y)
        await page.waitForTimeout(250)
      }
      const shot = (name) => page.screenshot({ path: join(out, `${label}-${name}.png`) })
      const short = () => page.evaluate(() => { const c = window.__tmPaintCanvas; return Math.min(c.w, c.h) })
      if (await short() < 150) throw new Error("the canvas is only " + await short() + " px on its short side")
      await page.waitForTimeout(300)
      await shot("palette")
      const before = await page.evaluate(() => window.__tmPaintDabs.length)
      await press("__tmPaintPaletteButton")
      await view(() => window.__tmPalette?.tubes?.length > 0)
      await shot("mix-empty")
      await press("__tmPalette.tubes.0", true)
      await press("__tmPalette.tubes.1", true)
      await press("__tmPalette.tubes.1", true)
      if (await page.evaluate(() => window.__tmPalette.name) !== "Orange") throw new Error("red + 2 yellow should be Orange")
      await shot("mix-orange")
      await press("__tmPalette.over", true)
      if (await page.evaluate(() => window.__tmPalette.name) !== "") throw new Error("Start over should empty the dish")
      await press("__tmPalette.guide", true)
      await view(() => window.__tmPalette.rows?.length === 7)
      await shot("recipes")
      await press("__tmPalette.rows.2", true)
      await view(() => window.__tmPalette.rows === null && window.__tmPalette.name === "Purple")
      await press("__tmPalette.add", true)
      await view((id) => window.__tmPaintDabs.some((d) => d.well === id), lastMix?.well ?? -1)
      await page.waitForTimeout(400)
      await shot("added")
      if (mixes !== 1 || JSON.stringify(lastMix.recipe) !== "[[1,1],[2,1]]") throw new Error("expected one purple mix, saw " + JSON.stringify(lastMix))
      if (!process.env.COLORS && await page.evaluate(() => window.__tmPaintDabs.length) !== before + 1) throw new Error("the palette did not grow")
      await tap(canvas.x + canvas.w * 0.5, canvas.y + canvas.h * 0.5)
      await page.mouse.move(canvas.x + canvas.w * 0.3, canvas.y + canvas.h * 0.6)
      await page.mouse.down()
      await page.mouse.move(canvas.x + canvas.w * 0.7, canvas.y + canvas.h * 0.4, { steps: 12 })
      await page.mouse.up()
      await page.waitForTimeout(500)
      const dpr = touch ? 2 : 1
      const { data, info } = await sharp(await shot("painted")).raw().toBuffer({ resolveWithObject: true })
      let purple = 0
      for (let y = Math.ceil((canvas.y + canvas.h * 0.3) * dpr); y < (canvas.y + canvas.h * 0.7) * dpr; y++) {
        for (let x = Math.ceil((canvas.x + canvas.w * 0.3) * dpr); x < (canvas.x + canvas.w * 0.7) * dpr; x++) {
          const i = (y * info.width + x) * info.channels
          if (data[i] - data[i + 1] > 35 && data[i + 2] - data[i + 1] > 35) purple++
        }
      }
      if (purple < 40) throw new Error("the new color did not paint")
      // Size, Water, Eraser and Undo: each is used on the canvas and its pixels are read back.
      const px = async (fx, fy, name) => {
        const { data: d, info: n } = await sharp(await shot(name)).raw().toBuffer({ resolveWithObject: true })
        const i = (Math.round((canvas.y + canvas.h * fy) * dpr) * n.width + Math.round((canvas.x + canvas.w * fx) * dpr)) * n.channels
        return [d[i], d[i + 1], d[i + 2]]
      }
      const line = async (x0, y0, x1, y1) => {
        await page.mouse.move(canvas.x + canvas.w * x0, canvas.y + canvas.h * y0)
        await page.mouse.down()
        await page.mouse.move(canvas.x + canvas.w * x1, canvas.y + canvas.h * y1, { steps: 10 })
        await page.mouse.up()
        await page.waitForTimeout(400)
      }
      const slide = async (share) => {
        const a = await place("__tmPaintSlider", false)
        const w = await page.evaluate(() => window.__tmPaintSlider.w * document.querySelector("canvas").getBoundingClientRect().width / window.__tmLayout.w)
        await page.mouse.move(a.x + w * 0.2, a.y)
        await page.mouse.down()
        await page.mouse.move(a.x + w * share, a.y, { steps: 5 })
        await page.mouse.up()
        await page.waitForTimeout(250)
        return page.evaluate(() => window.__tmPaintSlider.value)
      }
      const tool = async (id) => { await press("__tmPaintTools." + id); await view((t) => window.__tmPaintTool === t, id) }
      const white = (c) => c.every((v) => v > 250)
      if (await slide(1) !== 40) throw new Error("the size slider did not reach 40")
      await line(0.2, 0.85, 0.8, 0.85)
      const full = await px(0.5, 0.79, "big")
      if (white(full)) throw new Error("the biggest brush is too thin")
      await tool("water")
      if (Math.abs(await slide(0.33) - 40) > 2) throw new Error("the opacity slider is off")
      await line(0.2, 0.15, 0.8, 0.15)
      const thin = await px(0.5, 0.15, "water")
      const want = full.map((v) => 255 + (v - 255) * 0.4)
      if (thin.some((v, i) => Math.abs(v - want[i]) > 9)) throw new Error("water: saw " + thin + ", wanted about " + want)
      await tool("eraser")
      await line(0.4, 0.85, 0.6, 0.85)
      if (!white(await px(0.5, 0.85, "eraser"))) throw new Error("the eraser left paint")
      await press("__tmPaintTools.undo")
      await page.waitForTimeout(400)
      const back = await px(0.5, 0.85, "undone")
      if (back.some((v, i) => Math.abs(v - full[i]) > 3)) throw new Error("undo did not bring the paint back: " + back)
      if (errors.length) throw new Error(errors.join(" | "))
      console.log("PASS", label)
      continue
    }
    await tap(canvas.x + canvas.w * 0.3, canvas.y + canvas.h * 0.5)
    await page.mouse.move(canvas.x + canvas.w * 0.37, canvas.y + canvas.h * 0.64)
    await page.mouse.down()
    await page.mouse.move(canvas.x + canvas.w * 0.65, canvas.y + canvas.h * 0.36, { steps: 12 })
    await page.mouse.up()
    await page.waitForTimeout(700)
    const screenshot = await page.screenshot({ path: join(out, label + ".png") })
    const dpr = touch ? 2 : 1
    const { data, info } = await sharp(screenshot).raw().toBuffer({ resolveWithObject: true })
    let green = 0
    for (let y = Math.ceil((canvas.y + canvas.h * 0.15) * dpr); y < (canvas.y + canvas.h * 0.85) * dpr; y++) {
      for (let x = Math.ceil((canvas.x + canvas.w * 0.15) * dpr); x < (canvas.x + canvas.w * 0.85) * dpr; x++) {
        const i = (y * info.width + x) * info.channels
        if (data[i + 1] - data[i] > 35 && data[i + 1] - data[i + 2] > 35) green++
      }
    }
    if (green < 40) throw new Error("the painted stroke is missing from the canvas")
    const previous = writes
    await page.keyboard.press("Escape")
    await page.waitForTimeout(700)
    if (writes <= previous || errors.length) throw new Error("a stroke did not save or script errors were recorded")
    console.log("PASS", label)
  } catch (error) {
    failed = true
    await page.screenshot({ path: join(out, label + "-failure.png") })
    console.error("FAIL", label, String(error), errors)
  } finally {
    await page.close()
  }
}
await browser.close()
server.close()
process.exitCode = failed ? 1 : 0

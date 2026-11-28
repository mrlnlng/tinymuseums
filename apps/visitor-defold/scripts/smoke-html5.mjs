// Serves an HTML5 bundle, opens it in headless Chromium as a phone held upright (390x844 CSS px at
// devicePixelRatio 3), and checks it end to end:
//   - taps the door, then (after walking right) the cat through the booth's window and a painted
//     part of the booth over the cat, expecting the TM_PICK lines hall.script logs for each tap;
//   - screenshots the start and the walked view.
// Tap points come from main/hit.lua + main/fixture.lua themselves (run under the pinned LuaJIT), and
// are placed on screen with the same camera rules as lua/camera.lua.
// Usage: node scripts/smoke-html5.mjs [bundle-dir] [out-dir]
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'dist/screenshots')
const W = 390
const H = 844

// World points where hit.pick gives a wanted answer, and keeps giving it 0.03 units around, so a
// pixel of rounding on screen cannot flip the result.
const points = JSON.parse(execFileSync(join(app, 'toolchain/luajit/bin/luajit'), ['-e', `
package.path = "${app}?.lua;" .. package.path
local hit = require "main.hit"
hit.loader = function(path)
  local f = io.open("${app}" .. path, "rb"); if not f then return nil end
  local s = f:read("*a"); f:close(); return s
end
local fixture = require "main.fixture"
local function find(item_name, want)
  local it
  for _, i in ipairs(fixture.items) do if i.name == item_name then it = i end end
  local best
  for y = it.y - it.h / 2, it.y + it.h / 2, 0.02 do
    for x = it.x - it.w / 2, it.x + it.w / 2, 0.02 do
      local steady = true
      for dy = -0.03, 0.03, 0.03 do for dx = -0.03, 0.03, 0.03 do
        local got = hit.pick(fixture.items, x + dx, y + dy)
        if (got and got.name or "none") ~= want then steady = false end
      end end
      local d = (x - it.x) ^ 2 + (y - it.y) ^ 2
      if steady and (not best or d < best.d) then best = { x = x, y = y, d = d } end
    end
  end
  assert(best, "no steady point on " .. item_name .. " for " .. want)
  return string.format('{"x":%.4f,"y":%.4f}', best.x, best.y)
end
io.write('{"door":', find("door", "door"), ',"cat":', find("help-cat-1", "help-cat-1"),
  ',"booth":', find("help-cat-1", "none"), ',"maxX":', fixture.world.maxX, ',"startX":', fixture.world.start_x, '}')
`], { encoding: 'utf8' }))

// lua/camera.lua, in CSS pixels: the view is 3.6 units wide on this portrait screen.
const fh = Math.max(6.4, 3.6 / (W / H))
const viewWidth = fh * W / H
const cameraY = fh * (0.7766 - 0.5)
const toScreen = (p, cameraX) => ({ x: W / 2 + (p.x - cameraX) * H / fh, y: H / 2 - (p.y - cameraY) * H / fh })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json' }
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
}).listen(0)

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
const errors = []
const picks = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  const text = m.text()
  if (text.startsWith('TM_PICK')) picks.push(text.trim())
  else if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
})

// The engine samples the mouse once a frame, so a press must outlast a frame to be seen.
async function tap(name, point, cameraX, want) {
  const { x, y } = toScreen(point, cameraX)
  const before = picks.length
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.waitForTimeout(100)
  await page.mouse.up()
  await page.waitForTimeout(300)
  const got = picks.slice(before).join(' | ') || '(no TM_PICK)'
  const ok = got === `TM_PICK ${want}`
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} at css (${x.toFixed(1)}, ${y.toFixed(1)}): ${got}`)
  return ok
}

let passed = true
await page.goto(`http://127.0.0.1:${server.address().port}/`)
await page.waitForTimeout(4000)
await page.screenshot({ path: `${out}/html5-portrait.png` })
passed = (await tap('door', points.door, points.startX, 'door')) && passed

// Walk to the bay's right end; the camera stops with its right edge on the wall.
await page.keyboard.down('ArrowRight')
await page.waitForTimeout(3500)
await page.keyboard.up('ArrowRight')
await page.waitForTimeout(1500)
await page.screenshot({ path: `${out}/html5-portrait-walked.png` })
const rightEnd = points.maxX - viewWidth / 2
passed = (await tap('cat through the booth window', points.cat, rightEnd, 'help-cat-1')) && passed
passed = (await tap('booth painted over the cat', points.booth, rightEnd, 'none')) && passed

await browser.close()
server.close()
if (errors.length) console.error(errors.join('\n'))
if (!passed || errors.length) process.exit(1)
console.log(`ok: ${out}/html5-portrait.png, ${out}/html5-portrait-walked.png`)

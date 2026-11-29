// Checks main/hit.lua against the web hall's hit.ts, decision for decision.
// Run after export-fixture.mjs: node apps/visitor-defold/tools/parity.mjs
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { isPaintedAt, pickPainted, registerSpriteMask } from '../../web/src/features/hall/scene/hit.ts'
import { fixtureLua } from '../scripts/fixture-hall.mjs'

const tools = dirname(fileURLToPath(import.meta.url))
const app = join(tools, '..')
const repo = join(app, '../..')

// Pinned LuaJIT 2.1 (2026-11-11), built once into tools/.luajit (gitignored).
const LUAJIT_SHA = '63c8f1a9b479ba5518cf6a170ff7729178bc3cfd'
const prefix = join(tools, '.luajit')
const luajit = join(prefix, 'bin/luajit')
if (!existsSync(luajit)) {
  const src = join(prefix, 'src')
  const run = (cmd, args, cwd = src) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'] })
  execFileSync('mkdir', ['-p', src])
  run('git', ['init', '-q'])
  run('git', ['fetch', '-q', '--depth', '1', 'https://github.com/LuaJIT/LuaJIT.git', LUAJIT_SHA])
  run('git', ['checkout', '-q', 'FETCH_HEAD'])
  run('make', ['-j8', `PREFIX=${prefix}`])
  run('make', ['install', `PREFIX=${prefix}`])
}

const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))
const flat = (name) => name.replaceAll('/', '-')

// Register the masks exactly as hall/scene/assets.ts loadMasks() does: red channel of each rect.
const sheet = await sharp(join(repo, 'apps/web/public/immutable', manifest.masks.file)).raw().toBuffer({ resolveWithObject: true })
const sizes = {}
for (const [name, [mx, my, w, h]] of Object.entries(manifest.masks.sprites)) {
  const alpha = new Uint8Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) alpha[y * w + x] = sheet.data[((my + y) * sheet.info.width + mx + x) * sheet.info.channels]
  registerSpriteMask(flat(name), w, h, alpha)
  sizes[flat(name)] = [w, h]
}

// A mesh whose texture is a whole-region sprite, so hit.ts's atlas lookup maps uv to itself exactly
// (Defold hands hit.lua sprite-local uv; three's offset/repeat round trip is not part of that path).
function mesh(name) {
  const sprite = { name, u0: 0, v0: 0, du: 1, dv: 1 }
  return { name, material: { map: { offset: { x: 0, y: 0 }, repeat: { x: 1, y: 1 }, userData: { sprite } } } }
}
const at = (object, u, v) => ({ object, uv: { x: u, y: v } })

// Dense grid: three samples per mask pixel plus both edges, so every pixel boundary and the clamp at
// u, v = 1 are hit. Same arithmetic on both sides.
const S = 3
const names = Object.keys(sizes)
let ts = ''
for (const name of names) {
  const [w, h] = sizes[name]
  const m = mesh(name)
  for (const exact of [true, false])
    for (let j = 0; j <= S * h; j++)
      for (let i = 0; i <= S * w; i++) ts += isPaintedAt(at(m, i / (S * w), j / (S * h)), exact) ? '1' : '0'
}

// Picks over the fixture (lobby + first gallery), tapped like rooms/hall/room.ts: the entrance's door
// plane (lobby.ts hitTestDoor), then pickPainted([booth, cat]) landing on the cat (hitTestCat); the
// gallery's paintings by plane, nearest first (scene.ts hitTest), then pickPainted(pedestal sprites)
// (scene.ts hitTestPedestal). The hidden coin is random per visit and is not part of the fixture.
const STEP = 0.01
const Y0 = -0.5
const Y1 = 4.3
// The bundled first hall page and the hall doors: lua/hall.lua lays the gallery out from these.
const pageDir = join(app, 'assets/hall-pages/epoch-33')
const firstPage = JSON.parse(readFileSync(join(pageDir, 'after-0.json'), 'utf8'))
const hallDoorsJson = JSON.parse(readFileSync(join(pageDir, 'doors.json'), 'utf8'))
const lua = `
package.path = ${JSON.stringify(app + '/?.lua')} .. ";" .. package.path
local hit = require "main.hit"
hit.loader = function(path)
  local f = io.open(${JSON.stringify(app)} .. path, "rb"); if not f then return nil end
  local s = f:read("*a"); f:close(); return s
end
local fixture = require "main.fixture"
${fixtureLua()}
local out = { string.format("world %.17g %.17g %.17g\\n", fixture.world.minX, fixture.world.maxX, fixture.world.bay_width) }
for _, it in ipairs(fixture.items) do
  out[#out + 1] = string.format("%s %.17g %.17g %.17g %.17g %.17g\\n", it.name, it.x, it.y, it.w, it.h, it.z)
end
out[#out + 1] = "--\\n"
local S = ${S}
for _, name in ipairs({ ${names.map((n) => JSON.stringify(n)).join(', ')} }) do
  local m = assert(hit.load(name), name)
  for _, expanded in ipairs({ false, true }) do
    local row = {}
    for j = 0, S * m.h do
      for i = 0, S * m.w do row[#row + 1] = hit.test(m, i / (S * m.w), j / (S * m.h), expanded) and "1" or "0" end
    end
    out[#out + 1] = table.concat(row)
  end
end
out[#out + 1] = "\\n--\\n"
local world, row, index = fixture.world, {}, {}
for i, it in ipairs(fixture.items) do index[it] = tostring(i) end
for j = 0, math.floor((${Y1} - ${Y0}) / ${STEP}) do
  for i = 0, math.floor(world.bay_width / ${STEP}) do
    local it = hit.pick(fixture.items, world.minX + i * ${STEP}, ${Y0} + j * ${STEP})
    row[#row + 1] = it and index[it] or "."
  end
end
out[#out + 1] = table.concat(row)
io.write(table.concat(out))
`
const [itemText, luaMasks, luaPicks] = execFileSync(luajit, ['-e', lua], { maxBuffer: 1 << 28 }).toString().split('\n--\n')

const code = {}
const lines = itemText.split('\n')
const [, minX, maxX, bayWidth] = lines.shift().split(' ').map(Number)
const list = lines.map((line, k) => {
  const [name, ...n] = line.split(' ')
  const [x, y, w, h, z] = n.map(Number)
  code[name] = String(k + 1)
  return { ...mesh(name), x, y, w, h, z }
})
const items = Object.fromEntries(list.map((it) => [it.name, it]))
const { door, 'help-center': booth, 'help-cat-1': cat } = items
const paintings = list.filter((it) => it.name.startsWith('piece-')).sort((a, b) => a.x - b.x)
const pedestals = list.filter((it) => it.name.startsWith('pedestal-')).sort((a, b) => a.x - b.x)
// The pedestal masks the picks need (hit.lua loads them as hall.script spawns them).
const uvOf = (it, wx, wy) => [(wx - (it.x - it.w / 2)) / it.w, (wy - (it.y - it.h / 2)) / it.h]
const inside = ([u, v]) => u >= 0 && u <= 1 && v >= 0 && v <= 1
// Stand-in for three's Raycaster from an orthographic camera at z = 24: planes under the point, by distance.
const intersect = (wx, wy, meshes) =>
  meshes
    .map((m) => ({ m, uv: uvOf(m, wx, wy) }))
    .filter(({ uv }) => inside(uv))
    .map(({ m, uv }) => ({ ...at(m, uv[0], uv[1]), distance: 24 - m.z }))
    .sort((a, b) => a.distance - b.distance)
const raycaster = (wx, wy) => ({ intersectObjects: (meshes) => intersect(wx, wy, meshes) })

// The fixture's gallery numbers must be layout.ts's own: run computeLayout on the epoch-33 slice the hall
// loads first (CONFIG.loading.sliceSize 6: slots 0-5, px sizes from the DB) and the local published hall doors.
const { computeLayout, hallDoorSpan } = await import('../../web/src/features/hall/scene/layout.ts')
const { CONFIG } = await import('../../web/src/features/hall/scene/config.ts')
const slicePx = firstPage.slots.map((s) => [s.display.canvas.w * 400, s.display.canvas.h * 400])
const hallDoors = hallDoorsJson.map(({ x, style, scale, under }) => ({ x, style, scale, under }))
const layout = computeLayout(slicePx.map(([w]) => (w / 400) * CONFIG.piece.scale), false, hallDoors.map(hallDoorSpan))
const layoutErrors = []
const expect = (what, got, want) => got !== want && layoutErrors.push(`${what}: fixture ${got}, layout.ts ${want}`)
paintings.forEach((it, i) => {
  const height = (slicePx[i][1] / 400) * CONFIG.piece.scale
  expect(`slot ${i} x`, it.x, layout.centerX[i])
  expect(`slot ${i} y`, it.y, layout.lift[i] + (CONFIG.displayBottomY + height / 2))
  expect(`slot ${i} w`, it.w, (slicePx[i][0] / 400) * CONFIG.piece.scale)
})
expect('pedestal x', pedestals[0].x, layout.pedestalX[0])
expect('gallery-1 end (maxX)', maxX, layout.rooms.find((room) => room.key === 'gallery-1').endX)
expect('pedestals in gallery-1', pedestals.length, layout.pedestalX.filter((x) => x < maxX).length)

// lua/layout.lua against layout.ts on seeded random halls: painting widths, completeness and doors
// (beside and under paintings). Every number must match exactly (%.17g round trip).
let seed = 7
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
const halls = Array.from({ length: 400 }, () => {
  const widths = Array.from({ length: Math.floor(rnd() * 60) }, () => 1.2 + rnd() * 3)
  const doors = Array.from({ length: Math.floor(rnd() * 4) }, () => ({ x: -3 + rnd() * 120, width: 0.6 + rnd() * 2.5, ...(rnd() < 0.3 ? { top: 0.3 + rnd() * 0.8 } : {}) }))
  return { widths, complete: rnd() < 0.5, doors }
})
const num = (v) => (v === null || v === undefined ? 'nil' : Number.isFinite(v) ? v.toPrecision(17) : 'inf')
const flatLayout = (l) => [...l.centerX, '|', ...l.lift, '|', ...l.pedestalX, '|', l.totalLength, l.giftShopX, l.cafeX, l.guestBoardX, '|',
  ...l.rooms.flatMap((r) => [r.key, r.startX, r.endX])].map((v) => (typeof v === 'string' ? v : num(v))).join(' ')
const luaSrc = `package.path = "${app}/?.lua;" .. package.path
local L = require "lua.layout"
local function num(v) if v == nil then return "nil" elseif v == math.huge or v == -math.huge then return "inf" else return string.format("%.17g", v) end end
local halls = {${halls.map((h) => `{w={${h.widths.map((w) => w.toPrecision(17)).join(',')}},c=${h.complete},d={${h.doors.map((d) => `{x=${d.x.toPrecision(17)},width=${d.width.toPrecision(17)}${d.top !== undefined ? `,top=${d.top.toPrecision(17)}` : ''}}`).join(',')}}}`).join(',\n')}}
for _, h in ipairs(halls) do
  local l = L.compute(h.w, h.c, h.d)
  local out = {}
  for _, v in ipairs(l.centerX) do out[#out + 1] = num(v) end; out[#out + 1] = "|"
  for _, v in ipairs(l.lift) do out[#out + 1] = num(v) end; out[#out + 1] = "|"
  for _, v in ipairs(l.pedestalX) do out[#out + 1] = num(v) end; out[#out + 1] = "|"
  for _, v in ipairs({ l.totalLength, l.giftShopX or false, l.cafeX or false, l.guestBoardX or false }) do out[#out + 1] = v and num(v) or "nil" end; out[#out + 1] = "|"
  for _, r in ipairs(l.rooms) do out[#out + 1] = r.key; out[#out + 1] = num(r.startX); out[#out + 1] = num(r.endX) end
  print(table.concat(out, " "))
end`
const luaLines = execFileSync(luajit, ['-'], { input: luaSrc, encoding: 'utf8', maxBuffer: 1 << 26 }).trim().split('\n')
const normalize = (line) => line.split(' ').map((t) => (/^-?[\d.]+(e[-+]?\d+)?$/i.test(t) ? String(Number(t)) : t)).join(' ')
let layoutPortDiff = 0
halls.forEach((h, i) => {
  const want = normalize(flatLayout(computeLayout(h.widths, h.complete, h.doors)))
  const got = normalize(luaLines[i] ?? '')
  if (want !== got) { layoutPortDiff++; if (layoutPortDiff <= 3) layoutErrors.push(`random hall ${i}: lua ${got.slice(0, 160)} | ts ${want.slice(0, 160)}`) }
})
console.log(`layout port: ${halls.length} random halls, lua/layout.lua vs layout.ts, ${layoutPortDiff} differences`)

let tsPicks = ''
let throughBooth = 0
const tally = {}
for (let j = 0; j <= Math.floor((Y1 - Y0) / STEP); j++)
  for (let i = 0; i <= Math.floor(bayWidth / STEP); i++) {
    const wx = minX + i * STEP
    const wy = Y0 + j * STEP
    let picked = '.'
    if (inside(uvOf(door, wx, wy))) picked = code.door
    else if (pickPainted(raycaster(wx, wy), [booth, cat])?.object === cat) {
      picked = code['help-cat-1']
      if (inside(uvOf(booth, wx, wy))) throughBooth++
    } else {
      const wall = intersect(wx, wy, paintings)[0]
      const stand = wall ? null : pickPainted(raycaster(wx, wy), pedestals)
      if (wall) picked = code[wall.object.name]
      else if (stand) picked = code[stand.object.name]
    }
    tsPicks += picked
    if (picked !== '.') tally[list[picked - 1].name] = (tally[list[picked - 1].name] ?? 0) + 1
  }

const count = (a, b) => {
  let d = 0
  for (let k = 0; k < Math.max(a.length, b.length); k++) if (a[k] !== b[k]) d++
  return d
}
const maskDiff = count(ts, luaMasks)
const pickDiff = count(tsPicks, luaPicks)
console.log(`masks: ${names.length} sprites, ${ts.length} decisions (exact + expanded), ${maskDiff} differences`)
console.log(`picks: ${tsPicks.length} taps over lobby + first gallery (x ${minX}..${maxX}), ${throughBooth} on the cat through the booth's transparent area, ${pickDiff} differences`)
console.log(`  hits: ${Object.entries(tally).map(([name, n]) => `${name} ${n}`).join(', ')}`)
console.log(`layout: ${paintings.length} paintings, ${pedestals.length} pedestal, gallery end checked against layout.ts computeLayout, ${layoutErrors.length} differences`)
for (const error of layoutErrors) console.log(`  ${error}`)
console.log(`total: ${ts.length + tsPicks.length} decisions, ${maskDiff + pickDiff + layoutErrors.length} differences`)
if (maskDiff + pickDiff + layoutErrors.length > 0) process.exit(1)

// Checks main/hit.lua against the web hall's hit.ts, decision for decision.
// Run after export-fixture.mjs: node apps/visitor-defold/tools/parity.mjs
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { isPaintedAt, pickPainted, registerSpriteMask } from '../../web/src/features/hall/scene/hit.ts'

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

// Picks over the fixture bay, tapped like rooms/hall/room.ts entranceRoom(): the door's whole plane
// first (lobby.ts hitTestDoor), then pickPainted([booth, cat]) must land on the cat (hitTestCat).
const STEP = 0.01
const Y0 = -0.5
const Y1 = 3.6
const lua = `
package.path = ${JSON.stringify(app + '/?.lua')} .. ";" .. package.path
local hit = require "main.hit"
hit.loader = function(path)
  local f = io.open(${JSON.stringify(app)} .. path, "rb"); if not f then return nil end
  local s = f:read("*a"); f:close(); return s
end
local fixture = require "main.fixture"
local out = {}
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
const items = Object.fromEntries(itemText.split('\n').map((line, k) => {
  const [name, ...n] = line.split(' ')
  const [x, y, w, h, z] = n.map(Number)
  code[name] = String(k + 1)
  return [name, { ...mesh(name), x, y, w, h, z }]
}))
const { door, 'help-center': booth, 'help-cat-1': cat } = items
const uvOf = (it, wx, wy) => [(wx - (it.x - it.w / 2)) / it.w, (wy - (it.y - it.h / 2)) / it.h]
const inside = ([u, v]) => u >= 0 && u <= 1 && v >= 0 && v <= 1
// Stand-in for three's Raycaster from an orthographic camera at z = 24: planes under the point, by distance.
const raycaster = (wx, wy) => ({
  intersectObjects: (meshes) =>
    meshes
      .map((m) => ({ m, uv: uvOf(m, wx, wy) }))
      .filter(({ uv }) => inside(uv))
      .map(({ m, uv }) => ({ ...at(m, uv[0], uv[1]), distance: 24 - m.z }))
      .sort((a, b) => a.distance - b.distance),
})

const bayMin = -3.6
const bayWidth = 6.75 - -3.6
let tsPicks = ''
let throughBooth = 0
for (let j = 0; j <= Math.floor((Y1 - Y0) / STEP); j++)
  for (let i = 0; i <= Math.floor(bayWidth / STEP); i++) {
    const wx = bayMin + i * STEP
    const wy = Y0 + j * STEP
    let picked = '.'
    if (inside(uvOf(door, wx, wy))) picked = code.door
    else if (pickPainted(raycaster(wx, wy), [booth, cat])?.object === cat) {
      picked = code['help-cat-1']
      if (inside(uvOf(booth, wx, wy))) throughBooth++
    }
    tsPicks += picked
  }

const count = (a, b) => {
  let d = 0
  for (let k = 0; k < Math.max(a.length, b.length); k++) if (a[k] !== b[k]) d++
  return d
}
const maskDiff = count(ts, luaMasks)
const pickDiff = count(tsPicks, luaPicks)
console.log(`masks: ${names.length} sprites, ${ts.length} decisions (exact + expanded), ${maskDiff} differences`)
console.log(`picks: ${tsPicks.length} taps over the entrance bay, ${throughBooth} on the cat through the booth's transparent area, ${pickDiff} differences`)
console.log(`total: ${ts.length + tsPicks.length} decisions, ${maskDiff + pickDiff} differences`)
if (maskDiff + pickDiff > 0) process.exit(1)

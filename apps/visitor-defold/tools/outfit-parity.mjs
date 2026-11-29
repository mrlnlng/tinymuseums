// lua/outfit.lua against packages/core/src/slots (outfit.ts, upgrade, merge) on seeded random docs:
// stored versions 1-3 with valid and broken registers, then merges of the upgraded results.
// Run from anywhere: node apps/visitor-defold/tools/outfit-parity.mjs
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { outfit } from '../../../packages/core/src/slots/outfit.ts'
import { upgrade } from '../../../packages/core/src/slots/index.ts'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
let seed = 11
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
const pick = (a) => a[Math.floor(rnd() * a.length)]
const IDS = [null, 'kiki', 'blue-floral', 'cardigan-red', 'cardigan-navy-blue', 'gold-cape', 'a-new-costume', 'Bad Id', 7]
const reg = (values) => { const r = rnd(); return r < 0.04 ? { v: pick(values) } : r < 0.08 ? { at: 3 } : { v: pick(values), at: rnd() < 0.05 ? -1 : Math.floor(rnd() * 20) } }
const doc = (version) => {
  const d = { character: reg(['bunny', 'cat', 'otter', 'bruce', 'dog']), costume: reg(IDS) }
  if (version >= 2) d.bow = reg(IDS)
  if (version >= 3) d.top = reg(IDS)
  if (rnd() < 0.05) d.extra = 1
  return d
}
const cases = Array.from({ length: 600 }, () => { const version = 1 + Math.floor(rnd() * 3); return { version, a: doc(version), b: doc(3) } })

const toLua = (v) => v === null ? 'O.NULL' : typeof v === 'string' ? JSON.stringify(v) : typeof v !== 'object' ? String(v)
  : `{${Object.entries(v).map(([k, x]) => `[${JSON.stringify(k)}]=${toLua(x)}`).join(',')}}`
// Canonical text: registers in a fixed order, null as null.
const text = (d) => d === null ? 'nil' : ['character', 'costume', 'bow', 'top'].map((k) => `${k}=${d[k].v === null ? 'null' : d[k].v}@${d[k].at}`).join(' ')
const want = cases.map(({ version, a, b }) => {
  const ua = upgrade(outfit, version, structuredClone(a)), ub = outfit.parse(structuredClone(b))
  return `${text(ua)} | ${ua && ub ? text(outfit.merge(ua, ub)) : 'nil'}`
})
const lua = `package.path = "${app}/?.lua;" .. package.path
local O = require "lua.outfit"
local function text(d)
  if d == nil then return "nil" end
  local out = {}
  for _, k in ipairs({ "character", "costume", "bow", "top" }) do
    local v = d[k].v
    out[#out + 1] = k .. "=" .. ((v == nil or v == O.NULL) and "null" or tostring(v)) .. "@" .. string.format("%d", d[k].at)
  end
  return table.concat(out, " ")
end
local cases = {${cases.map(({ version, a, b }) => `{${version},${toLua(a)},${toLua(b)}}`).join(',\n')}}
for _, c in ipairs(cases) do
  local ua, ub = O.upgrade(c[1], c[2]), O.parse(c[3])
  print(text(ua) .. " | " .. ((ua and ub) and text(O.merge(ua, ub)) or "nil"))
end`
const got = execFileSync(join(app, 'toolchain/luajit/bin/luajit'), ['-'], { input: lua, encoding: 'utf8' }).trim().split('\n')
const diffs = want.map((w, i) => [w, got[i]]).filter(([w, g]) => w !== g)
const upgraded = want.filter((w) => !w.startsWith('nil')).length
console.log(`outfit: ${cases.length} random docs (${upgraded} upgrade to a valid v3), lua/outfit.lua vs slots/outfit.ts, ${diffs.length} differences`)
for (const [w, g] of diffs.slice(0, 3)) console.log(`  ts  ${w}\n  lua ${g}`)
if (diffs.length) process.exit(1)

// Breaks a trace from trace.mjs into per-frame costs. Usage: node analyze-trace.mjs <trace.json>
// Windows: the swipe (tm_swipe_start .. tm_drag_start) and the 3 s drag (tm_drag_start .. tm_drag_end).
import { readFileSync } from 'node:fs'

const raw = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const ev = raw.traceEvents ?? raw
const threads = {}
for (const e of ev) if (e.name === 'thread_name') threads[`${e.pid}:${e.tid}`] = e.args.name
const thread = (e) => threads[`${e.pid}:${e.tid}`]
const main = ev.find((e) => thread(e) === 'CrRendererMain' && e.name === 'FireAnimationFrame')
const onMain = (e) => e.pid === main.pid && thread(e) === 'CrRendererMain'
const mark = (name) => ev.find((e) => e.name === name && e.cat.includes('blink.user_timing')).ts
const ms = (us) => us / 1000
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))] }
const f1 = (x) => (x === undefined || Number.isNaN(x) ? '-' : x.toFixed(1))

// Engine profiler scopes arrive as async user-timing pairs (debug build with trace.settings only).
function scopes(from, to) {
  const open = new Map(), sum = {}
  for (const e of ev) {
    if (!e.cat.includes('blink.user_timing') || e.ts < from || e.ts > to) continue
    if (e.ph === 'b') open.set(`${e.name}:${e.id ?? e.id2?.local}`, e.ts)
    else if (e.ph === 'e') {
      const k = `${e.name}:${e.id ?? e.id2?.local}`
      if (open.has(k)) { (sum[e.name] ??= []).push(ms(e.ts - open.get(k))); open.delete(k) }
    }
  }
  return sum
}

function window(label, from, to) {
  const inside = (e) => e.ts >= from && e.ts <= to
  const frames = ev.filter((e) => onMain(e) && e.name === 'FireAnimationFrame' && e.ph === 'X' && inside(e)).sort((a, b) => a.ts - b.ts)
  const gaps = frames.slice(1).map((f, i) => ms(f.ts - frames[i].ts))
  const sumOn = (pred) => ev.filter((e) => e.ph === 'X' && inside(e) && pred(e)).reduce((s, e) => s + ms(e.dur), 0)
  const seconds = ms(to - from) / 1000
  const perFrame = (x) => x / frames.length
  const raf = sumOn((e) => onMain(e) && e.name === 'FireAnimationFrame')
  const readPixels = sumOn((e) => onMain(e) && e.name === 'GLES2::ReadPixels')
  const mainBusy = sumOn((e) => onMain(e) && e.name === 'RunTask')
  const gpu = sumOn((e) => thread(e) === 'CrGpuMain' && e.name === 'RunTask')
  const input = sumOn((e) => onMain(e) && e.name === 'EventDispatch')
  console.log(`\n## ${label}: ${f1(seconds)} s, ${frames.length} engine frames (rAF)`)
  console.log(`frame interval ms p50 ${f1(pct(gaps, 0.5))} p95 ${f1(pct(gaps, 0.95))}`)
  console.log(`per frame ms: rAF callback ${f1(perFrame(raf))} | of which GLES2::ReadPixels ${f1(perFrame(readPixels))} | main thread busy ${f1(perFrame(mainBusy))} | GPU process (SwiftShader) ${f1(perFrame(gpu))} | touch dispatch ${f1(perFrame(input))}`)
  const s = scopes(from, to)
  const top = Object.entries(s).map(([n, xs]) => [n, xs.reduce((a, b) => a + b, 0) / frames.length, xs.length]).sort((a, b) => b[1] - a[1]).slice(0, 14)
  if (top.length) console.log('engine scopes, ms per frame (count): ' + top.map(([n, x, c]) => `${n} ${f1(x)} (${c})`).join(' | '))

  // Input polling delay: each touchmove to the start of the next engine frame, which polls input.
  const moves = ev.filter((e) => onMain(e) && e.name === 'EventDispatch' && e.args?.data?.type === 'touchmove' && inside(e))
  const delays = moves.map((m) => { const f = frames.find((x) => x.ts >= m.ts + m.dur); return f ? ms(f.ts - m.ts) : NaN }).filter((x) => !Number.isNaN(x))
  console.log(`touchmove -> next engine frame ms p50 ${f1(pct(delays, 0.5))} max ${f1(Math.max(...delays))} (n=${delays.length})`)
  return { frames, moves }
}

const swipe = window('swipe', mark('tm_swipe_start'), mark('tm_drag_start'))
window('drag', mark('tm_drag_start'), mark('tm_drag_end'))

// Swipe: first touchmove, then the first frame after it that changed the picture is not visible in
// a trace; report the frame count and the compositor frames submitted after the first move.
const first = swipe.moves[0]
if (first) {
  const after = swipe.frames.filter((f) => f.ts >= first.ts)
  console.log(`\nswipe: first touchmove at +0; next engine frames start at ${after.slice(0, 4).map((f) => '+' + f1(ms(f.ts - first.ts))).join(', ')} ms`)
}

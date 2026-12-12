// The page never zooms (web/engine_template.html, the tm-zoom-guard script). Runs the real script
// against a small fake iOS Safari page: a pinch (Safari's gesture events, or two fingers moving) and a
// double tap off the game are cancelled, taps on buttons/fields and single taps are not, and a page
// that is zoomed anyway goes back to scale 1 by re-applying the viewport meta once the fingers lift.
// Usage: node test/zoom_guard_test.mjs
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const html = readFileSync(fileURLToPath(new URL('../web/engine_template.html', import.meta.url)), 'utf8')
const m = html.match(/<script id='tm-zoom-guard'[^>]*>([\s\S]*?)<\/script>/)
if (!m) throw new Error('script tm-zoom-guard not found')
const BASE = html.match(/<meta name="viewport" content="([^"]*)"/)[1]

let failures = 0, passes = 0
function check(name, ok, detail) {
  if (ok) { passes++; return }
  failures++
  console.log(`FAIL ${name}${detail === undefined ? '' : ': ' + detail}`)
}

function page() {
  const listeners = {}
  const on = (target) => (type, fn) => { (listeners[target + type] ||= []).push(fn) }
  const fire = (target, type, ev = {}) => {
    ev.type = type
    ev.defaultPrevented = false
    if (ev.cancelable === undefined) ev.cancelable = true
    ev.preventDefault = () => { ev.defaultPrevented = true }
    ;(listeners[target + type] || []).slice().forEach((fn) => fn(ev))
    return ev
  }
  let now = 0
  const timers = []
  const metaContent = []
  const meta = {
    content: BASE,
    getAttribute() { return this.content },
    setAttribute(k, v) { this.content = v; metaContent.push(v) },
  }
  const el = (tag, interactive) => ({ tagName: tag, closest: (sel) => (interactive ? {} : null) })
  const vv = { scale: 1, addEventListener: on('vv') }
  let resizes = 0, pins = 0
  const win = {
    visualViewport: vv,
    addEventListener: on('win'),
    dispatchEvent(e) { if (e.type === 'resize') resizes++ },
    setTimeout(fn, ms = 0) { timers.push({ at: now + ms, fn }); return timers.length },
    clearTimeout(i) { if (timers[i - 1]) timers[i - 1].fn = null },
    Event: function (t) { this.type = t },
    __tmPinScroll() { pins++ },
    document: { querySelector: (q) => (/viewport/.test(q) ? meta : null), addEventListener: on('doc') },
    Date: { now: () => now },
    Math, console,
  }
  win.window = win
  vm.runInContext(m[1], vm.createContext(win))
  function advance(ms) {
    const end = now + ms
    while (now < end) {
      now += 5
      timers.filter((t) => t.fn && t.at <= now).forEach((t) => { const f = t.fn; t.fn = null; f() })
    }
  }
  const touch = (x, y) => ({ clientX: x, clientY: y })
  return {
    vv, meta, metaContent, advance, fire,
    get resizes() { return resizes }, get pins() { return pins },
    canvas: el('CANVAS', true), button: el('BUTTON', true), beige: el('BODY', false),
    tap(target, x = 100, y = 100) {
      fire('win', 'touchstart', { target, touches: [touch(x, y)], changedTouches: [touch(x, y)] })
      return fire('win', 'touchend', { target, touches: [], changedTouches: [touch(x, y)] })
    },
    touch,
  }
}

// Safari's pinch.
{
  const p = page()
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    check(`${type} is cancelled`, p.fire('doc', type, { target: p.canvas }).defaultPrevented)
  }
}

// Two fingers moving (joystick thumb + a jump thumb, or a pinch anywhere) vs one finger dragging.
{
  const p = page()
  const two = p.fire('win', 'touchmove', { target: p.canvas, touches: [p.touch(10, 10), p.touch(300, 200)] })
  check('two-finger move is cancelled', two.defaultPrevented)
  const one = p.fire('win', 'touchmove', { target: p.canvas, touches: [p.touch(10, 10)] })
  check('one-finger drag is left alone', !one.defaultPrevented)
  const scaled = p.fire('win', 'touchmove', { target: p.beige, touches: [p.touch(10, 10)], scale: 1.4 })
  check('a scaling touchmove is cancelled', scaled.defaultPrevented)
}

// Double tap.
{
  const p = page()
  check('first tap on the beige margin is left alone', !p.tap(p.beige).defaultPrevented)
  p.advance(150)
  check('quick second tap on the beige margin is cancelled', p.tap(p.beige).defaultPrevented)
  p.advance(600)
  check('a slow second tap is left alone', !p.tap(p.beige).defaultPrevented)
  p.advance(600)
  p.tap(p.button); p.advance(100)
  check('a double tap on a button keeps its click', !p.tap(p.button).defaultPrevented)
  p.advance(600)
  p.tap(p.canvas); p.advance(100)
  check('a double tap on the game is left to the game', !p.tap(p.canvas).defaultPrevented)
  p.advance(600)
  p.tap(p.beige, 100, 100); p.advance(100)
  check('two quick taps far apart are two taps', !p.tap(p.beige, 400, 300).defaultPrevented)
  check('dblclick on the beige margin is cancelled', p.fire('win', 'dblclick', { target: p.beige }).defaultPrevented)
  check('dblclick on a button is left alone', !p.fire('win', 'dblclick', { target: p.button }).defaultPrevented)
}

// A page that ended up zoomed anyway goes back to scale 1, but never under a finger.
{
  const p = page()
  p.vv.scale = 2.2
  p.fire('win', 'touchstart', { target: p.canvas, touches: [p.touch(1, 1), p.touch(2, 2)] })
  p.fire('vv', 'resize')
  p.advance(1000)
  check('no reset while fingers are down', p.metaContent.length === 0, p.metaContent.join(' | '))
  p.fire('win', 'touchend', { target: p.canvas, touches: [], changedTouches: [p.touch(1, 1)] })
  p.advance(200)
  check('fingers up: the viewport is re-applied with other words', p.metaContent.length >= 1 && p.metaContent[0] !== BASE && /maximum-scale=1/.test(p.metaContent[0]), p.metaContent.join(' | '))
  p.advance(300)
  check('then the original viewport is back', p.meta.content === BASE, p.meta.content)
  check('and the stage is refitted and the page pinned', p.resizes >= 1 && p.pins >= 1, `${p.resizes} ${p.pins}`)
}

// Rotating or closing the keyboard while zoomed also resets it; at scale 1 nothing is touched.
{
  const p = page()
  p.fire('win', 'orientationchange'); p.fire('doc', 'focusout', { target: p.beige }); p.fire('vv', 'resize')
  p.advance(1500)
  check('at scale 1 the viewport is never rewritten', p.metaContent.length === 0, p.metaContent.join(' | '))
  p.vv.scale = 0.8
  p.fire('win', 'orientationchange')
  p.advance(1500)
  check('a zoomed-out page after a turn is put back', p.meta.content === BASE && p.metaContent.length >= 2, p.metaContent.join(' | '))
  p.vv.scale = 1.5
  p.fire('doc', 'focusout', { target: p.beige })
  const before = p.metaContent.length
  p.advance(1000)
  check('a zoom left after the keyboard closes is put back', p.metaContent.length > before && p.meta.content === BASE)
}

// A browser that ignores the rewrite is not rewritten forever.
{
  const p = page()
  p.vv.scale = 2
  for (let i = 0; i < 20; i++) { p.fire('vv', 'resize'); p.advance(500) }
  check('gives up after a few tries', p.metaContent.length <= 6 && p.meta.content === BASE, p.metaContent.length)
  const n = p.metaContent.length
  p.tap(p.canvas)
  p.advance(1000)
  check('tries again after the next touch', p.metaContent.length > n && p.meta.content === BASE)
}

console.log(`zoom_guard_test: ${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)

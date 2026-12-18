// The on-screen keyboard on an upright iPhone (web/engine_template.html, engine-setup and toolbar
// scripts). Runs the two real scripts against a small fake page that behaves like iOS Safari:
// focusing a field brings the keyboard up and Safari scrolls the page to reveal the field. In iOS 26
// the layout viewport (innerHeight, the box position: fixed counts from) also shrinks to the strip
// above the keyboard; older iOS keeps it. Either way the game must stay where it was, the page must
// not stay scrolled, the toolbar pill stays at the frame's top and the chat panel's field ends above
// the keyboard; closing the keyboard puts everything back. Usage: node test/keyboard_viewport_test.mjs
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const html = readFileSync(fileURLToPath(new URL('../web/engine_template.html', import.meta.url)), 'utf8')
function script(id) {
  const m = html.match(new RegExp(`<script id='${id}'[^>]*>([\\s\\S]*?)</script>`))
  if (!m) throw new Error(`script ${id} not found`)
  return m[1]
}

let failures = 0, passes = 0
function check(name, ok, detail) {
  if (ok) { passes++; return }
  failures++
  console.log(`FAIL ${name}${detail === undefined ? '' : ': ' + detail}`)
}
const near = (a, b, eps = 0.6) => Math.abs(a - b) <= eps

// One fake page. `ios26` shrinks innerHeight with the keyboard, as the reported iPhone does.
function page({ w = 390, h = 750, ios26 = true, coarse = true } = {}) {
  const s = { w, h, vvH: h, vvTop: 0, scrollY: 0, kb: 0, ios26 }
  const listeners = {}
  const timers = []
  let now = 0, rafs = []
  const on = (target) => (type, fn) => { (listeners[target + type] ||= []).push(fn) }
  const fire = (target, type, ev = {}) => (listeners[target + type] || []).slice().forEach((fn) => fn(ev))
  const byId = {}

  function el(id, tag = 'DIV') {
    const e = {
      id, tagName: tag, type: tag === 'INPUT' ? 'text' : undefined,
      style: { setProperty() {}, removeProperty() {} },
      children: [], parentNode: null, offsetWidth: 40, offsetHeight: 56, textContent: '', value: '',
      classList: { set: new Set(), toggle(c, on) { on === undefined ? (this.set.has(c) ? this.set.delete(c) : this.set.add(c)) : on ? this.set.add(c) : this.set.delete(c) },
        add(c) { this.set.add(c) }, remove(c) { this.set.delete(c) }, contains(c) { return this.set.has(c) } },
      attrs: {}, setAttribute(k, v) { this.attrs[k] = v }, getAttribute(k) { return this.attrs[k] }, removeAttribute(k) { delete this.attrs[k] },
      addEventListener: on('el:' + id), removeEventListener() {},
      appendChild(c) { c.parentNode = this; this.children.push(c); return c }, insertBefore(c) { return this.appendChild(c) },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c },
      remove() {}, contains() { return false }, closest() { return null }, querySelector() { return null }, querySelectorAll() { return [] },
      focus() { doc.activeElement = this; fire('doc', 'focusin', { target: this }); fire('el:' + id, 'focus', {}) },
      blur() { if (doc.activeElement === this) { doc.activeElement = doc.body; fire('el:' + id, 'blur', {}); fire('doc', 'focusout', { target: this }) } },
      getBoundingClientRect() { return rect(this) },
    }
    return e
  }
  // Fixed elements are laid out in the layout viewport; client coordinates move with the scroll.
  function rect(e) {
    const icb = s.ios26 ? s.h - s.kb : s.h
    const st = e.style
    if (e === probe()) return box(0, -s.scrollY, 0, icb)
    if (e.id === 'app-container' || e.id === 'canvas') {
      const a = byId['app-container'].style
      return box(parseFloat(a.left) || 0, (parseFloat(a.top) || 0) - s.scrollY, parseFloat(a.width) || s.w, parseFloat(a.height) || s.h)
    }
    // position: fixed boxes laid out by top/right (the pill, the panel and its bubble).
    if (e.id === 'tm-toolbar' || e.id === 'tm-chat' || e.id === 'tm-chat-open') {
      const bw = e.id === 'tm-toolbar' ? 300 : (parseFloat(st.width) || 64)
      const bh = e.id === 'tm-toolbar' ? 56 : (parseFloat(st.height) || 60)
      return box(s.w - (parseFloat(st.right) || 0) - bw, (parseFloat(st.top) || 0) - s.scrollY, bw, bh)
    }
    return box(0, 0, 40, 40)
  }
  const box = (x, y, bw, bh) => ({ left: x, top: y, width: bw, height: bh, right: x + bw, bottom: y + bh, x, y })
  let probeEl = null
  const probe = () => probeEl
  const doc = {
    body: null, documentElement: { clientWidth: w, clientHeight: h, style: {} }, activeElement: null,
    get scrollingElement() { return scroller },
    addEventListener: on('doc'), removeEventListener() {},
    getElementById(id) {
      if (!byId[id]) byId[id] = el(id, id === 'tm-toolbar-text' ? 'INPUT' : id === 'canvas' ? 'CANVAS' : 'DIV')
      return byId[id]
    },
    createElement(tag) {
      const e = el('new-' + Math.random(), tag.toUpperCase())
      Object.defineProperty(e.style, 'cssText', { set(v) { if (/bottom:0/.test(v) && /top:0/.test(v)) probeEl = e }, get() { return '' } })
      return e
    },
    querySelector() { return null }, querySelectorAll() { return [] },
  }
  const scroller = { get scrollTop() { return s.scrollY }, set scrollTop(v) { s.scrollY = v; if (!v) s.vvTop = 0 }, scrollLeft: 0 }
  doc.body = el('body', 'BODY')
  doc.activeElement = doc.body
  const vv = {
    get height() { return s.vvH }, get width() { return s.w }, get offsetTop() { return s.vvTop }, offsetLeft: 0, scale: 1,
    addEventListener: on('vv'), removeEventListener() {},
  }
  const win = {
    get innerWidth() { return s.w }, get innerHeight() { return s.ios26 ? s.h - s.kb : s.h },
    get scrollX() { return 0 }, get scrollY() { return s.scrollY }, get pageYOffset() { return s.scrollY }, pageXOffset: 0,
    devicePixelRatio: 3, visualViewport: vv, location: { search: '' }, navigator: { userAgent: 'iPhone' },
    screen: { width: s.w, height: s.h },
    scrollTo(x, y) { s.scrollY = y; s.vvTop = 0; fire('win', 'scroll') },
    matchMedia: (q) => ({ matches: /coarse/.test(q) ? coarse : false, addEventListener() {}, addListener() {} }),
    addEventListener: on('win'), removeEventListener() {}, dispatchEvent() {},
    requestAnimationFrame(fn) { rafs.push(fn); return rafs.length },
    cancelAnimationFrame() {},
    setTimeout(fn, ms = 0) { timers.push({ at: now + ms, fn }); return timers.length },
    clearTimeout(i) { if (timers[i - 1]) timers[i - 1].fn = null },
    setInterval() { return 0 }, clearInterval() {},
    getComputedStyle: () => ({ paddingTop: '0', paddingRight: '0', paddingBottom: s.kb ? '34px' : '34px', paddingLeft: '0',
      columnGap: '6px', gap: '6px', borderLeftWidth: '0', borderRightWidth: '0' }),
    performance: { now: () => now }, Date, Math, JSON, Event: function (t) { this.type = t }, URLSearchParams,
    CUSTOM_PARAMETERS: {}, document: doc, console,
  }
  win.window = win
  win.navigator = win.navigator
  // Run frames and timers until nothing is left (bounded).
  function settle(ms = 1000) {
    const end = now + ms
    for (let guard = 0; guard < 400; guard++) {
      const r = rafs; rafs = []
      r.forEach((fn) => fn(now))
      const due = timers.filter((t) => t.fn && t.at <= now)
      due.forEach((t) => { const f = t.fn; t.fn = null; f() })
      if (now >= end && !rafs.length) break
      now += 16
    }
  }
  const ctx = vm.createContext(win)
  vm.runInContext(script('engine-setup'), ctx)
  vm.runInContext(script('tm-toolbar-script'), ctx)
  win.__tmToolbarOn = true
  fire('win', 'resize')
  settle()

  const input = doc.getElementById('tm-toolbar-text')
  return {
    s, win, doc, settle,
    stageH: () => parseFloat(byId['app-container'].style.height),
    stageW: () => parseFloat(byId['app-container'].style.width),
    // The pill's top and the open chat panel's lower edge on screen (visual viewport px from the top).
    barTopOnScreen: () => rect(byId['tm-toolbar']).top,
    panelBottomOnScreen: () => rect(byId['tm-chat']).bottom,
    panelOpen: () => byId['tm-chat'].classList.contains('tm-on'),
    bubbleShown: () => byId['tm-chat-open'].classList.contains('tm-on'),
    // Tap the minimized chat bubble (a phone starts with the panel minimized).
    openPanel() {
      fire('el:tm-chat-open', 'click', { preventDefault() {}, stopPropagation() {} })
      settle(200)
    },
    // Tap the chat box: focus, the keyboard slides up, then Safari scrolls to the field.
    typeInChat(kb = 340) {
      input.focus()
      s.kb = kb; s.vvH = s.h - kb
      fire('win', 'resize'); fire('vv', 'resize')
      settle(100)
      s.scrollY = kb; s.vvTop = kb // Safari's reveal scroll
      fire('vv', 'scroll')
      settle(1000)
    },
    closeKeyboard() {
      input.blur()
      s.kb = 0; s.vvH = s.h
      fire('win', 'resize'); fire('vv', 'resize')
      settle(1000)
    },
    turn(nw, nh, kb = s.kb) {
      s.w = nw; s.h = nh; s.kb = kb; s.vvH = nh - kb
      fire('win', 'resize'); fire('win', 'orientationchange'); fire('vv', 'resize')
      settle(1000)
    },
  }
}

for (const ios26 of [true, false]) {
  const tag = ios26 ? 'iOS 26' : 'older iOS'
  const p = page({ ios26 })
  const inset = 8 // the pill's inset from the frame's top on a phone-sized frame
  check(`${tag}: phone stage fills the window`, near(p.stageH(), 750) && near(p.stageW(), 390), `${p.stageW()}x${p.stageH()}`)
  check(`${tag}: toolbar pill at the frame's top`, near(p.barTopOnScreen(), inset, 1), p.barTopOnScreen())
  check(`${tag}: a phone starts with the chat minimized`, !p.panelOpen() && p.bubbleShown())
  p.openPanel()
  check(`${tag}: the bubble opens the panel`, p.panelOpen() && !p.bubbleShown())
  check(`${tag}: the open panel ends inside the frame`, p.panelBottomOnScreen() <= 750 - 34, p.panelBottomOnScreen())

  p.typeInChat(340)
  check(`${tag}: page is scrolled back to the top`, p.s.scrollY === 0 && p.s.vvTop === 0, `scrollY ${p.s.scrollY} offsetTop ${p.s.vvTop}`)
  check(`${tag}: stage keeps its height while typing`, near(p.stageH(), 750), p.stageH())
  check(`${tag}: visible strip ends at the keyboard`, near(p.win.__tmView.visBottom, 410), p.win.__tmView.visBottom)
  check(`${tag}: the panel's field ends above the keyboard`, p.panelBottomOnScreen() <= 410, p.panelBottomOnScreen())

  p.closeKeyboard()
  check(`${tag}: stage back to full height after the keyboard`, near(p.stageH(), 750), p.stageH())
  check(`${tag}: toolbar pill still at the frame's top`, near(p.barTopOnScreen(), inset, 1), p.barTopOnScreen())

  // Turn sideways and back with the keyboard closed: the stage follows the window.
  p.turn(750, 390)
  check(`${tag}: sideways stage takes the new width`, p.stageW() > 390, p.stageW())
  p.turn(390, 750)
  check(`${tag}: upright again after the turn`, near(p.stageH(), 750) && near(p.stageW(), 390), `${p.stageW()}x${p.stageH()}`)
  p.typeInChat(340)
  check(`${tag}: after a turn, typing still keeps the game in place`, near(p.stageH(), 750) && p.s.scrollY === 0 && p.panelBottomOnScreen() <= 410,
    `${p.stageH()} ${p.s.scrollY} ${p.panelBottomOnScreen()}`)
  // Turning with the keyboard up is a new width: the stage refits to it, never stays upright.
  p.turn(750, 390, 200)
  check(`${tag}: turning while typing refits to the new width at its full height`, p.stageW() > 390 && near(p.win.__tmView.stageH, 390), `${p.stageW()} ${p.win.__tmView.stageH}`)
  p.closeKeyboard()
  p.turn(390, 750)
  check(`${tag}: closing the keyboard after the turn keeps the pill at the top`, near(p.barTopOnScreen(), inset, 1) && p.panelOpen(), p.barTopOnScreen())
}

// A pinch zoom (Safari reports the zoomed box as innerWidth/innerHeight): the stage must not shrink
// into the zoomed box; it keeps its size until the page is back at scale 1.
{
  const p = page({ ios26: true })
  const vv = p.win.visualViewport
  vv.scale = 2
  p.s.w = 195; p.s.h = 375; p.s.vvH = 375
  p.win.dispatchEvent = () => {}
  p.turn(195, 375, 0)
  check('pinch zoom: stage keeps its size while zoomed', near(p.stageW(), 390) && near(p.stageH(), 750), `${p.stageW()}x${p.stageH()}`)
  vv.scale = 1
  p.turn(390, 750, 0)
  check('pinch zoom: stage still right after the zoom is undone', near(p.stageW(), 390) && near(p.stageH(), 750), `${p.stageW()}x${p.stageH()}`)
}

// A computer: no keyboard, no scroll, nothing changes on focus.
{
  const p = page({ w: 1440, h: 900, coarse: false, ios26: false })
  const before = [p.stageW(), p.stageH()]
  p.doc.getElementById('tm-toolbar-text').focus()
  p.settle(1000)
  check('computer: stage unchanged on focus', p.stageW() === before[0] && p.stageH() === before[1], `${before} -> ${p.stageW()},${p.stageH()}`)
  check('computer: page not scrolled', p.s.scrollY === 0)
}

console.log(`keyboard_viewport_test: ${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)

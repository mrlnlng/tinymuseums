// Reusable phone-scale checks for the Scale round 3 labs. Read-only: parses the test-hook console
// lines the game already prints (TM_PANEL / TM_FISH / TM_HUD) and never changes a game file.
//
// The game does not expose per-text-node rects or font sizes (see MISSING_HOOKS below); checks that
// need them say so instead of guessing. Checks that do have a hook report PASS/FAIL with the
// offending node names and numbers.
import { readFileSync, existsSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

export const MISSING_HOOKS = {
  texts: 'TM_PANEL text <id> "<text>" <x> <y> <w> <h> <px> (panels.gui_script L.ops) and ' +
    'TM_FISH text <node> "<text>" <x> <y> <w> <h> <px> (fishing.gui_script put_text)',
  scrollCue: 'TM_PANEL cue <kind> <visible> (a drawn scrollbar/fade node, so "scrollable but shows no cue" is provable)',
  image: 'TM_FISH image <node> <texture> <image> <x> <y> <w> <h> (texture px vs on-screen device px for every image node; only angler layers are exposed today)',
  ring: 'TM_FISH ring <segments> <texture|pie> (the gauge already prints its rect; it does not print how the stroke is made)',
}

export const num = (m, i) => Number(m[i])
export const last = (lines, re) => {
  for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m }
  return null
}
export const latest = (lines, prefix) => {
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].startsWith(prefix)) return lines[i]
  return null
}
const r4 = (arr) => ({ x: +arr[0].toFixed(2), y: +arr[1].toFixed(2), w: +arr[2].toFixed(2), h: +arr[3].toFixed(2) })
const fmt = (r) => r ? `${r.w.toFixed(1)}x${r.h.toFixed(1)} at ${r.x.toFixed(1)},${r.y.toFixed(1)}` : 'missing'
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

// --- hook parsers -----------------------------------------------------------------------------------

export function readPanel(lines) {
  const out = { hits: [], meta: {} }
  const card = last(lines, /TM_PANEL card (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/)
  if (card) out.card = r4([num(card, 1), num(card, 2), num(card, 3), num(card, 4)])
  const box = last(lines, /TM_PANEL scrollbox (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) content (-?[\d.]+)/)
  if (box) out.scrollbox = { ...r4([num(box, 1), num(box, 2), num(box, 3), num(box, 4)]), content: num(box, 5) }
  const scroll = last(lines, /TM_PANEL scroll (-?[\d.]+)/)
  if (scroll) out.scroll = num(scroll, 1)
  const screen = last(lines, /TM_PANEL screen (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/)
  if (screen) out.screen = { ox: num(screen, 1), oy: num(screen, 2), scale: num(screen, 3), H: num(screen, 4), W: num(screen, 5) }
  const show = last(lines, /TM_PANEL show (\S+)/)
  if (show) out.kind = show[1]
  for (const l of lines) {
    const m = /^TM_PANEL rect (\S+) (\S+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l)
    if (m) out.hits.push({ id: m[1], data: m[2] === '-' ? '' : m[2], rect: r4([num(m, 3), num(m, 4), num(m, 5), num(m, 6)]) })
  }
  return out
}

export function readFish(lines) {
  const out = { rects: {} }
  for (const l of lines) {
    const m = /^TM_FISH rect (\S+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l)
    if (m) out.rects[m[1]] = r4([num(m, 2), num(m, 3), num(m, 4), num(m, 5)])
  }
  const th = last(lines, /TM_FISH thumb phase=(\S+) u=([\d.]+) shrink=([\d.]+) ring=([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+) button=([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+) bait=([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+) pouch=(\d)/)
  if (th) out.thumb = { phase: th[1], u: num(th, 2), shrink: num(th, 3),
    ring: r4([num(th, 4), num(th, 5), num(th, 6), num(th, 7)]),
    button: r4([num(th, 8), num(th, 9), num(th, 10), num(th, 11)]),
    bait: r4([num(th, 12), num(th, 13), num(th, 14), num(th, 15)]), pouch: th[16] === '1' }
  const layout = last(lines, /TM_FISH layout phase=(\S+) touch=(\w+) bar=(\d+) w=([\d.]+) panel_y=([-\d.]+) panel_h=([-\d.]+) meter_y=([-\d.]+) meter_h=([-\d.]+)/)
  if (layout) out.layout = { phase: layout[1], touch: layout[2] === 'true', bar: layout[3] === '1', w: num(layout, 4),
    panel: { y: num(layout, 5), h: num(layout, 6) }, meter: { y: num(layout, 7), h: num(layout, 8) } }
  const ang = last(lines, /TM_FISH angler (\S+) look=(\S+) frame=([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+) shadow=([-\d.]+),([-\d.]+) paw=([-\d.]+),([-\d.]+)/)
  if (ang) out.angler = { art: ang[1], look: ang[2], frame: r4([num(ang, 3), num(ang, 4), num(ang, 5), num(ang, 6)]),
    shadow: { w: num(ang, 7), h: num(ang, 8) }, paw: { x: num(ang, 9), y: num(ang, 10) } }
  const layers = last(lines, /TM_FISH angler_layers kind=(\S+) costume=(\S+) bow=(\S+) top=(\S+) hat=(\w+) n=(\d+) layers=(\S*) first=(\S+) rect=([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)/)
  if (layers) out.layers = { kind: layers[1], n: num(layers, 6), names: (layers[7] || '').split(',').filter(Boolean),
    first: layers[8], rect: r4([num(layers, 9), num(layers, 10), num(layers, 11), num(layers, 12)]) }
  const card = last(lines, /TM_FISH card \S+ \S+ \S+ card=([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)( upright)?/)
  if (card) {
    const upright = card[5] && last(lines, /TM_FISH upright .* side=([-\d.]+)/)
    out.reveal = { card: r4([num(card, 1), num(card, 2), num(card, 3), num(card, 4)]),
      side: upright ? num(upright, 1) : 0 }
  }
  const ring = last(lines, /TM_FISH ring (\d+) (\S+)/)
  if (ring) out.ring = { vertices: num(ring, 1), kind: ring[2] }
  out.images = []
  for (const l of lines) {
    const m = /^TM_FISH image (\S+) (\S+) (\S+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l)
    if (m) out.images.push({ name: m[1], texture: m[2], image: m[3], rect: r4([num(m, 4), num(m, 5), num(m, 6), num(m, 7)]) })
  }
  return out
}

export function readFishCardNodes(lines, canvas) {
  const nodes = {}
  for (const line of lines) {
    const m = /^TM_FISH card_node (\w+) ([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)$/.exec(line)
    if (!m) continue
    nodes[m[1]] = {
      rect: { x: canvas.x + num(m, 2) * canvas.width, y: canvas.y + num(m, 3) * canvas.height,
        w: num(m, 4) * canvas.width, h: num(m, 5) * canvas.height },
      colour: [num(m, 6), num(m, 7), num(m, 8)],
    }
  }
  return nodes
}

// The last complete TM_FISH text block (printed once per changed frame by fishing.gui_script's
// flush_text_probe). Rects are layout px, like TM_FISH rect; runChecks scales them to real CSS px.
export function readFishTexts(lines) {
  const begin = lines.lastIndexOf('TM_FISH text_begin')
  if (begin < 0) return null
  const out = []
  for (let i = begin + 1; i < lines.length; i++) {
    if (lines[i] === 'TM_FISH text_end') break
    const m = /^TM_FISH text (\S+) "(.*)" (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)$/.exec(lines[i])
    if (m) out.push({ name: m[1], text: m[2], rect: r4([num(m, 3), num(m, 4), num(m, 5), num(m, 6)]), px: num(m, 7) })
  }
  return out
}

// --- geometry (mirrors pure lua/pondview.lua and lua/screen_scale.lua; no Defold calls) ---------------

export const POND_ASPECT = 2995 / 2023
export const POSE = { right: 0.207, bottom: 0.82, height: 0.3 }
export const STAGE = { w: 1668 * POND_ASPECT, h: 1668 }
export const SPRITE = { w: 380, h: 552 }
export const RIG = { aspect: 1520 / 2214, sprite_scale: 2214 / 1914, feet: (2162 - 48) / 2214 }
export const BUCKET = { x: 0.9, bottom: 0.865, height: 0.2, aspect: 777 / 774 }

export function bucketBox() {
  const w = BUCKET.height * BUCKET.aspect / POND_ASPECT
  return { x: BUCKET.x - w / 2, y: BUCKET.bottom - BUCKET.height, w, h: BUCKET.height }
}
export const box = (world, b) => ({ x: world.x + b.x * world.w, y: world.y + b.y * world.h, w: b.w * world.w, h: b.h * world.h })

// lua/pondview.lua M.world for a landscape (non-portrait) view.
export function pondWorld(W, H, controls) {
  const a = POND_ASPECT
  const frame_w = Math.min(W, H * 1.2 * a, (H - (controls ?? 124)) / 0.8 * 1.2 * a)
  const frame_h = frame_w / (1.2 * a)
  const shift = frame_w / 1.2 * 0.11
  const frame_top = Math.min((H - frame_h) * 0.5, H - (controls ?? 124) - frame_h * 0.8)
  const w = frame_w / 1.2
  return { x: W - w - shift, y: frame_top - frame_h * 0.07, w, h: w / a }
}
export function anglerFrame(world) {
  const bw = POSE.height * (STAGE.h / STAGE.w) * (SPRITE.w / SPRITE.h)
  const b = { x: POSE.right - bw, y: POSE.bottom - POSE.height, w: bw, h: POSE.height }
  const boxPx = box(world, b)
  const h = boxPx.h * RIG.sprite_scale
  const w = h * (RIG.aspect / (world.w / world.h))
  return { x: boxPx.x + boxPx.w / 2 - w / 2, y: boxPx.y + boxPx.h - h * RIG.feet, w, h }
}
// The scale a fishing layout px uses on this window (ScreenScale.decide): a sideways phone is a
// 600-tall virtual screen shrunk into the visible CSS box.
export function layoutShrink(w, h, touch) {
  return touch && w > h && h < 600 ? Math.max(0.45, h / 600) : 1
}
export function panelBoost(shrink) { return Math.max(1, 0.7 / shrink) }

// --- checks -----------------------------------------------------------------------------------------

function row(id, title, status, detail, offenders = []) { return { id, title, status, detail, offenders } }

// Text nodes are not exposed. If a lab ever passes texts, the real check runs; otherwise the check
// fails with the exact hook that is missing (an unverified requirement is not a pass).
export function checkTexts({ texts, viewport }) {
  if (!texts || !texts.length) {
    return row('text-overlap', 'text does not overlap text or a button', 'FAIL',
      `HOOK MISSING: ${MISSING_HOOKS.texts}`, [])
  }
  const bad = []
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const area = overlap(texts[i].rect, texts[j].rect)
      if (area > 4) bad.push(`${texts[i].name} ∩ ${texts[j].name} ${area.toFixed(1)} px² (${fmt(texts[i].rect)} / ${fmt(texts[j].rect)})`)
    }
  }
  return row('text-overlap', 'text does not overlap text or a button', bad.length ? 'FAIL' : 'PASS',
    bad.length ? `${bad.length} overlapping text pairs` : `${texts.length} text nodes clear`, bad)
}

// Static font-size audit: the runtime font px and text rects are not exposed, but every painter call
// in the two pond scripts is. Returns the text calls drawn below `min` design px.
export function scanFontSizes(files, min = 12) {
  const hits = []
  for (const file of files) {
    if (!existsSync(file)) continue
    const src = readFileSync(file, 'utf8')
    const lines = src.split('\n')
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n]
      for (const call of ['p:text(', 'Painter:text(', 'p:rich(', 'put_text(']) {
        let at = line.indexOf(call)
        while (at >= 0) {
          const start = at + call.length
          let depth = 1, i = start, args = [], cur = ''
          for (; i < line.length && depth > 0; i++) {
            const ch = line[i]
            if (ch === '(') { depth++; cur += ch } else if (ch === ')') { depth--; if (depth === 0) { args.push(cur); break } cur += ch } else if (ch === ',' && depth === 1) { args.push(cur); cur = '' } else cur += ch
          }
          // put_text(self, n, s, x, y, px, wrap); p:text(s, x, y, px, o); p:rich(parts, x, y, px, o).
          const idx = call === 'put_text(' ? 5 : 3
          const a = (args[idx] || '').trim()
          if (/^[\d.*+\/\s]+$/.test(a) && !/[a-zA-Z]/.test(a)) {
            let v = NaN
            try { v = Function(`"use strict";return (${a})`)() } catch {}
            if (Number.isFinite(v) && v < min) hits.push({ file: file.replace(/^.*\/apps\/visitor-defold\//, ''), line: n + 1, px: +v.toFixed(2), expr: a, text: line.trim().slice(0, 110) })
          }
          at = line.indexOf(call, at + call.length)
        }
      }
    }
  }
  return hits
}

export function checkMinText({ texts, files, min = 12 }) {
  if (texts && texts.length) {
    const bad = texts.filter((t) => (t.px || 0) < min).map((t) => `${t.name} ${t.px} px (${fmt(t.rect)})`)
    return row('min-text', `text at least ${min} CSS px`, bad.length ? 'FAIL' : 'PASS',
      bad.length ? `${bad.length} labels below ${min} px` : `${texts.length} labels at or above ${min} px`, bad)
  }
  const hits = scanFontSizes(files, min)
  const sample = hits.slice(0, 8).map((h) => `${h.file}:${h.line} ${h.expr} = ${h.px} px`)
  return row('min-text', `text at least ${min} CSS px`, hits.length ? 'FAIL' : 'PASS',
    `HOOK MISSING: ${MISSING_HOOKS.texts}; static painter audit found ${hits.length} call(s) below ${min} px` +
    (hits.length ? ` (e.g. ${sample.join('; ')})` : ''), sample)
}

export function checkClipped({ screen, panel, fish, viewport, texts }) {
  const bad = []
  if (panel && panel.card) {
    const card = panel.card
    for (const h of panel.hits) {
      if (h.id === 'scrim' || h.id === 'card' || h.id === 'sign') continue
      const r = h.rect
      const out = r.x < card.x - 0.5 || r.y < card.y - 0.5 || r.x + r.w > card.x + card.w + 0.5 || r.y + r.h > card.y + card.h + 0.5
      if (out) bad.push(`${h.id}${h.data ? ':' + h.data : ''} ${fmt(r)} outside card ${fmt(card)}`)
    }
    if (panel.scrollbox && panel.scrollbox.content > panel.scrollbox.h + 0.5) {
      // Scrollable: clipping inside the body is allowed. A visible cue is not exposed.
      // (reported in detail, not as a failure of this check)
    }
  } else if (fish) {
    for (const [name, r] of Object.entries(fish.rects)) {
      if (r.x < -0.5 || r.y < -0.5 || r.x + r.w > viewport.w + 0.5 || r.y + r.h > viewport.h + 0.5) bad.push(`${name} ${fmt(r)} outside view ${viewport.w}x${viewport.h}`)
    }
    if (fish.thumb) for (const [name, r] of Object.entries({ ring: fish.thumb.ring, button: fish.thumb.button, bait: fish.thumb.bait })) {
      if (r.x < -0.5 || r.y < -0.5 || r.x + r.w > viewport.w + 0.5 || r.y + r.h > viewport.h + 0.5) bad.push(`${name} ${fmt(r)} outside view ${viewport.w}x${viewport.h}`)
    }
    if (fish.reveal && fish.reveal.card) {
      const { card, side } = fish.reveal
      const scale = fish.layout ? viewport.w / (fish.layout.w + 2 * side) : 1
      const c = { x: (card.x + side) * scale, y: card.y * scale, w: card.w * scale, h: card.h * scale }
      if (c.x < 8 || c.y < 8 || c.x + c.w > viewport.w - 8 || c.y + c.h > viewport.h - 8) bad.push(`catch card ${fmt(c)} outside view less 8 px`)
    }
  }
  const detail = bad.length ? `${bad.length} exposed box(es) outside their panel/view`
    : (panel && panel.scrollbox && panel.scrollbox.content > panel.scrollbox.h + 0.5
      ? `exposed boxes inside; body scrolls ${panel.scrollbox.content.toFixed(0)} px > ${panel.scrollbox.h.toFixed(0)} px view (cue ${MISSING_HOOKS.scrollCue})`
      : 'exposed boxes inside; text-level clipping needs the missing text hook')
  return row('clipped', 'text/button outside its panel and the panel not scrollable', bad.length ? 'FAIL' : 'PASS', detail, bad)
}

export function checkTargets({ panel, fish, viewport, min = 44, touch = true }) {
  const bad = [], seen = []
  if (panel) {
    for (const h of panel.hits) {
      if (h.id === 'scrim' || h.id === 'card' || h.id === 'sign') continue
      seen.push(h.id)
      if (h.rect.w + 0.5 < min || h.rect.h + 0.5 < min) bad.push(`${h.id}${h.data ? ':' + h.data : ''} ${fmt(h.rect)} < ${min}`)
    }
  }
  if (fish) {
    const list = { ...fish.rects }
    if (fish.thumb) Object.assign(list, { ring: fish.thumb.ring, button: fish.thumb.button, bait: fish.thumb.bait })
    for (const [name, r] of Object.entries(list)) {
      if (['bar', 'reel', 'summary', 'settings', 'close_icon'].includes(name)) continue // decorative / child icon, not a target
      seen.push(name)
      if (r.w + 0.5 < min || r.h + 0.5 < min) bad.push(`${name} ${fmt(r)} < ${min}`)
    }
  }
  if (!touch) return row('min-target', `tap targets at least ${min} CSS px (mouse window: rule not applicable)`, 'PASS',
    `mouse window: ${min} px tap rule not applied; ${seen.length} controls measured`, [])
  return row('min-target', `tap targets at least ${min} CSS px`, bad.length ? 'FAIL' : 'PASS',
    bad.length ? `${bad.length} of ${seen.length} targets below ${min} px` : `${seen.length} targets at or above ${min} px`, bad)
}

export function checkPanelInView({ panel, fish, viewport, margin = 8 }) {
  const bad = []
  const inside = (name, r) => {
    if (r.x < margin - 0.5 || r.y < margin - 0.5 || r.x + r.w > viewport.w - margin + 0.5 || r.y + r.h > viewport.h - margin + 0.5) {
      bad.push(`${name} ${fmt(r)} outside ${viewport.w}x${viewport.h} less ${margin} px`)
    }
  }
  if (panel) {
    if (panel.card) inside('card', panel.card)
    // The sign is the full-page scrim; the card is the panel.
  } else if (fish) {
    for (const [name, r] of Object.entries(fish.rects)) if (!['bar', 'reel'].includes(name)) inside(name, r)
    if (fish.thumb) inside('button', fish.thumb.button)
  }
  return row('panel-in-view', `every panel inside the visible area with ${margin} px margin`, bad.length ? 'FAIL' : 'PASS',
    bad.length ? `${bad.length} panel(s) outside the ${margin} px margin` : 'inside the 8 px margin', bad)
}

export function checkFraming({ fish, viewport, dpr }) {
  const s = fish && fish.thumb ? fish.thumb.shrink : layoutShrink(viewport.w, viewport.h, viewport.touch !== false)
  const lw = viewport.w / s, lh = viewport.h / s
  const controls = 124 * panelBoost(s)
  const world = pondWorld(lw, lh, controls)
  const bear = anglerFrame(world)
  const bucket = box(world, bucketBox())
  const S = (r) => ({ x: r.x * s, y: r.y * s, w: r.w * s, h: r.h * s })
  const worldCss = S(world), bearCss = S(bear), bucketCss = S(bucket)
  const union = {
    x: Math.min(worldCss.x, bearCss.x), y: Math.min(worldCss.y, bearCss.y),
    w: Math.max(worldCss.x + worldCss.w, bearCss.x + bearCss.w) - Math.min(worldCss.x, bearCss.x),
    h: Math.max(worldCss.y + worldCss.h, bearCss.y + bearCss.h) - Math.min(worldCss.y, bearCss.y),
  }
  const centre = (union.x + union.w / 2) / viewport.w
  const leftBand = union.x / viewport.w
  const rightBand = (viewport.w - union.x - union.w) / viewport.w
  const empty = Math.max(leftBand, rightBand)
  const action = fish && (fish.rawRects.action || (fish.rawThumb && fish.rawThumb.button))
  const actionCss = action ? S(action) : null
  const bad = []
  if (centre < 0.4 || centre > 0.6) bad.push(`bear+pond centre ${(centre * 100).toFixed(1)}% of width (want 40-60%)`)
  if (empty > 0.3) bad.push(`empty band ${(empty * 100).toFixed(1)}% of width on the ${leftBand >= rightBand ? 'left' : 'right'} (want <=30%)`)
  if (actionCss) {
    for (const [name, r] of [['pond box', worldCss], ['bucket', bucketCss]]) {
      const a = overlap(actionCss, r)
      if (a > 0.5) bad.push(`action ${fmt(actionCss)} overlaps ${name} ${fmt(r)} by ${a.toFixed(0)} px²`)
    }
  } else bad.push('action rect not exposed (TM_FISH rect action / TM_FISH thumb button)')
  return row('fishing-framing', 'bear+pond centred, no wide empty band, action clear of pond/bucket', bad.length ? 'FAIL' : 'PASS',
    `bear ${fmt(bearCss)} pond ${fmt(worldCss)} union ${fmt(union)} centre ${(centre * 100).toFixed(1)}% left band ${(leftBand * 100).toFixed(1)}%` +
    (actionCss ? ` action ${fmt(actionCss)}` : ''), bad)
}

// The gauge is a pie annulus with 128 perimeter vertices; every image node the thumb dock exposes is
// compared with the device pixels it covers.
export function checkSharpness({ canvas, fish, viewport, dpr, atlasDir, phase = 'idle' }) {
  const bad = [], notes = []
  if (canvas) {
    const wantW = Math.round(canvas.cssW * dpr), wantH = Math.round(canvas.cssH * dpr)
    // The browser rounds a fractional CSS box down; one device pixel is the engine's own rounding, not
    // a blurry canvas.
    if (Math.abs(canvas.width - wantW) > 1 || Math.abs(canvas.height - wantH) > 1) bad.push(`canvas backing ${canvas.width}x${canvas.height} != CSS ${canvas.cssW}x${canvas.cssH} x DPR ${dpr} (${wantW}x${wantH})`)
  } else bad.push('canvas backing size not measured')
  // The angler base image (TM_FISH angler) and every image node the thumb dock exposes (TM_FISH image)
  // are compared with the device pixels they cover.
  if (fish && fish.angler && atlasDir) {
    const path = join(atlasDir, fish.angler.art + '.png')
    if (existsSync(path)) {
      const b = readFileSync(path) // PNG header: width at 16, height at 20.
      const px = { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
      const needW = fish.angler.frame.w * dpr, needH = fish.angler.frame.h * dpr
      if (px.w + 0.5 < needW || px.h + 0.5 < needH) bad.push(`${fish.angler.art} texture ${px.w}x${px.h} < on-screen ${needW.toFixed(0)}x${needH.toFixed(0)} device px`)
      else notes.push(`angler ${fish.angler.art} texture ${px.w}x${px.h} >= ${needW.toFixed(0)}x${needH.toFixed(0)} device px`)
    } else bad.push(`angler texture ${fish.angler.art}.png not found in ${atlasDir}`)
  } else if (fish) bad.push('angler frame not exposed (TM_FISH angler) — texture comparison skipped')
  // Gauge ring: the game now draws a pie annulus with 128 perimeter vertices (TM_FISH ring). A texture
  // ring or a box-segment ring fails.
  if (!fish) return row('sharpness', 'canvas = CSS x DPR; textures >= on-screen device px; rings not box segments', bad.length ? 'FAIL' : 'PASS',
    `canvas ${canvas ? canvas.width + 'x' + canvas.height : '?'} for ${viewport.w}x${viewport.h} @${dpr}x; panel image textures not exposed (${MISSING_HOOKS.image})`, bad)
  if (!fish.ring) bad.push(`gauge ring not exposed (${MISSING_HOOKS.ring})`)
  else if (fish.ring.kind !== 'pie' || fish.ring.vertices < 64) {
    bad.push(`gauge ring ${fmt(fish.thumb && fish.thumb.ring)} is ${fish.ring.vertices}-vertex ${fish.ring.kind} (want a 64+ vertex pie)`)
  } else notes.push(`gauge ${fish.ring.vertices}-vertex pie`)
  // Every image node the dock exposes: its atlas image's pixels must cover the screen pixels it draws on.
  if (!fish.images || !fish.images.length) bad.push(`image rects not exposed (${MISSING_HOOKS.image})`)
  else if (atlasDir) {
    const seen = new Set()
    for (const img of fish.images) {
      if (seen.has(img.image)) continue
      seen.add(img.image)
      const path = join(atlasDir, img.image + '.png')
      if (!existsSync(path)) { bad.push(`texture image ${img.image}.png not found in ${atlasDir}`); continue }
      const b = readFileSync(path)
      const px = { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
      for (const used of fish.images.filter((i) => i.image === img.image)) {
        const needW = used.rect.w * dpr, needH = used.rect.h * dpr
        if (px.w + 0.5 < needW || px.h + 0.5 < needH) {
          bad.push(`${used.name} ${img.image} texture ${px.w}x${px.h} < on-screen ${needW.toFixed(0)}x${needH.toFixed(0)} device px`)
        } else notes.push(`${used.name} ${img.image} ${px.w}x${px.h} >= ${needW.toFixed(0)}x${needH.toFixed(0)}`)
      }
    }
  }
  return row('sharpness', 'canvas = CSS x DPR; textures >= on-screen device px; rings not box segments', bad.length ? 'FAIL' : 'PASS',
    `canvas ${canvas ? canvas.width + 'x' + canvas.height : '?'} for ${viewport.w}x${viewport.h} @${dpr}x` +
    (notes.length ? '; ' + notes.join('; ') : ''), bad)
}

// Run every check for one captured screen.
export function runChecks({ screen, w, h, dpr, touch = true, lines, canvas, texts, atlasDir }) {
  const viewport = { w, h, touch }
  const panel = screen.startsWith('panel:') ? readPanel(lines) : null
  const fish = screen === 'fishing' ? readFish(lines) : null
  // The fishing text/image blocks are parsed from the same console lines when the caller does not pass
  // texts explicitly; both are printed in layout px and converted to real CSS px below.
  const textList = texts && texts.length ? texts : (screen === 'fishing' ? readFishTexts(lines) : texts)
  // Convert fishing layout rects to real CSS px once (the game prints them in the 600-tall base space).
  if (fish && fish.thumb) {
    const s = fish.thumb.shrink
    fish.rawRects = {}
    for (const k of Object.keys(fish.rects)) fish.rawRects[k] = { ...fish.rects[k] }
    fish.rawThumb = { ring: { ...fish.thumb.ring }, button: { ...fish.thumb.button }, bait: { ...fish.thumb.bait } }
    for (const k of Object.keys(fish.rects)) fish.rects[k] = { x: fish.rects[k].x * s, y: fish.rects[k].y * s, w: fish.rects[k].w * s, h: fish.rects[k].h * s }
    for (const k of ['ring', 'button', 'bait']) fish.thumb[k] = { x: fish.thumb[k].x * s, y: fish.thumb[k].y * s, w: fish.thumb[k].w * s, h: fish.thumb[k].h * s }
    if (fish.angler) fish.angler.frame = { x: fish.angler.frame.x * s, y: fish.angler.frame.y * s, w: fish.angler.frame.w * s, h: fish.angler.frame.h * s }
    for (const img of fish.images || []) img.rect = { x: img.rect.x * s, y: img.rect.y * s, w: img.rect.w * s, h: img.rect.h * s }
    for (const t of textList || []) { t.rect = { x: t.rect.x * s, y: t.rect.y * s, w: t.rect.w * s, h: t.rect.h * s }; t.px = t.px * s }
  }
  const files = [join(atlasDir || '', '../../lua/pondpanels.lua'), join(atlasDir || '', '../../main/pond/fishing.gui_script')]
  const rows = [
    checkTexts({ texts: textList, viewport }),
    checkClipped({ screen, panel, fish, viewport, texts: textList }),
    checkMinText({ texts: textList, files }),
    checkTargets({ panel, fish, viewport, touch }),
    checkPanelInView({ panel, fish, viewport }),
  ]
  if (fish) rows.push(checkFraming({ fish, viewport, dpr }))
  rows.push(checkSharpness({ canvas, fish, viewport, dpr, atlasDir, phase: (fish && fish.layout && fish.layout.phase) || 'idle' }))
  return rows
}

export function printChecks(rows, label = '') {
  if (label) console.log(`\n--- checks ${label} ---`)
  for (const r of rows) {
    console.log(`${r.status} ${r.id}: ${r.title} — ${r.detail}`)
    for (const o of r.offenders.slice(0, 8)) console.log(`     - ${o}`)
    if (r.offenders.length > 8) console.log(`     - … ${r.offenders.length - 8} more`)
  }
  return rows
}

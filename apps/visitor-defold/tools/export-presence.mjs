// The presence interface art for main/presence/presence.atlas, at 3x, from the web player's own shapes
// and colours (styles/museum.css .visitor-tag, .visitor-bubble; styles/globals.css .chat-toggle,
// .chat-count, .chat-dock; ChatButton.tsx's icon).
// Run from anywhere: node apps/visitor-defold/tools/export-presence.mjs
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(app, 'assets/presence')
mkdirSync(out, { recursive: true })
const WALL = '#fff1d2', INK = '#6d402e', PLAQUE = '#f3ddba', SCRIPT = '#c22252', PINK = '#ffa1bd', PINK_DEEP = '#f98aab'

const art = {
  // .visitor-tag: rgb(255 241 210 / 0.9), a 1.5 px --plaque border, fully round; sliced 9 ways (30 px).
  tag: `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60">
    <rect x="0.75" y="0.75" width="58.5" height="58.5" rx="29.25" fill="rgb(255,241,210)" fill-opacity="0.9" stroke="${PLAQUE}" stroke-width="4.5"/></svg>`,
  // .visitor-bubble: --wall with a 2 px --ink border and 14 px corners; sliced 9 ways (45 px).
  bubble: `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120">
    <rect x="3" y="3" width="114" height="114" rx="39" fill="${WALL}" stroke="${INK}" stroke-width="6"/></svg>`,
  // .visitor-bubble::after: a 10 px square turned 45 degrees, bordered right and bottom, its centre 2 px
  // above the bubble's bottom edge. Drawn on a 54 px canvas centred on the square.
  tail: `<svg xmlns="http://www.w3.org/2000/svg" width="54" height="54" viewBox="-27 -27 54 54">
    <g transform="rotate(45)"><rect x="-15" y="-15" width="30" height="30" fill="${WALL}"/>
    <path d="M15 -15 V15 H-15" fill="none" stroke="${INK}" stroke-width="6"/></g></svg>`,
  // .chat-dock .chat-toggle: a 56 px cream disc with a 3 px cream ring and a soft shadow (0 2px 10px
  // rgb(0 0 0 / 0.35)), the pink chat icon on it. The canvas is 92 px square, the disc at its centre.
  chat: `<svg xmlns="http://www.w3.org/2000/svg" width="276" height="276" viewBox="-18 -18 92 92">
    <defs><filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
    <mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="75" height="75"><rect width="75" height="75" fill="white"/>
      <path d="M17,18 H42 A7,7 0 0 1 49,25 V35 A7,7 0 0 1 42,42 H28 L20,49 L21,42 H17 A7,7 0 0 1 10,35 V25 A7,7 0 0 1 17,18z" fill="black"/>
      <path d="M34,32 H58 A7,7 0 0 1 65,39 V48 A7,7 0 0 1 58,55 H56 L57,62 L49,55 H34 A7,7 0 0 1 27,48 V39 A7,7 0 0 1 34,32z" fill="black" stroke="white" stroke-width="3.5"/></mask></defs>
    <circle cx="28" cy="30" r="31" fill="black" fill-opacity="0.35" filter="url(#s)"/>
    <circle cx="28" cy="28" r="31" fill="${WALL}"/>
    <g transform="scale(${56 / 75})"><circle cx="37.5" cy="37.5" r="37.5" fill="${SCRIPT}" mask="url(#m)"/></g></svg>`,
  // .chat-count: --pink-deep with a 2 px --wall border, fully round, 21 px tall; sliced 9 ways (31 px).
  count: `<svg xmlns="http://www.w3.org/2000/svg" width="63" height="63">
    <rect x="3" y="3" width="57" height="57" rx="28.5" fill="${PINK_DEEP}" stroke="${WALL}" stroke-width="6"/></svg>`,
  // .chat-panel: --wall with a 2 px --plaque border and 18 px corners; sliced 9 ways (54 px).
  panel: `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144">
    <rect x="3" y="3" width="138" height="138" rx="51" fill="${WALL}" stroke="${PLAQUE}" stroke-width="6"/></svg>`,
  // .chat-input: #fff8e8 with a 1.5 px --plaque border, fully round, 44 px tall; sliced 9 ways (66 px).
  field: `<svg xmlns="http://www.w3.org/2000/svg" width="132" height="132">
    <rect x="2.25" y="2.25" width="127.5" height="127.5" rx="63.75" fill="#fff8e8" stroke="${PLAQUE}" stroke-width="4.5"/></svg>`,
  // .chat-send: --pink, fully round, 44 px tall.
  send: `<svg xmlns="http://www.w3.org/2000/svg" width="132" height="132"><rect width="132" height="132" rx="66" fill="${PINK}"/></svg>`,
  // .chat-mute: no fill, a 1.5 px --plaque border, fully round, 36 px tall; sliced 9 ways (54 px).
  outline: `<svg xmlns="http://www.w3.org/2000/svg" width="108" height="108">
    <rect x="2.25" y="2.25" width="103.5" height="103.5" rx="51.75" fill="none" stroke="${PLAQUE}" stroke-width="4.5"/></svg>`,
  // .walk-alone-track: 38 x 22, --surround with a 2 px --plaque border, fully round; on, --pink-deep.
  track: `<svg xmlns="http://www.w3.org/2000/svg" width="114" height="66">
    <rect x="3" y="3" width="108" height="60" rx="30" fill="#e3d2b6" stroke="${PLAQUE}" stroke-width="6"/></svg>`,
  'track-on': `<svg xmlns="http://www.w3.org/2000/svg" width="114" height="66">
    <rect x="3" y="3" width="108" height="60" rx="30" fill="${PINK_DEEP}" stroke="${PINK_DEEP}" stroke-width="6"/></svg>`,
  // .chat-input:focus-visible: a 2 px --script outline 1 px outside the box; 50 px tall at 3x, sliced 75.
  ring: `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150">
    <rect x="3" y="3" width="144" height="144" rx="72" fill="none" stroke="${SCRIPT}" stroke-width="6"/></svg>`,
  // .walk-alone-knob: 14 px, #fff8e8, shadow 0 1px 2px rgb(109 64 46 / 0.3); on a 24 px canvas.
  knob: `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="-12 -12 24 24">
    <defs><filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1"/></filter></defs>
    <circle cy="1" r="7" fill="${INK}" fill-opacity="0.3" filter="url(#s)"/><circle r="7" fill="#fff8e8"/></svg>`,
}

// The player card (museum.css .player-card*): its body and tail, the door button (lit, unlit), the glow
// its door pulses with, a heart, and the window onto each wallpaper (closed: filtered dark).
const CARD = '#fbf4e6', SHADOW = 'rgb(58,29,18)'
// .player-card: radius 18, shadow 0 3px 8px rgb(58 29 18 / 30%). 60 px of card in 12 px of shadow room.
art.card = `<svg xmlns="http://www.w3.org/2000/svg" width="252" height="252">
  <defs><filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="12"/></filter></defs>
  <rect x="36" y="45" width="180" height="180" rx="54" fill="${SHADOW}" fill-opacity="0.3" filter="url(#s)"/>
  <rect x="36" y="36" width="180" height="180" rx="54" fill="${CARD}"/></svg>`
// ::after: a 20 x 10 triangle under the card.
art['card-tail'] = `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30"><path d="M0 0H60L30 30z" fill="${CARD}"/></svg>`
// .player-card-door: 42 px, 3.5 px #fbeee0 border, shadow 0 2px 5px; the icon fills its 35 px inside.
const door = (bg, frame, leaf, knob) => `<svg xmlns="http://www.w3.org/2000/svg" width="162" height="162" viewBox="-27 -27 54 54">
  <defs><filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.5"/></filter></defs>
  <circle cy="2" r="21" fill="${SHADOW}" fill-opacity="0.3" filter="url(#s)"/>
  <circle r="19.25" fill="${bg}" stroke="#fbeee0" stroke-width="3.5"/>
  <svg x="-17.5" y="-17.5" width="35" height="35" viewBox="-12 -14 24 26"><path d="M-7 10v-17a7 7 0 0 1 14 0v17z" fill="${frame}"/>
  <path d="M-7 10v-17a7 7 0 0 1 7-7v26z" fill="${leaf}"/><circle cx="3.5" cy="2" r="1.3" fill="${knob}"/></svg></svg>`
art['door-open'] = door(SCRIPT, '#fbeee0', '#ffd27a', SCRIPT)
art['door-shut'] = door('#b8a497', '#8a6a58', '#8a6a58', '#fbeee0')
// player-card-glow: a 5 px rgb(255 217 138 / 55%) ring about the 42 px door at the pulse's height.
art['door-glow'] = `<svg xmlns="http://www.w3.org/2000/svg" width="156" height="156" viewBox="-26 -26 52 52">
  <circle r="26" fill="rgb(255,217,138)" fill-opacity="0.55"/></svg>`
// The heart the hearts line shows at 13 px: drawn white, tinted full or empty.
art.heart = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="21" viewBox="0 0 24 21">
  <path d="M12 21C5 15 0 11 0 6A6 6 0 0 1 12 3A6 6 0 0 1 24 6C24 11 19 15 12 21z" fill="#fff"/></svg>`

for (const [name, svg] of Object.entries(art)) {
  await sharp(Buffer.from(svg)).png().toFile(join(out, `${name}.png`))
  console.log(`assets/presence/${name}.png`)
}

// .player-card-window: 50 x 58, a 3 px #b5552f border, radius 25 25 4 4, the wallpaper at 140% of its width,
// centred and repeated, over #f3e3c7. Closed: no wallpaper, #6b4225, brightness(0.55) sepia(0.4).
const WIN_W = 150, WIN_H = 174
const shape = (inset) => {
  const r = 75 - inset, b = 12 - inset, w = WIN_W - 2 * inset, h = WIN_H - 2 * inset
  return `M${inset} ${inset + r}A${r} ${r} 0 0 1 ${inset + r} ${inset}H${inset + w - r}A${r} ${r} 0 0 1 ${inset + w} ${inset + r}V${inset + h - b}`
    + `A${b} ${b} 0 0 1 ${inset + w - b} ${inset + h}H${inset + b}A${b} ${b} 0 0 1 ${inset} ${inset + h - b}z`
}
function filtered(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) * 0.55)
  const a = 0.4
  const R = (0.393 + 0.607 * (1 - a)) * r + (0.769 - 0.769 * (1 - a)) * g + (0.189 - 0.189 * (1 - a)) * b
  const G = (0.349 - 0.349 * (1 - a)) * r + (0.686 + 0.314 * (1 - a)) * g + (0.168 - 0.168 * (1 - a)) * b
  const B = (0.272 - 0.272 * (1 - a)) * r + (0.534 - 0.534 * (1 - a)) * g + (0.131 + 0.869 * (1 - a)) * b
  return '#' + [R, G, B].map((v) => Math.round(Math.min(255, v)).toString(16).padStart(2, '0')).join('')
}
const outline = (border) => `<path d="${shape(4.5)}" fill="none" stroke="${border}" stroke-width="9"/>`
const frame = (fill, border) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIN_W}" height="${WIN_H}">
  <path d="${shape(0)}" fill="${fill}"/>${outline(border)}</svg>`)
const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIN_W}" height="${WIN_H}"><path d="${shape(0)}" fill="#fff"/></svg>`)
await sharp(frame('#f3e3c7', '#b5552f')).png().toFile(join(out, 'window.png'))
await sharp(frame(filtered('#6b4225'), filtered('#b5552f'))).png().toFile(join(out, 'window-closed.png'))
console.log('assets/presence/window.png, window-closed.png')
for (const paper of ['cream', 'plaster', 'peach-stripes', 'pink-stripes', 'blue-floral', 'ornate']) {
  const source = join(app, `assets/room/wallpaper-${paper}.png`)
  const meta = await sharp(source).metadata()
  const tw = Math.round(WIN_W * 1.4), th = Math.max(1, Math.round((tw * meta.height) / meta.width))
  const tile = await sharp(source).resize(tw, th).png().toBuffer()
  // Centred, then repeated up and down to fill the pane.
  const first = Math.round((WIN_H - th) / 2)
  const layers = []
  for (let y = first - Math.ceil(first / th) * th; y < WIN_H; y += th) layers.push({ input: tile, left: Math.round((WIN_W - tw) / 2) + tw, top: y + th })
  const bed = await sharp({ create: { width: tw * 2 + WIN_W, height: WIN_H + 2 * th, channels: 4, background: '#f3e3c7' } })
    .composite(layers).png().toBuffer()
  const pane = await sharp(bed).extract({ left: tw, top: th, width: WIN_W, height: WIN_H })
    .composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
  const border = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIN_W}" height="${WIN_H}">${outline('#b5552f')}</svg>`)
  await sharp(pane).composite([{ input: border }]).png().toFile(join(out, `window-${paper}.png`))
  console.log(`assets/presence/window-${paper}.png`)
}

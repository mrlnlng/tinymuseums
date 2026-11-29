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

for (const [name, svg] of Object.entries(art)) {
  await sharp(Buffer.from(svg)).png().toFile(join(out, `${name}.png`))
  console.log(`assets/presence/${name}.png`)
}

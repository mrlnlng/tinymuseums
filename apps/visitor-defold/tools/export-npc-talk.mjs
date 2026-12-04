// The NPC talk box's paper pieces (out/npc-talk/mock.png), at 3x and 9-sliced in the GUI, so the box
// and its cards keep their rounded corners at any width. Run from anywhere:
//   node apps/visitor-defold/tools/export-npc-talk.mjs
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(app, 'assets/npc-talk')
mkdirSync(out, { recursive: true })
const sha = (buf) => createHash('sha256').update(buf).digest('hex')
const rows = []

async function svg(id, text, w, h, note) {
  const png = await sharp(Buffer.from(text), { density: 72 }).resize(w, h).png().toBuffer()
  writeFileSync(join(out, `${id}.png`), png)
  rows.push({ id, note, w, h, sha: sha(png) })
}

// The cream talk panel with its gold rim and soft shadow. The visible box starts 12 px in from the
// sheet (the shadow margin), with a 22 px radius; the GUI's 9-slice is 34 px so both survive scaling.
await svg('panel', `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="540" viewBox="0 0 240 180">
  <defs>
    <linearGradient id="paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffdf7"/><stop offset="1" stop-color="#fff8ec"/></linearGradient>
    <filter id="s" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="3.2"/></filter>
  </defs>
  <rect x="15" y="18" width="210" height="150" rx="23" fill="rgb(60,18,20)" fill-opacity="0.20" filter="url(#s)"/>
  <rect x="12" y="12" width="216" height="156" rx="22" fill="url(#paper)" stroke="#d6a448" stroke-width="3"/>
  <rect x="16.5" y="16.5" width="207" height="147" rx="18" fill="none" stroke="#ead7ab" stroke-width="1"/>
</svg>`, 720, 540, 'npc talk panel')

// The ID cards: white staff card and mint visitor ticket, both plain rounded stock (text is GUI text).
await svg('card-staff', `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="600" viewBox="0 0 160 200">
  <rect x="1" y="1" width="158" height="198" rx="11" fill="#fffdf5" stroke="#8b6351" stroke-width="2.5"/>
</svg>`, 480, 600, 'staff ID card stock')
await svg('card-visitor', `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="600" viewBox="0 0 160 200">
  <rect x="1" y="1" width="158" height="198" rx="11" fill="#d6eee4" stroke="#2e6e78" stroke-width="2.5"/>
</svg>`, 480, 600, 'visitor ticket stock')

// Raspbery and teal header bands, pink role pill, and the pale-pink portrait well with its gold rim.
await svg('head-rasp', `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="72" viewBox="0 0 160 24">
  <rect x="0" y="0" width="160" height="24" rx="8" fill="#7a1c3c"/>
</svg>`, 480, 72, 'staff card header')
await svg('head-teal', `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="72" viewBox="0 0 160 24">
  <rect x="0" y="0" width="160" height="24" rx="8" fill="#2e6e78"/>
</svg>`, 480, 72, 'visitor pass header')
await svg('pill', `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="54" viewBox="0 0 120 18">
  <rect x="0" y="0" width="120" height="18" rx="9" fill="#f1bccb"/>
</svg>`, 360, 54, 'staff role pill')
await svg('frame', `<svg xmlns="http://www.w3.org/2000/svg" width="330" height="300" viewBox="0 0 110 100">
  <rect x="1.25" y="1.25" width="107.5" height="97.5" rx="6" fill="#f4d4da" stroke="#d6a448" stroke-width="2.5"/>
</svg>`, 330, 300, 'staff portrait well')
await svg('ring', `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="360" viewBox="0 0 120 120">
  <circle cx="60" cy="60" r="57.5" fill="#fffdf5" stroke="#2e6e78" stroke-width="5"/>
</svg>`, 360, 360, 'visitor portrait ring')

// A clip for the card's top edge, a barcode, and the small marks: page dot, star, tap triangle.
await svg('clip', `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="66" viewBox="0 0 30 22">
  <rect x="1.25" y="1.25" width="27.5" height="19.5" rx="4" fill="#f7e6c8" stroke="#8b6351" stroke-width="2.5"/>
  <rect x="9" y="1.5" width="12" height="7" rx="3" fill="#fffdf5" stroke="#8b6351" stroke-width="1.5"/>
</svg>`, 90, 66, 'ID card clip')
{
  let bars = ''
  let x = 2
  // A fixed, plausible barcode: uneven bars and gaps, deterministic so the export is reproducible.
  for (let i = 0; x < 208; i++) {
    const w = [1.5, 2.5, 1, 3][i % 4]
    const gap = [1, 2, 1.5][i % 3]
    bars += `<rect x="${x}" y="0" width="${w}" height="20" fill="#3b2418"/>`
    x += w + gap
  }
  await svg('barcode', `<svg xmlns="http://www.w3.org/2000/svg" width="630" height="60" viewBox="0 0 210 20">${bars}</svg>`, 630, 60, 'staff card barcode')
}
await svg('dot', `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 12 12"><circle cx="6" cy="6" r="5" fill="#ffffff"/></svg>`, 36, 36, 'page dot (tinted)')
await svg('star', `<svg xmlns="http://www.w3.org/2000/svg" width="54" height="54" viewBox="0 0 18 18"><path d="M9 1.4 10.8 7.2 16.6 9 10.8 10.8 9 16.6 7.2 10.8 1.4 9 7.2 7.2Z" fill="#ffffff"/></svg>`, 54, 54, 'header star (tinted)')
await svg('triangle', `<svg xmlns="http://www.w3.org/2000/svg" width="42" height="42" viewBox="0 0 14 14"><path d="M2 1.5 12.5 7 2 12.5Z" fill="#ffffff"/></svg>`, 42, 42, 'tap triangle (tinted)')

writeFileSync(join(out, 'npc-talk.atlas'), rows.map((r) => `images {\n  image: "/assets/npc-talk/${r.id}.png"\n}\n`).join('')
  + 'margin: 2\nextrude_borders: 2\ninner_padding: 0\n')
writeFileSync(join(out, 'SOURCES.md'), [
  '# NPC talk box pieces',
  '',
  'Generated by `node apps/visitor-defold/tools/export-npc-talk.mjs`.',
  '',
  '| Id | Source | Size | sha256 |',
  '| --- | --- | --- | --- |',
  ...rows.map((r) => `| ${r.id} | ${r.note} | ${r.w}x${r.h} | \`${r.sha}\` |`),
  '',
].join('\n'))
console.log(`wrote ${rows.length} pieces to ${out}`)

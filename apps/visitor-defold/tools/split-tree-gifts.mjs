// The hall's Christmas tree is one drawing; its two gifts wiggle on their own (lua/seasonal.lua gift_turn). Cuts them out of
// assets/hall/hall-christmas-tree.png into hall-gift-left.png and hall-gift-right.png and paints what stood behind them.
// Run once after re-exporting the tree: node tools/split-tree-gifts.mjs [out-dir]
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const hall = join(dirname(fileURLToPath(import.meta.url)), '../assets/hall')
const out = process.argv[2] ?? hall
const SOURCE = join(hall, 'hall-christmas-tree.png')
// Outlines in the 641x879 picture, a little outside each gift; the colours below trim them to its edge.
const GIFTS = {
  left: [[92, 640], [120, 630], [160, 655], [205, 628], [240, 632], [243, 672], [258, 680], [260, 740], [246, 806], [150, 812], [78, 800], [68, 720], [78, 698], [94, 692]],
  right: [[386, 652], [396, 638], [425, 630], [460, 655], [505, 624], [536, 636], [534, 676], [558, 684], [566, 750], [556, 796], [440, 810], [388, 792], [366, 730], [370, 682], [386, 676]],
}
const { data, info } = await sharp(SOURCE).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const { width: W, height: H } = info
if (W !== 641 || H !== 879) throw new Error(`the tree is ${W}x${H}: redraw the outlines for it`)
const inside = (poly, x, y) => {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}
// The tree and its rug are green, the trunk dark brown and the rug's middle a deep red; paper and ribbon are none of these.
const backdrop = (i) => {
  const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
  return (g > r && r < 110) || (r < 120 && g < 75 && b < 60) || (r < 182 && g < 52 && b < 44)
}
const hole = new Uint8Array(W * H)
for (const [name, poly] of Object.entries(GIFTS)) {
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1])
  const box = { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
  // Backdrop reachable from the outline is outside the gift; anything it cannot reach is part of it.
  const outside = new Uint8Array(W * H)
  const queue = []
  const visit = (x, y) => {
    const k = y * W + x
    if (x < box.left || x > box.right || y < box.top || y > box.bottom || outside[k]) return
    if (inside(poly, x + 0.5, y + 0.5) && !backdrop(k * 4)) return
    outside[k] = 1
    queue.push([x, y])
  }
  for (let x = box.left; x <= box.right; x++) { visit(x, box.top); visit(x, box.bottom) }
  for (let y = box.top; y <= box.bottom; y++) { visit(box.left, y); visit(box.right, y) }
  while (queue.length) { const [x, y] = queue.pop(); visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1) }
  const w = box.right - box.left + 1, h = box.bottom - box.top + 1
  const gift = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = (y + box.top) * W + x + box.left
    if (outside[k]) continue
    data.copy(gift, (y * w + x) * 4, k * 4, k * 4 + 4)
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) hole[k + dy * W + dx] = 1
  }
  await sharp(gift, { raw: { width: w, height: h, channels: 4 } }).png().toFile(join(out, `hall-gift-${name}.png`))
  console.log(`hall-gift-${name}: x ${box.left} y ${box.top} ${w}x${h}`)
}
// Behind them: each hidden pixel takes the nearest seen one's colour, working inwards.
let edge = []
for (let k = 0; k < W * H; k++) if (hole[k]) edge.push(k)
while (edge.length) {
  const next = [], filled = []
  for (const k of edge) {
    const near = [k - W, k + W, k - 1, k + 1, k - W - 1, k - W + 1, k + W - 1, k + W + 1].filter((n) => !hole[n])
    if (!near.length) { next.push(k); continue }
    const seen = near.filter((n) => data[n * 4 + 3] > 200)
    if (seen.length * 2 < near.length) { filled.push([k, [0, 0, 0, 0]]); continue }
    filled.push([k, [...[0, 1, 2].map((c) => Math.round(seen.reduce((s, n) => s + data[n * 4 + c], 0) / seen.length)), 255]])
  }
  if (!filled.length) break
  for (const [k, rgba] of filled) { data.set(rgba, k * 4); hole[k] = 0 }
  edge = next
}
await sharp(data, { raw: { width: W, height: H, channels: 4 } }).png().toFile(join(out, 'hall-christmas-tree.png'))

import * as THREE from 'three'
import { THEMES } from '@tiny/core/rooms'
import { ORIGINAL_TITLES } from '@tiny/core/economy'
import manifest from '@/generated/asset-manifest.json'
import { assetUrl, builtUrl, type AssetName } from '@/shared/lib/assets'

type AtelierImage = keyof typeof manifest.atelier

export interface CozyArt {
  /** Textures by wallpaper, baseboard, and flooring finish id. */
  finishes: Record<string, THREE.Texture>
  floor: THREE.Texture
  /** Wear drawn over the whole wall or floor, by mess ref. */
  wear: Record<string, THREE.Texture>
  door: HTMLImageElement
  props: Record<string, THREE.Texture>
}

const FLOOR_HEIGHT = 2.6
/** Where the back wall meets the ceiling. */
const CEILING = 4.55
const SKIRTING = { bottom: 0, top: 0.18, tile: 4.95 }
const PANELLING = { bottom: 0.18, top: 1.01 }
const CREAM = '#fae1bd'

const ATELIER_PROPS: Record<string, AtelierImage> = {
  mirror: 'mirror',
  painting: 'painting',
  'portrait-bunny': 'portraitBunny',
  'portrait-jiji': 'portraitJiji',
  'portrait-otter': 'portraitOtter',
  'portrait-wink': 'portraitWink',
  shelf: 'shelf',
  cabinet: 'cabinet',
  carpet: 'carpet',
  'pillow-blue': 'pillowBlue',
  'pillow-red': 'pillowRed',
  column: 'column',
  'jewelry-box': 'jewelryBox',
  perfume: 'perfume',
  broom: 'broom',
}

const HOME_PROPS = [
  'old-paint',
  'cobweb',
  'dust',
  'dust-shelf',
  'starter-cupboard',
  'starter-window',
  'window',
  'arch-window',
  'wall-hooks',
  'wall-shelf',
  'gold-frame',
  'hanger',
  'cubby',
  'round-table',
  'side-table',
  'chair',
  'armchair',
  'rug',
  'plant',
  'mug',
  'tulip-vase',
  'reading-lamp',
  'reading-table',
  'reading-armchair',
  'reading-wall-books',
  'reading-book-stack',
  'reading-cabinet',
  'reading-nook-lamp',
  'cottage-tulips',
  'cottage-stump',
  'cottage-stump-low',
  'cottage-mushroom-table',
  'cottage-vine-shelf',
  'space-moon',
  'space-window',
  'space-beanbag',
  'space-constellation',
  'space-lamp',
  'space-books',
  'space-mat',
  'coastal-armchair',
  'coastal-hanging-plant',
  'coastal-window',
  'coastal-tiered-table',
  'coastal-wicker-table',
  'coastal-sand-mat',
  'coastal-lamp',
  'coastal-potted-plant',
  'coastal-shell',
  'sketchbooks',
  'ammonite-display',
  'pressed-fern',
  'patchwork-mat',
  'gallery-runner',
  'moonwake-rug',
  'lily-stitch-rug',
  'lily-pond-rug',
  'lily-patch-rug',
  'lily-pad-rug',
  'apple-rug',
  'studio-stripe-carpet',
  'faded-floral-carpet',
  'opening-night-invite',
  'paint-stained-palette',
  'storeroom-letter',
  'midnight-study',
] as const

/** Art finishes: the tile, and how wide one tile is on the wall in world units. */
const FINISH_TILES: Record<string, { image: AssetName; width: number; mirrored?: boolean }> = {
  'wallpaper-starter-cream': { image: 'home/wallpaper-starter-cream', width: 1 },
  'wallpaper-reading-floral': { image: 'home/wallpaper-reading-floral', width: 3.7 },
  'wallpaper-cottage': { image: 'home/wallpaper-cottage', width: 4.85 },
  'wallpaper-space': { image: 'home/wallpaper-space', width: 16.2 },
  'baseboard-cottage': { image: 'home/baseboard-cottage', width: 11.8 },
  'floor-cottage': { image: 'home/floor-cottage', width: 6.6 },
  'floor-space': { image: 'home/floor-space', width: 6.6 },
  'wallpaper-coastal': { image: 'home/wallpaper-coastal', width: 4.85 },
  'wallpaper-pink-stripes': { image: 'home/wallpaper-pink-stripes', width: 1.2 },
  'wallpaper-blue-floral': { image: 'home/wallpaper-blue-floral', width: 5.4 },
  'wallpaper-ornate': { image: 'home/wallpaper-ornate', width: 2.1 },
  'baseboard-tall': { image: 'home/baseboard-tall', width: (PANELLING.top - PANELLING.bottom) * (627 / 180) },
  'baseboard-short': { image: 'home/baseboard-short', width: SKIRTING.tile, mirrored: true },
  'baseboard-coastal': { image: 'home/baseboard-coastal', width: 9.8 },
  'floor-coastal': { image: 'home/floor-coastal', width: 13 },
}

// The standing cat is in public/immutable but predates the atelier manifest group.
const CAT_URL = 'atelier-cat-standing.ffabd19e7e.webp'

const FISH: Record<string, { body: string; belly: string; fin: string; patches?: string }> = {
  'fish-minnow': { body: '#8b97a1', belly: '#c5ccd1', fin: '#6c7983' },
  'fish-perch': { body: '#8f9b45', belly: '#d1d28a', fin: '#6e7a2f' },
  'fish-carp': { body: '#b0793f', belly: '#d7ae78', fin: '#8a5826' },
  'fish-koi': { body: '#e8834a', belly: '#f4d7c2', fin: '#c95b2e', patches: '#fff4e8' },
  'fish-golden-koi': { body: '#e8b93e', belly: '#f8e6a3', fin: '#c7951e', patches: '#fff3c4' },
}

// The pond fish are drawn art, so they hang beside the older painted plaques.
const POND_TROPHIES: Record<string, AssetName> = {
  'fish-star-snapper': 'pond/fish-star-snapper',
  'fish-crab': 'pond/fish-crab',
  'fish-puffer': 'pond/fish-puffer',
  'fish-blobfish': 'pond/fish-blobfish',
}

const PLAQUE_WIDTH = 256
const PLAQUE_HEIGHT = 192
/** The room left inside the plaque's frame for a fish drawing. */
const PLAQUE_ART_WIDTH = 216
const PLAQUE_ART_HEIGHT = 140

type PropSource =
  | { image: AtelierImage }
  | { url: string }
  | { fish: string }
  | { pond: AssetName }
  | { home: AssetName }

function sourceFor(ref: string): PropSource | null {
  if (/^easel-[3-6]$/.test(ref)) return { url: 'room-easel.png' }
  if (ref === 'starter-succulent') return { home: 'home/coastal-potted-plant' }
  const image = ATELIER_PROPS[ref]
  if (image) return { image }
  if ((HOME_PROPS as readonly string[]).includes(ref)) return { home: `home/${ref}` as AssetName }
  if (ref === 'cat') return { url: CAT_URL }
  const pond = POND_TROPHIES[ref]
  if (pond) return { pond }
  if (ref in FISH) return { fish: ref }
  return null
}

function loadTexture(url: string): Promise<THREE.Texture> {
  return new THREE.TextureLoader().loadAsync(url).then((texture) => {
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    return texture
  })
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    // CDN images need CORS permission before WebGL can use them as textures.
    image.crossOrigin = 'anonymous'
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('The room’s door could not load.'))
    image.src = url
  })
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + width - radius, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius)
  ctx.lineTo(x + width, y + height - radius)
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height)
  ctx.lineTo(x + radius, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

/** The wooden plaque that every fish trophy hangs on. */
function plaqueCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const [canvas, ctx] = drawingOn(PLAQUE_WIDTH, PLAQUE_HEIGHT)

  roundedRect(ctx, 8, 12, 240, 168, 14)
  ctx.fillStyle = '#8c5a33'
  ctx.fill()
  ctx.lineWidth = 5
  ctx.strokeStyle = '#5f3a1f'
  ctx.stroke()
  ctx.save()
  roundedRect(ctx, 8, 12, 240, 168, 14)
  ctx.clip()
  ctx.strokeStyle = 'rgba(91, 55, 29, 0.3)'
  ctx.lineWidth = 2
  for (let y = 32; y < 180; y += 20) {
    ctx.beginPath()
    ctx.moveTo(10, y)
    ctx.bezierCurveTo(76, y - 5, 180, y + 5, 246, y)
    ctx.stroke()
  }
  ctx.restore()

  return [canvas, ctx]
}

/** A fish trophy painted on the plaque; the older room has no art for these. */
function fishTexture(ref: string): THREE.Texture {
  const colors = FISH[ref]
  const [canvas, ctx] = plaqueCanvas()

  ctx.save()
  ctx.translate(4, 0)
  ctx.fillStyle = colors.fin
  ctx.beginPath()
  ctx.moveTo(78, 96)
  ctx.lineTo(38, 68)
  ctx.lineTo(38, 124)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(142, 63)
  ctx.quadraticCurveTo(156, 42, 172, 58)
  ctx.quadraticCurveTo(158, 66, 142, 63)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(140, 130)
  ctx.quadraticCurveTo(154, 151, 170, 135)
  ctx.quadraticCurveTo(156, 127, 140, 130)
  ctx.fill()

  ctx.beginPath()
  ctx.ellipse(138, 96, 64, 35, 0, 0, Math.PI * 2)
  ctx.fillStyle = colors.body
  ctx.fill()
  ctx.save()
  ctx.clip()
  ctx.fillStyle = colors.belly
  ctx.beginPath()
  ctx.ellipse(138, 128, 70, 22, 0, 0, Math.PI * 2)
  ctx.fill()
  if (colors.patches) {
    ctx.fillStyle = colors.patches
    ctx.beginPath()
    ctx.ellipse(116, 82, 22, 17, -0.3, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(162, 108, 17, 13, 0.35, 0, Math.PI * 2)
    ctx.fill()
  }
  if (ref === 'fish-perch') {
    ctx.strokeStyle = colors.fin
    ctx.lineWidth = 4
    for (let x = 112; x <= 168; x += 14) {
      ctx.beginPath()
      ctx.moveTo(x, 66)
      ctx.lineTo(x - 8, 124)
      ctx.stroke()
    }
  }
  ctx.restore()
  ctx.beginPath()
  ctx.arc(184, 85, 5.5, 0, Math.PI * 2)
  ctx.fillStyle = '#2d2119'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(186, 83, 1.8, 0, Math.PI * 2)
  ctx.fillStyle = '#fff8e8'
  ctx.fill()
  ctx.restore()

  return canvasTexture(canvas)
}

/** A pond catch drawn on the same plaque, keeping the art's own aspect ratio. */
async function pondTrophyTexture(ref: string, name: AssetName): Promise<THREE.Texture> {
  const art = await loadTexture(assetUrl(name))
  const [canvas, ctx] = plaqueCanvas()
  const image = art.image as HTMLImageElement
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  if (width > 0 && height > 0) {
    const scale = Math.min(PLAQUE_ART_WIDTH / width, PLAQUE_ART_HEIGHT / height)
    const drawWidth = width * scale
    const drawHeight = height * scale
    ctx.drawImage(
      image,
      (PLAQUE_WIDTH - drawWidth) / 2,
      (PLAQUE_HEIGHT - drawHeight) / 2,
      drawWidth,
      drawHeight,
    )
  }
  art.dispose()
  const texture = canvasTexture(canvas)
  PROP_IMAGE_CACHE.set(ref, canvas.toDataURL())
  return texture
}

function canvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function drawingOn(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('The room could not be drawn.')
  return [canvas, ctx]
}

/** One pair of the museum's cream stripes, warmed toward peach: the room's look before finishes. */
function peachStripesCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = drawingOn(128, 128)
  ctx.fillStyle = '#fcf0dc'
  ctx.fillRect(0, 0, 128, 128)
  ctx.fillStyle = '#f7dfc6'
  ctx.fillRect(64, 0, 64, 128)
  ctx.fillStyle = 'rgba(214, 160, 128, 0.35)'
  ctx.fillRect(62, 0, 2, 128)
  ctx.fillRect(126, 0, 2, 128)
  return canvas
}

function creamCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = drawingOn(64, 64)
  ctx.fillStyle = CREAM
  ctx.fillRect(0, 0, 64, 64)
  return canvas
}

/** Pixels per world unit in the plank floor's canvas. */
const FLOOR_PX = 160
const FLOOR_TILE = 6
/** The wall's wear repeats every this many units. */
const WALL_WEAR = { tile: 4 }

/** Wide planks laid along the room, drawn the way the mock draws its floor. */
function floorTexture(): THREE.Texture {
  const width = FLOOR_TILE * FLOOR_PX
  const height = FLOOR_HEIGHT * FLOOR_PX
  const [canvas, ctx] = drawingOn(width, height)
  ctx.fillStyle = '#8b5641'
  ctx.fillRect(0, 0, width, height)

  // Rows widen a little toward the viewer.
  let top = 0
  let row = 0
  let seed = 7
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  while (top < height) {
    const rowHeight = (0.19 + row * 0.012) * FLOOR_PX
    const bottom = Math.min(height, top + rowHeight)
    ctx.fillStyle = row % 2 === 0 ? 'rgba(255, 220, 190, 0.035)' : 'rgba(60, 25, 10, 0.035)'
    ctx.fillRect(0, top, width, bottom - top)
    ctx.fillStyle = '#6d402e'
    ctx.fillRect(0, bottom - 2, width, 2.5)
    // Joints, staggered row to row; the first sits where it wraps cleanly.
    const plank = 3 * FLOOR_PX
    const offset = (row * 1.15 * FLOOR_PX) % plank
    for (let x = offset; x < width; x += plank) {
      const jitter = Math.round((random() - 0.5) * 0.2 * FLOOR_PX)
      const at = Math.max(4, Math.min(width - 4, x + (x === offset ? 0 : jitter)))
      ctx.fillStyle = 'rgba(109, 64, 46, 0.7)'
      ctx.fillRect(at, top + 3, 2, bottom - top - 5)
      // A nail either side of the joint.
      ctx.fillStyle = 'rgba(45, 25, 18, 0.3)'
      for (const nx of [at - 8, at + 10]) {
        if (nx < 6 || nx > width - 6) continue
        ctx.beginPath()
        ctx.ellipse(nx, (top + bottom) / 2, 1.8, 1.3, 0, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    // Grain running along the boards.
    ctx.strokeStyle = 'rgba(60, 25, 10, 0.09)'
    ctx.lineWidth = 1.5
    for (let line = 0; line < 3; line++) {
      const y = top + (bottom - top) * (0.25 + line * 0.25) + (random() - 0.5) * 6
      ctx.beginPath()
      ctx.moveTo(0, y)
      for (let x = 0; x <= width; x += 120) ctx.lineTo(x, y + Math.sin(x * 0.01 + row + line) * 2.5)
      ctx.stroke()
    }
    top = bottom
    row++
  }

  // The skirting's soft shadow on the boards just in front of the wall.
  const shade = ctx.createLinearGradient(0, 0, 0, 0.12 * FLOOR_PX)
  shade.addColorStop(0, 'rgba(50, 18, 10, 0.45)')
  shade.addColorStop(1, 'rgba(50, 18, 10, 0)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, width, 0.12 * FLOOR_PX)

  const texture = canvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  return texture
}

/** Years of scratches and scuffs on the boards, fixed all at once; kept clear of the tile's ends so the repeat has no seam. */
function floorWearCanvas(): HTMLCanvasElement {
  const width = FLOOR_TILE * FLOOR_PX
  const height = FLOOR_HEIGHT * FLOOR_PX
  const [canvas, ctx] = drawingOn(width, height)
  let seed = 23
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const anywhere = () => 40 + random() * (width - 80)
  const depthwise = () => 0.1 * FLOOR_PX + random() * (height - 0.2 * FLOOR_PX)

  // Scuffs: soft dark smudges, wider than tall.
  for (let i = 0; i < 14; i++) {
    const x = anywhere()
    const y = depthwise()
    const r = (0.12 + random() * 0.25) * FLOOR_PX
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(1, 0.35)
    const smudge = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
    smudge.addColorStop(0, `rgba(45, 20, 10, ${0.16 + random() * 0.16})`)
    smudge.addColorStop(1, 'rgba(45, 20, 10, 0)')
    ctx.fillStyle = smudge
    ctx.fillRect(-r, -r, r * 2, r * 2)
    ctx.restore()
  }

  // Knots, each a dark eye with a ring or two around it.
  for (let i = 0; i < 9; i++) {
    const x = anywhere()
    const y = depthwise()
    const rx = 5 + random() * 6
    ctx.fillStyle = 'rgba(70, 35, 20, 0.5)'
    ctx.beginPath()
    ctx.ellipse(x, y, rx, rx * 0.45, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(70, 35, 20, 0.22)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.ellipse(x, y, rx * 2.2, rx * 0.95, 0, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Scratches along the grain: pale where they cut the finish, dark where dirt has settled in.
  for (let i = 0; i < 90; i++) {
    const x = anywhere()
    const y = depthwise()
    const length = 14 + random() * 70
    const slant = (random() - 0.5) * 0.25
    ctx.strokeStyle = random() < 0.6 ? `rgba(240, 200, 165, ${0.18 + random() * 0.18})` : `rgba(40, 18, 10, ${0.22 + random() * 0.18})`
    ctx.lineWidth = 0.8 + random() * 1.2
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x + length / 2, y + slant * length + (random() - 0.5) * 3, x + length, y + slant * length * 2)
    ctx.stroke()
  }

  // An old water ring, and a crack splitting one board.
  ctx.strokeStyle = 'rgba(50, 22, 12, 0.18)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.ellipse(4.6 * FLOOR_PX, 1.55 * FLOOR_PX, 0.3 * FLOOR_PX, 0.09 * FLOOR_PX, 0.05, 0.3, Math.PI * 2.1)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(35, 15, 8, 0.6)'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  let crackX = 1.2 * FLOOR_PX
  let crackY = 1.28 * FLOOR_PX
  ctx.moveTo(crackX, crackY)
  for (let i = 0; i < 9; i++) {
    crackX += 12 + random() * 14
    crackY += (random() - 0.5) * 5
    ctx.lineTo(crackX, crackY)
  }
  ctx.stroke()

  return canvas
}

/** Cracks, chips, nail holes and scuffs across the wall, fixed all at once. */
function wallWearCanvas(): HTMLCanvasElement {
  const width = WALL_WEAR.tile * FLOOR_PX
  const height = (CEILING - SKIRTING.top) * FLOOR_PX
  const [canvas, ctx] = drawingOn(width, height)
  let seed = 31
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const anywhere = () => 40 + random() * (width - 80)
  // Hairline cracks wandering down from the ceiling and up from the skirting.
  ctx.lineCap = 'round'
  for (let i = 0; i < 6; i++) {
    let x = anywhere()
    let y = i % 2 === 0 ? random() * 30 : height - random() * 30
    const down = i % 2 === 0 ? 1 : -1
    ctx.strokeStyle = 'rgba(105, 70, 42, 0.3)'
    ctx.lineWidth = 1.3
    ctx.beginPath()
    ctx.moveTo(x, y)
    const steps = 6 + Math.floor(random() * 6)
    for (let step = 0; step < steps; step++) {
      x = Math.max(10, Math.min(width - 10, x + (random() - 0.4) * 26))
      y += down * (12 + random() * 20)
      ctx.lineTo(x, y)
      if (random() < 0.25) {
        ctx.moveTo(x, y)
        ctx.lineTo(x + (random() - 0.5) * 30, y + down * (8 + random() * 14))
        ctx.moveTo(x, y)
      }
    }
    ctx.stroke()
  }
  // Chipped plaster: a pale bite with a dark edge.
  for (let i = 0; i < 7; i++) {
    const x = anywhere()
    const y = 30 + random() * (height - 60)
    const r = 4 + random() * 6
    ctx.fillStyle = 'rgba(232, 206, 168, 0.75)'
    ctx.beginPath()
    for (let k = 0; k < 7; k++) {
      const angle = (k / 7) * Math.PI * 2
      const reach = r * (0.6 + random() * 0.5)
      const px = x + Math.cos(angle) * reach
      const py = y + Math.sin(angle) * reach * 0.8
      if (k === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = 'rgba(105, 70, 42, 0.32)'
    ctx.lineWidth = 1
    ctx.stroke()
  }
  // Old nail holes, some in pairs where a picture once hung.
  ctx.fillStyle = 'rgba(60, 38, 24, 0.55)'
  for (let i = 0; i < 10; i++) {
    const x = anywhere()
    const y = 60 + random() * (height * 0.6)
    ctx.beginPath()
    ctx.arc(x, y, 2.2, 0, Math.PI * 2)
    ctx.fill()
    if (random() < 0.4) {
      ctx.beginPath()
      ctx.arc(x + 40 + random() * 30, y + (random() - 0.5) * 4, 2.2, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  // Grey scuffs low down where things were dragged along the wall, and grubby smudges.
  for (let i = 0; i < 9; i++) {
    const low = i < 5
    const x = anywhere()
    const y = low ? height - 20 - random() * 70 : 80 + random() * (height - 240)
    const r = (low ? 30 : 18) + random() * 30
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(1, low ? 0.3 : 0.7)
    const smudge = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
    smudge.addColorStop(0, `rgba(80, 60, 45, ${0.12 + random() * 0.1})`)
    smudge.addColorStop(1, 'rgba(80, 60, 45, 0)')
    ctx.fillStyle = smudge
    ctx.fillRect(-r, -r, r * 2, r * 2)
    ctx.restore()
  }
  return canvas
}

function repeating(texture: THREE.Texture, mirrored = false): THREE.Texture {
  texture.wrapS = mirrored ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.needsUpdate = true
  return texture
}

const INK = '#5b3a2a'

function stainCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = drawingOn(260, 220)
  const blob = (scale: number) => {
    ctx.beginPath()
    const points = 14
    for (let i = 0; i <= points; i++) {
      const angle = (i / points) * Math.PI * 2
      const wobble = 1 + Math.sin(angle * 3 + 0.6) * 0.12 + Math.cos(angle * 5) * 0.07
      const x = 130 + Math.cos(angle) * 108 * scale * wobble
      const y = 104 + Math.sin(angle) * 86 * scale * wobble + (Math.sin(angle) > 0 ? 18 * scale : 0)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
  }
  for (const [scale, fill, line] of [
    [1, 'rgba(140, 96, 52, 0.12)', 'rgba(110, 70, 36, 0.22)'],
    [0.62, 'rgba(140, 96, 52, 0.1)', 'rgba(110, 70, 36, 0.12)'],
  ] as const) {
    blob(scale)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.strokeStyle = line
    ctx.lineWidth = 4
    ctx.stroke()
  }
  return canvas
}

/** Wallpaper torn back to the brick behind it, with a strip curling off the top edge. */
function peelingCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = drawingOn(220, 230)
  const hole = [[22, 40], [70, 18], [132, 30], [176, 22], [196, 84], [182, 150], [196, 206], [118, 214], [62, 196], [16, 140]]
  ctx.save()
  ctx.beginPath()
  hole.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  ctx.closePath()
  ctx.fillStyle = '#b98a68'
  ctx.fill()
  ctx.clip()
  // Brick courses, staggered, with dark mortar.
  ctx.fillStyle = '#9e6248'
  for (let row = 0; row < 9; row++) {
    const y = 14 + row * 24
    for (let x = (row % 2) * -30; x < 220; x += 60) ctx.fillRect(x + 3, y + 3, 54, 18)
  }
  ctx.restore()
  ctx.strokeStyle = 'rgba(91, 58, 42, 0.55)'
  ctx.lineWidth = 3
  ctx.beginPath()
  hole.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  ctx.closePath()
  ctx.stroke()
  return canvas
}

function stretcher(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number): void {
  // A canvas turned to the wall: raw linen edges and the wooden stretcher bars across its back.
  ctx.fillStyle = '#e9dcc3'
  ctx.strokeStyle = INK
  ctx.lineWidth = 4
  ctx.fillRect(x, y, width, height)
  ctx.strokeRect(x, y, width, height)
  ctx.fillStyle = '#c99a62'
  const bar = 12
  ctx.fillRect(x + 6, y + 6, width - 12, bar)
  ctx.fillRect(x + 6, y + height - 6 - bar, width - 12, bar)
  ctx.fillRect(x + 6, y + 6, bar, height - 12)
  ctx.fillRect(x + width - 6 - bar, y + 6, bar, height - 12)
  ctx.fillRect(x + width / 2 - bar / 2, y + 6, bar, height - 12)
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(91, 58, 42, 0.6)'
  ctx.strokeRect(x + 6, y + 6, width - 12, height - 12)
}

/** The last tenant's canvases, stacked against the wall: two turned away, one half under a dust sheet. */
function oldCanvasesCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = drawingOn(330, 280)
  ctx.save()
  ctx.translate(40, 276)
  ctx.rotate(-0.1)
  stretcher(ctx, 0, -250, 170, 240)
  ctx.restore()
  ctx.save()
  ctx.translate(150, 278)
  ctx.rotate(-0.05)
  // One faces out: a muddy landscape, half finished.
  ctx.fillStyle = '#8fa8a0'
  ctx.strokeStyle = INK
  ctx.lineWidth = 4
  ctx.fillRect(0, -190, 150, 180)
  ctx.fillStyle = '#b7a06a'
  ctx.beginPath()
  ctx.moveTo(0, -80)
  ctx.quadraticCurveTo(60, -120, 150, -90)
  ctx.lineTo(150, -10)
  ctx.lineTo(0, -10)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#f0e2c4'
  ctx.fillRect(96, -190, 54, 70)
  ctx.strokeRect(0, -190, 150, 180)
  ctx.restore()
  ctx.save()
  ctx.translate(8, 278)
  ctx.rotate(0.06)
  stretcher(ctx, 0, -150, 120, 140)
  ctx.restore()
  // The dust sheet over the front of the stack.
  ctx.fillStyle = 'rgba(226, 214, 192, 0.97)'
  ctx.strokeStyle = 'rgba(91, 58, 42, 0.6)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(2, 160)
  ctx.quadraticCurveTo(70, 140, 150, 168)
  ctx.quadraticCurveTo(178, 230, 170, 278)
  ctx.lineTo(2, 278)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.strokeStyle = 'rgba(150, 128, 100, 0.5)'
  ctx.lineWidth = 2
  for (const [x1, x2] of [[40, 30], [90, 96], [130, 148]] as const) {
    ctx.beginPath()
    ctx.moveTo(x1, 170)
    ctx.quadraticCurveTo((x1 + x2) / 2 + 8, 220, x2, 276)
    ctx.stroke()
  }
  return canvas
}

/** A small, grimy window set high in the wall, sun pouring through. */
function atticWindowCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = drawingOn(262, 324)
  ctx.lineJoin = 'round'
  // Frame, arched at the top.
  const arch = (inset: number) => {
    ctx.beginPath()
    ctx.moveTo(20 + inset, 316 - inset)
    ctx.lineTo(20 + inset, 120)
    ctx.arc(131, 120, 111 - inset, Math.PI, 0)
    ctx.lineTo(242 - inset, 316 - inset)
    ctx.closePath()
  }
  arch(0)
  ctx.fillStyle = '#7a5236'
  ctx.fill()
  ctx.strokeStyle = INK
  ctx.lineWidth = 5
  ctx.stroke()
  arch(18)
  const sky = ctx.createLinearGradient(0, 30, 0, 300)
  sky.addColorStop(0, '#fff3c8')
  sky.addColorStop(0.55, '#ffd27a')
  sky.addColorStop(1, '#f2a85a')
  ctx.fillStyle = sky
  ctx.fill()
  ctx.save()
  arch(18)
  ctx.clip()
  // Grime gathered in the corners of the panes.
  const grime = ctx.createRadialGradient(131, 170, 40, 131, 170, 170)
  grime.addColorStop(0, 'rgba(120, 80, 40, 0)')
  grime.addColorStop(1, 'rgba(120, 80, 40, 0.45)')
  ctx.fillStyle = grime
  ctx.fillRect(0, 0, 262, 324)
  ctx.fillStyle = 'rgba(255, 255, 240, 0.45)'
  ctx.beginPath()
  ctx.moveTo(60, 300)
  ctx.lineTo(110, 60)
  ctx.lineTo(130, 60)
  ctx.lineTo(80, 300)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  // Glazing bars.
  ctx.fillStyle = '#7a5236'
  ctx.strokeStyle = INK
  ctx.lineWidth = 3
  ctx.fillRect(124, 24, 14, 290)
  ctx.strokeRect(124, 24, 14, 290)
  ctx.fillRect(38, 176, 186, 14)
  ctx.strokeRect(38, 176, 186, 14)
  // The sill.
  ctx.fillStyle = '#8d6240'
  ctx.lineWidth = 4
  ctx.fillRect(6, 300, 250, 20)
  ctx.strokeRect(6, 300, 250, 20)
  return canvas
}

/** Old plaster: warm, blotched and cracked. Wraps so it tiles. */
function plasterCanvas(): HTMLCanvasElement {
  const size = 256
  const [canvas, ctx] = drawingOn(size, size)
  ctx.fillStyle = '#e2c49b'
  ctx.fillRect(0, 0, size, size)
  let seed = 11
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  // Blotches drawn at every wrap offset, so the tile's edges meet.
  const wrapped = (draw: (x: number, y: number) => void, x: number, y: number) => {
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) draw(x + dx, y + dy)
  }
  for (let i = 0; i < 26; i++) {
    const x = random() * size
    const y = random() * size
    const r = 14 + random() * 46
    const squash = 0.55 + random() * 0.4
    const turn = random() * Math.PI
    const dark = random() < 0.6
    wrapped((cx, cy) => {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(turn)
      ctx.scale(1, squash)
      const blotch = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
      blotch.addColorStop(0, dark ? 'rgba(160, 112, 64, 0.14)' : 'rgba(255, 238, 205, 0.2)')
      blotch.addColorStop(1, 'rgba(160, 112, 64, 0)')
      ctx.fillStyle = blotch
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }, x, y)
  }
  return canvas
}

/** A bare bulb on a long cord, glowing warm. */
function bareBulbCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = drawingOn(110, 392)
  const glow = ctx.createRadialGradient(55, 330, 6, 55, 330, 56)
  glow.addColorStop(0, 'rgba(255, 226, 150, 0.75)')
  glow.addColorStop(1, 'rgba(255, 226, 150, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 270, 110, 122)
  ctx.strokeStyle = '#3a2a24'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(55, 0)
  ctx.lineTo(55, 296)
  ctx.stroke()
  ctx.fillStyle = '#4a3a34'
  ctx.strokeStyle = INK
  ctx.lineWidth = 3
  ctx.fillRect(45, 294, 20, 18)
  ctx.strokeRect(45, 294, 20, 18)
  ctx.fillStyle = '#ffe9a6'
  ctx.beginPath()
  ctx.moveTo(47, 312)
  ctx.quadraticCurveTo(30, 330, 40, 348)
  ctx.quadraticCurveTo(55, 362, 70, 348)
  ctx.quadraticCurveTo(80, 330, 63, 312)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.strokeStyle = 'rgba(201, 120, 40, 0.8)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(50, 316)
  ctx.lineTo(53, 334)
  ctx.lineTo(57, 326)
  ctx.lineTo(60, 334)
  ctx.lineTo(62, 316)
  ctx.stroke()
  return canvas
}

const DRAWN: Record<string, () => HTMLCanvasElement> = {
  stain: stainCanvas,
  'peeling-paper': peelingCanvas,
  'old-canvases': oldCanvasesCanvas,
  'attic-window': atticWindowCanvas,
  'bare-bulb': bareBulbCanvas,
}

export async function loadCozyArt(): Promise<CozyArt> {
  const [props, finishes, door] = await Promise.all([
    Promise.all(
      [...Object.keys(THEMES.cozy.props), ...Object.keys(THEMES.cozy.messes ?? {})].map(async (ref) => {
        const drawn = DRAWN[ref]
        if (drawn) return [ref, canvasTexture(drawn())] as const
        if (ORIGINAL_TITLES.has(ref)) return [ref, await loadTexture(`/room-originals/prop-${ref}.png`)] as const
        const source = sourceFor(ref)
        if (!source) return null
        const texture = 'image' in source
          ? await loadTexture(builtUrl(manifest.atelier[source.image].src))
          : 'home' in source
            ? await loadTexture(assetUrl(source.home))
            : 'url' in source
              ? await loadTexture(builtUrl(source.url))
              : 'pond' in source
                ? await pondTrophyTexture(ref, source.pond)
                : fishTexture(source.fish)
        return [ref, texture] as const
      }),
    ),
    Promise.all(
      Object.entries(FINISH_TILES).map(async ([id, tile]) => [id, repeating(await loadTexture(assetUrl(tile.image)), tile.mirrored)] as const),
    ),
    loadImage(assetUrl('home/door')),
  ])
  return {
    finishes: {
      ...Object.fromEntries(finishes),
      'wallpaper-cream': repeating(canvasTexture(creamCanvas())),
      'wallpaper-plaster': repeating(canvasTexture(plasterCanvas())),
      'wallpaper-peach-stripes': repeating(canvasTexture(peachStripesCanvas())),
    },
    floor: floorTexture(),
    wear: {
      'wall-wear': repeating(canvasTexture(wallWearCanvas())),
      'floor-wear': repeating(canvasTexture(floorWearCanvas())),
    },
    door,
    props: Object.fromEntries(props.filter((entry): entry is readonly [string, THREE.Texture] => entry !== null)),
  }
}

function alphaCanvas(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): THREE.Texture {
  const [canvas, ctx] = drawingOn(width, height)
  paint(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  return texture
}

// glowTexture and ceilingTexture look unused: tools/export-room.mjs appends their export as text.
function glowTexture(): THREE.Texture {
  return alphaCanvas(128, 128, (ctx) => {
    const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    glow.addColorStop(0, 'rgb(255, 255, 255)')
    glow.addColorStop(0.4, 'rgb(110, 110, 110)')
    glow.addColorStop(1, 'rgb(0, 0, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 128, 128)
  })
}

/** The ceiling's boards, running along the room, with a joist across every few. */
function ceilingTexture(): THREE.Texture {
  const [canvas, ctx] = drawingOn(256, 256)
  const colors = ['#6e4a35', '#654330', '#73503a', '#5f3f2d']
  colors.forEach((color, i) => {
    ctx.fillStyle = color
    ctx.fillRect(0, i * 64, 256, 64)
    ctx.fillStyle = 'rgba(40, 20, 12, 0.7)'
    ctx.fillRect(0, i * 64 + 61, 256, 3)
  })
  ctx.strokeStyle = 'rgba(40, 20, 12, 0.25)'
  ctx.lineWidth = 1.5
  for (let i = 0; i < 12; i++) {
    ctx.beginPath()
    ctx.moveTo(0, 8 + i * 21)
    ctx.bezierCurveTo(80, 4 + i * 21, 170, 14 + i * 21, 256, 8 + i * 21)
    ctx.stroke()
  }
  const texture = canvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  return texture
}

const PROP_IMAGE_CACHE = new Map<string, string>()

/** The exact image the cozy room uses for a prop, as a URL for the tray. */
export function cozyPropImageUrl(ref: string): string | null {
  if (ORIGINAL_TITLES.has(ref)) return `/room-originals/prop-${ref}.png`
  const cached = PROP_IMAGE_CACHE.get(ref)
  if (cached) return cached
  const drawn = DRAWN[ref]
  if (drawn) {
    const url = drawn().toDataURL()
    PROP_IMAGE_CACHE.set(ref, url)
    return url
  }
  const source = sourceFor(ref)
  if (!source) return null
  let url: string
  if ('image' in source) {
    url = builtUrl(manifest.atelier[source.image].src)
  } else if ('home' in source) {
    url = assetUrl(source.home)
  } else if ('url' in source) {
    url = builtUrl(source.url)
  } else if ('pond' in source) {
    // Until the plaque is drawn, show the raw catch rather than no picture.
    return assetUrl(source.pond)
  } else {
    const texture = fishTexture(source.fish)
    url = (texture.image as HTMLCanvasElement).toDataURL()
    texture.dispose()
  }
  PROP_IMAGE_CACHE.set(ref, url)
  return url
}

/** A swatch of a wallpaper or baseboard, for the drawer. */
export function cozyFinishImageUrl(ref: string): string | null {
  const cached = PROP_IMAGE_CACHE.get(`finish:${ref}`)
  if (cached) return cached
  let url: string | null = null
  if (ref === 'wallpaper-cream') url = creamCanvas().toDataURL()
  else if (ref === 'wallpaper-plaster') url = plasterCanvas().toDataURL()
  else if (ref === 'wallpaper-peach-stripes') url = peachStripesCanvas().toDataURL()
  else if (FINISH_TILES[ref]) url = assetUrl(FINISH_TILES[ref].image)
  if (url) PROP_IMAGE_CACHE.set(`finish:${ref}`, url)
  return url
}

import * as THREE from 'three'

type Ink = CanvasRenderingContext2D

function mulberry(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Drawn at several times its nominal size, so it stays sharp on dense phone screens. */
function painted(width: number, height: number, draw: (ink: Ink) => void, density = 3): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width * density
  canvas.height = height * density
  const ink = canvas.getContext('2d')
  if (ink) {
    ink.scale(density, density)
    draw(ink)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.anisotropy = 4
  return texture
}

// Close to the painted lawn's own tones, so clumps sit in it rather than on it.
const GRASS = ['#66992f', '#6e9f33', '#76a536', '#7eab39']
const BLOOMS = [
  { petal: '#fff7e8', heart: '#f6c445' },
  { petal: '#f79abd', heart: '#fbe08a' },
  { petal: '#c3acef', heart: '#fff2b8' },
  { petal: '#ffd966', heart: '#f08a3c' },
]

function blade(ink: Ink, x: number, base: number, height: number, lean: number, width: number, colour: string): void {
  const tipX = x + lean * height * 0.45
  ink.fillStyle = colour
  ink.beginPath()
  ink.moveTo(x - width / 2, base)
  ink.quadraticCurveTo(x - width / 2 + lean * height * 0.18, base - height * 0.6, tipX, base - height)
  ink.quadraticCurveTo(x + width / 2 + lean * height * 0.2, base - height * 0.55, x + width / 2, base)
  ink.closePath()
  ink.fill()
}

function bloom(ink: Ink, x: number, y: number, size: number, kind: (typeof BLOOMS)[number], random: () => number): void {
  const petals = 5
  const turn = random() * Math.PI
  ink.fillStyle = kind.petal
  for (let i = 0; i < petals; i++) {
    const angle = turn + (i / petals) * Math.PI * 2
    ink.beginPath()
    ink.ellipse(x + Math.cos(angle) * size * 0.55, y + Math.sin(angle) * size * 0.5, size * 0.52, size * 0.36, angle, 0, Math.PI * 2)
    ink.fill()
  }
  ink.fillStyle = kind.heart
  ink.beginPath()
  ink.arc(x, y, size * 0.3, 0, Math.PI * 2)
  ink.fill()
}

/** The base of every plant melts into the lawn rather than ending on a line. */
function rooted(ink: Ink, width: number, height: number, band: number): void {
  ink.globalCompositeOperation = 'destination-out'
  const fade = ink.createLinearGradient(0, height * (1 - band), 0, height)
  fade.addColorStop(0, 'rgba(0, 0, 0, 0)')
  fade.addColorStop(1, 'rgba(0, 0, 0, 1)')
  ink.fillStyle = fade
  ink.fillRect(0, height * (1 - band), width, height * band)
  ink.globalCompositeOperation = 'source-over'
}

export function tuftTexture(seed: number, flowers: number): THREE.CanvasTexture {
  const random = mulberry(seed)
  return painted(192, 192, (ink) => {
    // A few short blades at the foot; the flowers carry the clump.
    const blades = 6 + Math.floor(random() * 4)
    for (let i = 0; i < blades; i++) {
      const offset = (random() - 0.5) * 90
      const tall = (26 + random() * 34) * (1 - Math.abs(offset) / 150)
      blade(ink, 96 + offset, 192, tall, offset / 110 + (random() - 0.5) * 0.7, 13 + random() * 10, GRASS[Math.floor(random() * GRASS.length)])
    }
    for (let i = 0; i < flowers; i++) {
      const x = 44 + random() * 104
      const tall = 74 + random() * 56
      const lean = (random() - 0.5) * 0.5
      ink.strokeStyle = GRASS[1]
      ink.lineWidth = 3.5
      ink.lineCap = 'round'
      ink.beginPath()
      ink.moveTo(x, 190)
      ink.quadraticCurveTo(x + lean * 20, 190 - tall * 0.5, x + lean * tall * 0.4, 190 - tall)
      ink.stroke()
      bloom(ink, x + lean * tall * 0.4, 190 - tall, 11 + random() * 6, BLOOMS[Math.floor(random() * BLOOMS.length)], random)
    }
    rooted(ink, 192, 192, 0.16)
  })
}

export function glowTexture(): THREE.CanvasTexture {
  return painted(64, 64, (ink) => {
    const glow = ink.createRadialGradient(32, 32, 0, 32, 32, 32)
    glow.addColorStop(0, 'rgba(255, 255, 255, 1)')
    glow.addColorStop(0.25, 'rgba(255, 255, 255, 0.55)')
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ink.fillStyle = glow
    ink.fillRect(0, 0, 64, 64)
  }, 1)
}

export function shadowTexture(): THREE.CanvasTexture {
  return painted(128, 64, (ink) => {
    ink.translate(64, 32)
    ink.scale(1, 0.5)
    const shade = ink.createRadialGradient(0, 0, 0, 0, 0, 64)
    shade.addColorStop(0, 'rgba(30, 62, 24, 0.62)')
    shade.addColorStop(0.55, 'rgba(30, 62, 24, 0.3)')
    shade.addColorStop(1, 'rgba(30, 62, 24, 0)')
    ink.fillStyle = shade
    ink.fillRect(-64, -64, 128, 128)
  }, 1)
}

export function rayTexture(): THREE.CanvasTexture {
  return painted(128, 512, (ink) => {
    const down = ink.createLinearGradient(0, 0, 0, 512)
    down.addColorStop(0, 'rgba(255, 255, 255, 0.9)')
    down.addColorStop(0.55, 'rgba(255, 255, 255, 0.5)')
    down.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ink.fillStyle = down
    ink.fillRect(0, 0, 128, 512)
    ink.globalCompositeOperation = 'destination-in'
    const across = ink.createLinearGradient(0, 0, 128, 0)
    across.addColorStop(0, 'rgba(0, 0, 0, 0)')
    across.addColorStop(0.5, 'rgba(0, 0, 0, 1)')
    across.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ink.fillStyle = across
    ink.fillRect(0, 0, 128, 512)
  }, 1)
}

export function vignetteTexture(): THREE.CanvasTexture {
  return painted(256, 256, (ink) => {
    const shade = ink.createRadialGradient(128, 118, 70, 128, 128, 190)
    shade.addColorStop(0, 'rgba(18, 48, 30, 0)')
    shade.addColorStop(0.7, 'rgba(18, 48, 30, 0.1)')
    shade.addColorStop(1, 'rgba(18, 48, 30, 0.42)')
    ink.fillStyle = shade
    ink.fillRect(0, 0, 256, 256)
    const sun = ink.createRadialGradient(40, 20, 0, 40, 20, 170)
    sun.addColorStop(0, 'rgba(255, 244, 190, 0.2)')
    sun.addColorStop(1, 'rgba(255, 244, 190, 0)')
    ink.fillStyle = sun
    ink.fillRect(0, 0, 256, 256)
  }, 1)
}

/** A slender blade with a slight wave in it, cut flat like the painting's own. */
function frond(ink: Ink, x: number, base: number, height: number, lean: number, width: number, curl: number): void {
  const tipX = x + lean * height * 0.5
  const wave = curl * height * 0.1
  ink.beginPath()
  ink.moveTo(x - width / 2, base)
  ink.bezierCurveTo(
    x - width * 0.6 + wave, base - height * 0.35,
    x - width * 0.3 + lean * height * 0.25 - wave, base - height * 0.72,
    tipX, base - height,
  )
  ink.bezierCurveTo(
    x + width * 0.25 + lean * height * 0.25 - wave, base - height * 0.68,
    x + width * 0.6 + wave, base - height * 0.32,
    x + width / 2, base,
  )
  ink.closePath()
  ink.fill()
}

/** A leaf of shade or light lying within the grass, pointed at both ends. */
function sliver(ink: Ink, x: number, y: number, length: number, lean: number, width: number): void {
  const topX = x + lean * length * 0.5
  ink.beginPath()
  ink.moveTo(x, y)
  ink.quadraticCurveTo(x - width + lean * length * 0.2, y - length * 0.45, topX, y - length)
  ink.quadraticCurveTo(x + width + lean * length * 0.3, y - length * 0.55, x, y)
  ink.fill()
}

const FRONT_WIDTH = 512
const FRONT_HEIGHT = 176

interface FrontTone {
  /** The body of the grass, one flat step darker than the lawn behind it. */
  body: string
  shade: string
  light: string
  blades: number
  /** How tall the blades stand, as a share of the strip. */
  reach: number
}

/**
 * Grass close to the viewer, painted the way the artist painted the lawn's own near edge:
 * one flat tone of slender, wavy blades standing in clumps, a step darker than the grass
 * behind, with a few leaves of shade and light lying in it. The strips overlap end to end.
 */
export function frontTexture(seed: number, tone: FrontTone): THREE.CanvasTexture {
  const random = mulberry(seed)
  const phases = [random() * 6.3, random() * 6.3, random() * 6.3]
  // Clumps rise and fall along the strip, and it sinks at both ends to tuck under its neighbours.
  const swell = (x: number) => {
    const clumps = 0.66 + 0.18 * Math.sin(x / 38 + phases[0]) + 0.1 * Math.sin(x / 17 + phases[1]) + 0.06 * Math.sin(x / 7 + phases[2])
    const end = Math.min(1, Math.min(x, FRONT_WIDTH - x) / 44)
    return clumps * (0.45 + 0.55 * end)
  }
  return painted(FRONT_WIDTH, FRONT_HEIGHT, (ink) => {
    const full = FRONT_HEIGHT * tone.reach
    ink.fillStyle = tone.body
    ink.fillRect(0, FRONT_HEIGHT - full * 0.12, FRONT_WIDTH, full * 0.12)
    const stems: { x: number; tall: number; lean: number }[] = []
    const stand = (count: number, share: number) => {
      for (let i = 0; i < count; i++) {
        const x = 12 + ((i + random()) / count) * (FRONT_WIDTH - 24)
        const tall = Math.min(0.98, swell(x) * (0.62 + random() * 0.4)) * full * share
        const inward = (FRONT_WIDTH / 2 - x) / FRONT_WIDTH
        const lean = (random() - 0.5) * 0.55 + inward * 0.2
        stems.push({ x, tall, lean })
        frond(ink, x, FRONT_HEIGHT + 2, tall, lean, 9 + random() * 6 + tall * 0.09, (random() - 0.5) * 1.8)
      }
    }
    // Tall blades part at their tips; shorter ones close the clump beneath them.
    stand(tone.blades, 1)
    stand(Math.round(tone.blades * 1.4), 0.5)
    // Shade gathers low in the clumps; a little light catches higher up.
    ink.fillStyle = tone.shade
    for (const stem of stems) {
      if (random() > 0.34) continue
      const length = stem.tall * (0.3 + random() * 0.25)
      sliver(ink, stem.x + (random() - 0.5) * 8, FRONT_HEIGHT - stem.tall * (0.08 + random() * 0.3), length, stem.lean + (random() - 0.5) * 0.2, 2.6 + random() * 3)
    }
    ink.fillStyle = tone.light
    for (const stem of stems) {
      if (random() > 0.1) continue
      const length = stem.tall * (0.2 + random() * 0.2)
      sliver(ink, stem.x + (random() - 0.5) * 4, FRONT_HEIGHT - stem.tall * (0.4 + random() * 0.25), length, stem.lean, 1.8 + random() * 1.8)
    }
  }, 2)
}

export const FRONT_ROWS: { tone: FrontTone; width: number; height: number; slide: number; sink: number }[] = [
  { tone: { body: '#66912f', shade: '#5a852d', light: '#79a435', blades: 26, reach: 1 }, width: 3.5, height: 1.12, slide: -0.2, sink: 0.12 },
  { tone: { body: '#567e2b', shade: '#4b7228', light: '#6b9631', blades: 21, reach: 0.92 }, width: 3.1, height: 0.8, slide: -0.38, sink: 0.09 },
]

export function petalTexture(): THREE.CanvasTexture {
  return painted(48, 48, (ink) => {
    ink.fillStyle = '#ffffff'
    ink.beginPath()
    ink.moveTo(24, 4)
    ink.bezierCurveTo(44, 12, 42, 38, 24, 44)
    ink.bezierCurveTo(6, 38, 4, 12, 24, 4)
    ink.fill()
    ink.fillStyle = 'rgba(215, 90, 140, 0.35)'
    ink.beginPath()
    ink.ellipse(24, 34, 7, 8, 0, 0, Math.PI * 2)
    ink.fill()
  })
}

export function wingTexture(): THREE.CanvasTexture {
  return painted(64, 96, (ink) => {
    ink.fillStyle = '#ffffff'
    ink.beginPath()
    ink.moveTo(2, 50)
    ink.bezierCurveTo(8, 6, 58, -4, 60, 26)
    ink.bezierCurveTo(62, 44, 30, 52, 2, 50)
    ink.fill()
    ink.beginPath()
    ink.moveTo(2, 50)
    ink.bezierCurveTo(30, 50, 54, 62, 46, 82)
    ink.bezierCurveTo(38, 98, 10, 84, 2, 50)
    ink.fill()
    ink.fillStyle = 'rgba(80, 41, 29, 0.28)'
    ink.beginPath()
    ink.ellipse(42, 24, 8, 6, -0.4, 0, Math.PI * 2)
    ink.fill()
    ink.beginPath()
    ink.ellipse(32, 70, 6, 5, 0.5, 0, Math.PI * 2)
    ink.fill()
  })
}

export function starTexture(): THREE.CanvasTexture {
  return painted(64, 64, (ink) => {
    ink.fillStyle = '#fff3d2'
    ink.beginPath()
    ink.moveTo(32, 2)
    ink.quadraticCurveTo(38, 26, 62, 32)
    ink.quadraticCurveTo(38, 38, 32, 62)
    ink.quadraticCurveTo(26, 38, 2, 32)
    ink.quadraticCurveTo(26, 26, 32, 2)
    ink.fill()
  })
}

export function ringTexture(): THREE.CanvasTexture {
  return painted(128, 128, (ink) => {
    ink.strokeStyle = 'rgba(255, 255, 255, 0.95)'
    ink.lineWidth = 5
    ink.beginPath()
    ink.arc(64, 64, 56, 0, Math.PI * 2)
    ink.stroke()
    ink.strokeStyle = 'rgba(255, 255, 255, 0.5)'
    ink.lineWidth = 3
    ink.beginPath()
    ink.arc(64, 64, 38, 0.4, Math.PI * 1.7)
    ink.stroke()
  })
}

export function fishTexture(body: string, patch: string | null): THREE.CanvasTexture {
  return painted(128, 64, (ink) => {
    ink.fillStyle = body
    ink.beginPath()
    ink.ellipse(72, 32, 40, 17, 0, 0, Math.PI * 2)
    ink.fill()
    ink.beginPath()
    ink.moveTo(38, 32)
    ink.quadraticCurveTo(14, 6, 6, 10)
    ink.quadraticCurveTo(18, 32, 6, 54)
    ink.quadraticCurveTo(14, 58, 38, 32)
    ink.fill()
    if (patch) {
      ink.fillStyle = patch
      ink.beginPath()
      ink.ellipse(84, 26, 14, 9, 0.3, 0, Math.PI * 2)
      ink.fill()
      ink.beginPath()
      ink.ellipse(56, 36, 9, 7, -0.2, 0, Math.PI * 2)
      ink.fill()
      ink.fillStyle = '#50291d'
      ink.beginPath()
      ink.arc(100, 28, 2.6, 0, Math.PI * 2)
      ink.fill()
    }
  })
}

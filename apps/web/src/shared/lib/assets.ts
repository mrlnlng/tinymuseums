import manifest from '@/generated/asset-manifest.json'
import { staticUrl } from '@/shared/lib/static'

interface BuiltImage {
  w: number
  h: number
  src: string
}

interface AssetEntry {
  w: number
  h: number
  x2: BuiltImage
  x3?: BuiltImage
}

const images = manifest.images as Record<string, AssetEntry>

export type AssetName = keyof typeof manifest.images

export function builtUrl(file: string): string {
  return staticUrl(`${manifest.base}${file}`)
}

export function modelUrl(name: keyof typeof manifest.models): string {
  return builtUrl(manifest.models[name].src)
}

// Phones stay on @2x: a phone trace spent 5.6 s uploading textures, and 2x is already sharp at phone size.
const LARGE_ASSET_MEDIA = '(min-resolution: 2.01dppx) and (min-width: 1024px)'

function screenDensity(): 2 | 3 {
  return typeof window !== 'undefined' && window.matchMedia(LARGE_ASSET_MEDIA).matches ? 3 : 2
}

export function assetUrl(name: AssetName): string {
  const { x2, x3 } = images[name]
  return builtUrl((screenDensity() === 3 && x3 ? x3 : x2).src)
}

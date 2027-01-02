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

const CSS_IMAGES: AssetName[] = [
  'floor',
  'guestboard/arrow-left',
  'hall/baseboard',
  'hall/curtain',
  'hall/wallpaper',
  'help-center',
  'home/door-sign-closed',
  'home/door-sign-open',
  'home/name-sign',
  'plaque',
  'rope',
  'sticky',
]

function cssVariableName(name: AssetName): string {
  return `--asset-${name.replaceAll('/', '-')}`
}

export function assetCssVariables(): string {
  const at2 = CSS_IMAGES.map((name) => `${cssVariableName(name)}:url(${builtUrl(images[name].x2.src)})`)
  const at3 = CSS_IMAGES.filter((name) => images[name].x3).map(
    (name) => `${cssVariableName(name)}:url(${builtUrl(images[name].x3!.src)})`,
  )
  return `:root{${at2.join(';')}}@media ${LARGE_ASSET_MEDIA}{:root{${at3.join(';')}}}`
}

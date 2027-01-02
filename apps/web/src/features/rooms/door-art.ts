import type { DoorStyle } from '@tiny/core/rooms'
import manifest from '@/generated/asset-manifest.json'
import { assetUrl, builtUrl } from '@/shared/lib/assets'

/** Where each style's picture comes from. */
export function doorArtUrl(style: DoorStyle): string {
  if (style === 'forest') return assetUrl('pond/forest-door')
  if (style === 'front') return '/assets/door.png'
  return builtUrl(manifest.galleryDoor.src)
}

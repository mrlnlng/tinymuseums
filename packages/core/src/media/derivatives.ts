import type { Derivative } from '../types.ts'

/** The unframed JPEG tiers an artist wall can offer, smallest first (imageUrl picks from these). */
export function imageVariants(derivatives: Derivative[]): Derivative[] {
  return derivatives
    .filter((derivative) => derivative.format === 'jpg')
    .sort((a, b) => a.width - b.width)
}

export function pickDerivative(
  derivatives: Derivative[],
  minWidth: number,
  format = 'jpg',
): Derivative | null {
  let suitable: Derivative | null = null
  let largest: Derivative | null = null
  for (const derivative of derivatives) {
    if (derivative.format !== format) continue
    if (!largest || derivative.width >= largest.width) largest = derivative
    if (derivative.width >= minWidth && (!suitable || derivative.width < suitable.width)) {
      suitable = derivative
    }
  }
  return suitable ?? largest
}

/** The artwork derivative a hall slot can draw first, inside its own frame, before the framed PNG has
 * downloaded: the smallest JPEG at least `minWidth` wide (the image worker's 320 px tier). Null for a
 * record without one, which then starts on its PNG tier. */
export function previewDerivative(derivatives: Derivative[] | null | undefined, minWidth = 320): Derivative | null {
  let best: Derivative | null = null
  for (const derivative of derivatives ?? []) {
    if (derivative.format !== 'jpg' || !(derivative.width > 0) || !(derivative.height > 0)) continue
    if (derivative.width < minWidth) continue
    if (!best || derivative.width < best.width) best = derivative
  }
  return best
}

/** The hall's image.variants: every stored JPEG with a real size, smallest first, one per width. */
export function hallVariants(derivatives: Derivative[] | null | undefined): Derivative[] {
  const seen = new Set<number>()
  return (derivatives ?? [])
    .filter((d) => d.format === 'jpg' && d.width > 0 && d.height > 0 && typeof d.key === 'string' && d.key !== '')
    .sort((a, b) => a.width - b.width)
    .filter((d) => (seen.has(d.width) ? false : (seen.add(d.width), true)))
}

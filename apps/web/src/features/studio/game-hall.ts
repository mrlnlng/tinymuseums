import { CONFIG } from '../hall/scene/config.ts'
import { computeLayout, type DoorSpan, type HallLayout } from '../hall/scene/layout.ts'

// The hall as the game hangs it (apps/visitor-defold/lua/hall.lua layout_of and lua/config.lua), for the
// door editor: a door set under a painting here has to stand under that same painting in the museum.

/** The Fun Zone follows the third painting. */
const FUN_ZONE_AFTER = 2
/** The door into The Odyssey Dash, right of the painting it belongs beside, and the painting after it. */
const ODYSSEY = {
  title: 'Jiji Learns to Fish',
  clearance: 0.45,
  door: { height: 2.4, aspect: 1668 / 2130, gap: 0.05 },
  painting: { height: 2.9 * CONFIG.piece.scale, aspect: 347 / 490, gap: 0.45 },
}

export interface GameHallLayout extends HallLayout {
  odyssey: { x: number; paintingX: number; paintingWidth: number; paintingHeight: number } | null
}

export function gameHallLayout(paintings: readonly { title: string; w: number }[], doors: readonly DoorSpan[]): GameHallLayout {
  const widths = paintings.map((painting) => painting.w * CONFIG.piece.scale)
  const options = { funZoneAfter: FUN_ZONE_AFTER }
  const layout = computeLayout(widths, true, doors, options)
  const beside = paintings.findIndex((painting) => painting.title === ODYSSEY.title)
  if (beside < 0) return { ...layout, odyssey: null }
  const width = ODYSSEY.door.height * ODYSSEY.door.aspect
  const x = layout.centerX[beside] + widths[beside] / 2 + ODYSSEY.clearance + ODYSSEY.door.gap + width / 2
  const paintingWidth = ODYSSEY.painting.height * ODYSSEY.painting.aspect
  const paintingX = x + width / 2 + ODYSSEY.painting.gap + paintingWidth / 2
  const spans = [...doors, { x, width }, { x: paintingX, width: paintingWidth }]
  return {
    ...computeLayout(widths, true, spans, options),
    odyssey: { x, paintingX, paintingWidth, paintingHeight: ODYSSEY.painting.height },
  }
}

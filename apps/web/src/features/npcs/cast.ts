export interface NpcCharacter {
  id: string
  name: string
  role: string
  asset: string
  anchorX: number
  /** World units the painted feet cover in one six-cel walk loop, measured from the sheet. */
  stride: number
}

// Every cel is 256×224, six cels per walk loop at 8 fps, standing on the shared ground row 208.
export const FRAME = { width: 256, height: 224, count: 6, fps: 8, anchorY: 208 } as const

// The idle cels share the walk registration. The holds let the NPC breathe and blink.
export const IDLE = {
  count: 4,
  timeline: [
    { cel: 0, until: 620 },
    { cel: 1, until: 1020 },
    { cel: 0, until: 1470 },
    { cel: 2, until: 1890 },
    { cel: 0, until: 2420 },
    { cel: 3, until: 2540 },
    { cel: 0, until: 3200 },
  ],
} as const

export function idleCel(elapsedMs: number): number {
  const duration = IDLE.timeline[IDLE.timeline.length - 1].until
  const time = elapsedMs % duration
  return IDLE.timeline.find(({ until }) => time < until)?.cel ?? 0
}

// The sheet's 192 px reference figure stands 0.68 world units tall, half the hall player.
export const WORLD_PER_PX = 0.68 / 192

export const CAST: readonly NpcCharacter[] = [
  { id: 'pip', name: 'Pip', role: 'Stamp clerk', asset: 'npcs/pip-walk', anchorX: 146, stride: 0.355 },
  { id: 'bram', name: 'Bram', role: 'Bellhop', asset: 'npcs/bram-walk', anchorX: 146, stride: 0.355 },
  { id: 'moss', name: 'Moss', role: 'Pond sketcher', asset: 'npcs/moss-walk', anchorX: 125, stride: 0.557 },
  { id: 'percy', name: 'Percy', role: 'Post carrier', asset: 'npcs/percy-walk', anchorX: 130, stride: 0.475 },
  { id: 'tuck', name: 'Tuck', role: 'Night bellhop', asset: 'npcs/tuck-walk', anchorX: 146, stride: 0.355 },
  { id: 'bun', name: 'Bun', role: 'Luggage porter', asset: 'npcs/bun-walk', anchorX: 146, stride: 0.355 },
  { id: 'sprig', name: 'Sprig', role: 'Coat check', asset: 'npcs/sprig-walk', anchorX: 146, stride: 0.355 },
  { id: 'button', name: 'Button', role: 'Lift attendant', asset: 'npcs/button-walk', anchorX: 146, stride: 0.355 },
  { id: 'kip', name: 'Kip', role: 'Doorman', asset: 'npcs/kip-walk', anchorX: 146, stride: 0.355 },
  { id: 'sorrel', name: 'Sorrel', role: 'Parcel courier', asset: 'npcs/sorrel-walk', anchorX: 130, stride: 0.475 },
  { id: 'opal', name: 'Opal', role: 'Telegram dove', asset: 'npcs/opal-walk', anchorX: 130, stride: 0.475 },
]

// The six residents follow one shared schedule; the five wanderers stay local to each browser.
export const RESIDENT_IDS = ['opal', 'tuck', 'sprig', 'sorrel', 'percy', 'kip'] as const
export const WANDERER_IDS = ['pip', 'bram', 'moss', 'bun', 'button'] as const

// The mean painted gait across the walk sheets (see stride on each cast member).
export const NPC_WALK_SPEED = 0.55

const BY_ID = new Map(CAST.map((character) => [character.id, character]))

/** A cast member by id; an unknown id is a data bug, so it throws rather than returning a placeholder. */
export function castMember(id: string): NpcCharacter {
  const character = BY_ID.get(id)
  if (!character) throw new Error(`Unknown NPC: ${id}`)
  return character
}

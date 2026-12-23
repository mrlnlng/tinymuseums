import { defineSlot, docBytes, type SlotDef } from './define.ts'
import { letters } from './letters.ts'
import { advent } from './advent.ts'
import { outfit } from './outfit.ts'

export { defineSlot, docBytes, type SlotDef }
export * from './merge.ts'
export { CHARACTERS, CLASHES_WITH_TOP, isTopPiece, outfit, type CharacterChoice, type Outfit } from './outfit.ts'
export { presence, type PresencePrefs } from './presence.ts'
export { SEEN_CAP, letters, type LetterSlot } from './letters.ts'
export { ADVENT_COUNT, advent, type AdventSlot } from './advent.ts'

export const SLOTS: Record<string, SlotDef<unknown>> = {
  [outfit.name]: outfit as SlotDef<unknown>,
  [letters.name]: letters as SlotDef<unknown>,
  [advent.name]: advent as SlotDef<unknown>,
}

export function slotDef(
  name: string,
  registry: Record<string, SlotDef<unknown>> = SLOTS,
): SlotDef<unknown> | null {
  return Object.hasOwn(registry, name) ? registry[name] : null
}

export function upgrade(def: SlotDef<unknown>, version: number, raw: unknown): unknown | null {
  if (version > def.version) return null
  let doc = raw
  try {
    for (let v = version; v < def.version; v++) {
      const migrate = def.migrations[v]
      if (!migrate) return null
      doc = migrate(doc)
    }
  } catch {
    return null
  }
  return def.parse(doc)
}

/**
 * The member's letters in the server slot (`@tiny/core/slots` letters) and back. Pure, so it is tested
 * without a browser. Guests' progress never goes through here.
 */
import type { LetterSlot } from '@tiny/core/slots'
import { isLetterId, type LetterId, type QuestKind } from './letters.ts'
import type { LetterProgress } from './progress.ts'

const KIND = /^[a-z][a-z-]{0,31}$/

export function toSlot(progress: LetterProgress): LetterSlot {
  const counters: Record<string, number> = {}
  for (const [kind, n] of Object.entries(progress.counters)) if (KIND.test(kind) && typeof n === 'number') counters[kind] = n
  const seen: Record<string, string[]> = {}
  for (const [kind, list] of Object.entries(progress.seen)) if (KIND.test(kind) && Array.isArray(list)) seen[kind] = [...new Set(list)]
  const ids = (list: LetterId[]) => [...new Set(list)].sort((a, b) => a - b)
  return { delivered: ids(progress.delivered), opened: ids(progress.opened), completed: ids(progress.completed), counters, seen }
}

/** Letter ids this build does not know are left out; they stay in the slot for a newer build. */
export function fromSlot(doc: LetterSlot): LetterProgress {
  return {
    version: 1,
    delivered: doc.delivered.filter(isLetterId),
    opened: doc.opened.filter(isLetterId),
    completed: doc.completed.filter(isLetterId),
    counters: { ...doc.counters } as Partial<Record<QuestKind, number>>,
    seen: Object.fromEntries(Object.entries(doc.seen).map(([k, v]) => [k, [...v]])) as Partial<Record<QuestKind, string[]>>,
  }
}

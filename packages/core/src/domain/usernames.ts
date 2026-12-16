import { randomInt, randomUUID } from 'node:crypto'
import { checkDisplayName } from '../presence/names.ts'

const PREFIXES = ['lil', 'smol', 'its', 'the', 'just', 'not', 'mini', 'wee', 'itty', 'teeny']
const NOUNS = [
  'doodle', 'brush', 'easel', 'canvas', 'palette', 'sketch', 'mural', 'crayon',
  'ink', 'quill', 'smudge', 'swatch', 'muse', 'frame', 'mosaic', 'collage',
  'clay', 'glaze', 'pigment', 'hue', 'tint', 'studio', 'print', 'chalk',
  'pencil', 'marker', 'scribble', 'blot', 'gouache', 'pastel',
]
const BASES = PREFIXES.flatMap((prefix) => NOUNS.map((noun) => `${prefix}_${noun}`))
  .filter((name) => checkDisplayName(name).ok)

type FindTaken = (candidates: string[]) => Promise<Set<string>>

export async function suggestUsernames(findTaken: FindTaken, count: number): Promise<string[]> {
  const taken = await findTaken(BASES)
  const available = BASES.filter((name) => !taken.has(name))
  const names = new Set<string>()
  while (available.length && names.size < count) {
    const [name] = available.splice(randomInt(available.length), 1)
    names.add(name)
  }

  for (let attempt = 0; attempt < 15 && names.size < count; attempt++) {
    const name = `${BASES[randomInt(BASES.length)]}_${randomUUID().slice(0, 4)}`
    if (!names.has(name) && checkDisplayName(name).ok && !(await findTaken([name])).has(name)) names.add(name)
  }
  if (names.size < count) throw new Error('Could not generate an available username')
  return [...names]
}

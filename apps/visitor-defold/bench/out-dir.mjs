// Fresh results go to $OUT (default out/compare/<timestamp> under the cwd); checked-in archives are never written.
import { mkdirSync } from 'node:fs'
import { resolve, relative, isAbsolute } from 'node:path'
export function outDir(...archives) {
  const out = resolve(process.env.OUT || `out/compare/${new Date().toISOString().replace(/[:.]/g, '-')}`)
  for (const a of archives) {
    const rel = relative(resolve(a), out)
    if (!rel.startsWith('..') && !isAbsolute(rel)) throw new Error(`OUT=${out} is inside the archive ${a}; pick a fresh directory`)
  }
  mkdirSync(out, { recursive: true })
  return out
}

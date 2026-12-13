// Prints the Q table: node packages/core/src/paint/fixtures/q-table.ts
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Painting } from '../analyze.ts'
import { appraise } from '../price.ts'
import { adversarialSet, replayOf } from './generators.ts'

const here = dirname(fileURLToPath(import.meta.url))

export interface HandPainting extends Painting {
  tier: 'good' | 'modest'
}

export function loadHand(): { name: string; p: HandPainting }[] {
  const dir = join(here, 'hand')
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => ({ name: f.replace(/\.json$/, ''), p: JSON.parse(readFileSync(join(dir, f), 'utf8')) as HandPainting }))
}

const pad = (s: string | number, n: number): string => String(s).padStart(n)
const f2 = (v: number): string => v.toFixed(2)

export function printTable(): void {
  const hand = loadHand()
  const rows: { group: string; name: string; sim: number; p: Painting }[] = [
    ...hand.map((h) => ({ group: h.p.tier, name: h.name, sim: 1, p: h.p as Painting })),
    ...adversarialSet().map((a) => ({ group: 'adversarial', name: a.name, sim: a.sim, p: a.painting })),
  ]
  const first = hand.find((h) => h.p.tier === 'good')!
  for (const sim of [0.5, 0.25]) {
    const a = replayOf(first.p, first.name, sim)
    rows.push({ group: 'adversarial', name: a.name, sim: a.sim, p: a.painting })
  }
  console.log(`${'group'.padEnd(11)}${'name'.padEnd(30)}${pad('strk', 5)}${pad('C', 5)}${pad('Vb', 4)}${pad('Xa', 5)}${pad('Dm', 4)}${pad('e', 5)}${pad('Cp', 5)}${pad('coh', 5)}${pad('sp', 5)}${pad('Sd', 5)}${pad('Ms', 5)}${pad('Q', 6)}${pad('Qspec', 6)}${pad('Mcons', 7)}${pad('Meff', 7)}${pad('A0', 5)}${pad('cost', 6)}${pad('profit', 7)}  ok`)
  for (const r of rows) {
    const a = appraise(r.p, { sim: r.sim })
    const f = a.features
    const ok = r.group === 'adversarial' ? (a.q < 0.15 || a.a0 < a.costBasis ? 'pass' : 'FAIL') : ''
    console.log(`${r.group.padEnd(11)}${r.name.padEnd(30)}${pad(r.p.strokes.length, 5)}${pad(f2(f.C), 5)}${pad(f.Vb, 4)}${pad(f2(f.Xa), 5)}${pad(f.Dm, 4)}${pad(f2(f.e), 5)}${pad(f2(f.Cp), 5)}${pad(f2(f.coh), 5)}${pad(f2(f.sp), 5)}${pad(f2(f.Sd), 5)}${pad(f.Ms, 5)}${pad(a.q.toFixed(3), 6)}${pad(a.qSpec.toFixed(3), 6)}${pad(a.mCons.toFixed(0), 7)}${pad(a.mEff.toFixed(0), 7)}${pad(a.a0, 5)}${pad(a.costBasis.toFixed(0), 6)}${pad((a.a0 - a.costBasis).toFixed(0), 7)}  ${ok}`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) printTable()

import { CU_PER_UNIT, isPigmentId, pigmentOf, tubeCu } from './pigments.ts'

/**
 * Pot maths (spec 3.3), integer-only. All amounts are centi-units (cu); 1 unit = 100 cu. The Lua mirror
 * (lua/paint_pots.lua) is checked against fixtures/pot-golden.json.
 *
 * Golden case shape: an array of { "op": <op>, "input": {...}, "expect": {...} | { "error": "<code>" } }.
 * Recipe  = [[pigmentId, parts], ...]  (1-8 distinct pigments, parts 1-10). Pot = { recipe, cu } with the recipe
 * reduced and sorted by pigment id; an empty well is null.
 *   mixSplit      input { recipe, units }        expect { split }   cu per recipe entry, in the order given
 *   recipeKey     input { recipe }               expect { key, recipe }   reduced + sorted, key "id:parts,id:parts"
 *   topUp         input { pot, recipe, units }   expect { pot, split }    mix into a well (pot null = empty well)
 *   draw          input { pot, cu }              expect { pot }
 *   refund        input { pot, cu }              expect { pot }
 *   stampsPerCu   input { recipe }               expect { e6 }      stamps per cu times 1,000,000, floored
 * Error codes: bad_recipe, bad_units, bad_amount, well_busy (different recipe in a non-empty well), cap (pot
 * would pass 500 u), empty (no pot, or pot at 0 cu), no_paint (pot has less than asked).
 *
 * Integer formulas:
 *   mixSplit: total = units*100, P = sum parts; q_i = floor(total*parts_i / P), r_i = total*parts_i mod P;
 *     the total - sum q_i leftover cu go one each to the entries with the largest r_i, ties to the lower pigment id.
 *   recipeKey: sort by pigment id, divide every parts by the GCD of all parts.
 *   stampsPerCu = sum parts_i * price_i / tube_cu_i / sum parts. With p_i = price_i * (10000 / tube_cu_i)
 *     (stamps per 10000 cu; 10000 divides every tube_cu), e6 = floor(100 * sum(parts_i * p_i) / sum parts).
 */
export type Recipe = [number, number][]
export interface Pot {
  recipe: Recipe
  cu: number
}
export type PotResult<T> = T | { error: string }

export const POT_CAP_CU = 500 * CU_PER_UNIT
export const MAX_MIX_UNITS = 200
export const MAX_RECIPE_PIGMENTS = 8
export const MAX_PARTS = 10

const err = (error: string) => ({ error })
const isInt = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi

export function validRecipe(recipe: unknown): recipe is Recipe {
  if (!Array.isArray(recipe) || recipe.length < 1 || recipe.length > MAX_RECIPE_PIGMENTS) return false
  const ids = new Set<number>()
  for (const e of recipe) {
    if (!Array.isArray(e) || e.length !== 2 || !isPigmentId(e[0]) || !isInt(e[1], 1, MAX_PARTS)) return false
    ids.add(e[0])
  }
  return ids.size === recipe.length
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))

/** Reduced by GCD and sorted by pigment id. The recipe must be valid. */
export function reduceRecipe(recipe: Recipe): Recipe {
  const g = recipe.reduce((acc, [, parts]) => gcd(acc, parts), 0)
  return recipe.map(([id, parts]): [number, number] => [id, parts / g]).sort((a, b) => a[0] - b[0])
}

export const recipeKey = (recipe: Recipe): string => reduceRecipe(recipe).map(([id, parts]) => `${id}:${parts}`).join(',')

/** Largest-remainder split of units*100 cu over the recipe, in the order given. */
export function mixSplit(recipe: Recipe, units: number): number[] {
  const total = units * CU_PER_UNIT
  const P = recipe.reduce((acc, [, parts]) => acc + parts, 0)
  const split = recipe.map(([, parts]) => Math.floor((total * parts) / P))
  const rem = recipe.map(([, parts]) => (total * parts) % P)
  let left = total - split.reduce((a, b) => a + b, 0)
  const order = recipe.map((_, i) => i).sort((a, b) => rem[b]! - rem[a]! || recipe[a]![0] - recipe[b]![0])
  for (const i of order) {
    if (left === 0) break
    split[i]!++
    left--
  }
  return split
}

export function stampsPerCuE6(recipe: Recipe): number {
  let sum = 0
  let parts = 0
  for (const [id, p] of recipe) {
    const pig = pigmentOf(id)!
    sum += p * pig.price * (10000 / tubeCu(pig))
    parts += p
  }
  return Math.floor((100 * sum) / parts)
}

export function topUp(pot: Pot | null, recipe: Recipe, units: number): PotResult<{ pot: Pot; split: number[] }> {
  if (!validRecipe(recipe)) return err('bad_recipe')
  if (!isInt(units, 1, MAX_MIX_UNITS)) return err('bad_units')
  const key = reduceRecipe(recipe)
  if (pot && recipeKey(pot.recipe) !== recipeKey(key)) return err('well_busy')
  const cu = (pot ? pot.cu : 0) + units * CU_PER_UNIT
  if (cu > POT_CAP_CU) return err('cap')
  return { pot: { recipe: key, cu }, split: mixSplit(recipe, units) }
}

export function draw(pot: Pot | null, cu: number): PotResult<{ pot: Pot }> {
  if (!isInt(cu, 1, POT_CAP_CU)) return err('bad_amount')
  if (!pot || pot.cu === 0) return err('empty')
  if (cu > pot.cu) return err('no_paint')
  return { pot: { recipe: pot.recipe, cu: pot.cu - cu } }
}

/** Undo puts a stroke's cu back; the pot keeps its recipe (the undo floor guarantees it is the same one). */
export function refund(pot: Pot | null, cu: number): PotResult<{ pot: Pot }> {
  if (!isInt(cu, 1, POT_CAP_CU)) return err('bad_amount')
  if (!pot) return err('empty')
  if (pot.cu + cu > POT_CAP_CU) return err('cap')
  return { pot: { recipe: pot.recipe, cu: pot.cu + cu } }
}

/** Runs one golden case; the test and any generator share it. */
export function runCase(op: string, input: any): unknown {
  switch (op) {
    case 'mixSplit':
      if (!validRecipe(input.recipe)) return err('bad_recipe')
      if (!isInt(input.units, 1, MAX_MIX_UNITS)) return err('bad_units')
      return { split: mixSplit(input.recipe, input.units) }
    case 'recipeKey':
      if (!validRecipe(input.recipe)) return err('bad_recipe')
      return { key: recipeKey(input.recipe), recipe: reduceRecipe(input.recipe) }
    case 'topUp':
      return topUp(input.pot, input.recipe, input.units)
    case 'draw':
      return draw(input.pot, input.cu)
    case 'refund':
      return refund(input.pot, input.cu)
    case 'stampsPerCu':
      if (!validRecipe(input.recipe)) return err('bad_recipe')
      return { e6: stampsPerCuE6(input.recipe) }
    default:
      throw new Error(`unknown op ${op}`)
  }
}

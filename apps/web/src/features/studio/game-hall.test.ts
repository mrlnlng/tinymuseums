import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gameHallLayout } from './game-hall.ts'

const portrait = { w: 2.0525 }
const landscape = { w: 2.9 }
const paintings = [
  { title: 'Jiji Learns to Fish', ...portrait },
  { title: "Totoro's Starry Night", ...portrait },
  { title: "Mononoke's Meadow", ...landscape },
  ...Array.from({ length: 11 }, (_, i) => ({ title: `p${i + 4}`, ...((i + 4) % 3 === 0 ? landscape : portrait) })),
]
const CENTRES = [8.0636, 16.5989, 20.9685, 28.7131, 32.5403, 42.5099, 46.8795, 50.7067, 55.0763, 59.4459, 63.2731, 67.6427, 72.0123, 75.8395]
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-3, `${a} is not ${b}`)

// The same numbers are in apps/visitor-defold/test/studio_doors_model_test.lua: both editors and the game agree.
test('the door editor hangs the hall as the game does, the Odyssey Dash door and the Fun Zone included', () => {
  const hall = gameHallLayout(paintings, [{ x: 22.35, width: 0.6432, top: 0.58 }])
  hall.centerX.forEach((x, i) => near(x, CENTRES[i]))
  assert.equal(hall.centerX.length, CENTRES.length)
  near(hall.guestBoardX!, 24.5995)
  near(hall.cafeX!, 37.2539)
  near(hall.giftShopX!, 79.4031)
  near(hall.odyssey!.x, 10.8169)
  assert.ok(hall.lift[2] > 0 && hall.lift[1] === 0, "the pond door stands under Mononoke's Meadow, not Totoro")
})

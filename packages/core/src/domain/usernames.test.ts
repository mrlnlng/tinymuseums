import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDisplayName } from '../presence/names.ts'
import { suggestUsernames } from './usernames.ts'

test('username suggestions use the remaining clean name before adding random IDs', async () => {
  const names = await suggestUsernames(async (candidates) => {
    return new Set(candidates.filter((name) => /^[a-z]+_[a-z]+$/.test(name) && name !== 'lil_doodle'))
  }, 3)
  assert.equal(names[0], 'lil_doodle')
  assert.equal(new Set(names).size, 3)
  for (const name of names.slice(1)) {
    assert.match(name, /^[a-z]+_[a-z]+_[0-9a-f]{4}$/)
    assert.equal(checkDisplayName(name).ok, true)
  }
})

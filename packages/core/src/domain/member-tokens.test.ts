import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isMemberToken, tokenLifetimeSeconds } from './member-tokens.ts'

test('token lifetimes follow the plan: verify and email change 24 hours, reset 1 hour', () => {
  assert.equal(tokenLifetimeSeconds('verify'), 24 * 60 * 60)
  assert.equal(tokenLifetimeSeconds('email_change'), 24 * 60 * 60)
  assert.equal(tokenLifetimeSeconds('reset'), 60 * 60)
})

test('only generated-looking tokens are accepted', () => {
  assert.equal(isMemberToken('A'.repeat(43)), true)
  assert.equal(isMemberToken('abc-_123'), false)
  assert.equal(isMemberToken('A'.repeat(200)), false)
  assert.equal(isMemberToken(null), false)
  assert.equal(isMemberToken(42), false)
})

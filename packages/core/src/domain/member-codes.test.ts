import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isEmailCode, newEmailCode, normalizeEmailCode } from './member-codes.ts'

test('a code is exactly six crypto-random digits, including leading zeroes', () => {
  const seen = new Set<string>()
  for (let index = 0; index < 500; index += 1) {
    const code = newEmailCode()
    assert.match(code, /^\d{6}$/)
    assert.equal(isEmailCode(code), true)
    seen.add(code)
  }
  assert.ok(seen.size > 100, 'codes should not repeat in a short run')
})

test('spaces are stripped and only six digits count as a code', () => {
  assert.equal(normalizeEmailCode(' 123 456 '), '123456')
  assert.equal(normalizeEmailCode('12\t34\n56'), '123456')
  assert.equal(isEmailCode(normalizeEmailCode('123 456')), true)
  assert.equal(isEmailCode('12345'), false)
  assert.equal(isEmailCode('1234567'), false)
  assert.equal(isEmailCode('12345a'), false)
  assert.equal(isEmailCode(''), false)
})

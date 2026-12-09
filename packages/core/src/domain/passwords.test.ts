import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { isBreachedPassword, isCommonPassword, isWeakPassword, type FetchLike } from './passwords.ts'

delete process.env.PASSWORD_BREACH_CHECK

test('the built-in list rejects the obvious passwords, whatever the case', () => {
  assert.equal(isCommonPassword('password'), true)
  assert.equal(isCommonPassword('PASSWORD'), true)
  assert.equal(isCommonPassword('123456789'), true)
  assert.equal(isCommonPassword('qwerty123'), true)
  assert.equal(isCommonPassword('Quiet-heron-31-lamps'), false)
})

test('the range query sends only the sha1 prefix and matches the suffix', async () => {
  const password = 'hunter2-but-longer'
  const hash = createHash('sha1').update(password).digest('hex').toUpperCase()
  const prefix = hash.slice(0, 5)
  const suffix = hash.slice(5)
  let requested = ''

  const fetchFn: FetchLike = async (input) => {
    requested = String(input)
    return new Response(`0000000000000000000000000000000000A:1\r\n${suffix}:42\r\n`)
  }

  assert.equal(await isBreachedPassword(password, { fetchFn }), true)
  assert.equal(requested, `https://api.pwnedpasswords.com/range/${prefix}`)
  assert.ok(!requested.includes(suffix))
})

test('a range answer without the suffix is not a breach', async () => {
  const fetchFn: FetchLike = async () => new Response('0000000000000000000000000000000000A:1\r\n')
  assert.equal(await isBreachedPassword('Quiet-heron-31-lamps', { fetchFn }), false)
})

test('a failed or slow range lookup fails open', async () => {
  const fetchFn: FetchLike = async () => {
    throw new Error('offline')
  }
  assert.equal(await isBreachedPassword('Quiet-heron-31-lamps', { fetchFn }), false)
  assert.equal(await isWeakPassword('password'), true)
})

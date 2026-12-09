import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { env } from './env.ts'
import { listUnsubscribeHeaders, museumNewsMessage } from './mail.ts'

const previous = process.env.MAIL_POSTAL_ADDRESS

afterEach(() => {
  if (previous === undefined) delete process.env.MAIL_POSTAL_ADDRESS
  else process.env.MAIL_POSTAL_ADDRESS = previous
})

test('a news email carries one-click headers, the why-line and the postal address', () => {
  process.env.MAIL_POSTAL_ADDRESS = '1 Test Street, Testville'
  const message = museumNewsMessage({ subject: 'Winter news', body: 'A new artist.\n\nA seasonal event.' }, 'token-123')

  const url = `${env.publicBaseUrl}/account/unsubscribe?token=token-123`
  assert.equal(message.kind, 'notification')
  assert.deepEqual(message.headers, {
    'List-Unsubscribe': `<${url}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  })
  assert.match(message.body, /asked to hear museum news/)
  assert.match(message.body, /1 Test Street, Testville/)
  assert.match(message.body, /Unsubscribe: .*token-123/)
  assert.match(message.html ?? '', /1 Test Street, Testville/)
  assert.match(message.html ?? '', /Unsubscribe/)
})

test('the List-Unsubscribe helper always pairs the URL with the one-click marker', () => {
  assert.deepEqual(listUnsubscribeHeaders('https://example.test/u'), {
    'List-Unsubscribe': '<https://example.test/u>',
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  })
})

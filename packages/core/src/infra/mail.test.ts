import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { env } from './env.ts'
import {
  emailCodeMessage,
  listUnsubscribeHeaders,
  museumNewsMessage,
  noAccountEmailMessage,
} from './mail.ts'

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

test('a sign-in code email is transactional, names the code in the subject and sets it large', () => {
  const message = emailCodeMessage('123456')
  assert.equal(message.kind, 'transactional')
  assert.equal(message.subject, 'Your Tiny Museums code: 123456')
  assert.match(message.body, /\n123456\n/)
  assert.match(message.body, /It works for 10 minutes\./)
  assert.match(message.body, /If you didn't ask for this, ignore this email\./)
  assert.match(message.html ?? '', /font-size:36px/)
  assert.match(message.html ?? '', /123456/)
  assert.equal(message.headers, undefined)
})

test('every email is a whole HTML document with a language, a character set and a title', () => {
  process.env.MAIL_POSTAL_ADDRESS = '1 Test Street, Testville'
  const messages = [
    emailCodeMessage('123456'),
    noAccountEmailMessage(),
    museumNewsMessage({ subject: 'Winter news', body: 'A new artist.' }, 'token-123'),
  ]
  for (const message of messages) {
    const html = message.html ?? ''
    assert.match(html, /^<!doctype html><html lang="en"><head>/)
    assert.match(html, /<meta charset="utf-8">/)
    assert.match(html, /<title>[^<]+<\/title><\/head><body /)
    assert.match(html, /<\/body><\/html>$/)
  }
})

test('the no-account note carries no code and points at Make an account', () => {
  const message = noAccountEmailMessage()
  assert.equal(message.kind, 'transactional')
  assert.match(message.body, /no Tiny Museums account for this address yet/i)
  assert.match(message.body, /Make an account/)
  assert.doesNotMatch(message.body, /\b\d{6}\b/)
  assert.doesNotMatch(message.html ?? '', /\b\d{6}\b/)
})

test('the List-Unsubscribe helper always pairs the URL with the one-click marker', () => {
  assert.deepEqual(listUnsubscribeHeaders('https://example.test/u'), {
    'List-Unsubscribe': '<https://example.test/u>',
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  })
})

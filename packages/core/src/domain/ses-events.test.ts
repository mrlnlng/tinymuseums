import assert from 'node:assert/strict'
import { createSign, generateKeyPairSync, type KeyObject } from 'node:crypto'
import { test } from 'node:test'
import {
  handleSesEvent,
  isSnsCertificateUrl,
  snsStringToSign,
  verifySnsSignature,
  type SnsEnvelope,
} from './ses-events.ts'

const CERT_URL = 'https://sns.us-east-1.amazonaws.com/SimpleNotificationService-test.pem'

function keys(): { privateKey: KeyObject; publicPem: string } {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  return { privateKey, publicPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() }
}

function notification(overrides: Partial<SnsEnvelope> = {}): SnsEnvelope {
  return {
    Type: 'Notification',
    MessageId: 'message-1',
    Message: JSON.stringify({ notificationType: 'Complaint' }),
    Timestamp: '2026-12-08T12:00:00.000Z',
    TopicArn: 'arn:aws:sns:us-east-1:123456789012:tiny-museum-mail',
    SignatureVersion: '2',
    Signature: '',
    SigningCertURL: CERT_URL,
    ...overrides,
  }
}

function sign(message: SnsEnvelope, privateKey: KeyObject): string {
  const canonical = snsStringToSign(message)
  assert.ok(canonical)
  const signer = createSign(message.SignatureVersion === '1' ? 'RSA-SHA1' : 'RSA-SHA256')
  signer.update(canonical)
  signer.end()
  return signer.sign(privateKey, 'base64')
}

test('the signing certificate URL must be an HTTPS SNS host', () => {
  assert.equal(isSnsCertificateUrl(CERT_URL), true)
  assert.equal(isSnsCertificateUrl(CERT_URL.replace('https:', 'http:')), false)
  assert.equal(isSnsCertificateUrl('https://sns.us-east-1.amazonaws.com.evil.test/cert.pem'), false)
  assert.equal(isSnsCertificateUrl('https://sns.us-east-1.amazonaws.com/cert.pem?next=evil'), true)
  assert.equal(isSnsCertificateUrl('https://sns.us-east-1.amazonaws.com/cert.pem/evil'), false)
  assert.equal(isSnsCertificateUrl('https://example.test/cert.pem'), false)
  assert.equal(isSnsCertificateUrl(null), false)
})

test('SNS string to sign includes Subject only when it is present', () => {
  const without = snsStringToSign(notification())
  const withSubject = snsStringToSign(notification({ Subject: 'A note' }))
  assert.ok(without && withSubject)
  assert.equal(without.includes('Subject'), false)
  assert.match(withSubject, /Subject\nA note\n/)
})

test('a SignatureVersion 2 notification verifies with a generated keypair', async () => {
  const { privateKey, publicPem } = keys()
  const message = notification()
  message.Signature = sign(message, privateKey)

  assert.equal(await verifySnsSignature(message, async () => publicPem), true)

  const tampered = { ...message, Message: JSON.stringify({ notificationType: 'Bounce' }) }
  assert.equal(await verifySnsSignature(tampered, async () => publicPem), false)
})

test('a SignatureVersion 1 notification verifies with RSA-SHA1', async () => {
  const { privateKey, publicPem } = keys()
  const message = notification({ SignatureVersion: '1' })
  message.Signature = sign(message, privateKey)

  assert.equal(await verifySnsSignature(message, async () => publicPem), true)
  assert.equal(
    await verifySnsSignature(message, async () => keys().publicPem),
    false,
  )
})

test('a certificate URL outside SNS is never fetched', async () => {
  const message = notification({ SigningCertURL: 'https://evil.test/cert.pem' })
  let fetched = false
  const ok = await verifySnsSignature(message, async () => {
    fetched = true
    return ''
  })
  assert.equal(ok, false)
  assert.equal(fetched, false)
})

test('SubscriptionConfirmation fetches a signed SNS URL and refuses another host', async () => {
  const { privateKey, publicPem } = keys()
  const confirmation = notification({
    Type: 'SubscriptionConfirmation',
    SubscribeURL: 'https://sns.us-east-1.amazonaws.com/confirm?token=abc',
    Token: 'abc',
  })
  confirmation.Signature = sign(confirmation, privateKey)

  const fetched: string[] = []
  assert.equal(
    await handleSesEvent(confirmation, {
      fetchCertificate: async () => publicPem,
      fetchSubscription: async (url) => {
        fetched.push(url)
      },
      expectedTopicArn: confirmation.TopicArn,
    }),
    'ok',
  )
  assert.deepEqual(fetched, [confirmation.SubscribeURL])

  const elsewhere = { ...confirmation, SubscribeURL: 'https://evil.test/confirm' }
  elsewhere.Signature = sign(elsewhere, privateKey)
  assert.equal(
    await handleSesEvent(elsewhere, {
      fetchCertificate: async () => publicPem,
      expectedTopicArn: elsewhere.TopicArn,
    }),
    'invalid',
  )
})

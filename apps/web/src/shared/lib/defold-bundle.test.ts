import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  SHARE_IMAGE_HEIGHT,
  SHARE_IMAGE_PATH,
  SHARE_IMAGE_WIDTH,
  injectShareHead,
  requestOrigin,
  requestPageUrl,
  shareHeadTags,
} from './defold-bundle.ts'

const savedBase = process.env.PUBLIC_BASE_URL
const withBase = (value: string | undefined) => {
  if (value === undefined) delete process.env.PUBLIC_BASE_URL
  else process.env.PUBLIC_BASE_URL = value
}

const TITLE = 'Inspiratiq’s Tiny Museum'
const DESCRIPTION = 'A tiny museum you can walk through. Every artist gets a wall; every wall is worth stopping at.'
const PAGE = 'https://museum.example/museum/r/my-room'
const IMAGE = 'https://museum.example/og/preview.jpg'

test('the preview tags are complete and absolute', () => {
  const tags = shareHeadTags({ url: PAGE, image: IMAGE })
  const want = [
    `<title>${TITLE}</title>`,
    `<meta name="description" content="${DESCRIPTION}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${TITLE}">`,
    `<meta property="og:title" content="${TITLE}">`,
    `<meta property="og:description" content="${DESCRIPTION}">`,
    `<meta property="og:url" content="${PAGE}">`,
    `<meta property="og:image" content="${IMAGE}">`,
    `<meta property="og:image:width" content="1050">`,
    `<meta property="og:image:height" content="600">`,
    '<meta property="og:image:alt" content="A black cat as the Mona Lisa in a gold frame on the red museum wall, beside a curtained doorway, a flower arch and a rule book on a pillar.">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${TITLE}">`,
    `<meta name="twitter:description" content="${DESCRIPTION}">`,
    `<meta name="twitter:image" content="${IMAGE}">`,
  ]
  for (const tag of want) assert.ok(tags.includes(tag), `missing ${tag}`)
  assert.equal(SHARE_IMAGE_WIDTH, 1050)
  assert.equal(SHARE_IMAGE_HEIGHT, 600)
  assert.equal(SHARE_IMAGE_PATH, '/og/preview.jpg')
})

test('the engine title is replaced, never duplicated', () => {
  const template = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Tiny Museums 0.1.0</title></head><body></body></html>'
  const html = injectShareHead(template, { baseHref: '/__defold/', url: PAGE, image: IMAGE })
  assert.equal((html.match(/<title\b/gi) ?? []).length, 1)
  assert.ok(html.includes(`<title>${TITLE}</title>`))
  assert.ok(!html.includes('Tiny Museums 0.1.0'))
  assert.ok(html.includes('<base href="/__defold/">'))
  assert.ok(html.indexOf('<base') < html.indexOf('<title>'))
})

test('old share metas are replaced too', () => {
  const template = '<html><head><title>old</title><meta property="og:title" content="old"><meta name="twitter:card" content="summary"></head></html>'
  const html = injectShareHead(template, { url: PAGE, image: IMAGE })
  assert.equal((html.match(/og:title/g) ?? []).length, 1)
  assert.equal((html.match(/twitter:card/g) ?? []).length, 1)
  assert.ok(html.includes('content="summary_large_image"'))
})

test('inserted values are escaped', () => {
  const title = 'A & B <C> "D" \'E\''
  const url = 'https://museum.example/a?x=1&y="2"'
  const html = injectShareHead('<html><head></head></html>', { url, image: 'https://museum.example/i.jpg?a=1&b=2', title })
  assert.ok(html.includes('<title>A &amp; B &lt;C&gt; &quot;D&quot; &#39;E&#39;</title>'))
  assert.ok(html.includes('content="https://museum.example/a?x=1&amp;y=&quot;2&quot;"'))
  assert.ok(html.includes('content="https://museum.example/i.jpg?a=1&amp;b=2"'))
  assert.ok(!html.includes('<C>'))
})

test('PUBLIC_BASE_URL wins over the request origin', () => {
  withBase('https://museum.example/')
  try {
    const request = new Request('http://internal:3000/museum/r/my-room?x=1', {
      headers: { 'x-forwarded-proto': 'http', 'x-forwarded-host': 'wrong.example' },
    })
    assert.equal(requestOrigin(request), 'https://museum.example')
    assert.equal(requestPageUrl(request), 'https://museum.example/museum/r/my-room?x=1')
  } finally {
    withBase(savedBase)
  }
})

test('without PUBLIC_BASE_URL the forwarded origin is used', () => {
  withBase(undefined)
  try {
    const request = new Request('http://localhost:3000/museum', {
      headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'museum.example' },
    })
    assert.equal(requestOrigin(request), 'https://museum.example')
    assert.equal(requestPageUrl(request), 'https://museum.example/museum')
  } finally {
    withBase(savedBase)
  }
})

test('a request without forwarded headers falls back to its own origin', () => {
  withBase(undefined)
  try {
    const request = new Request('http://localhost:3000/museum/pond')
    assert.equal(requestOrigin(request), 'http://localhost:3000')
    assert.equal(requestPageUrl(request), 'http://localhost:3000/museum/pond')
  } finally {
    withBase(savedBase)
  }
})

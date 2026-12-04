// Writes packs/manifest.json for the web bundle (Line A). The pack is the zip Bob publishes; the
// manifest is page data beside it, not a Defold resource.
//
// digest is Defold's 64-bit hash() over the pack with every NUL byte replaced by 0x01 (hash() takes a C
// string and stops at NUL; a zip always contains NULs). The client checks it together with bytes. This
// is a non-cryptographic corruption check; sha256 is recorded in the manifest for the future, but the
// engine has no SHA-256 and the client cannot compute it cheaply. Replace digest with sha256 when the
// engine (or a tiny web extension) offers one.
//
// Usage: node scripts/liveupdate-manifest.mjs <pack.zip> <name> <engine-version> <manifest.json>
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { digestOf } from './pack-hash.mjs'

const [packPath, name, engine, outPath] = process.argv.slice(2)
if (!packPath || !name || !engine || !outPath) {
  console.error('usage: liveupdate-manifest.mjs <pack.zip> <name> <engine-version> <manifest.json>')
  process.exit(2)
}
if (!existsSync(packPath)) {
  console.error(`no pack at ${packPath}`)
  process.exit(2)
}

const bytes = readFileSync(packPath)
const sha256 = createHash('sha256').update(bytes).digest('hex')
const entry = {
  file: `packs/${name}.zip`,
  bytes: bytes.length,
  digest: digestOf(bytes),
  sha256,
}

let manifest = { format: 1, engine, packs: {} }
if (existsSync(outPath)) {
  try {
    const old = JSON.parse(readFileSync(outPath, 'utf8'))
    if (old && old.format === 1 && old.engine === engine && old.packs) manifest = old
  } catch {}
}
manifest.format = 1
manifest.engine = engine
manifest.packs = { ...(manifest.packs ?? {}), [name]: entry }
manifest.packs = Object.fromEntries(Object.entries(manifest.packs).sort(([a], [b]) => a.localeCompare(b)))
writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n')
console.log(`${name}.zip ${bytes.length} bytes digest ${entry.digest} sha256 ${sha256}`)

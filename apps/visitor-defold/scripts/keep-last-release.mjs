// A tab opened before a release still asks for its own build's files: rooms it has not opened, characters,
// music. Hosting replaces the whole site at once, so the new site must carry them. This copies what the live
// site's current and recent builds use, and this build does not, into the staged bundle.
//
// Each staged bundle lists its files in immutable/releases.json: [{ at, files }], newest first. The archive is
// left out: a page has all of it before the game starts. A site that cannot be read does not fail a release.
//
// Usage: node scripts/keep-last-release.mjs <staged bundle> <the live bundle's address, or nothing on a first release>
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const LIST = 'immutable/releases.json'
const KEEP_MS = 7 * 24 * 3600 * 1000
const KEEP = 3 // earlier releases, at most
const PATH = /^immutable\/raw\/([0-9a-f]{32})\/[\w@.-]+$/
const BOOT = /\/(game\.\w+|archive_files\.json|dmloader\.js|TinyMuseums[\w.]*)$/

const stagedFiles = (bundle) => readdirSync(join(bundle, 'immutable/raw'), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(bundle, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .filter((path) => PATH.test(path) && !BOOT.test(path))
  .sort()

/** A file's bytes, or null. Hosting drops a connection now and then when asked for many files at once: ask again. */
async function bytes(get, url) {
  for (let tries = 1; ; tries++) {
    try {
      const file = await get(url)
      return file.ok ? Buffer.from(await file.arrayBuffer()) : null
    } catch (error) {
      if (tries === 4) throw error
    }
  }
}

export async function keepLastRelease(bundle, live, { now = Date.now(), get = (url) => fetch(url, { signal: AbortSignal.timeout(60_000) }) } = {}) {
  const own = stagedFiles(bundle)
  const kept = []
  let copied = 0
  const base = live?.replace(/\/*$/, '/')
  if (base) {
    const answer = await get(base + LIST)
    // Before the first release with a list there is nothing to keep.
    const releases = answer.ok && /json/.test(answer.headers.get('content-type') ?? '') ? await answer.json() : []
    for (const release of releases.filter((r, i) => i === 0 || now - r.at < KEEP_MS).slice(0, KEEP)) {
      const paths = release.files.filter((path) => PATH.test(path)), there = new Set()
      const left = [...paths]
      // Eight at a time: one by one, hundreds of files held each deploy up half a minute.
      await Promise.all(Array.from({ length: 8 }, async () => {
        for (let path; (path = left.pop());) {
          if (!existsSync(join(bundle, path))) {
            const data = await bytes(get, base + path)
            if (!data || createHash('sha256').update(data).digest('hex').slice(0, 32) !== PATH.exec(path)[1]) continue
            mkdirSync(dirname(join(bundle, path)), { recursive: true })
            writeFileSync(join(bundle, path), data)
            copied++
          }
          there.add(path)
        }
      }))
      const files = paths.filter((path) => there.has(path))
      // When this release takes over is when the last one's tabs start to age.
      kept.push({ at: kept.length ? release.at : now, files })
    }
  }
  writeFileSync(join(bundle, LIST), JSON.stringify([{ at: now, files: own }, ...kept]))
  return { own: own.length, releases: kept.length, copied }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [bundle, live] = process.argv.slice(2)
  if (!bundle) throw new Error('Usage: keep-last-release.mjs <staged bundle> [live bundle address]')
  try {
    const { own, releases, copied } = await keepLastRelease(bundle, live)
    console.log(`${own} files of this release, ${releases} earlier releases kept, ${copied} files copied from the live site`)
  } catch (error) {
    console.warn(`the last release's files were not kept: ${error.message}`)
    await keepLastRelease(bundle)
  }
}

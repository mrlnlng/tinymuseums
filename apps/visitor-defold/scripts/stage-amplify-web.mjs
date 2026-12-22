// Stage the browser bundle for Amplify, which serves precompressed files with customHttp.yml.
// Bob's bundle and archive manifest are kept verbatim for other hosts, labs, and native builds.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import sharp from 'sharp'

const [sourcePath, targetPath] = process.argv.slice(2)
if (!sourcePath || !targetPath) throw new Error('Usage: stage-amplify-web.mjs <Bob bundle> <Amplify public bundle>')
const source = resolve(sourcePath)
const target = resolve(targetPath)
if (existsSync(target) && readdirSync(target).length) throw new Error('Stage the bundle in an empty directory')
const digest = (data) => createHash('sha256').update(data).digest('hex')

function write(path, data) {
  const output = join(target, path)
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, data)
}

function stage(name, data, compress = false) {
  const encoded = compress ? gzipSync(data, { level: 6 }) : data
  const encoding = compress && encoded.length < data.length ? 'encoded' : 'raw'
  const bytes = encoding === 'encoded' ? encoded : data
  const path = `immutable/${encoding}/${digest(bytes)}/${name}`
  write(path, bytes)
  return path
}

function replaceRequired(text, search, replacement) {
  if (!text.includes(search)) throw new Error(`Unexpected Defold HTML: missing ${search}`)
  return text.replace(search, replacement)
}

const engine = 'TinyMuseums'
const engineFiles = ['', '_pthread'].flatMap((variant) => [`${engine}${variant}.wasm`, `${engine}${variant}_wasm.js`])
const enginePayloads = engineFiles.map((name) => gzipSync(readFileSync(join(source, name)), { level: 6 }))
// The generated engine JS resolves its worker and WASM beside itself. Publish both variants together.
const engineDirectory = `immutable/encoded/${digest(enginePayloads.map(digest).join(''))}`
for (const [index, file] of engineFiles.entries()) write(`${engineDirectory}/${file}`, enginePayloads[index])
const loader = stage('dmloader.js', readFileSync(join(source, 'dmloader.js')), true)

const archiveFiles = readFileSync(join(source, 'archive', 'archive_files.json'))
const archiveUrls = { '/archive_files.json': stage('archive_files.json', archiveFiles, true) }
for (const file of JSON.parse(archiveFiles).content) {
  for (const piece of file.pieces) {
    archiveUrls[`/${piece.name}`] = stage(piece.name, readFileSync(join(source, 'archive', piece.name)), true)
  }
}

const packs = JSON.parse(readFileSync(join(source, 'packs', 'manifest.json'), 'utf8'))
for (const pack of Object.values(packs.packs)) {
  const bytes = readFileSync(join(source, pack.file))
  const filename = pack.file.split('/').at(-1)
  if (bytes.length !== pack.bytes || digest(bytes) !== pack.sha256) throw new Error(`Pack does not match its manifest: ${pack.file}`)
  pack.file = stage(filename, bytes)
}
write('packs/manifest.json', JSON.stringify(packs) + '\n')

const replaced = new Set(['index.html', 'dmloader.js', 'archive', 'packs', ...engineFiles])
for (const name of readdirSync(source)) {
  if (!replaced.has(name)) cpSync(join(source, name), join(target, name), { recursive: true })
}

let html = readFileSync(join(source, 'index.html'), 'utf8')
html = replaceRequired(html, 'href="archive/archive_files.json"', `href="${archiveUrls['/archive_files.json']}"`)
html = replaceRequired(html, 'src="dmloader.js"></script>', `src="${loader}"></script>
  <script>
    (function () {
      var paths = ${JSON.stringify(archiveUrls)};
      var original = CUSTOM_PARAMETERS.archive_location_filter;
      CUSTOM_PARAMETERS.archive_location_filter = function (path, attempt) {
        var url = paths[path];
        if (!url) return original(path, attempt);
        return attempt ? FileLoader.addCacheBuster(url, attempt) : url;
      };
    })();
  </script>`)
html = replaceRequired(html, `EngineLoader.load("canvas", "${engine}")`, `EngineLoader.load("canvas", "${engineDirectory}/${engine}")`)
for (const file of engineFiles) html = html.replaceAll(`href="${file}"`, `href="${engineDirectory}/${file}"`)
// The controls named directly in the HTML and CSS are browser images. Keep the original
// dimensions and alpha, and leave the PNGs available for dynamically selected controls.
const toolbarPngs = new Set(html.match(/toolbar\/[\w@-]+\.png/g) ?? [])
for (const path of toolbarPngs) {
  const png = readFileSync(join(source, path))
  const webp = await sharp(png).webp({ lossless: true, effort: 4 }).toBuffer()
  if (webp.length >= png.length) continue
  const url = stage(path.split('/').at(-1).replace(/\.png$/, '.webp'), webp)
  html = html.replaceAll(path, url)
}
write('index.html', html)

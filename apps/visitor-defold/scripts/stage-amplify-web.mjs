// Stage the browser bundle for Amplify under content-hashed paths that customHttp.yml caches forever.
// A path has no build id, offset or piece number in it, only the bytes' digest and a name for people: what a
// release does not change, a returning visitor already has.
// Files stay uncompressed: Amplify rejects a custom Content-Encoding header, so compression is the CDN's job.
// Bob's bundle and archive manifest are kept verbatim for other hosts, labs, and native builds.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import sharp from 'sharp'
import { readArchive } from './base-archive.mjs'
import { archivePieces, characterPieces, packPieces } from './stable-pieces.mjs'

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

function stage(name, data) {
  const path = `immutable/raw/${digest(data).slice(0, 32)}/${name}`
  write(path, data)
  return path
}

function replaceRequired(text, search, replacement) {
  if (!text.includes(search)) throw new Error(`Unexpected Defold HTML: missing ${search}`)
  return text.replace(search, replacement)
}

const engine = 'TinyMuseums'
const engineFiles = ['', '_pthread'].flatMap((variant) => [`${engine}${variant}.wasm`, `${engine}${variant}_wasm.js`])
const enginePayloads = engineFiles.map((name) => readFileSync(join(source, name)))
// The generated engine JS resolves its worker and WASM beside itself. Publish both variants together.
const engineDirectory = `immutable/raw/${digest(enginePayloads.map(digest).join(''))}`
for (const [index, file] of engineFiles.entries()) write(`${engineDirectory}/${file}`, enginePayloads[index])
const loader = stage('dmloader.js', readFileSync(join(source, 'dmloader.js')))

// A build's archive and packs: the address of its archive list, and its packs' lists by name. plain: under their plain names too.
function stageBuild(source, plain) {
  // The loader puts a file together from pieces at any offsets, so the list names our cuts by their own paths.
  const archive = readArchive(source)
  const archiveFiles = stage('archive_files.json', JSON.stringify({
    total_size: Object.values(archive).reduce((n, data) => n + data.length, 0), // dmloader.js works out the progress card's percentage from it
    content: Object.entries(archive).map(([name, data]) => ({
      name,
      size: data.length,
      pieces: (name === 'game.arcd' ? archivePieces(archive['game.arci'], data) : [{ offset: 0, data }])
        .map((piece) => ({ name: stage(name, piece.data), offset: piece.offset })),
    })),
  }))

  const packs = JSON.parse(readFileSync(join(source, 'packs', 'manifest.json'), 'utf8'))
  for (const pack of Object.values(packs.packs)) {
    const bytes = readFileSync(join(source, pack.file))
    const filename = pack.file.split('/').at(-1)
    if (bytes.length !== pack.bytes || digest(bytes) !== pack.sha256) throw new Error(`Pack does not match its manifest: ${pack.file}`)
    pack.file = stage(filename, bytes)
    pack.parts = packPieces(bytes).map((piece) => ({ file: stage('pack.bin', piece.data), bytes: piece.data.length }))
  }
  const packList = JSON.stringify(packs) + '\n'
  if (plain) write('packs/manifest.json', packList)

  const named = { 'packs/manifest.json': stage('packs.json', packList) }

  // The characters: a list for each, its packs as pieces numbered in one table (lua/character_packs.lua).
  const lists = readdirSync(join(source, 'packs')).filter((name) => /^characters-\w+\.json$/.test(name))
  const outfits = Object.fromEntries(lists.map((name) => [name, JSON.parse(readFileSync(join(source, 'packs', name), 'utf8'))]))
  const cut = characterPieces(Object.fromEntries(Object.values(outfits).flatMap((list) => Object.entries(list.packs)
    .map(([name, pack]) => [name, readFileSync(join(source, pack.file))]))))
  for (const [file, list] of Object.entries(outfits)) {
    const pieces = []
    const numbered = (path) => (pieces.includes(path) ? pieces.indexOf(path) : pieces.push(path) - 1)
    const packed = Object.fromEntries(Object.entries(list.packs).map(([name, { bytes, digest }]) =>
      [name, { bytes, digest, parts: cut[name].map((piece) => numbered(stage('pack.bin', piece.data))) }]))
    const text = JSON.stringify({ format: list.format, engine: list.engine, pieces, packs: packed }) + '\n'
    if (plain) write(`packs/${file}`, text)
    named[`packs/${file}`] = stage(file, text)
  }
  return { archiveFiles, named }
}

// What the running game asks for by name (lua/hall.lua, main/npcs/npcs.script, lua/viewer.lua, main/audio/audio.script,
// web/engine_template.html), and where this build has it. The plain names stay for a page that has no such table.
// The pack list is here too: a tab left open over a release goes on opening its own build's rooms.
const { archiveFiles, named } = stageBuild(source, true)
// The small build for the links that open a game (scripts/build.sh): what it lists, unless the browser has the museum.
const small = resolve(source, '..', 'game-link', engine)
const game = existsSync(small) ? stageBuild(small, false) : null
for (const folder of ['audio', 'fishing-ui', 'pieces', 'toolbar']) {
  for (const entry of readdirSync(join(source, folder), { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    named[relative(source, path).split(sep).join('/')] = stage(entry.name, readFileSync(path))
  }
}

const replaced = new Set(['index.html', 'dmloader.js', 'archive', 'packs', ...engineFiles])
for (const name of readdirSync(source)) {
  if (!replaced.has(name)) cpSync(join(source, name), join(target, name), { recursive: true })
}

let html = readFileSync(join(source, 'index.html'), 'utf8')
html = replaceRequired(html, 'href="archive/archive_files.json"', `href="${archiveFiles}"`)
html = replaceRequired(html, 'src="dmloader.js"></script>', `src="${loader}"></script>
  <script>
    (function () {
      CUSTOM_PARAMETERS.archive_location_filter = function (path, attempt) {
        var url = path === '/archive_files.json' ? (window.__tmGameLink ? '${game?.archiveFiles}' : '${archiveFiles}') : path.slice(1);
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
// The page's pictures and its long scripts are files of their own, so a visitor who has them does not get them
// again with every page, and the CDN compresses the scripts. The styles stay: the first curtain needs them.
html = html.replace(/ src="data:image\/webp;base64,([^"]+)"/g, (_, data) =>
  ` loading="lazy" src="${stage('picture.webp', Buffer.from(data, 'base64'))}"`)
// The boot curtain's words are in these faces, so the page asks for them before it reaches the styles.
const fonts = []
html = html.replace(/url\("data:font\/(\w+);base64,([^"]+)"\)/g, (_, type, data) => {
  const url = stage(`font.${type}`, Buffer.from(data, 'base64'))
  if (fonts.length < 2) fonts.push(`<link rel="preload" as="font" type="font/${type}" crossorigin href="${url}">`)
  return `url("${url}")`
})
html = replaceRequired(html, "<script id='tm-named'", `${fonts.join('\n\t')}\n\t<script id='tm-named'`)
// So do the scripts in the head, which run before anything is drawn.
const body = html.indexOf('<body>')
html = html.replace(/<script id='([\w-]+)' type='text\/javascript'>([\s\S]*?)<\/script>/g, (tag, id, code, at) =>
  at < body || code.length < 4096 ? tag : `<script id='${id}' type='text/javascript' src="${stage(`${id}.js`, code)}"></script>`)
html = replaceRequired(html, 'window.__tmNamed = {};', `window.__tmNamed = ${JSON.stringify(named)};` + (game ? `
		try {
			window.__tmGameLink = /^\\/museum(\\/?\\?(.*&)?play=(odyssey|fishing)|\\/pond\\/?\\?(.*&)?play=fishing)(&|$)/.test(location.pathname + location.search)
				&& localStorage.getItem('tiny-museum:downloaded') !== '1';
		} catch (e) {}
		if (window.__tmGameLink) Object.assign(window.__tmNamed, ${JSON.stringify(game.named)});` : ''))
write('index.html', html)

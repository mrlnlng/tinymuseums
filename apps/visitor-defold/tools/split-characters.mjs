// The last step of the character export: cuts each full rig into the body everyone downloads and one set of files
// per costume, which the web build fetches only when somebody wears it (scripts/pack-shape.mjs).
//
// Reads what tools/export-characters.mjs and tools/export-closet-pieces.mjs left: assets/characters/<kind>/rig.glb
// (the whole rig, every costume in it; no build uses it) and the parts and pins in main/characters/<kind>_rig.lua.
// Writes, for each character:
//   assets/characters/<kind>/body.glb and main/characters/<kind>.{model,atlas}, <kind>_rig.collection
//     the body, its skeleton and four clips, its floor shadow and what it wears by default
//   assets/characters/<kind>/wear/<costume>.glb and main/characters/wear/<kind>-<costume>.{model,atlas,collection}
//     one costume: its meshes on the same skeleton, playing the body's own clips, and its pinned pictures
//   groups in main/characters/<kind>_rig.lua: which costumes this body has
// and main/characters/wardrobe.go, which names them all for the build, and main/characters/otter_angler.{atlas,collection}.
//
// A mesh keeps the node depth the full rig gave it, so what draws in front does not depend on the cut.
// Run from anywhere: node tools/split-characters.mjs
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const KINDS = ['bunny', 'cat', 'otter', 'bruce', 'cheese']
const q = JSON.stringify
const ATLAS_END = 'margin: 0\nextrude_borders: 2\ninner_padding: 0\n'
// The fishing view's standing otter and the clothes it draws over it (main/pond/fishing.gui_script, otter_rig.lua layers).
const ANGLER = '/assets/pond/angler-otter.png'

function readGlb(file) {
  const glb = readFileSync(file), length = glb.readUInt32LE(12)
  return { json: JSON.parse(glb.subarray(20, 20 + length).toString()), bin: glb.subarray(20 + length + 8, 20 + length + 8 + glb.readUInt32LE(20 + length)) }
}

function writeGlb(file, json, bin) {
  const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)])
  const text = pad(Buffer.from(JSON.stringify(json)), 0x20), data = pad(bin, 0)
  const head = Buffer.alloc(20), middle = Buffer.alloc(8)
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + data.length, 8)
  head.writeUInt32LE(text.length, 12); head.write('JSON', 16, 'latin1')
  middle.writeUInt32LE(data.length, 0); middle.write('BIN\0', 4, 'latin1')
  writeFileSync(file, Buffer.concat([head, text, middle, data]))
}

/** The rig with only the meshes `keep(node)` says, every bone, and its clips if `clips`; nothing else is copied. */
function cut({ json, bin }, keep, clips) {
  const nodes = json.nodes.map((n, i) => i).filter((i) => json.nodes[i].mesh === undefined || keep(json.nodes[i]))
  const out = { asset: json.asset, scene: json.scene ?? 0 }
  const chunks = []
  let offset = 0
  // An index list that renumbers what it is asked for, in the order it is asked.
  const numbering = (copy) => {
    const seen = new Map(), list = []
    return { list, of: (i) => { if (!seen.has(i)) { seen.set(i, list.length); list.push(null); list[seen.get(i)] = copy(i) } return seen.get(i) } }
  }
  const views = numbering((i) => {
    const v = json.bufferViews[i], data = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)
    const at = offset, gap = (4 - (data.length % 4)) % 4
    chunks.push(data, Buffer.alloc(gap))
    offset += data.length + gap
    return { ...v, buffer: 0, byteOffset: at }
  })
  const accessors = numbering((i) => ({ ...json.accessors[i], bufferView: views.of(json.accessors[i].bufferView) }))
  const materials = numbering((i) => ({ name: json.materials[i].name }))
  const meshes = numbering((i) => ({ ...json.meshes[i], primitives: json.meshes[i].primitives.map((p) => ({
    ...p,
    attributes: Object.fromEntries(Object.entries(p.attributes).map(([name, a]) => [name, accessors.of(a)])),
    ...(p.indices === undefined ? {} : { indices: accessors.of(p.indices) }),
    material: materials.of(p.material),
  })) }))
  const place = new Map(nodes.map((i, k) => [i, k]))
  out.nodes = nodes.map((i) => {
    const n = { ...json.nodes[i] }
    if (n.mesh !== undefined) n.mesh = meshes.of(n.mesh)
    if (n.children) { n.children = n.children.filter((c) => place.has(c)).map((c) => place.get(c)); if (!n.children.length) delete n.children }
    return n
  })
  out.scenes = json.scenes.map((s) => ({ ...s, nodes: s.nodes.filter((i) => place.has(i)).map((i) => place.get(i)) }))
  out.skins = json.skins.map((s) => ({ ...s, inverseBindMatrices: accessors.of(s.inverseBindMatrices), joints: s.joints.map((i) => place.get(i)), ...(s.skeleton === undefined ? {} : { skeleton: place.get(s.skeleton) }) }))
  if (clips) out.animations = json.animations.map((a) => ({ ...a,
    samplers: a.samplers.map((s) => ({ ...s, input: accessors.of(s.input), output: accessors.of(s.output) })),
    channels: a.channels.filter((c) => place.has(c.target.node)).map((c) => ({ ...c, target: { ...c.target, node: place.get(c.target.node) } })) }))
  Object.assign(out, { meshes: meshes.list, materials: materials.list, accessors: accessors.list, bufferViews: views.list, buffers: [{ byteLength: offset }] })
  return { json: out, bin: Buffer.concat(chunks) }
}

const modelFile = (kind, mesh, json) => {
  // Bob refuses a skinned material on a mesh without joints; rigid parts ride their bones.
  const skinned = new Set(json.meshes.flatMap((m) => m.primitives.filter((p) => p.attributes.JOINTS_0 !== undefined).map((p) => p.material)))
  const body = `/assets/characters/${kind}/body.glb`
  return `mesh: "${mesh}"\nskeleton: "${body}"\nanimations: "${body}"\ndefault_animation: "walk"\nname: "{{NAME}}"\n` +
    json.materials.map((m, i) => `materials {\n  name: "${m.name}"\n  material: "/main/materials/painted_${skinned.has(i) ? 'model_skinned' : 'model'}.material"\n  textures {\n    sampler: "tex0"\n    texture: "/assets/characters/${kind}/${m.name}.png"\n  }\n}\n`).join('')
}
const atlasFile = (images) => images.map((image) => `images {\n  image: "${image}"\n}\n`).join('') + ATLAS_END
const sprite = (atlas, image) => `embedded_components {\n  id: "sprite"\n  type: "sprite"\n  data: ${q(`default_animation: "${image}"\nmaterial: "/main/materials/clip_sprite.material"\nsize_mode: SIZE_MODE_MANUAL\ntextures {\n  sampler: "texture_sampler"\n  texture: "${atlas}"\n}\n`)}\n}\n`
const instance = (id, data) => `embedded_instances {\n  id: "${id}"\n  data: ${q(data)}\n}\n`
const model = (path) => `components {\n  id: "model"\n  component: "${path}"\n}\n`

rmSync(join(app, 'main/characters/wear'), { recursive: true, force: true })
mkdirSync(join(app, 'main/characters/wear'), { recursive: true })
const everything = [] // the collections only a pack carries
for (const kind of KINDS) {
  const full = readGlb(join(app, 'assets/characters', kind, 'rig.glb'))
  const luaPath = join(app, 'main/characters', `${kind}_rig.lua`)
  let lua = readFileSync(luaPath, 'utf8')
  const lines = (block) => lua.slice(lua.indexOf(`  ${block} = {`), lua.indexOf('\n  },', lua.indexOf(`  ${block} = {`))).split('\n').slice(1)
  const parts = lines('parts').map((l) => ({ node: l.match(/node = "([^"]+)"/)[1], costume: l.match(/costume = "([^"]+)"/)[1] }))
  const pins = lines('pins').filter((l) => l.includes('name = ')).map((l) => ({ name: l.match(/name = "([^"]+)"/)[1], image: l.match(/image = "([^"]+)"/)[1] }))
  const wornBy = new Map(parts.map((p) => [p.node, p.costume]))
  const picture = (image) => `/assets/characters/${kind}/${image}.png`

  const body = cut(full, (n) => !n.extras?.costume, true)
  writeGlb(join(app, 'assets/characters', kind, 'body.glb'), body.json, body.bin)
  writeFileSync(join(app, `main/characters/${kind}.model`), modelFile(kind, `/assets/characters/${kind}/body.glb`, body.json))
  const own = pins.filter((p) => !wornBy.has(p.name)), atlas = `/main/characters/${kind}.atlas`
  writeFileSync(join(app, atlas), atlasFile(['shadow', ...own.map((p) => p.image)].map(picture)))
  writeFileSync(join(app, `main/characters/${kind}_rig.collection`), `name: "${kind}_rig"\n` +
    instance('rig', model(`/main/characters/${kind}.model`)) + instance('shadow', sprite(atlas, 'shadow')) +
    own.map((p) => instance(p.name, sprite(atlas, p.image))).join('') + 'scale_along_z: 0\n')
  everything.push(`${kind}_rig`)

  const wear = join(app, 'assets/characters', kind, 'wear')
  rmSync(wear, { recursive: true, force: true })
  mkdirSync(wear, { recursive: true })
  const groups = [...new Set(parts.map((p) => p.costume))].map((costume) => {
    const name = `${kind}-${costume}`, file = `/main/characters/wear/${name}`
    const meshes = full.json.nodes.filter((n) => n.mesh !== undefined && n.extras?.costume === costume)
    const pinned = pins.filter((p) => wornBy.get(p.name) === costume)
    if (!meshes.length && !pinned.length) throw new Error(`${name} has nothing to show`)
    let collection = `name: "${name}"\n`
    if (meshes.length) {
      const piece = cut(full, (n) => n.extras?.costume === costume, false), glb = `/assets/characters/${kind}/wear/${costume}.glb`
      writeGlb(join(app, glb), piece.json, piece.bin)
      writeFileSync(join(app, `${file}.model`), modelFile(kind, glb, piece.json))
      collection += instance('rig', model(`${file}.model`))
    }
    if (pinned.length) {
      writeFileSync(join(app, `${file}.atlas`), atlasFile(pinned.map((p) => picture(p.image))))
      collection += pinned.map((p) => instance(p.name, sprite(`${file}.atlas`, p.image))).join('')
    }
    writeFileSync(join(app, `${file}.collection`), `${collection}scale_along_z: 0\n`)
    everything.push(`wear/${name}`)
    return { costume, mesh: meshes.length > 0 }
  })
  lua = lua.replace(/\n  groups = \{[\s\S]*?\n  \},/, '')
  lua = lua.replace(/\n}\n$/, `\n  groups = { -- each costume's own files, main/characters/wear/${kind}-<costume> (tools/split-characters.mjs)\n${groups.map((g) => `    [${q(g.costume)}] = { mesh = ${g.mesh} },`).join('\n')}\n  },\n}\n`)
  writeFileSync(luaPath, lua)

  if (kind === 'otter') {
    const layers = [...new Set([...lua.matchAll(/\{ image = "([^"]+)", x = /g)].map((m) => m[1]))]
    const missing = layers.filter((image) => !existsSync(join(app, picture(image))))
    if (missing.length) throw new Error(`no picture for ${missing.join(', ')}`)
    writeFileSync(join(app, 'main/characters/otter_angler.atlas'), atlasFile([ANGLER, ...layers.map(picture)]))
    writeFileSync(join(app, 'main/characters/otter_angler.collection'),
      `name: "otter_angler"\n${instance('angler', sprite('/main/characters/otter_angler.atlas', 'angler-otter'))}scale_along_z: 0\n`)
    everything.push('otter_angler')
  }
  console.log(`${kind}: body ${body.json.meshes.length} meshes, ${groups.length} costumes`)
}

// Nothing creates from these: they make Bob compile the collections main/doll.lua asks for by path. main/pack.go has
// a proxy to them that is never loaded; the web build excludes it (scripts/gen-web-input.mjs), so they go in packs.
writeFileSync(join(app, 'main/characters/wardrobe.go'), everything.map((path) =>
  `embedded_components {\n  id: "${path.replace('wear/', '')}"\n  type: "collectionfactory"\n  data: "prototype: \\"/main/characters/${path}.collection\\"\\nload_dynamically: true\\n"\n  ""\n}\n`).join(''))
writeFileSync(join(app, 'main/characters/wardrobe.collection'),
  'name: "wardrobe"\ninstances {\n  id: "wardrobe"\n  prototype: "/main/characters/wardrobe.go"\n}\nscale_along_z: 0\n')

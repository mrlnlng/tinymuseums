// Rig spike: turns one of the web player's character GLBs into a Defold model with the painted (unlit,
// emissive-texture) look of rig.ts paintedMaterial. Writes assets/<rig>.glb, assets/<material>.png and
// main/bunny.model here; build this folder as its own Defold project.
// Usage (from this folder): node make.mjs [bunny-rig-v4.glb]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const name = process.argv[2] ?? 'bunny-rig-v4.glb'
mkdirSync('assets', { recursive: true })
writeFileSync('assets/bunny.glb', readFileSync(`../../../web/public/assets/${name}`)) // a copy keeps the source's read-only mode
const b = readFileSync('assets/bunny.glb'), len = b.readUInt32LE(12)
const j = JSON.parse(b.subarray(20, 20 + len).toString()), bin = b.subarray(20 + len + 8)
// Only skinned meshes may use the skinned material; rigid parts ride their bones through the node tree.
const skinned = new Set(j.meshes.flatMap((m) => m.primitives.filter((p) => p.attributes.JOINTS_0 !== undefined).map((p) => p.material)))
let model = 'mesh: "/assets/bunny.glb"\nskeleton: "/assets/bunny.glb"\nanimations: "/assets/bunny.glb"\ndefault_animation: "walk"\nname: "{{NAME}}"\n'
j.materials.forEach((m, i) => {
  const t = j.textures[(m.emissiveTexture ?? m.pbrMetallicRoughness.baseColorTexture).index]
  const v = j.bufferViews[j.images[t.source].bufferView]
  writeFileSync(`assets/${m.name}.png`, bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength))
  model += `materials {\n  name: "${m.name}"\n  material: "/main/painted_${skinned.has(i) ? 'model_skinned' : 'model'}.material"\n  textures {\n    sampler: "tex0"\n    texture: "/assets/${m.name}.png"\n  }\n}\n`
})
writeFileSync('main/bunny.model', model)
console.log(`${name}: ${j.materials.length} materials, ${skinned.size} skinned`)

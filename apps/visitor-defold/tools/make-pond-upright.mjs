// Makes the art of upright fishing (main/pond/upright.lua) from the designer's handoff and the owner's paws (tools/pond-upright), at three
// times the size it is drawn. Usage: node tools/make-pond-upright.mjs
import { mkdirSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
const from = (f) => fileURLToPath(new URL(`pond-upright/${f}`, import.meta.url)), out = fileURLToPath(new URL('../assets/pond/upright/', import.meta.url))
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true })
const save = (name, image) => image.png().toFile(`${out}up-${name}.png`)
const png = (b) => `data:image/png;base64,${b.toString('base64')}`
const svg = (w, h, k, body) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * k}" height="${h * k}" viewBox="0 0 ${w} ${h}">${body}</svg>`), { unlimited: true })
const draw = (name, w, h, k, body) => svg(w, h, k, body).png().toFile(`${out}${name}.png`)
const at = (f, w, h) => sharp(from(f)).resize(Math.round(w * 3), h && Math.round(h * 3), { fit: 'fill' })

// The painting, the grass and the paws are large and soft: two times is enough, and all of it fits one 2048 px texture.
await save('back', sharp(from('bg_pond.jpg')).resize(804))
await save('grass', sharp(from('front_grass.png')).resize(804))
for (const [name, file, w, h] of [['lily', 'lily_pad.png', 62], ['lily-ripples', 'lily_pad_ripples.png', 126],
  ['stump', 'fish_book_stump.png', 78], ['sparkle', 'sparkle.png', 24], ['bobber', 'bobber.png', 40, 66], ['splash', 'splash.png', 92], ['bubble', 'bite_bubble.png', 48, 56],
  ['rod', 'rod.png', 215 * 0.29, 1283 * 0.29], ['bar', 'power_bar.png', 29, 236], ['zone', 'power_zone.png', 17, 50], ['reel', 'reel_cast.png', 136, 139],
  ['reel-base', 'reel_spin_base.png', 136, 139], ['handle', 'reel_handle.png', 74, 72]]) await save(name, at(file, w, h))
// Afloat, the hook is under the water.
await save('bobber-in', sharp(await at('bobber.png', 40, 66).png().toBuffer()).extract({ left: 0, top: 0, width: 120, height: 111 }))
for (const k of ['a', 'b', 'c', 'd']) await save(`fish-${k}`, sharp(from(`fish_shadow_${k}.png`)).resize({ width: 276 }))
const buf = async (f, w, h) => png(await at(f, w, h).png().toBuffer())
for (const [name, icon, s] of [['close', 'icon_close.png', 20], ['gear', 'icon_settings.png', 26]])
  await draw(`up-${name}`, 46, 52, 3, `<image href="${await buf('round_button.png', 46, 52)}" width="46" height="52"/><image href="${await buf(icon, s, s)}" x="${23 - s / 2}" y="${23 - s / 2}" width="${s}" height="${s}"/>`)
await draw('up-marker', 36, 16.3, 3, `<rect width="36" height="16.3" rx="8.1" fill="#fff6e0"/><image href="${await buf('power_marker.png', 36, 16.3)}" width="36" height="16.3"/>`)
await draw('up-count', 131, 80, 3, `<path d="M54 40V74M94 40V74" stroke="#6e2237" stroke-width="10" stroke-linecap="round"/><path d="M54 40V73M94 40V73" stroke="#a85643" stroke-width="5.5" stroke-linecap="round"/><image href="${await buf('count_panel.png', 131, 47)}" width="131" height="47"/><image href="${await buf('icon_fishbowl.png', 29, 25.3)}" x="9" y="11" width="29" height="25.3"/>`)
await draw('up-hint', 228, 62, 3, `<rect x="1.75" y="1.75" width="224.5" height="58.5" rx="20.3" fill="#f3c9a4"/><path d="M3 22A19 19 0 0 1 22 3H206A19 19 0 0 1 225 22V34A19 19 0 0 1 206 53H22A19 19 0 0 1 3 34Z" fill="#fcf1d1"/><rect x="1.75" y="1.75" width="224.5" height="58.5" rx="20.3" fill="none" stroke="#95503f" stroke-width="3.5"/>`)
await draw('up-glow', 500, 500, 0.5, `<radialGradient id="g"><stop stop-color="#fff4c4" stop-opacity=".85"/><stop offset=".62" stop-color="#fff4c4" stop-opacity=".35"/><stop offset="1" stop-color="#fff4c4" stop-opacity="0"/></radialGradient><rect width="500" height="500" fill="url(#g)"/>`)

// A frame drawn to another size with its corners kept: source insets sx, sy are drawn dx, dy wide, in px.
async function nine(file, sx, sy, dx, dy, w, h) {
  const m = await sharp(from(file)).metadata(), parts = []
  const X = [[0, sx, 0, dx], [sx, m.width - 2 * sx, dx, w - 2 * dx], [m.width - sx, sx, w - dx, dx]], Y = [[0, sy, 0, dy], [sy, m.height - 2 * sy, dy, h - 2 * dy], [m.height - sy, sy, h - dy, dy]]
  for (const [l, pw, x, dw] of X) for (const [t, ph, y, dh] of Y)
    parts.push({ input: await sharp(from(file)).extract({ left: l, top: t, width: pw, height: ph }).resize(dw, dh, { fit: 'fill' }).png().toBuffer(), left: x, top: y })
  return sharp({ create: { width: w, height: h, channels: 4, background: '#0000' } }).composite(parts).png().toBuffer()
}
await draw('up-card', 278, 282, 3, `<image href="${png(await nine('catch_frame.png', 92, 92, 93, 93, 834, 804))}" y="14" width="278" height="268"/><image href="${png(await nine('sign_panel.png', 48, 28, 51, 30, 570, 138))}" x="44" width="190" height="46"/>`)

// The owner's paws, each character in its own coat, leaning as it holds the rod. The mitt's middle is at (112, 55).
for (const [kind, coat] of [['bunny', 'white'], ['cheese', 'white'], ['cat', 'black'], ['otter', 'brown'], ['bruce', 'cream']])
  await draw(`up-paw-${kind}`, 190, 260, 2, `<image href="${await buf(`paw_${coat}.png`, 104, 213)}" x="60" y="10" width="104" height="213" transform="rotate(13 112 55)"/>`)

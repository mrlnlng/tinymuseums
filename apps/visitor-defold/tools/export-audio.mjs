// Exports the web player's sound effects (apps/web/src/features/sound/hooks/useSoundEffects.ts EFFECTS) to
// assets/audio/<name>.wav for Defold, which plays WAV and Ogg Vorbis but not MP3. The repo's Playwright
// Chromium decodes each MP3 (Web Audio), applies its start/end trim and bakes its volume into the samples,
// held below clipping, as mono 22.05 kHz 16-bit. Writes main/audio/effects.lua (names) and the .sound files.
// Music (useBackgroundMusic tracks, SoundProvider.tsx) is encoded to Ogg Vorbis with the system ffmpeg
// (libvorbis) as assets/audio/music/<track>.ogg, looping, in the "music" group; its level stays in the
// player (lua/audio.lua MUSIC_MIX). Only the rooms the game has: the hall.
// Run from anywhere: node apps/visitor-defold/tools/export-audio.mjs
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const RATE = 22050
// Copied from useSoundEffects.ts EFFECTS (file under apps/web/public, volume, trim in seconds).
const EFFECTS = {
  click: ['audio/sfx-click.mp3', 0.63], 'painting-open': ['audio/sfx-painting-open.mp3', 1.4],
  harp: ['audio/sfx-harp.mp3', 1.4, 1.55, 5.3], owl: ['audio/sfx-owl.mp3', 0.59, 0.7, 3.7],
  'cafe-hello': ['audio/sfx-cafe-hello.mp3', 0.87, 0.48, 1.3], coin: ['audio/sfx-coin.mp3', 0.72, 0.06],
  jump: ['audio/sfx-jump.mp3', 2.5], open: ['audio/ui/open.mp3', 0.5], close: ['audio/ui/close.mp3', 0.45],
  select: ['audio/ui/select.mp3', 0.5], confirm: ['audio/ui/confirm.mp3', 0.6], purchase: ['audio/ui/purchase.mp3', 0.6],
  sell: ['audio/ui/sell.mp3', 0.6], error: ['audio/ui/error.mp3', 0.5], warning: ['audio/ui/warning.mp3', 0.5],
  unlock: ['audio/ui/unlock.mp3', 0.6], lock: ['audio/ui/lock.mp3', 0.55], 'level-up': ['audio/ui/level-up.mp3', 0.6],
  success: ['audio/ui/success.mp3', 0.55], failure: ['audio/ui/failure.mp3', 0.5], tick: ['audio/ui/tick.mp3', 0.45],
  chat: ['audio/ui/chat.mp3', 0.55], blip: ['audio/ui/blip.mp3', 0.35], transition: ['audio/ui/transition.mp3', 0.5],
}

// Track -> file under apps/web/public. Add atelier, pond and room with their rooms.
const MUSIC = { hall: 'audio/hall.mp3' }

function wav(samples) {
  const out = Buffer.alloc(44 + samples.length * 2)
  out.write('RIFF', 0); out.writeUInt32LE(36 + samples.length * 2, 4); out.write('WAVE', 8)
  out.write('fmt ', 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22)
  out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34)
  out.write('data', 36); out.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((v, i) => out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2))
  return out
}

mkdirSync(join(app, 'assets/audio'), { recursive: true })
mkdirSync(join(app, 'main/audio'), { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage()
const rows = []
for (const [name, [file, volume, start = 0, end]] of Object.entries(EFFECTS)) {
  const mp3 = readFileSync(join(repo, 'apps/web/public', file)).toString('base64')
  const { samples, peak } = await page.evaluate(async ({ mp3, start, end, RATE }) => {
    const bytes = Uint8Array.from(atob(mp3), (c) => c.charCodeAt(0))
    const decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(bytes.buffer)
    const stop = end ?? decoded.duration
    const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil((stop - start) * RATE)), RATE)
    const source = ctx.createBufferSource()
    source.buffer = decoded
    source.connect(ctx.destination)
    source.start(0, start, stop - start)
    const data = (await ctx.startRendering()).getChannelData(0)
    let peak = 0
    for (const v of data) peak = Math.max(peak, Math.abs(v))
    return { samples: Array.from(data), peak }
  }, { mp3, start, end, RATE })
  const gain = peak > 0 ? Math.min(volume, 0.99 / peak) : volume
  writeFileSync(join(app, `assets/audio/${name}.wav`), wav(samples.map((v) => v * gain)))
  writeFileSync(join(app, `main/audio/${name}.sound`), `sound: "/assets/audio/${name}.wav"\ngroup: "effects"\n`)
  rows.push({ name, seconds: samples.length / RATE, held: gain < volume ? `${volume} -> ${gain.toFixed(2)}` : null })
}
await browser.close()
mkdirSync(join(app, 'assets/audio/music'), { recursive: true })
const ffmpeg = execFileSync('ffmpeg', ['-version'], { encoding: 'utf8' }).split('\n')[0]
for (const [track, file] of Object.entries(MUSIC)) {
  const out = join(app, `assets/audio/music/${track}.ogg`)
  // Bit-exact and without metadata, so a re-run with the same ffmpeg writes the same bytes.
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(repo, 'apps/web/public', file), '-map_metadata', '-1', '-fflags', '+bitexact',
    '-flags:a', '+bitexact', '-ac', '2', '-ar', '44100', '-c:a', 'libvorbis', '-q:a', '2', out])
  writeFileSync(join(app, `main/audio/music-${track}.sound`), `sound: "/assets/audio/music/${track}.ogg"\nlooping: 1\ngroup: "music"\n`)
  console.log(`music ${track}: ${(readFileSync(out).length / 1024).toFixed(0)} KB Ogg (${ffmpeg})`)
}
// One game object holding the audio script and a sound component per effect (main/bootstrap.collection).
writeFileSync(join(app, 'main/audio/audio.go'), `components {\n  id: "audio"\n  component: "/main/audio/audio.script"\n}\n` +
  Object.keys(EFFECTS).map((n) => `components {\n  id: "${n}"\n  component: "/main/audio/${n}.sound"\n}\n`).join('') +
  Object.keys(MUSIC).map((t) => `components {\n  id: "music-${t}"\n  component: "/main/audio/music-${t}.sound"\n}\n`).join(''))
writeFileSync(join(app, 'main/audio/effects.lua'), `-- Generated by tools/export-audio.mjs: the effects main/audio.go can play.\nreturn { ${Object.keys(EFFECTS).map((n) => JSON.stringify(n)).join(', ')} }\n`)
writeFileSync(join(app, 'main/audio/music.lua'), `-- Generated by tools/export-audio.mjs: the music tracks main/audio.go can play (component music-<track>).\nreturn { ${Object.keys(MUSIC).map((n) => JSON.stringify(n)).join(', ')} }\n`)
const bytes = rows.reduce((a, r) => a + 44 + Math.round(r.seconds * RATE) * 2, 0)
console.log(`${rows.length} effects, ${(bytes / 1024).toFixed(0)} KB of WAV`)
for (const r of rows.filter((r) => r.held)) console.log(`  ${r.name}: volume ${r.held} (held below clipping)`)

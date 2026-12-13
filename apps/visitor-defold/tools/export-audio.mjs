// Exports the web player's sound effects (apps/web/src/features/sound/hooks/useSoundEffects.ts EFFECTS) to
// assets/audio/<name>.wav for Defold, which plays WAV and Ogg Vorbis but not MP3. The repo's Playwright
// Chromium decodes each MP3 (Web Audio), applies its start/end trim and bakes its volume into the samples,
// held below clipping, as mono 22.05 kHz 16-bit. Writes main/audio/effects.lua (names) and the .sound files.
// Music (useBackgroundMusic tracks, SoundProvider.tsx) is encoded to Ogg Vorbis with the system ffmpeg
// (libvorbis) as assets/audio/music/<track>.ogg, looping, in the "music" group; its level stays in the
// player (lua/audio.lua MUSIC_MIX). The hall is bundled; the side-room tracks are html5 page audio.
// Run from anywhere: node apps/visitor-defold/tools/export-audio.mjs
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { writeVoices } from './voice-synth.mjs'
import { ODYSSEY_EFFECTS, ODYSSEY_TRACKS } from './odyssey-audio.mjs'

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
  // useSoundEffects.ts FOOTSTEPS: used as a loop while the visitor walks, not as a one-shot.
  footsteps: ['audio/sfx-footsteps.mp3', 0.3],
}

// The web player's tracks (SoundProvider.tsx HALL/ATELIER/POND/ROOM_TRACK). Only the hall ships inside
// the bootstrap bundle; the rooms' tracks are copied beside the html5 bundle by scripts/build.sh and
// played as page audio, so the first download does not grow. The track name is the Audio URL's stem.
const MUSIC = { hall: 'audio/hall.mp3', atelier: 'audio/atelier.mp3', pond: 'audio/pond.mp3', room: 'audio/room.mp3' }
// The pond Ipod's song (PondMusic.tsx). Page audio only; it is not part of the engine's archive.
const SONGS = { 'pond-song': 'audio/pond-song.mp3' }
// The system ffmpeg is pinned so a re-run writes the same bytes as the checked-in Ogg files.
const FFMPEG_PIN = '7.1.1'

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
// The footsteps play as a loop while the visitor walks (useSoundEffects setWalking), not as a one-shot.
writeFileSync(join(app, 'main/audio/footsteps.sound'), 'sound: "/assets/audio/footsteps.wav"\nlooping: 1\ngroup: "effects"\n')
// The pond's fishing sounds have no files on the web: pondgame/lib/sfx.ts synthesizes them with Web Audio. The
// same recipes (oscillators, filtered noise, envelopes, master gain 0.32 * 0.7) render here offline, with a
// seeded noise so a re-run writes the same bytes. Played as pond-<name>.
const POND = ['cast', 'splash', 'nibble', 'bite', 'hook', 'reelTick', 'streak', 'snap', 'lost', 'plink', 'chime2', 'chime3', 'fanfare', 'treasure', 'coin']
for (const sfx of POND) {
  const samples = await page.evaluate(async ({ sfx, RATE }) => {
    const ctx = new OfflineAudioContext(1, Math.ceil(1.3 * RATE), RATE)
    const master = ctx.createGain()
    master.gain.value = 0.32 * 0.7
    master.connect(ctx.destination)
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const tone = (f, at, d, type, gain, slideTo) => {
      const o = ctx.createOscillator(), e = ctx.createGain()
      o.type = type
      o.frequency.setValueAtTime(f, at)
      if (slideTo !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), at + d)
      e.gain.setValueAtTime(0, at)
      e.gain.linearRampToValueAtTime(gain, at + Math.min(0.02, d / 4))
      e.gain.exponentialRampToValueAtTime(0.0001, at + d)
      o.connect(e); e.connect(master); o.start(at); o.stop(at + d + 0.02)
    }
    const noise = (at, d, gain, type, cutoff) => {
      const frames = Math.max(1, Math.floor(RATE * d))
      const buffer = ctx.createBuffer(1, frames, RATE)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < frames; i++) data[i] = (random() * 2 - 1) * (1 - i / frames)
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), e = ctx.createGain()
      s.buffer = buffer; f.type = type; f.frequency.value = cutoff
      e.gain.setValueAtTime(gain, at); e.gain.exponentialRampToValueAtTime(0.0001, at + d)
      s.connect(f); f.connect(e); e.connect(master); s.start(at); s.stop(at + d)
    }
    const at = 0.01
    const R = {
      cast: () => { noise(at, 0.24, 0.16, 'lowpass', 1200); tone(260, at, 0.18, 'sine', 0.1, 90) },
      splash: () => { noise(at, 0.3, 0.22, 'lowpass', 900); tone(180, at, 0.18, 'sine', 0.14, 70) },
      nibble: () => tone(520, at, 0.06, 'sine', 0.07, 420),
      bite: () => { noise(at, 0.18, 0.3, 'lowpass', 700); tone(120, at, 0.22, 'triangle', 0.3, 60) },
      hook: () => { tone(740, at, 0.1, 'square', 0.09); tone(1100, at + 0.06, 0.12, 'sine', 0.1) },
      reelTick: () => tone(320, at, 0.035, 'square', 0.035, 260),
      streak: () => { tone(660, at, 0.09, 'triangle', 0.09, 880); tone(990, at + 0.07, 0.16, 'triangle', 0.1, 1320) },
      snap: () => { noise(at, 0.16, 0.4, 'highpass', 900); tone(220, at, 0.28, 'sawtooth', 0.14, 50) },
      lost: () => { tone(330, at, 0.2, 'sine', 0.12, 220); tone(220, at + 0.16, 0.35, 'sine', 0.12, 140) },
      plink: () => { tone(880, at, 0.16, 'sine', 0.15); tone(1320, at + 0.02, 0.12, 'sine', 0.06) },
      chime2: () => { tone(660, at, 0.22, 'triangle', 0.13); tone(990, at + 0.13, 0.3, 'triangle', 0.13) },
      chime3: () => { tone(523, at, 0.24, 'triangle', 0.12); tone(659, at + 0.1, 0.26, 'triangle', 0.13); tone(784, at + 0.2, 0.5, 'triangle', 0.15) },
      fanfare: () => {
        tone(523, at, 0.2, 'square', 0.12); tone(659, at + 0.12, 0.2, 'square', 0.12); tone(784, at + 0.24, 0.2, 'square', 0.12)
        tone(1046, at + 0.36, 0.7, 'triangle', 0.18); tone(523, at + 0.36, 0.7, 'sine', 0.08); tone(784, at + 0.36, 0.7, 'sine', 0.07)
      },
      treasure: () => { tone(1046, at, 0.12, 'sine', 0.13); tone(1318, at + 0.08, 0.12, 'sine', 0.12); tone(1568, at + 0.16, 0.26, 'sine', 0.12) },
      coin: () => { tone(988, at, 0.08, 'square', 0.08); tone(1319, at + 0.06, 0.16, 'square', 0.08) },
    }
    R[sfx]()
    const data = (await ctx.startRendering()).getChannelData(0)
    let end = data.length
    while (end > 1 && Math.abs(data[end - 1]) < 1e-4) end--
    return Array.from(data.subarray(0, Math.min(data.length, end + 64)))
  }, { sfx, RATE })
  const name = `pond-${sfx}`
  writeFileSync(join(app, `assets/audio/${name}.wav`), wav(samples))
  writeFileSync(join(app, `main/audio/${name}.sound`), `sound: "/assets/audio/${name}.wav"\ngroup: "effects"\n`)
  EFFECTS[name] = null
  rows.push({ name, seconds: samples.length / RATE, held: null })
}
await browser.close()
// The NPCs' syllables (lua/voice.lua).
for (const row of writeVoices(app)) { EFFECTS[row.name] = null; rows.push(row) }
// The Odyssey Dash's sounds (encoded by tools/export-odyssey-audio.mjs, which also writes their .sound files).
for (const name of Object.keys(ODYSSEY_EFFECTS)) EFFECTS[name] = null
mkdirSync(join(app, 'assets/audio/music'), { recursive: true })
const ffmpeg = execFileSync('ffmpeg', ['-version'], { encoding: 'utf8' }).split('\n')[0]
if (!ffmpeg.includes(FFMPEG_PIN)) throw new Error(`ffmpeg ${FFMPEG_PIN} is pinned for bit-exact Ogg; found: ${ffmpeg}`)
const encode = (file, out) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(repo, 'apps/web/public', file), '-map_metadata', '-1', '-fflags', '+bitexact',
  '-flags:a', '+bitexact', '-ac', '2', '-ar', '44100', '-c:a', 'libvorbis', '-q:a', '2', out])
for (const [track, file] of Object.entries(MUSIC)) {
  const out = join(app, `assets/audio/music/${track}.ogg`)
  // Bit-exact and without metadata, so a re-run with the pinned ffmpeg writes the same bytes.
  encode(file, out)
  writeFileSync(join(app, `main/audio/music-${track}.sound`), `sound: "/assets/audio/music/${track}.ogg"\nlooping: 1\ngroup: "music"\n`)
  console.log(`music ${track}: ${(readFileSync(out).length / 1024).toFixed(0)} KB Ogg (${ffmpeg})`)
}
for (const [name, file] of Object.entries(SONGS)) {
  const out = join(app, `assets/audio/music/${name}.ogg`)
  encode(file, out)
  console.log(`song ${name}: ${(readFileSync(out).length / 1024).toFixed(0)} KB Ogg`)
}
// One game object holding the audio script and a sound component per effect (main/bootstrap.collection).
const BUNDLED = [...Object.keys(MUSIC), ...ODYSSEY_TRACKS]  // native has no page audio, so every track is in the archive
const WEB_ONLY = Object.keys(MUSIC).filter((t) => t !== 'hall')
writeFileSync(join(app, 'main/audio/audio.go'), `components {\n  id: "audio"\n  component: "/main/audio/audio.script"\n}\n` +
  Object.keys(EFFECTS).map((n) => `components {\n  id: "${n}"\n  component: "/main/audio/${n}.sound"\n}\n`).join('') +
  BUNDLED.map((t) => `components {\n  id: "music-${t}"\n  component: "/main/audio/music-${t}.sound"\n}\n`).join(''))
writeFileSync(join(app, 'main/audio/effects.lua'), `-- Generated by tools/export-audio.mjs: the effects main/audio.go can play.\nreturn { ${Object.keys(EFFECTS).map((n) => JSON.stringify(n)).join(', ')} }\n`)
writeFileSync(join(app, 'main/audio/music.lua'), `-- Generated by tools/export-audio.mjs: the tracks main/audio.go bundles (component music-<track>).\nreturn { ${BUNDLED.map((n) => JSON.stringify(n)).join(', ')} }\n`)
writeFileSync(join(app, 'main/audio/music_web.lua'), `-- Generated by tools/export-audio.mjs: the tracks the html5 page fetches as audio/music/<track>.ogg.\nreturn { ${[...WEB_ONLY, ...ODYSSEY_TRACKS].map((n) => JSON.stringify(n)).join(', ')} }\n`)
writeFileSync(join(app, 'main/audio/song_web.lua'), `-- Generated by tools/export-audio.mjs: the pond Ipod's page-audio song.\nreturn { ${Object.keys(SONGS).map((n) => JSON.stringify(n)).join(', ')} }\n`)
for (const t of ODYSSEY_TRACKS) writeFileSync(join(app, `main/audio/music-${t}.sound`), `sound: "/assets/audio/music/${t}.ogg"\nlooping: 1\ngroup: "music"\n`)
const bytes = rows.reduce((a, r) => a + 44 + Math.round(r.seconds * RATE) * 2, 0)
console.log(`${rows.length} effects, ${(bytes / 1024).toFixed(0)} KB of WAV`)
for (const r of rows.filter((r) => r.held)) console.log(`  ${r.name}: volume ${r.held} (held below clipping)`)

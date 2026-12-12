// Encodes the Odyssey Dash's sounds into assets/audio (run from anywhere):
//   node apps/visitor-defold/tools/export-odyssey-audio.mjs <coins dir> <extracted audio dir> [Confirm_03.ogg]
// <coins dir> holds Currency_05/06/07.wav (the star pick-up sounds: 1st, 2nd and 3rd+ star in a streak).
// [confirm] is the pack's Confirm_03.ogg, the personal room's finish chime (encoded as confirm-03.wav).
// <extracted audio dir> holds the wavs pulled from the videos the owner named, by video id:
//   RqIN7K9UkkA.wav beach (landing) music, SR9QY0ZkQBo.wav ocean loop, 7uQRaEi2otM.wav splash,
//   eZ_r1H9vHkI.wav the run's music (optional: when it is missing the run has no music, only the ocean).
// Effects are mono WAV like the others; the ocean is a looping Ogg effect; music tracks are Ogg for the page
// to fetch (tools/export-audio.mjs lists them in main/audio/music_web.lua and the effects in effects.lua).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ODYSSEY_EFFECTS, ODYSSEY_TRACKS } from './odyssey-audio.mjs'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const [coins, vids, confirm] = process.argv.slice(2)
if (!coins || !vids) throw new Error('usage: export-odyssey-audio.mjs <coins dir> <extracted audio dir>')
mkdirSync(join(app, 'assets/audio/music'), { recursive: true })
const ff = (...args) => { const out = args.pop(); execFileSync('ffmpeg', ['-v', 'error', '-y', ...args, '-map_metadata', '-1', out]) }
const wav = (src, out, af = 'anull') => ff('-i', src, '-ac', '1', '-ar', '22050', '-af', af, '-c:a', 'pcm_s16le', join(app, 'assets/audio', out))

if (confirm) wav(confirm, 'confirm-03.wav')
wav(join(coins, 'Currency_05.wav'), 'odyssey-coin-1.wav')
wav(join(coins, 'Currency_06.wav'), 'odyssey-coin-2.wav')
wav(join(coins, 'Currency_07.wav'), 'odyssey-coin-3.wav')
// The splash clip is quiet (peak -4 dB, mean -28 dB, 4.5 s): trimmed to the splash and its tail.
wav(join(vids, '7uQRaEi2otM.wav'), 'odyssey-splash.wav', 'atrim=0:3,afade=t=out:st=2.4:d=0.6')
// The ocean loops: its ends crossfade into each other so the seam is not heard.
const ocean = join(vids, 'SR9QY0ZkQBo.wav')
ff('-i', ocean, '-ac', '2', '-ar', '32000', '-af', 'afade=t=in:d=0.5,afade=t=out:st=22.7:d=1', '-c:a', 'libvorbis', '-q:a', '3', join(app, 'assets/audio/odyssey-ocean.ogg'))
// The tracks stream as page audio, so they are kept small: the run's 3.5 min song is Vorbis at about 70 kbps.
for (const [track, id, af, q] of [['odyssey-beach', 'RqIN7K9UkkA', 'afade=t=in:d=1,afade=t=out:st=175:d=5', 2], ['odyssey-sea', 'eZ_r1H9vHkI', 'afade=t=in:d=1,afade=t=out:st=210:d=5', 1]]) {
  const src = join(vids, `${id}.wav`)
  if (!existsSync(src)) { console.log(`skip ${track}: ${src} not found`); continue }
  ff('-i', src, '-ac', '2', '-ar', '44100', '-af', af, '-c:a', 'libvorbis', '-q:a', String(q), join(app, `assets/audio/music/${track}.ogg`))
  console.log(`music ${track}: ${(readFileSync(join(app, `assets/audio/music/${track}.ogg`)).length / 1024).toFixed(0)} KB`)
}
for (const [name, o] of Object.entries(ODYSSEY_EFFECTS)) {
  writeFileSync(join(app, `main/audio/${name}.sound`), `sound: "/assets/audio/${name}.${o.ext}"\n${o.loop ? 'looping: 1\n' : ''}group: "effects"\n`)
}
console.log(`effects ${Object.keys(ODYSSEY_EFFECTS).join(', ')}; tracks ${ODYSSEY_TRACKS.join(', ')}`)

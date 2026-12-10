// The NPCs' syllables (lua/voice.lua): three short vowels, synthesized here so there is no file to license
// and a re-run writes the same bytes. Mono 22.05 kHz 16-bit, as the other effects. tools/export-audio.mjs
// calls writeVoices(); `node tools/voice-synth.mjs` writes only these.
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const RATE = 22050
const SECONDS = 0.075
const BASE = 260
const PEAK = 0.22
// The two formants that make each vowel.
export const VOICES = { 'voice-a': [780, 1200], 'voice-e': [450, 1900], 'voice-o': [480, 850] }

function syllable(formants) {
  const out = new Float64Array(Math.round(SECONDS * RATE))
  let phase = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE
    const f = BASE * (1 + 0.12 * Math.sin((Math.PI * t) / SECONDS)) // a small rise and fall, as speech does
    phase += (2 * Math.PI * f) / RATE
    let v = 0
    for (let k = 1; k <= 12; k++) {
      const weight = formants.reduce((a, c) => a + Math.exp(-(((k * f - c) / 220) ** 2)), k === 1 ? 0.5 : 0.03)
      v += (weight / Math.sqrt(k)) * Math.sin(k * phase)
    }
    out[i] = v * Math.min(1, t / 0.008) * Math.min(1, (SECONDS - t) / 0.03)
  }
  const peak = out.reduce((a, v) => Math.max(a, Math.abs(v)), 0)
  return Array.from(out, (v) => (v / peak) * PEAK)
}

function wav(samples) {
  const out = Buffer.alloc(44 + samples.length * 2)
  out.write('RIFF', 0); out.writeUInt32LE(36 + samples.length * 2, 4); out.write('WAVE', 8)
  out.write('fmt ', 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22)
  out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34)
  out.write('data', 36); out.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((v, i) => out.writeInt16LE(Math.round(v * 32767), 44 + i * 2))
  return out
}

export function writeVoices(app) {
  return Object.entries(VOICES).map(([name, formants]) => {
    const samples = syllable(formants)
    writeFileSync(join(app, `assets/audio/${name}.wav`), wav(samples))
    writeFileSync(join(app, `main/audio/${name}.sound`), `sound: "/assets/audio/${name}.wav"\ngroup: "effects"\n`)
    return { name, seconds: samples.length / RATE, held: null }
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeVoices(join(dirname(fileURLToPath(import.meta.url)), '..'))

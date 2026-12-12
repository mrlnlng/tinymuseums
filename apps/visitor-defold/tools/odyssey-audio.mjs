// The Odyssey Dash's sound names (and the room's confirm-03 chime), shared by tools/export-odyssey-audio.mjs (encodes them) and
// tools/export-audio.mjs (lists them in main/audio/effects.lua, audio.go and music_web.lua).
export const ODYSSEY_EFFECTS = {
  'odyssey-coin-1': { ext: 'wav' }, 'odyssey-coin-2': { ext: 'wav' }, 'odyssey-coin-3': { ext: 'wav' },
  'odyssey-splash': { ext: 'wav' },
  // Not the Odyssey's: the personal room's simple finish chime, in place of the harp (Cute & Cozy UI Audio Pack, Confirm_03).
  'confirm-03': { ext: 'wav' }, 'odyssey-ocean': { ext: 'ogg', loop: true },
}
// Page audio on html5, like the rooms' tracks (assets/audio/music/<track>.ogg).
export const ODYSSEY_TRACKS = ['odyssey-beach'] // 'odyssey-sea' joins when eZ_r1H9vHkI.wav is exported

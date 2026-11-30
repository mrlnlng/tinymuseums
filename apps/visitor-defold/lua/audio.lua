-- Sound settings and when sound may play, as the web player's sound stack does
-- (apps/web/src/features/sound: useBackgroundMusic, useSoundEffects, gesture.ts). No Defold calls.
local M = {}

M.DEFAULT_VOLUME = 0.32 -- useBackgroundMusic DEFAULT_VOLUME
M.MUSIC_MIX = 0.38      -- useBackgroundMusic MUSIC_MIX: music under the effects
M.FADE = 0.6            -- useBackgroundMusic FADE_MS, in seconds

local function clamp(v)
  if type(v) ~= "number" or v ~= v then return M.DEFAULT_VOLUME end
  return math.min(1, math.max(0, v))
end

-- saved: { enabled, volume } from this device, or nil the first time.
function M.new(saved)
  saved = saved or {}
  return { enabled = saved.enabled ~= false, volume = clamp(saved.volume), gestured = false, hidden = false, blurred = false,
    held = false, music = { track = nil, gain = 0, from = 0, to = 0, t = 0, playing = false } }
end

-- The web player's own settings on the same origin (localStorage tm_sound "on"/"off", tm_volume).
function M.from_web(sound, volume)
  return { enabled = sound == nil or sound == "" or sound == "on", volume = tonumber(volume) and clamp(tonumber(volume)) or nil }
end

-- Nothing plays before the first press or key (browsers block it, and nothing should load before it).
function M.gesture(a) a.gestured = true end
function M.set_hidden(a, hidden) a.hidden = hidden end
-- Music also waits while the window is not focused (useBackgroundMusic isFocused); effects do not.
function M.set_blurred(a, blurred) a.blurred = blurred end
-- SoundProvider.tsx holdMusic: the pond's Ipod fades the background track out while its song plays.
-- Only music is held; effects keep their level.
function M.set_held(a, held) a.held = held end
function M.toggle(a) a.enabled = not a.enabled end
function M.set_volume(a, v) a.volume = clamp(v) end

-- stage.ts setWalking: the loop runs while the visitor moves faster than WALKING_SPEED and is on the floor.
M.WALKING_SPEED = 0.12
function M.walking(velocity, airborne)
  return not airborne and math.abs(velocity or 0) > M.WALKING_SPEED
end

local function audible(a) return a.gestured and a.enabled and not a.hidden end
local function music_audible(a) return audible(a) and not a.blurred and not a.held end

-- The effects group gain: each effect carries its own level (baked by tools/export-audio.mjs), scaled by
-- the setting. Music, when it comes, sits under them at 0.38 of the setting (useBackgroundMusic MUSIC_MIX).
function M.effects_gain(a) return audible(a) and a.volume or 0 end

-- The music level without the fade, for tracks played as page audio on html5 (the fade is applied by
-- music_step's gain, which the caller passes to the page).
function M.music_gain(a) return music_audible(a) and a.volume * M.MUSIC_MIX or 0 end

-- The track the room wants (SoundProvider.tsx: one per room), or nil for none. A new track starts over.
function M.set_track(a, track)
  local m = a.music
  if track == m.track then return end
  m.track, m.gain, m.from, m.to, m.t, m.restart = track, 0, 0, 0, 0, true
end

-- One frame of music: returns { stop = old track, play = track to start from the beginning, pause, resume,
-- gain } (each only when it happens). It fades over FADE to its level and out again before pausing; a hidden page pauses at once,
-- since it may never get the frames a fade needs (useBackgroundMusic applyPreference).
function M.music_step(a, dt)
  local m = a.music
  local target = (m.track and music_audible(a)) and a.volume * M.MUSIC_MIX or 0
  local out = {}
  if m.restart then
    m.restart = nil
    out.stop, m.started, m.playing = m.started, nil, false -- the old track, playing or paused
  end
  if a.hidden and m.playing then
    m.gain, m.to, m.playing, out.pause = 0, 0, false, true
    out.gain = 0
    return out
  end
  if target ~= m.to then m.from, m.to, m.t = m.gain, target, 0 end
  if target > 0 and not m.playing then
    m.playing = true
    if m.started == m.track then out.resume = true else out.play, m.started = m.track, m.track end
  end
  if m.playing then
    m.t = m.t + dt
    m.gain = m.from + (m.to - m.from) * math.min(1, m.t / M.FADE)
    if m.to == 0 and m.gain <= 0 then m.gain, m.playing, out.pause = 0, false, true end
  end
  out.gain = m.gain
  return out
end

function M.saved(a) return { enabled = a.enabled, volume = a.volume } end

return M

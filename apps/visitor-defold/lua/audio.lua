-- Sound settings and when sound may play, as the web player's sound stack does
-- (apps/web/src/features/sound: useBackgroundMusic, useSoundEffects, gesture.ts). No Defold calls.
local M = {}

M.DEFAULT_VOLUME = 0.32 -- useBackgroundMusic DEFAULT_VOLUME

local function clamp(v)
  if type(v) ~= "number" or v ~= v then return M.DEFAULT_VOLUME end
  return math.min(1, math.max(0, v))
end

-- saved: { enabled, volume } from this device, or nil the first time.
function M.new(saved)
  saved = saved or {}
  return { enabled = saved.enabled ~= false, volume = clamp(saved.volume), gestured = false, hidden = false }
end

-- The web player's own settings on the same origin (localStorage tm_sound "on"/"off", tm_volume).
function M.from_web(sound, volume)
  return { enabled = sound == nil or sound == "" or sound == "on", volume = tonumber(volume) and clamp(tonumber(volume)) or nil }
end

-- Nothing plays before the first press or key (browsers block it, and nothing should load before it).
function M.gesture(a) a.gestured = true end
function M.set_hidden(a, hidden) a.hidden = hidden end
function M.toggle(a) a.enabled = not a.enabled end
function M.set_volume(a, v) a.volume = clamp(v) end

local function audible(a) return a.gestured and a.enabled and not a.hidden end

-- The effects group gain: each effect carries its own level (baked by tools/export-audio.mjs), scaled by
-- the setting. Music, when it comes, sits under them at 0.38 of the setting (useBackgroundMusic MUSIC_MIX).
function M.effects_gain(a) return audible(a) and a.volume or 0 end

function M.saved(a) return { enabled = a.enabled, volume = a.volume } end

return M

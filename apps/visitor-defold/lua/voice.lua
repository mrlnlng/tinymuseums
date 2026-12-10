-- The NPCs' talking sound: a soft babble that runs while a line is read. One short syllable
-- (assets/audio/voice-*.wav, tools/voice-synth.mjs) per few letters, pitched per speaker, paced like
-- the streaming talk card so mouth and text stay together. No Defold calls.
local Card = require "lua.talk_card"
local M = {}

M.GAP = 0.085   -- seconds between syllables, at least
M.LIMIT = 1.8   -- a line that appears all at once is babbled for no longer than this

-- Playback speed, so pitch: low for the big and slow, high for the small and quick.
M.PITCH = {
  peanut = 1.35, bun = 1.45, button = 1.3, pip = 1.25, sprig = 1.2, opal = 1.15, sorrel = 1.05,
  percy = 1.0, kip = 0.92, bram = 0.85, tuck = 0.8, moss = 0.75, marlow = 0.75,
}

-- Everyone else keeps one pitch of their own, taken from their id.
function M.pitch(who)
  if M.PITCH[who] then return M.PITCH[who] end
  local n = 0
  for i = 1, #(who or "") do n = (n * 31 + who:byte(i)) % 997 end
  return 0.85 + (n % 10) * 0.055
end

local VOWEL = { a = "voice-a", e = "voice-e", i = "voice-e", o = "voice-o", u = "voice-o", y = "voice-e" }
local OTHER = { "voice-a", "voice-e", "voice-o" }

-- The syllables for `text`, as { at = seconds, name, speed }. `limit` caps how long it talks.
function M.plan(who, text, limit)
  local out, t, last = {}, 0, -M.GAP
  local base = M.pitch(who)
  for _, ch in ipairs(Card.chars(text)) do
    if t > (limit or M.LIMIT) then break end
    if ch:match("^[%w\128-\255]") and ch ~= "…" and t - last >= M.GAP then
      local c = ch:lower()
      out[#out + 1] = { at = t, name = VOWEL[c] or OTHER[c:byte() % 3 + 1], speed = base * (0.94 + (c:byte() % 7) * 0.02) }
      last = t
    end
    t = t + 1 / Card.SPEED + Card.pause(ch)
  end
  return out
end

return M

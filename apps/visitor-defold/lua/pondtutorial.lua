-- The first-time fisher tutorial: one short bubble at each step until the first fish is landed.
-- Presentation and copy only. main/pond/fishing.gui_script draws the bubble; nothing here touches the
-- engine, so test/pondtutorial_test.lua runs it under LuaJIT.
--
-- The preference is device-local, like the old hook tip: tm:pond:tutorial = "0" while a new player is
-- learning, "1" once the first catch is revealed. A device from before this tutorial has only
-- tm:pond:hook-tip = "1"; normalise() treats that as done so an experienced player is not taught again.
local M = {}

M.KEY = "tm:pond:tutorial"
M.LEGACY_KEY = "tm:pond:hook-tip"

-- True while this device still needs the tutorial.
function M.enabled(prefs)
  prefs = prefs or {}
  if prefs.tutorial ~= nil then return prefs.tutorial ~= "1" end
  return prefs.hook_tip ~= "1"
end

-- Fill in the pref for an old save. Returns true when it wrote a value (the caller then saves it).
function M.normalise(prefs)
  prefs = prefs or {}
  if prefs.tutorial ~= nil then return false end
  prefs.tutorial = prefs.hook_tip == "1" and "1" or "0"
  return true
end

-- The first catch is on screen: this device never needs the tutorial again.
function M.finish(prefs)
  prefs = prefs or {}
  prefs.tutorial = "1"
  return prefs
end

-- The tutorial step for a fishing phase. nil means no bubble; the phase owns its own hint instead.
function M.step(phase)
  if phase == "idle" then return "cast" end
  if phase == "charging" then return "release" end
  if phase == "flying" or phase == "waiting" then return "wait" end
  if phase == "bite" then return "bite" end
  if phase == "reeling" then return "reel" end
  if phase == "landing" then return "landing" end
  return nil
end

-- Short words for the bubble. touch: a coarse pointer (tap); otherwise mouse and keyboard (Space).
-- The reel line folds in the old first-hook tip ("keep holding ... green zone").
-- tapped: the charge began with a quick tap or click (the game's tap_cast), so it waits for a second one
-- and "let go" would ask for what the player already did.
-- upright: the upright view (lua/pondupright.lua), which has a button to hold.
function M.copy(id, touch, tapped, upright)
  if upright and id == "cast" then return { title = "First cast", note = "Hold Cast. Let go in the gold." } end
  if upright and id == "bite" then return { title = "Bite! Tap now", note = "Tap the button to hook it." } end
  if id == "cast" then
    if touch then return { title = "First cast", note = "Tap the water. Tap again in the gold." } end
    return { title = "First cast", note = "Hold the water or Space. Let go in the gold." }
  elseif id == "release" then
    if touch then return { title = "Now tap again", note = "Tap while the power is in the gold." } end
    if tapped then return { title = "Now click again", note = "Click again while the power is in the gold." } end
    return { title = "Now let go", note = "Let go while the power is in the gold." }
  elseif id == "wait" then
    return { title = "Wait for a bite", note = "Watch the bobber." }
  elseif id == "bite" then
    if touch then return { title = "Bite! Tap now", note = "Tap anywhere to hook it." } end
    return { title = "Bite! Click now", note = "Click or press Space to hook it." }
  elseif id == "reel" then
    if touch then return { title = "Keep holding!", note = "Stay in the green zone. Let go when it turns red." } end
    return { title = "Keep holding!", note = "Hold the water or Space. Stay green. Let go when red." }
  elseif id == "landing" then
    return { title = "Almost landed", note = "The fish is coming in." }
  end
  return nil
end

-- The bubble rect in layout px: top left, inside the safe area and below the pond sign when given.
-- w and h are already in layout px.
function M.box(W, H, safe, u, w, h, below)
  u = u or 1
  safe = safe or {}
  local margin = 12 * u
  local left = (safe.left or 0) + margin
  local right = W - (safe.right or 0) - margin
  w = math.min(w, math.max(0, right - left))
  local x = left
  local y = (safe.top or 0) + margin
  if below then y = math.max(y, below.y + below.h + 4 * u) end
  return { x = x, y = y, w = w, h = h }
end

-- The bubble rect above the action button: right edge in line with the button's ring (rect ring, layout
-- px), inside the safe area and clear of the ring's top.
function M.box_above(W, safe, u, w, h, ring)
  u = u or 1
  safe = safe or {}
  local margin = 12 * u
  local left = (safe.left or 0) + margin
  local right = ring.x + ring.w
  w = math.min(w, math.max(0, right - left))
  local y = math.max((safe.top or 0) + margin, ring.y - h - 6 * u)
  return { x = right - w, y = y, w = w, h = h }
end

-- The ring box_above hangs a bubble on when the button itself is outside the frame: the frame's bottom right.
function M.corner(W, H, safe, u)
  safe = safe or {}
  return { x = 0, y = H - (safe.bottom or 0) - 6 * u, w = W - (safe.right or 0) - 12 * u, h = 0 }
end

return M

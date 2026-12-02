-- Backdrop blur for the atelier close-ups and the pond panels, switched on the render script
-- (main/render/blur.render_script). This is the game-side API; it is desktop only, using the same
-- window bucket as the game's desktop frame (lua/screen.lua Screen.live().phone, never re-derived).
--
--   Blur.on(owner [, radius_css_px])   -- reference-counted by owner
--   Blur.off(owner)
--
-- The owner is a plain string. If no radius is given it follows the web CSS:
--   atelier / closet        6 px   (.closet-view, rgb(30 4 4 / .8))
--   pond / pond-panel       2 px   (.pond-room-panel-scrim, rgb(13 18 30 / .62))
--   pond-rules              3 px   (.pond-room-panel.is-rules .pond-room-panel-scrim)
--   anything else           2 px   (the pond panel's radius, the smallest web backdrop)
-- The rendering script converts the CSS radius with the canvas's actual pixel ratio.
--
-- Callers pair on/off (the closet's open/shut, a panel's enter_kind/close). The module is a no-op on
-- a phone-like window: on returns false and posts nothing.
local Screen = require "lua.screen"

local M = {}

local counts, order, radii = {}, {}, {}

-- Tests inject these two; the game uses msg.post("@render:", ...) and Screen.live().
M._post = function(payload)
  if msg and msg.post then msg.post("@render:", "blur", payload) end
end
M._live = function()
  return Screen.live()
end

local function radius_for(owner)
  if owner:find("pond%-rules") then return 3 end
  if owner:find("pond") then return 2 end
  if owner:find("atelier") or owner:find("closet") then return 6 end
  return 2
end

local function top_owner()
  for i = #order, 1, -1 do
    local owner = order[i]
    if (counts[owner] or 0) > 0 then return owner end
  end
  return nil
end

local function publish()
  local top = top_owner()
  if top then
    M._post({ on = true, radius = radii[top] or radius_for(top) })
  else
    M._post({ on = false, radius = 0 })
  end
end

local function remove(owner)
  for i = #order, 1, -1 do
    if order[i] == owner then table.remove(order, i); return end
  end
end

function M.on(owner, radius)
  owner = tostring(owner or "default")
  local live = M._live()
  if live and live.phone then return false end
  local first = (counts[owner] or 0) == 0
  counts[owner] = (counts[owner] or 0) + 1
  if first then
    radii[owner] = tonumber(radius) or radius_for(owner)
    order[#order + 1] = owner
    publish()
  end
  return true
end

function M.off(owner)
  owner = tostring(owner or "default")
  local n = counts[owner] or 0
  if n <= 0 then return false end
  counts[owner] = n - 1
  if counts[owner] == 0 then
    counts[owner] = nil
    radii[owner] = nil
    remove(owner)
  end
  publish()
  return true
end

-- What is active, for tests and probes.
function M.active() return top_owner() end
function M.count(owner) return counts[owner] or 0 end
function M.radius(owner) return radii[owner] or radius_for(owner) end

-- Plain-Lua tests reset the counters and the injected dependencies.
function M._reset()
  counts, order, radii = {}, {}, {}
  M._post = function(payload)
    if msg and msg.post then msg.post("@render:", "blur", payload) end
  end
  M._live = function()
    return Screen.live()
  end
end

return M

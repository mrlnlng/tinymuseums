-- The helmet on a pedestal (hall/scene/helm.ts, scene.ts helmStandPoint/setBareHelmStand): a tap flies it
-- onto the visitor's head, a tap on its stand flies it home; the stand is drawn bare while it is away from
-- it. Each stand's helmet is the room's to share (claim/taken by stand). Flight from lua/hall_carried.lua.
-- No Defold calls.
local Carried = require "lua.hall_carried"

local M = {}

M.FILE = "pedestal-4"                                         -- assets.ts HELM_PEDESTAL_FILE
M.SPEC = { facing = -1, aspect = 330 / 322 }                  -- config.ts helm.worn.facing; helm.png
M.STAND = { x = 370, y = 357, width = 400, drawing = { 821, 1299 } } -- config.ts helm.stand
M.SIT = { x = 208, y = 216, rotation = 0, width = 420, flip = -1 }    -- config.ts helm.worn.sit

-- share: { taken = fn(stand) -> bool, claim = fn(stand, on) }.
function M.new(share)
  return { carried = Carried.new(M.SPEC), stand = nil,
    share = share or { taken = function() return false end, claim = function() end } }
end

-- The helmet resting on its stand: the pedestal item { x, y, w, h }.
function M.home(item)
  local s = M.STAND
  return { x = item.x + (s.x / s.drawing[1] - 0.5) * item.w, y = item.y + (0.5 - s.y / s.drawing[2]) * item.h,
    width = s.width / s.drawing[1] * item.w, rotation = 0, flip = 1 }
end

-- On the sitting art (perch { x, y, height }, art w x h px), as lua/hall_sitting.lua cup_on.
function M.on_seat(perch, art)
  local k = perch.height / art.h
  return { x = perch.x + (M.SIT.x - art.w / 2) * k, y = perch.y - (M.SIT.y - art.h / 2) * k, width = M.SIT.width * k,
    rotation = -M.SIT.rotation, flip = M.SIT.flip }
end

function M.worn(h) return h.carried.state == "held" end

-- The stand drawn bare: the one it left, while it is not on it.
function M.bare(h) return h.carried.state ~= "away" and h.stand or nil end

-- A tap on a pedestal; false when it holds no helmet.
function M.tap(h, item)
  if not item.holds_helm then return false end
  if h.carried.state == "away" then
    if h.share.taken(item.stand) then return true end -- someone else is wearing this one
    h.stand = item
    h.share.claim(item.stand, true)
    Carried.toggle(h.carried)
  elseif h.stand and item.stand == h.stand.stand then
    Carried.toggle(h.carried)
  end
  return true
end

-- One frame: the helmet's pose (nil on its stand). paw: the head's socket pose (nil before the rig loads).
function M.update(h, dt, paw, view_h)
  local c = h.carried
  if c.state == "held" and h.share.taken(h.stand.stand) then Carried.toggle(c) end
  if c.state == "away" or not h.stand then return nil end
  if not paw then return nil end
  local pose = Carried.update(c, dt, paw, M.home(h.stand), view_h)
  if c.state == "away" then h.share.claim(h.stand.stand, false) end
  return pose
end

return M

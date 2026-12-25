-- Another visitor's character, dressed and posed as main/hall.script poses the local visitor's (rig.ts render()).
-- Call from the script that owns the "#doll" collection factory.
local Rig = require "lua.rig"
local C = require "lua.config"
local Booth = require "lua.booth"
local Doll = require "main.doll"
local Worn = require "main.booth_worn"

local M = {}

function M.new(facing)
  local f = { state = Rig.state(facing > 0 and "right" or "left"), worn = {}, anim = "idle" }
  f.doll = Doll.new(msg.url("#doll"), { remote = true, hide = function(enabled) Booth.hide_own_bow(enabled, f.props) end })
  return f
end

-- look: { kind, costume, bow, top, shoes }. What they wore stays on until this is here.
function M.dress(f, look, props)
  f.props = props
  Doll.wear(f.doll, look)
  Doll.redress(f.doll)
end

function M.delete(f)
  Doll.delete(f.doll)
  for _, s in pairs(f.worn) do go.delete(s.id) end
end

-- v: the visitor (lua/presence_peers.lua visitors()); b: { height, centerY, z } of a character here.
-- hop: world units to lift them by (a jump, a speech bubble's hop); jump: traversal's jump_pose.
-- Whether their character stands yet.
function M.pose(f, dt, v, b, z, hop, jump)
  local r, d = f.state, f.doll
  local speed = math.abs(v.vx)
  Rig.step(r, dt, speed > 0.12, v.facing > 0 and "right" or "left", speed / C.move.maxSpeed, 1, jump)
  Doll.update(d)
  if not (d.stand or d.next) then return false end
  local w = Rig.walk_weight(r)
  local anim, cursor, blend
  if r.air > 0 or f.anim == "jump" then anim, cursor, blend = Rig.clip(r, dt, Doll.RIGS.bunny.clips) end
  if anim ~= "jump" then
    anim, cursor = w > 0 and "walk" or "idle", w > 0 and (r.phase > 0.5 and 1 - (1 - r.phase) * w or r.phase * w) or nil
    if anim == "idle" then blend = blend or 0.1 end
  end
  f.anim = anim
  Doll.play(d, dt, anim, cursor, blend)
  local s = Doll.pose(d, dt, r, { x = v.x, y = b.centerY + hop, height = b.height, z = z, floor = b.centerY - b.height / 2,
    spin = vmath.quat_rotation_z(math.rad(-(jump and jump.flip or 0))) }) -- as main/hall.script turns "bunny"
  if s and v.props then Worn.draw(f.worn, v.props, s) end
  return s ~= nil
end

return M

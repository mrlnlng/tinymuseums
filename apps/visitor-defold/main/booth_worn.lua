-- The booth's props on a character (lua/booth.lua PROPS), for the local visitor (main/hall.script) and the others
-- (main/presence/figure.lua): each on its bone's socket (lua/hall_sockets.lua), carried like the rig's own pins.
local Booth = require "lua.booth"
local Art = require "lua.booth_art"
local Sockets = require "lua.hall_sockets"
local Carried = require "lua.hall_carried"
local Rig = require "lua.rig"

local M = {}

local ORDER = { bow = 12.5, moustache = 17, glasses = 17.5, santa = 18, party = 18 }
local FACING = { facing = 1 }

-- held: this character's props by name, kept by the caller. f: { kind, model, mirrored, ox, move_x, move_y, z, k }.
function M.draw(held, props, f)
  for _, name in ipairs(Booth.PROPS) do
    local s = held[name]
    if not Booth.wears(props, name) then
      if s then go.delete(s.id); held[name] = nil end
    else
      if not s then
        local id = factory.create("/booth#sprite")
        s = { id = id, url = msg.url(nil, id, "sprite") }
        sprite.play_flipbook(s.url, "worn-" .. name)
        held[name] = s
      end
      local socket = Sockets[f.kind][name]
      local bone = go.get_world_transform(model.get_go(f.model, socket.bone))
      local at = bone * vmath.vector4(socket.at[1], socket.at[2], socket.at[3], 1)
      local right = bone * vmath.vector4(socket.right[1], socket.right[2], socket.right[3], 1)
      at.x, at.y, right.x, right.y = at.x + f.move_x, at.y + f.move_y, right.x + f.move_x, right.y + f.move_y
      if f.mirrored then at.x, right.x = 2 * f.ox - at.x, 2 * f.ox - right.x end
      local pose = Carried.on_paw(at, right, f.mirrored and -1 or 1, socket.rotation, FACING)
      go.set_position(vmath.vector3(pose.x, pose.y, f.z + f.k * Rig.depth(ORDER[name])), s.id)
      go.set_rotation(vmath.quat_rotation_z(math.rad(pose.flip * pose.rotation)), s.id)
      go.set(s.url, "size", vmath.vector3(pose.width, pose.width / Art.worn[name], 0))
      sprite.set_hflip(s.url, pose.flip < 0)
    end
  end
end

return M

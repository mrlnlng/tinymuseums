-- A room's hidden Advent Hunt treats (lua/advent.lua SPOTS) as world sprites, so each draws at its own z
-- among the room's furniture. The room owns the factory (main/advent/treat.go), calls update every frame
-- (it does nothing until the hunt or the hall's plan changes) and offers every tap to M.tap.
local Advent = require "lua.advent"
local Camera = require "lua.camera"
local Screen = require "lua.screen"
local Session = require "main.session"
local HallCamera = require "lua.hall_camera"
local View = require "lua.hall_view"

local M = {}

local function probe(line)
  if html5 then html5.run("console.log(" .. string.format("%q", line) .. ")") else print(line) end
end

function M.new(room, factory_url) return { room = room, factory = factory_url, active = {}, sprites = {} } end

-- How many world units high the room's view is.
local function view_height(self)
  local ww, wh = window.get_size()
  if self.room ~= "hall" then return Camera.frustum_height(ww, wh) end
  return View.camera and View.camera.h or select(2, HallCamera.view(ww, wh, wh / window.get_display_scale()))
end

-- Hooks only (scripts/lab-advent.mjs): where the camera is, when it has moved.
local function camera_probe(self)
  local at = go.get_position("camera")
  local line = ("TM_ADVENT_CAM %.2f %.2f %.3f"):format(at.x, at.y, view_height(self))
  if line ~= self.cam_line then self.cam_line = line; probe(line) end
end

function M.update(self, plan)
  if Session.hooks then camera_probe(self) end
  local hunt = Session.advent
  if not hunt or (hunt.rev == self.rev and plan == self.plan) then return end
  self.rev, self.plan = hunt.rev, plan
  self.active = Advent.active(hunt.doc, self.room, plan)
  local keep = {}
  for _, it in ipairs(self.active) do
    keep[it.day] = true
    local at = vmath.vector3(it.x, it.y, it.z)
    if self.sprites[it.day] then
      go.set_position(at, self.sprites[it.day])
    else
      local id = factory.create(self.factory, at)
      if id then
        local url = msg.url(nil, id, "sprite")
        go.set(url, "size", vmath.vector3(it.w, it.h, 0))
        sprite.play_flipbook(url, it.id)
        self.sprites[it.day] = id
      end
    end
  end
  for day, id in pairs(self.sprites) do
    if not keep[day] then go.delete(id); self.sprites[day] = nil end
  end
  if Session.hooks then
    probe(("TM_ADVENT_TREATS %s %d"):format(self.room, #self.active))
    for _, it in ipairs(self.active) do probe(("TM_ADVENT_TREAT %s %d %.2f %.2f"):format(self.room, it.day, it.hit.x, it.hit.y)) end
  end
end

-- True when the tap at world x, y found a treat. One too far off in the hall leaves the tap to walk the visitor there.
function M.tap(self, wx, wy)
  if #self.active == 0 then return false end
  local _, wh = window.get_size()
  local px = wh / Screen.display_scale() / view_height(self) -- CSS px per world unit
  local it = Advent.pick(self.active, wx, wy, px)
  if not it or self.plan and not Advent.in_reach(self.plan, it, View.player.x, View.player.y) then return false end
  msg.post("bootstrap:/advent#advent", "find", { day = it.day })
  return true
end

return M

-- Where each painting hangs, by its slot's index only: the hall's numbered places, then the east annex. The whole
-- framed picture is always shown: a place too narrow for it makes it smaller. No Defold calls.
local Data = require "lua.hall_plan_data"
local Plan = require "lua.hall_plan"
local M = {}

local S = Plan.S
local HERO, ANNEX_WIDEST = 2, 2.755

M.columns = Plan.columns

-- Floor units: `x` its centre, `wall` the wall's floor line, `bottom` the height of its lower edge.
function M.place(index, canvas_w, canvas_h)
  local mount, x, wall, room, widest = Data.mounts[index + 1], nil, nil, nil, ANNEX_WIDEST
  if mount then
    x, wall, room, widest = mount.x, mount.wall, mount.room, mount.widest
  else
    x, wall, room = Plan.annex_mount(index)
  end
  local wide = canvas_w > canvas_h
  local high = wide and (index == HERO and 2.55 or 1.95) or 2.45
  local bottom = wide and (index == HERO and 0.805 or 0.9) or (room == "great" and 0.855 or 0.755)
  local scale = math.min(high / canvas_h, widest / canvas_w)
  local w, h = canvas_w * scale, canvas_h * scale
  local fx, fy = Plan.from_mock(x, wall)
  return { x = fx, wall = fy, bottom = (bottom + (high - h) / 2) * S, w = w * S, h = h * S, room = room,
    label_w = math.min(w + Data.label_extra, widest) * S, wide = wide }
end

return M

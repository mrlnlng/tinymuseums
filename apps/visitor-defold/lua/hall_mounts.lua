-- Where each painting hangs, by its slot's index only: the hall's numbered places, then the extra rooms. The whole
-- framed picture is always shown: a place too narrow for it makes it smaller. No Defold calls.
local Data = require "lua.hall_plan_data"
local Plan = require "lua.hall_plan"
local M = {}

local U, HANG = Plan.U, Data.hang

M.columns = Plan.columns

-- World units: `x` its middle, `bottom` its lower edge, `label_x`, `label_y` its plaque's middle, `label_w` the widest that may be.
function M.place(index, canvas_w, canvas_h)
  local m, room, x0 = Plan.mount(index)
  local floor, high = m.on or 0, m.high or HANG.high
  local scale = math.min(high / canvas_h, m.widest / canvas_w)
  local w, h = canvas_w * scale, canvas_h * scale
  return { x = x0 + m.x * U, bottom = (floor + (m.up or HANG.up) + (high - h) / 2) * U, w = w * U, h = h * U, room = room,
    label_x = x0 + (m.plaque_x or m.x) * U, label_y = (floor + (m.plaque or HANG.plaque)) * U,
    label_w = math.min(w + 33, m.plaque_w or HANG.plaque_w) * U, wide = canvas_w > canvas_h }
end

return M

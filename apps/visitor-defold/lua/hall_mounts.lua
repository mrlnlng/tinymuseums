-- Where each painting hangs, by its slot's index only: the hall's numbered places, then the extra rooms. The whole
-- framed picture is always shown: a place too narrow for it makes it smaller. No Defold calls.
local Data = require "lua.hall_plan_data"
local Plan = require "lua.hall_plan"
local M = {}

local U, HANG = Plan.U, Data.hang

M.columns = Plan.columns

-- World units: `x` its middle, `bottom` its lower edge, `label_y`, `label_w`, `label_h` the plaque under its middle.
function M.place(index, canvas_w, canvas_h)
  local m, room, x0, floor = Plan.mount(index)
  local scale = math.min((m.high or HANG.high) / canvas_h, HANG.widest / canvas_w)
  return { x = x0 + m.x * U, bottom = floor + HANG.up * U, w = canvas_w * scale * U, h = canvas_h * scale * U, room = room,
    label_y = floor + HANG.plaque * U, label_w = HANG.plaque_w * U, label_h = HANG.plaque_w * U * HANG.plaque_aspect, wide = canvas_w > canvas_h }
end

return M

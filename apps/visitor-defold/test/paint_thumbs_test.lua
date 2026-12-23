local Sketch = require "lua.paint_thumbs"
local Strokes = require "lua.paint_strokes"
local State = require "lua.paint_state"
local SignIn = require "lua.signin"

local function base64(bytes)
  local data = SignIn.base64url(bytes):gsub("-", "+"):gsub("_", "/")
  return data .. string.rep("=", (4 - #data % 4) % 4)
end

test("paint thumbs: a painting's strokes become a small picture of it", function()
  local canvas = State.CANVASES.gallery2
  local data = assert(Strokes.encode_strokes({ { well = 2, brush = 40, t = 5, points = { { 100, 240 }, { 540, 240 } } } }, canvas))
  local d = Sketch.new({ painting = { canvasId = "gallery2" }, batches = { { seq = 0, data = base64(data), recipes = { ["2"] = { { 1, 1 } } } } } })
  eq(d.w, 240); eq(d.h, 180)
  local turns = 0
  while not d:step(function() return true end) do turns = turns + 1; ok(turns < 1000) end
  local bytes = d:bytes()
  eq(#bytes, 240 * 180 * 3)
  local want = State.color({ stroke = { well = 2 }, recipe = { { 1, 1 } } })
  local mid = (90 * 240 + 120) * 3
  eq(bytes:byte(mid + 1), want[1]); eq(bytes:byte(mid + 2), want[2]); eq(bytes:byte(mid + 3), want[3])
  eq(bytes:byte(1), 255, "the corner is bare canvas")
  eq(Sketch.new({}), nil); eq(Sketch.new({ painting = { canvasId = "huge" } }), nil)
end)

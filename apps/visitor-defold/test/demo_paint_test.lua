-- The guest practice easel (lua/demo_paint.lua): the same loop as the server's, on a table.
package.path = "./?.lua;" .. package.path
local D = require "lua.demo_paint"
local Strokes = require "lua.paint_strokes"
local SignIn = require "lua.signin"

local function b64(bytes)
  local d = SignIn.base64url(bytes):gsub("-", "+"):gsub("_", "/")
  return d .. string.rep("=", (4 - #d % 4) % 4)
end
local function call(s, m, p, b) return D.handle(s, m, p, b) end
local CANVAS = { w = 160, h = 120 }
local function stroke(x2) return { well = 0, brush = 1, t = 0, points = { { 10, 10, 100 }, { x2, 12, 100 } } } end

test("demo painting supports the guest painting flow", function()
  local s = D.new()
  local st, v = call(s, "GET", "/api/paint")
  assert(st == 200 and v.canvases.gallery2 == 1 and v.tubes[0] and not v.tubes[13])
  assert(call(s, "GET", "/api/rooms/x") == nil, "other paths are not ours")

  -- mixing: basic paints only, no stolen heritage tube; mixing overwrites the well; a pot is only a recipe
  assert(select(1, call(s, "POST", "/api/paint/pots/mix", { well = 0, recipe = { { 13, 1 } } })) == 409)
  st, v = call(s, "POST", "/api/paint/pots/mix", { well = 0, recipe = { { 1, 1 } } })
  assert(st == 200 and v.pots[1].recipe[1][1] == 1 and v.pots[1].cu == nil)
  st, v = call(s, "POST", "/api/paint/pots/mix", { well = 0, recipe = { { 0, 1 } } })
  assert(st == 200 and v.pots[1].recipe[1][1] == 0 and v.pots[1].cu == nil)
  assert(select(2, call(s, "POST", "/api/paint/pots/mix", { well = 120, recipe = { { 0, 1 } } })).error == "bad_well")

  -- painting: one canvas
  st, v = call(s, "POST", "/api/paint/paintings", { canvasId = "gallery2" })
  assert(st == 201 and s.postcards == 0)
  local id = v.paintingId
  assert(select(2, call(s, "POST", "/api/paint/paintings", { canvasId = "gallery2" })).error == "no_canvas")
  local data = b64(Strokes.encode_strokes({ stroke(60), stroke(90) }, CANVAS))
  st, v = call(s, "POST", "/api/paint/paintings/" .. id .. "/strokes", { fromSeq = 0, data = data })
  assert(st == 200 and v.seq == 1 and v.strokeCount == 2, tostring(v.error))
  assert(s.pots[1].cu == nil, "nothing is ever consumed")
  for _, tube in pairs(select(2, call(s, "GET", "/api/paint")).tubes) do assert(tube == 5) end
  assert(select(2, call(s, "POST", "/api/paint/paintings/" .. id .. "/strokes", { fromSeq = 1,
    data = b64(Strokes.encode_strokes({ { well = 3, brush = 0, t = 0, points = { { 5, 5 } } } }, CANVAS)) })).error == "no_paint", "empty well")
  assert(select(2, call(s, "POST", "/api/paint/paintings/" .. id .. "/strokes", { fromSeq = 0, data = data })).error == "seq_conflict")

  -- undo takes strokes back; paint is not part of it
  st, v = call(s, "POST", "/api/paint/paintings/" .. id .. "/strokes", { fromSeq = 1, truncateTo = 0 })
  assert(st == 200 and s.pots[1].cu == nil and s.painting.strokeCount == 0, tostring(v.error))
  assert(select(2, call(s, "POST", "/api/paint/paintings/" .. id .. "/strokes", { fromSeq = 0, truncateTo = 5 })).error == "bad_truncate")

  -- no ink limit: a huge amount of painting never runs dry
  local fat = {}
  for i = 1, 25 do fat[i] = { well = 0, brush = 3, t = 0, points = { { 0, 0 }, { 159, 119 }, { 0, 119 }, { 159, 0 } } } end
  st, v = call(s, "POST", "/api/paint/paintings/" .. id .. "/strokes", { fromSeq = 0, data = b64(Strokes.encode_strokes(fat, CANVAS)) })
  assert(st == 200, tostring(v.error))
  assert(call(s, "POST", "/api/paint/paintings/" .. id .. "/strokes", { fromSeq = 1, truncateTo = 0 }) == 200)
  call(s, "POST", "/api/paint/paintings/" .. id .. "/strokes", { fromSeq = 0, data = data })

  -- resume sees the batches; sign locks it and the import body carries them
  call(s, "POST", "/api/paint/paintings/" .. id .. "/strokes", { fromSeq = 0, data = data })
  st, v = call(s, "GET", "/api/paint/paintings/" .. id)
  assert(st == 200 and #v.batches == 1 and v.painting.canvasId == "gallery2")
  assert(select(1, call(s, "POST", "/api/paint/paintings/" .. id .. "/sign", {})) == 200)
  local out = D.import_body(s)
  assert(out.canvasId == "gallery2" and #out.batches == 1 and out.batches[1].recipes["0"])
  assert(select(2, call(s, "POST", "/api/paint/paintings", { canvasId = "gallery2" })).error == "no_canvas")

  -- clearing a well is immediate, no proof of lost paint
  st = call(s, "POST", "/api/paint/pots/0/scrape", {})
  assert(st == 200 and not s.pots[1])

  -- the saved table comes back
  local back = D.restore(s)
  assert(back and D.import_body(back).batches[1].data == out.batches[1].data)
  assert(D.restore(nil) == nil)
end)

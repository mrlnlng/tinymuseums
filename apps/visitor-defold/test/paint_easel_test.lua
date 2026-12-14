local Raster = require "lua.paint_raster"
local State = require "lua.paint_state"

test("easel raster clips dirty bounds and carries big brushes over multiple frames", function()
  local calls = 0
  local raster = Raster.new(160, 120, function(x, y, _, alpha)
    ok(x >= 0 and x < 160 and y >= 0 and y < 120)
    ok(alpha > 0 and alpha <= 1)
    calls = calls + 1
  end)
  raster:push({ points = { {0, 0}, {159, 119}, {0, 119} }, width = 24, rgb = {0, 0, 0}, finished = true })
  local frames = 0
  while raster.head <= raster.tail do
    local x, y, w, h = raster:step()
    if x then ok(x + w <= 160 and y + h <= 120) end
    frames = frames + 1
    ok(frames < 20)
  end
  ok(frames > 1)
  ok(calls > 1000)
end)

test("easel outbox replays an acknowledged batch once after a lost response", function()
  local saved, sent = {}, {}
  local pots = { { recipe = {{0, 1}} } }
  local deps = {
    load = function() return saved end,
    save = function(value) saved = value end,
    redraw = function() end,
    request = function(method, path, body, done)
      sent[#sent + 1] = { method = method, path = path, body = body, done = done }
    end,
  }
  local function open()
    local state = State.new(deps)
    state:set_member("member")
    state.pots = pots
    state:resume("canvas")
    return state
  end
  local state = open()
  local painting = { canvasId = "postcard", status = "active", undoFloor = 0 }
  sent[1].done(200, { painting = painting, batches = {} })
  ok(state:add({ well = 0, brush = 0, t = 0, points = { {8, 9} } }))
  ok(state:available(0), "the well still has its recipe; strokes cost nothing")
  state:flush()
  eq(#sent, 2)
  local batch = sent[2].body
  sent[2].done(0)
  local reopened = open()
  sent[3].done(200, { painting = painting, batches = { { seq = 0, data = batch.data, recipes = { ["0"] = {{0, 1}} } } } })
  eq(#reopened.entries, 1)
  eq(#reopened.pending, 0)
  eq(reopened.seq, 1)
end)

local function open_state(tubes)
  local sent = {}
  local state = State.new({ load = function() return {} end, save = function() end, redraw = function() end,
    request = function(method, path, body, done) sent[#sent + 1] = { method = method, path = path, body = body, done = done } end })
  state:set_member("member")
  state.pots = { { recipe = { { 0, 1 }, { 4, 2 } } } }
  state.view = { tubes = tubes }
  state:resume("canvas")
  sent[1].done(200, { painting = { canvasId = "postcard", status = "active", undoFloor = 0 }, batches = {} })
  return state, sent
end

test("easel draws without any ink limit while every pigment has paintings left", function()
  local state = open_state({ [0] = 1, [4] = 1 })
  for i = 1, 200 do
    ok(state:add({ well = 0, brush = 3, t = 0, points = { {0, 0}, {159, 119}, {0, 119}, {159, 0} } }), "stroke " .. i)
  end
end)

test("easel refuses a stroke only for an empty well or a pigment with 0 uses", function()
  local state = open_state({ [0] = 3, ["4"] = 0 })
  local recipe, missing = state:available(0)
  ok(recipe)
  eq(#missing, 1); eq(missing[1], 4)
  eq(state:add({ well = 0, brush = 0, t = 0, points = { {8, 9} } }), nil)
  local none, nothing = state:available(5)
  eq(none, nil); eq(#nothing, 0)
  eq(state:add({ well = 5, brush = 0, t = 0, points = { {8, 9} } }), nil)
  state.view.tubes = { [0] = 3, [4] = 2 }
  ok(state:add({ well = 0, brush = 0, t = 0, points = { {8, 9} } }))
end)

test("sign refused with no_paint keeps the painting active and keeps the colours to show", function()
  local state, sent = open_state({ [0] = 1, [4] = 1 })
  local result
  state:finish("sign", { title = "t" }, function(ok_, r) result = { ok_, r } end)
  eq(sent[2].path, "/api/paint/paintings/canvas/sign")
  sent[2].done(409, { error = "no_paint", pigments = { 4 } })
  eq(result[1], false)
  eq(state.id, "canvas")
  eq(state.notice, "no_paint")
  eq(#state.notice_pigments, 1); eq(state.notice_pigments[1], 4)
  eq(sent[3].path, "/api/paint") -- tubes are refreshed
end)

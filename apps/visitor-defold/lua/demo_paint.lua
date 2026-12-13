-- The guest's practice easel: answers the /api/paint routes the easel and palette call, from a table kept on the
-- device (lua/demo_room.lua keeps it in the demo state). Basic paints that never run out, one Postcard, one
-- slot; pots, strokes, undo and refunds use the same pot and stroke maths as the server. Pure: no Defold calls.
-- On sign-up the signed painting is posted once to /api/paint/import-practice (main/room/demo.lua carry).
local Pots = require "lua.paint_pots"
local Strokes = require "lua.paint_strokes"
local Photo = require "lua.pondphoto"
local SignIn = require "lua.signin"

local M = {}
M.WELLS = 12
M.BASIC = { 0, 1, 2, 3, 4, 5, 6 }
local CANVAS = { postcard = { w = 160, h = 120 } }
local TUBE_CU = 100 * Pots.CU_PER_UNIT
local MAX_UNDO = 30
local MAX_BATCH_BYTES = 32 * 1024

function M.new()
  local pots = {}
  for i = 1, M.WELLS do pots[i] = false end
  return { pots = pots, postcards = 1, id = 0 }
end

-- A state read back from the device: the right shape, or nil (the caller starts fresh).
function M.restore(saved)
  if type(saved) ~= "table" or type(saved.pots) ~= "table" then return nil end
  local state = M.new()
  for i = 1, M.WELLS do
    local pot = saved.pots[i]
    if type(pot) == "table" and Pots.valid_recipe(pot.recipe) and type(pot.cu) == "number" then state.pots[i] = pot end
  end
  state.postcards = tonumber(saved.postcards) or 1
  state.id = tonumber(saved.id) or 0
  if type(saved.painting) == "table" then state.painting = saved.painting end
  if type(saved.signed) == "table" then state.signed = saved.signed end
  return state
end

local function base64(bytes)
  local data = SignIn.base64url(bytes):gsub("-", "+"):gsub("_", "/")
  return data .. string.rep("=", (4 - #data % 4) % 4)
end

local function tubes()
  local out = {}
  for _, id in ipairs(M.BASIC) do out[id] = TUBE_CU end -- practice tubes refill, so they never run dry
  return out
end

local function summary(p)
  return { id = p.id, canvasId = p.canvasId, status = "active", strokeCount = p.strokeCount }
end

local function view(state)
  local active = state.painting and { summary(state.painting) } or {}
  return { tubes = tubes(), canvases = { postcard = state.postcards }, pots = state.pots, starterKitClaimed = true,
    active = active, portfolio = {}, hung = {}, slots = { total = 1, used = #active }, pigmentsVersion = 1 }
end

local function all_basic(recipe)
  for _, part in ipairs(recipe) do
    local ok = false
    for _, id in ipairs(M.BASIC) do if part[1] == id then ok = true end end
    if not ok then return false end
  end
  return true
end

local function strokes_of(batch, bounds)
  return Strokes.decode_strokes(Photo.base64_decode(batch.data) or "", bounds) or {}
end

local function cu_of(stroke)
  return Strokes.stroke_cu(stroke.points, Strokes.BRUSH_WIDTHS[stroke.brush + 1])
end

local function append(state, p, body)
  local bounds = CANVAS[p.canvasId]
  if body.fromSeq ~= #p.batches then return 409, { error = "seq_conflict" } end
  local bytes = type(body.data) == "string" and Photo.base64_decode(body.data) or nil
  if not bytes or #bytes == 0 then return 400, { error = "bad_strokes" } end
  if #bytes > MAX_BATCH_BYTES or p.bytes + #bytes > Strokes.MAX_BYTES then return 400, { error = "too_large" } end
  local strokes = Strokes.decode_strokes(bytes, bounds)
  if not strokes or #strokes == 0 then return 400, { error = "bad_strokes" } end
  if p.strokeCount + #strokes > Strokes.MAX_STROKES then return 400, { error = "too_many_strokes" } end
  local left, recipes = {}, {}
  for _, s in ipairs(strokes) do
    local pot = left[s.well] or state.pots[s.well + 1] or nil
    local res = Pots.draw(pot and pot.cu > 0 and pot or nil, cu_of(s))
    if res.error then return 409, { error = "no_paint", well = s.well } end
    left[s.well], recipes[tostring(s.well)] = res.pot, res.pot.recipe
  end
  for well, pot in pairs(left) do state.pots[well + 1] = pot end
  p.batches[#p.batches + 1] = { seq = #p.batches, data = body.data, recipes = recipes }
  p.strokeCount, p.bytes = p.strokeCount + #strokes, p.bytes + #bytes
  return 200, { seq = #p.batches, strokeCount = p.strokeCount, pots = state.pots }
end

local function truncate(state, p, to)
  if type(to) ~= "number" or to < 0 or to > p.strokeCount or to % 1 ~= 0 then return 400, { error = "bad_truncate" } end
  if to < math.max(p.strokeCount - MAX_UNDO, p.undoFloor) then return 400, { error = "below_undo_floor" } end
  local bounds, back, finish = CANVAS[p.canvasId], {}, p.strokeCount
  while finish > to do
    local batch = p.batches[#p.batches]
    local strokes = strokes_of(batch, bounds)
    local start = finish - #strokes
    local cut = math.max(start, to)
    for i = cut - start + 1, #strokes do
      local s = strokes[i]
      local snap, pot = batch.recipes[tostring(s.well)], state.pots[s.well + 1]
      if snap and pot and Pots.recipe_key(pot.recipe) == Pots.recipe_key(snap) then
        back[s.well] = (back[s.well] or 0) + cu_of(s)
      end
    end
    if cut == start then
      p.bytes = p.bytes - #Photo.base64_decode(batch.data)
      p.batches[#p.batches] = nil
    else
      local kept = {}
      for i = 1, cut - start do kept[i] = strokes[i] end
      local old = #Photo.base64_decode(batch.data)
      local data = Strokes.encode_strokes(kept, bounds)
      batch.data = base64(data)
      p.bytes = p.bytes + #data - old
    end
    finish = start
  end
  for well, cu in pairs(back) do
    local res = Pots.refund(state.pots[well + 1], cu)
    state.pots[well + 1] = res.error and { recipe = state.pots[well + 1].recipe, cu = Pots.POT_CAP_CU } or res.pot
  end
  p.strokeCount = to
  return 200, { seq = #p.batches, strokeCount = to, pots = state.pots }
end

-- The route table. path as the easel asks it ("/api/paint/..."), body a decoded table. status, body; nil for
-- a path that is not the practice easel's.
function M.handle(state, method, path, body)
  path = (path or ""):gsub("%?.*$", ""):gsub("^/", "")
  if path ~= "api/paint" and not path:match("^api/paint/") then return nil, nil end
  body = type(body) == "table" and body or {}
  if method == "GET" and path == "api/paint" then return 200, view(state) end
  local id, rest = path:match("^api/paint/paintings/([^/]+)(.*)$")
  if method == "GET" and id and rest == "" then
    local p = state.painting
    if not p or p.id ~= id then return 404, { error = "not_found" } end
    return 200, { painting = { id = p.id, canvasId = p.canvasId, status = "active", strokeCount = p.strokeCount,
      bytes = p.bytes, undoFloor = p.undoFloor }, batches = p.batches }
  end
  if method ~= "POST" then return 404, { error = "not_found" } end
  if path == "api/paint/paintings" then
    if not CANVAS[body.canvasId] then return 400, { error = "bad_canvas" } end
    if state.painting or state.signed then return 409, { error = "no_slot" } end
    if state.postcards < 1 then return 409, { error = "no_canvas" } end
    state.postcards, state.id = state.postcards - 1, state.id + 1
    state.painting = { id = "practice-" .. state.id, canvasId = body.canvasId, batches = {}, strokeCount = 0, bytes = 0, undoFloor = 0 }
    return 201, { paintingId = state.painting.id, canvasId = body.canvasId, state = view(state) }
  end
  if path == "api/paint/pots/mix" then
    local well = body.well
    if type(well) ~= "number" or well % 1 ~= 0 or well < 0 or well >= M.WELLS then return 400, { error = "bad_well" } end
    local res = Pots.top_up(state.pots[well + 1] or nil, body.recipe, body.units)
    if res.error then
      local e = res.error == "cap" and "pot_full" or res.error
      return (e == "well_busy" or e == "pot_full") and 409 or 400, { error = e }
    end
    if not all_basic(body.recipe) then return 409, { error = "no_paint" } end
    state.pots[well + 1] = res.pot
    return 200, { tubes = tubes(), pots = state.pots }
  end
  local well = path:match("^api/paint/pots/(%d+)/scrape$")
  if well then
    well = tonumber(well)
    local pot = well < M.WELLS and state.pots[well + 1] or nil
    if well >= M.WELLS then return 400, { error = "bad_well" } end
    if not pot then return 400, { error = "empty" } end
    if pot.cu ~= body.lostCu then return 409, { error = "stale" } end
    state.pots[well + 1] = false
    if state.painting then state.painting.undoFloor = state.painting.strokeCount end
    return 200, { tubes = tubes(), pots = state.pots }
  end
  local p = state.painting
  if id and p and p.id == id then
    if rest == "/strokes" then
      if body.truncateTo ~= nil then return truncate(state, p, body.truncateTo) end
      return append(state, p, body)
    elseif rest == "/scrape" then
      state.painting = nil
      return 200, { ok = true }
    elseif rest == "/sign" then
      if p.strokeCount == 0 then return 400, { error = "bad_strokes" } end
      state.signed = { canvasId = p.canvasId, batches = p.batches }
      state.painting = nil
      return 200, { ok = true }
    end
  end
  return 404, { error = "not_found" }
end

-- The body of POST /api/paint/import-practice, or nil when there is no signed practice painting to carry.
function M.import_body(state)
  local s = state and state.signed
  if not s then return nil end
  local batches = {}
  for i, b in ipairs(s.batches) do batches[i] = { data = b.data, recipes = b.recipes } end
  return { canvasId = s.canvasId, batches = batches }
end

return M

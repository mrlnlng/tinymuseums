-- Easel state and member-scoped autosave outbox. Paint never runs out.
local Strokes = require "lua.paint_strokes"
local Pots = require "lua.paint_pots"
local Mix = require "lua.paint_mix"
local SignIn = require "lua.signin"
local Photo = require "lua.pondphoto"

local M = {}
local mt = { __index = M }
-- Legacy ids keep their old pixel sizes so saved paintings render the same: not sold, not in ORDER, still loadable.
M.CANVASES = {
  postcard = { w = 160, h = 120, label = "Postcard", price = 12, legacy = true },
  study = { w = 240, h = 180, label = "Study", price = 30, legacy = true },
  gallery = { w = 320, h = 240, label = "Gallery", price = 60, legacy = true },
  postcard2 = { w = 320, h = 240, label = "Postcard", price = 12, legacy = true },
  study2 = { w = 480, h = 360, label = "Study", price = 30, legacy = true },
  gallery2 = { w = 640, h = 480, label = "Canvas", price = 20 },
}
-- The one canvas new paintings and the shop use (never the legacy ids).
M.CANVAS_ID = "gallery2"
M.ORDER = { M.CANVAS_ID }
local BATCH = 20
local IDLE = 10
local PAINT = "/api/paint"
local function painting_path(id) return PAINT .. "/paintings/" .. id end

local function base64(bytes)
  local data = SignIn.base64url(bytes):gsub("-", "+"):gsub("_", "/")
  return data .. string.rep("=", (4 - #data % 4) % 4)
end

function M.new(deps)
  return setmetatable({ deps = deps, saved = deps.load() or {}, entries = {}, pending = {}, view = {}, mixes = {}, generation = 0 }, mt)
end

-- The server sends the filled wells as an object keyed by well number ("0".."119", JSON keys are strings); the
-- rest of this module indexes them as pots[well + 1]. Numeric keys (the demo's local table) are already that.
local function wells(pots)
  local out = {}
  for k, v in pairs(pots or {}) do
    if type(v) == "table" then out[type(k) == "string" and (tonumber(k) or 0) + 1 or k] = v end
  end
  return out
end
M.wells = wells

function M:set_member(member)
  if self.member == member then return end
  self.generation = self.generation + 1
  self.member = member
  self.id, self.canvas, self.inflight, self.after_save, self.save_failed, self.reconcile = nil, nil, nil, nil, nil, nil
  self.view, self.entries, self.pending, self.pots, self.mixes = {}, {}, {}, {}, {}
  self.notice, self.notice_pigments, self.flush_next = nil, nil, nil
end

-- The server's wells, with the mixes it has not answered yet kept on top.
function M:set_pots(pots)
  self.pots = wells(pots)
  for _, mix in ipairs(self.mixes) do self.pots[mix.well + 1] = { recipe = mix.recipe } end
end

-- Puts a colour in a well at once and tells the server behind the scenes, one mix at a time. Strokes wait for it
-- (flush), since the server only takes strokes from wells it knows.
function M:mix(well, recipe)
  local copy = {}
  for i, drop in ipairs(recipe) do copy[i] = { drop[1], drop[2] } end
  self.mixes[#self.mixes + 1] = { well = well, recipe = copy }
  self.pots = self.pots or {}
  self.pots[well + 1] = { recipe = copy }
  if #self.mixes == 1 then self:send_mix() end
end

function M:send_mix()
  local mix = self.mixes[1]
  if not mix then
    if self.flush_next then
      self.flush_next = nil
      self:flush()
    end
    return
  end
  self:request("POST", PAINT .. "/pots/mix", { well = mix.well, recipe = mix.recipe }, function(body, status)
    table.remove(self.mixes, 1)
    if status == 200 then
      if body.pots then self:set_pots(body.pots); self.view.pots = self.pots end
      if body.tubes then self.view.tubes = body.tubes end
    else
      self.pots[mix.well + 1] = nil
      self.notice = body.error or "offline"
    end
    self:send_mix()
  end)
end

function M:request(method, path, body, done)
  local generation = self.generation
  self.deps.request(method, path, body, function(status, payload)
    if generation == self.generation then done(payload or {}, status) end
  end)
end

function M:save_outbox()
  if not self.id or not self.member then return end
  self.saved[self.member] = self.saved[self.member] or {}
  local drafts = self.saved[self.member]
  drafts[self.id] = #self.pending > 0 and { seq = self.seq, pending = self.pending } or nil
  self.deps.save(self.saved)
end

function M:load(done)
  self:request("GET", PAINT, nil, function(body, status)
    if status == 200 then
      self.view = body
      if not self.id or (#self.pending == 0 and not self.inflight) then self:set_pots(body.pots) end
    else
      self.notice = body.error or "offline"
    end
    if done then done(status == 200) end
  end)
end

-- What opening the easel asks for: the supplies, and Ochre's free starter kit (five paints and a
-- canvas) for a member who never had it. Without the kit a new member has nothing to paint on or with.
-- done(ok, got_kit).
function M:open(done)
  self:load(function(ok)
    if not ok or self.view.starterKitClaimed ~= false then return done(ok) end
    self:request("POST", PAINT .. "/starter-kit", nil, function(_, status)
      -- The reply holds no easels or paintings, so the whole state is asked for again; a kit claimed on another
      -- device meanwhile (409) is in it too. A kit that could not be claimed leaves the easels as they were.
      if status ~= 200 and status ~= 409 then return done(true) end
      self:load(function(again) done(again, status == 200) end)
    end)
  end)
end

function M:resume(id, done)
  self:request("GET", painting_path(id), nil, function(body, status)
    if status ~= 200 or not body.painting then
      self.notice = body.error or "offline"
      if done then done(false) end
      return
    end
    local canvas = M.CANVASES[body.painting.canvasId]
    if not canvas or body.painting.status ~= "active" then
      self.notice = "not_active"
      if done then done(false) end
      return
    end
    self.id, self.canvas, self.canvas_id = id, canvas, body.painting.canvasId
    self.entries, self.pending, self.seq, self.bytes = {}, {}, 0, body.painting.bytes or 0
    self.undo_floor, self.idle, self.retry, self.inflight = body.painting.undoFloor or 0, 0, 0, nil
    self.retry_count = 0
    local batches = body.batches or {}
    local drafts = self.saved[self.member] or {}
    local saved = drafts[id]
    for _, batch in ipairs(batches) do
      local strokes = Strokes.decode_strokes(Photo.base64_decode(batch.data) or "", canvas) or {}
      for _, stroke in ipairs(strokes) do
        local recipe = batch.recipes[tostring(stroke.well)] or batch.recipes[stroke.well]
        if recipe or stroke.well == Strokes.ERASER_WELL then
          self.entries[#self.entries + 1] = { stroke = stroke, recipe = recipe }
        end
      end
      self.seq = batch.seq + 1
      if saved and saved.seq == batch.seq then
        local local_strokes = {}
        for i = 1, math.min(BATCH, #saved.pending) do local_strokes[i] = saved.pending[i].stroke end
        local encoded = Strokes.encode_strokes(local_strokes, canvas)
        if encoded and base64(encoded) == batch.data then
          local rest = {}
          for i = #local_strokes + 1, #saved.pending do rest[#rest + 1] = saved.pending[i] end
          saved = { seq = batch.seq + 1, pending = rest }
        end
      end
    end
    local restored = saved and saved.seq == self.seq
    if restored then
      for _, entry in ipairs(saved.pending) do
        local pot = self.pots[entry.stroke.well + 1]
        local same = entry.stroke.well == Strokes.ERASER_WELL
          or type(pot) == "table" and Pots.recipe_key(pot.recipe) == Pots.recipe_key(entry.recipe)
        if not same or not self:add(entry.stroke, true) then
          self.notice = "paint_changed"
          break
        end
      end
    elseif saved then
      self.notice = "seq_conflict"
    end
    self:save_outbox()
    if done then done(true) end
  end)
end

function M:create(canvas_id, done)
  if self.inflight then return end
  self:request("POST", PAINT .. "/paintings", { canvasId = canvas_id }, function(body, status)
    if status == 201 then
      self:set_pots(body.state.pots)
      if body.state.tubes then self.view.tubes = body.state.tubes end
      self:resume(body.paintingId, done)
    else
      self.notice = body.error or "offline"
      if done then done(false) end
    end
  end)
end

-- The recipe in a well, or nil. Strokes cost nothing inside a painting; only an empty well or a paint
-- the member does not own refuses one. Returns recipe, then the pigment ids that are missing.
function M:available(well)
  local pot = self.pots[well + 1]
  if type(pot) ~= "table" then return nil, {} end
  return pot.recipe, Pots.missing(pot.recipe, (self.view or {}).tubes)
end

function M:add(stroke, restoring)
  if not self.canvas or #self.entries >= Strokes.MAX_STROKES then return nil end
  local recipe
  if stroke.well ~= Strokes.ERASER_WELL then
    local missing
    recipe, missing = self:available(stroke.well)
    if not recipe or #missing > 0 then return nil end
  end
  local encoded = Strokes.encode_strokes({ stroke }, self.canvas)
  if not encoded then return nil end
  local estimated = self.bytes + #encoded
  for _, entry in ipairs(self.pending) do estimated = estimated + entry.bytes end
  if estimated > Strokes.MAX_BYTES then return nil end
  local entry = { stroke = stroke, recipe = recipe, bytes = #encoded }
  self.pending[#self.pending + 1] = entry
  self.entries[#self.entries + 1] = entry
  self.idle = 0
  if not restoring then self:save_outbox() end
  return entry
end

function M:flush(done, failed)
  if done then self.after_save, self.save_failed = done, failed end
  if #self.mixes > 0 then self.flush_next = true return end
  if not self.id or self.inflight or self.reconcile then return end
  if #self.pending == 0 then
    local after = self.after_save
    self.after_save, self.save_failed = nil, nil
    if after then after() end
    return
  end
  local strokes = {}
  local n = math.min(BATCH, #self.pending)
  for i = 1, n do strokes[i] = self.pending[i].stroke end
  local data = Strokes.encode_strokes(strokes, self.canvas)
  if not data then
    self.notice = "bad_strokes"
    if self.save_failed then self.save_failed() end
    self.after_save, self.save_failed = nil, nil
    return
  end
  local id, seq = self.id, self.seq
  self.inflight = true
  self:request("POST", painting_path(id) .. "/strokes", { fromSeq = seq, data = base64(data) }, function(body, status)
    if self.id ~= id then return end
    self.inflight = nil
    if status == 200 then
      self.seq, self.bytes = body.seq, self.bytes + #data
      self:set_pots(body.pots)
      local rest = {}
      for i = n + 1, #self.pending do rest[#rest + 1] = self.pending[i] end
      self.pending, self.retry_count = rest, 0
      self:save_outbox()
      if self.after_save then self:flush() end
    elseif status == 409 then
      self.notice = body.error or "paint_changed"
      if self.save_failed then self.save_failed() end
      self.after_save, self.save_failed, self.reconcile = nil, nil, true
      self:load(function(ok)
        self.reconcile = nil
        if not ok then self.retry = 5; return end
        self:set_pots(self.view.pots)
        self:resume(id, function(loaded)
          if loaded then self.deps.redraw() end
        end)
      end)
    else
      self.notice = body.error or "offline"
      self.retry_count = (self.retry_count or 0) + 1
      self.retry = math.min(60, 2 ^ self.retry_count)
      if self.save_failed then self.save_failed() end
      self.after_save, self.save_failed = nil, nil
    end
  end)
end

function M:update(dt)
  if not self.id then return end
  self.idle = self.idle + dt
  self.retry = math.max(0, (self.retry or 0) - dt)
  if self.retry == 0 and (#self.pending >= BATCH or self.idle >= IDLE) and #self.pending > 0 then self:flush() end
end

function M:undo(done)
  if not self.id or #self.entries <= self.undo_floor or self.inflight then return end
  if #self.pending > 0 then
    table.remove(self.pending)
    table.remove(self.entries)
    self:save_outbox()
    done(true)
    return
  end
  local id = self.id
  self.inflight = true
  self:request("POST", painting_path(id) .. "/strokes", { fromSeq = self.seq, truncateTo = #self.entries - 1 }, function(body, status)
    self.inflight = nil
    if status == 200 then
      self.seq = body.seq
      self:set_pots(body.pots)
      table.remove(self.entries)
    else
      self.notice = body.error or "offline"
    end
    done(status == 200)
  end)
end

function M:finish(action, body, done)
  local id = self.id
  if not id then return end
  local function submit()
    self.inflight = true
    self:request("POST", painting_path(id) .. "/" .. action, body, function(result, status)
      self.inflight = nil
      if status == 200 then
        self.pending = {}
        self:save_outbox()
        self.id, self.canvas, self.entries = nil, nil, {}
      else
        self.notice = result.error or "offline"
        self.notice_pigments = result.error == "no_paint" and result.pigments or nil
        if result.error == "no_paint" then self:load() end -- the painting stays active; refresh the tubes
      end
      done(status == 200, result)
    end)
  end
  if action == "sign" then self:flush(submit, function() done(false, { error = self.notice }) end) else submit() end
end

function M.color(entry)
  if entry.stroke.well == Strokes.ERASER_WELL then return { 255, 255, 255 } end
  return Mix.mix_color(entry.recipe)
end

return M

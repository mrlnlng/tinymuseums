-- The Advent Hunt's one owner: the signed-in member's `advent` slot, read from GET /api/me/slots, changed by
-- lua/advent.lua and written back merged (PUT /api/me/slots/advent). Members only: a guest has no doc.
-- A read or a save that fails goes again after a wait that doubles; a save also goes with the next change.
-- deps: request(method, path, body_string, done(status, decoded)), on_change(store), now() in ms, probe(line).
local Advent = require "lua.advent"

local M = {}
M.__index = M
M.RETRY, M.RETRY_MAX = 5, 120 -- seconds

-- tree: the server has the started hunt, so it lets the member place their tree in their room.
-- state: "unknown" (nobody known yet), "guest", "loading", "ready" or "failed" (the read; see M:reload).
function M.new(deps)
  return setmetatable({ deps = deps, state = "unknown", member = nil, doc = nil, dirty = false, sending = false }, M)
end

local function probe(self, line) if self.deps.probe then self.deps.probe(line) end end
local function changed(self) self.deps.on_change(self) end

function M:set_member(id)
  if self.state ~= "unknown" and id == self.member then
    -- The same member, asked for again: lua/net.lua dropped whatever was on its way, so send that again.
    if self.state == "loading" then self:load() elseif self.sending then self.sending = false; self:save() end
    return
  end
  self.member, self.doc, self.dirty, self.sending, self.wait, self.retry = id, nil, false, false, nil, nil
  self.tree = false
  self.state = id and "loading" or "guest"
  changed(self)
  if id then self:load() end
end

function M:load()
  local member = self.member
  self.state, self.wait = "loading", nil
  self.deps.request("GET", "api/me/slots", nil, function(status, body)
    if member ~= self.member then return end
    local slots = status == 200 and type(body) == "table" and body.slots
    if type(slots) ~= "table" then
      self.state = "failed"
      self:wait_longer()
      probe(self, "TM_ADVENT load " .. tostring(status))
      return changed(self)
    end
    self.retry = nil
    local stored = slots[Advent.KEY]
    local doc = type(stored) == "table" and Advent.parse_slot(stored.doc) or nil
    -- A stored doc this build cannot read is a newer one: leave it alone rather than start over it.
    if type(stored) == "table" and not doc then self.state = "failed" else self.state, self.doc = "ready", doc or Advent.empty() end
    self.tree = Advent.owns_tree(doc)
    changed(self)
  end)
end

-- The next try's wait: M.RETRY seconds, doubling to M.RETRY_MAX while the server keeps failing.
function M:wait_longer()
  self.retry = math.min(M.RETRY_MAX, self.retry and self.retry * 2 or M.RETRY)
  self.wait = self.retry
end

function M:reload() if self.state == "failed" and self.member then self:load() end end

function M:save()
  if not self.doc or self.sending then return end
  local member = self.member
  self.sending, self.dirty, self.wait = true, false, nil
  self.deps.request("PUT", "api/me/slots/" .. Advent.KEY,
    ('{"version":%d,"doc":%s}'):format(Advent.VERSION, Advent.encode_slot(self.doc)), function(status, body)
    if member ~= self.member then return end
    self.sending = false
    if status ~= 200 then
      self.dirty = true
      self:wait_longer()
      return probe(self, "TM_ADVENT save " .. tostring(status))
    end
    self.retry = nil
    local merged = type(body) == "table" and Advent.parse_slot(body.doc) or nil
    if merged then
      -- Changes made while this was on its way are in self.doc and not in the answer.
      local before = Advent.encode_slot(self.doc)
      self.doc = Advent.merge_slot(self.doc, merged)
      local had = self.tree
      self.tree = Advent.owns_tree(merged)
      if self.tree ~= had or Advent.encode_slot(self.doc) ~= before then changed(self) end
    end
    probe(self, "TM_ADVENT saved")
    if self.dirty then self:save() end
  end)
end

function M:update(dt)
  if not self.wait then return end
  self.wait = self.wait - dt
  if self.wait > 0 then return end
  if self.state == "failed" then self:load() else self:save() end
end

-- change: "start", "find", "hang" or "take_down", then lua/advent.lua's arguments. True when it changed.
function M:apply(change, ...)
  if self.state ~= "ready" then return false end
  local args = { ... }
  if change ~= "find" then args[#args + 1] = self.deps.now() end
  local doc = Advent[change](self.doc, unpack(args))
  if not doc then return false end
  self.doc, self.dirty = doc, true
  changed(self)
  self:save()
  return true
end

return M

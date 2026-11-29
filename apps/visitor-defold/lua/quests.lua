-- The one quest recorder (features/letters events.ts + progress.ts over the member's `letters` slot):
-- every feature reports `quest {kind, detail}` here, anywhere in the museum. A member's progress is
-- read from GET /api/me/slots, changed by lua/letters.lua and written back merged (PUT
-- /api/me/slots/letters); the server's merge is adopted. Reports made before the slot arrives wait and
-- are recorded then. A guest's progress is not kept (n/a-native: only owners ever see the mailbox).
-- deps: request(method, path, body_string, done(status, decoded)), on_change(progress), probe(line).
local Letters = require "lua.letters"

local M = {}

function M.new(deps)
  return setmetatable({ deps = deps, member = nil, doc = nil, progress = nil, pending = {} }, { __index = M })
end

local function probe(self, line) if self.deps.probe then self.deps.probe(line) end end
local function changed(self) if self.deps.on_change then self.deps.on_change(self.progress) end end

function M:save()
  if not (self.member and self.progress) then return end
  local doc = Letters.merge_slot(self.doc or Letters.empty_slot(), Letters.to_slot(self.progress))
  self.doc = doc
  local member = self.member
  self.deps.request("PUT", "api/me/slots/letters", '{"version":1,"doc":' .. Letters.encode_slot(doc) .. "}", function(status, body)
    if member ~= self.member then return end
    if status ~= 200 then return probe(self, "TM_LETTERS save " .. tostring(status)) end
    local merged = type(body) == "table" and Letters.parse_slot(body.doc) or nil
    if merged then
      self.doc = merged
      self.progress = Letters.settle(Letters.from_slot(merged))
      changed(self)
    end
    probe(self, "TM_LETTERS saved delivered=" .. #self.progress.delivered .. " opened=" .. #self.progress.opened)
  end)
end

-- Applies fn to the progress, saving and announcing it when it changed; queued until the member and
-- their slot are known.
local function apply(self, fn)
  if self.known and not self.member then return end
  if not self.progress then self.pending[#self.pending + 1] = fn; return end
  local before = Letters.encode_slot(Letters.to_slot(self.progress))
  self.progress = fn(self.progress)
  if Letters.encode_slot(Letters.to_slot(self.progress)) ~= before then changed(self); self:save() end
end

-- Who is signed in (nil for no one): a change drops the old progress and reads the new member's slot.
function M:set_member(id)
  if self.known and id == self.member then return end
  local waiting = self.known and {} or self.pending -- reports made before anyone was known wait for them
  self.known, self.member, self.doc, self.progress, self.pending = true, id, nil, nil, id and waiting or {}
  changed(self)
  if not id then return end
  self.deps.request("GET", "api/me/slots", nil, function(status, body)
    if id ~= self.member then return end
    local stored = status == 200 and type(body) == "table" and type(body.slots) == "table" and body.slots.letters or nil
    self.doc = type(stored) == "table" and Letters.parse_slot(stored.doc) or Letters.empty_slot()
    self.progress = Letters.settle(Letters.from_slot(self.doc))
    local waiting = self.pending
    self.pending = {}
    for _, fn in ipairs(waiting) do self.progress = fn(self.progress) end
    changed(self)
    local merged = Letters.merge_slot(self.doc, Letters.to_slot(self.progress))
    if Letters.encode_slot(merged) ~= Letters.encode_slot(self.doc) then self:save() end
  end)
end

-- progress.ts recordQuestEvent.
function M:report(kind, detail)
  if not Letters.QUEST_LABEL[kind] then return end
  probe(self, "TM_QUEST " .. kind .. (detail and " " .. tostring(detail) or ""))
  apply(self, function(p) return Letters.record_event(p, kind, detail) end)
end

-- ensureLettersStarted: the owner's first visit to their room delivers letter 0.
function M:start()
  apply(self, function(p) -- merged, so what was recorded before the start survives it
    return Letters.settle(Letters.from_slot(Letters.merge_slot(Letters.to_slot(p), Letters.to_slot(Letters.ensure_started(p)))))
  end)
end

-- markLetterOpened.
function M:open(id) apply(self, function(p) return Letters.open_letter_progress(p, id) end) end

return M

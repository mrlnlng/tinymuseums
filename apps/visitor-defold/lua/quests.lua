-- The one quest recorder (features/letters events.ts + progress.ts over the member's `letters` slot):
-- every feature reports `quest {kind, detail}` here, anywhere in the museum. A member's progress is
-- read from GET /api/me/slots, changed by lua/letters.lua and written back merged (PUT
-- /api/me/slots/letters); the server's merge is adopted. A guest's demo progress (letters 0-4) is kept
-- on the device through deps.storage, is merged into the account slot on sign-in/sign-up, and is never
-- sent to the server on its own.
-- deps: request(method, path, body_string, done(status, decoded)), on_change(progress), probe(line),
--       storage { load() -> slot table|nil, save(slot), clear() } for the guest's device record.
local Letters = require "lua.letters"

local M = {}

-- The device's guest record, if the engine supplies a store. A reload starts the recorder again, so
-- this is where a guest's letter and counters come back without the member's server slot.
local function load_guest(deps)
  local storage = deps and deps.storage
  if not (storage and storage.load) then return Letters.empty_progress() end
  local ok, doc = pcall(storage.load)
  local progress = ok and Letters.parse_guest(doc) or nil
  return progress and Letters.settle(progress) or Letters.empty_progress()
end

function M.new(deps)
  return setmetatable({
    deps = deps,
    known = false,
    member = nil,
    doc = nil,
    progress = nil,
    guest = load_guest(deps),
    pending = {},
  }, { __index = M })
end

local function probe(self, line) if self.deps.probe then self.deps.probe(line) end end
local function changed(self) if self.deps.on_change then self.deps.on_change(self.progress) end end

local function store_guest(self)
  local storage = self.deps.storage
  if not (storage and storage.save and self.guest) then return end
  local ok, err = pcall(storage.save, Letters.to_guest_slot(self.guest))
  if not ok then probe(self, "TM_LETTERS guest save " .. tostring(err)) end
end

local function forget_guest(self)
  local storage = self.deps.storage
  if storage and storage.clear then pcall(storage.clear) end
end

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

-- Applies fn to the progress, saving and announcing it when it changed; queued until the account
-- state (and, for a member, their slot) is known.
local function apply(self, fn)
  if self.known and not self.member then
    -- A guest: letters 0-4 live in this recorder and on this device, never on the server.
    local before = Letters.encode_slot(Letters.to_slot(self.progress or self.guest))
    self.progress = fn(self.progress or self.guest)
    self.guest = self.progress
    if Letters.encode_slot(Letters.to_slot(self.progress)) ~= before then
      store_guest(self)
      changed(self)
    end
    return
  end
  if not self.progress then self.pending[#self.pending + 1] = fn; return end
  local before = Letters.encode_slot(Letters.to_slot(self.progress))
  self.progress = fn(self.progress)
  if Letters.encode_slot(Letters.to_slot(self.progress)) ~= before then changed(self); self:save() end
end

-- Who is signed in (nil for no one): a change drops the old member progress, reads the new member's
-- slot and merges the guest's demo progress into it.
function M:set_member(id)
  if self.known and id == self.member then return end
  local waiting = self.known and {} or self.pending -- reports made before anyone was known wait for them
  self.known, self.member, self.doc, self.progress = true, id, nil, nil
  self.pending = id and waiting or {}
  if not id then
    local guest = self.guest or Letters.empty_progress()
    local before = Letters.encode_slot(Letters.to_slot(guest))
    for _, fn in ipairs(waiting) do guest = fn(guest) end
    self.guest, self.progress = guest, guest
    if Letters.encode_slot(Letters.to_slot(guest)) ~= before then store_guest(self) end
    changed(self)
    return
  end
  changed(self)
  self.deps.request("GET", "api/me/slots", nil, function(status, body)
    if id ~= self.member then return end
    local stored = status == 200 and type(body) == "table" and type(body.slots) == "table" and body.slots.letters or nil
    self.doc = type(stored) == "table" and Letters.parse_slot(stored.doc) or Letters.empty_slot()
    local progress = Letters.from_slot(self.doc) -- account letters may follow
    if self.guest then
      -- What the guest did in the demo joins the account, so nothing they finished is lost.
      progress = Letters.from_slot(Letters.merge_slot(Letters.to_slot(progress), Letters.to_slot(self.guest)))
      self.guest = Letters.empty_progress()
      -- The account now has it; a later signed-out reload starts a fresh guest demo.
      forget_guest(self)
    end
    local waiting_fns = self.pending
    self.pending = {}
    for _, fn in ipairs(waiting_fns) do progress = fn(progress) end
    -- Being signed in is the account: letter 4 completes here, whichever screen made it (recorded once).
    progress = Letters.record_event(progress, "account-created")
    self.progress = Letters.settle(progress)
    changed(self)
    local merged = Letters.merge_slot(self.doc, Letters.to_slot(self.progress))
    if Letters.encode_slot(merged) ~= Letters.encode_slot(self.doc) then self:save() end
  end)
end

-- progress.ts recordQuestEvent.
function M:report(kind, detail)
  if not Letters.EVENTS[kind] then return end
  probe(self, "TM_QUEST " .. kind .. (detail and " " .. tostring(detail) or ""))
  apply(self, function(p) return Letters.record_event(p, kind, detail) end)
end

-- The old room-visit `start` message: letter 0 now waits for the welcome event, so this only settles.
function M:start()
  apply(self, function(p) return Letters.settle(p) end)
end

-- markLetterOpened.
function M:open(id) apply(self, function(p) return Letters.open_letter_progress(p, id) end) end

-- Is room cleaning free right now (true while letter 5 is the active quest)?
function M:room_cleaning_free()
  return self.progress ~= nil and Letters.room_cleaning_free(self.progress)
end

return M

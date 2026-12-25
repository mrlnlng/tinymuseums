-- The wallet (features/economy): stamps earned from the hall and games, the signed-out carry that is
-- claimed on joining, the signed-in outbox that retries claims, purchases, and what toast an earning
-- shows. deps.request(method, path, body_table_or_nil, done(status, decoded_body)) does the HTTP (status 0
-- when the network failed); now() is epoch ms; tz() is minutes east of UTC; load() / save(state) keep
-- { carry, outbox } across runs. The server never trusts an amount: a claim names a source, the server
-- prices it, and a repeat of a claim_key grants nothing. No Defold calls.
local M = {}

-- core economy/rules.ts
-- Not a limit on play: the server turns away a made-up score above this (core economy/rules.ts, same number).
M.GAME_SCORE_SANITY = 100000
-- What one run pays at most; the server pays this for anything higher (core economy/rules.ts GAME_RUN_CAP, same number).
M.GAME_RUN_CAP = 300
M.SOURCES = {
  welcome = { amount = 60, limit = "once" },
  coin = { amount = 10, limit = "daily" },
  secret = { amount = 10, limit = "once" },
  art = { amount = 5, limit = "once" },
  game = { per_score = true, limit = "daily" }, -- no cap for the day
  note = { amount = 5, limit = "daily" },
}
M.SECRET_FEATURES = { statue = true, cafe_cat = true, matcha = true, helm = true, beanbag = true, help = true,
  atelier = true, guest_note_posted = true }
M.GAMES = { colorrecall = true, sketch = true, pond = true, odyssey = true }
M.FREE_CHARACTERS = { bunny = true, cat = true }
M.CARRY_CAP, M.OUTBOX_CAP, M.BATCH = 200, 200, 64
M.RETRY_BASE_MS, M.RETRY_MAX_MS = 1000, 60000

-- core economy/day.ts localDay: the member's calendar day (YYYY-MM-DD) at tz minutes east of UTC.
function M.local_day(tz, now_ms)
  local offset = (type(tz) == "number" and tz == math.floor(tz)) and math.max(-840, math.min(840, tz)) or 0
  return os.date("!%Y-%m-%d", math.floor(now_ms / 1000) + offset * 60)
end

local B36 = "0123456789abcdefghijklmnopqrstuvwxyz"
local function base36(n)
  n = math.floor(n)
  local s = ""
  repeat
    local d = n % 36
    s = B36:sub(d + 1, d + 1) .. s
    n = math.floor(n / 36)
  until n == 0
  return s
end

-- lib/claim.ts newRunId: [a-z0-9] only, inside the server's 8..40.
function M.new_run_id(now_ms, rand)
  rand = rand or math.random
  local tail = {}
  for i = 1, 12 do local d = rand(36) tail[i] = B36:sub(d, d) end
  return ("r" .. base36(now_ms) .. table.concat(tail)):sub(1, 40)
end

-- lib/claim.ts buildClaim + rules.ts validateClaim: { key, day, request } or nil for a claim the server
-- would refuse. detail: { feature, pieceId, game, score, runId }.
function M.build_claim(source, detail, now_ms, tz, rand)
  detail = detail or {}
  local request = { source = source, tzOffset = tz }
  for _, k in ipairs({ "feature", "pieceId", "game", "score", "runId" }) do request[k] = detail[k] end
  if source == "welcome" then return { key = "welcome", day = false, request = request } end
  if source == "secret" then
    if not M.SECRET_FEATURES[request.feature] then return nil end
    return { key = "secret:" .. request.feature, day = false, request = request }
  end
  if source == "art" then
    local id = request.pieceId
    if type(id) ~= "string" or #id == 0 or #id > 100 then return nil end
    return { key = "art:" .. id, day = false, request = request }
  end
  local day = M.local_day(tz, now_ms)
  if source == "coin" or source == "note" then return { key = source .. ":" .. day, day = day, request = request } end
  if source == "game" then
    request.runId = request.runId or M.new_run_id(now_ms, rand)
    local s = request.score
    if not M.GAMES[request.game] or type(request.runId) ~= "string" or not request.runId:match("^[%w_-]+$")
      or #request.runId < 8 or #request.runId > 40 or type(s) ~= "number" or s ~= math.floor(s) or s < 0 or s > M.GAME_SCORE_SANITY then
      return nil
    end
    return { key = "game:" .. day .. ":" .. request.runId, day = day, request = request }
  end
  return nil
end

-- lib/carry.ts: earnings made signed out, kept for today (or forever for once-only ones) until joining.
-- day == false stands for the web's null.
function M.carry_prune(entries, today)
  local out = {}
  for _, e in ipairs(entries) do if e.day == false or e.day == today then out[#out + 1] = e end end
  return out
end

local function tail(list, cap)
  local out = {}
  for i = math.max(1, #list - cap + 1), #list do out[#out + 1] = list[i] end
  return out
end

function M.carry_add(entries, entry, cap)
  for _, e in ipairs(entries) do if e.key == entry.key then return tail(entries, #entries) end end
  local out = tail(entries, #entries)
  out[#out + 1] = entry
  return tail(out, cap or M.CARRY_CAP)
end

function M.carry_remove(entries, keys)
  local drop = {}
  for _, k in ipairs(keys) do drop[k] = true end
  local out = {}
  for _, e in ipairs(entries) do if not drop[e.key] then out[#out + 1] = e end end
  return out
end

function M.chunk(items, size)
  local out = {}
  for i = 1, #items, size do
    local c = {}
    for j = i, math.min(#items, i + size - 1) do c[#c + 1] = items[j] end
    out[#out + 1] = c
  end
  return out
end

-- lib/outbox.ts: a signed-in member's claims until the server has answered them.
function M.retry_delay(attempts)
  return math.min(M.RETRY_MAX_MS, M.RETRY_BASE_MS * 2 ^ (math.max(1, math.floor(attempts)) - 1))
end

function M.outbox_add(entries, entry, cap)
  local out = {}
  for _, e in ipairs(entries) do if not (e.memberId == entry.memberId and e.key == entry.key) then out[#out + 1] = e end end
  out[#out + 1] = entry
  return tail(out, cap or M.OUTBOX_CAP)
end

function M.outbox_remove(entries, member, key)
  local out = {}
  for _, e in ipairs(entries) do if not (e.memberId == member and e.key == key) then out[#out + 1] = e end end
  return out
end

function M.outbox_due(entries, member, now)
  local out = {}
  for _, e in ipairs(entries) do if e.memberId == member and e.nextAt <= now then out[#out + 1] = e end end
  return out
end

function M.outbox_fail(entries, member, key, now)
  for _, e in ipairs(entries) do
    if e.memberId == member and e.key == key then
      e.attempts = e.attempts + 1
      e.nextAt = now + M.retry_delay(e.attempts)
    end
  end
  return entries
end

-- lib/ownership.ts
function M.owns(snapshot, item_id)
  if not snapshot then return false end
  for _, id in ipairs(snapshot.items or {}) do if id == item_id then return true end end
  return false
end

function M.allowed_character(snapshot, kind)
  return M.FREE_CHARACTERS[kind] == true or M.owns(snapshot, "character:" .. kind)
end

function M.wallet_ready(snapshot)
  return snapshot ~= nil and (not snapshot.is_member or snapshot.balance ~= nil)
end

-- lib/stamp.ts stampLabel
function M.stamp_label(n) return n .. (n == 1 and " stamp" or " stamps") end

-- components/CoinToast.tsx: what an economy event shows, or nil. capped_seen: sources already told.
function M.toast_for(event, capped_seen)
  if event.type == "invite" then return { kind = "invite" } end
  if event.already then return nil end
  if event.granted > 0 then return { kind = "earned", amount = event.granted, text = "+" .. M.stamp_label(event.granted) } end
  if event.capped and not capped_seen[event.source] then
    capped_seen[event.source] = true
    return { kind = "capped", text = event.source == "game" and "That's all the game stamps for now" or "Your stamp book is full for today" }
  end
  return nil
end
M.INVITE_TEXT, M.INVITE_JOIN = "Members collect stamps for this.", "Join to keep them."

local function is_list_of_strings(v)
  if type(v) ~= "table" then return false end
  for _, x in ipairs(v) do if type(x) ~= "string" then return false end end
  return true
end

local function is_wallet(v)
  return type(v) == "table" and type(v.balance) == "number" and is_list_of_strings(v.items) and type(v.bait) == "table"
end

-- store.ts as an object. on_wallet(snapshot) when the snapshot changes; on_event(event) for earnings.
function M.new(deps)
  local saved = deps.load and deps.load() or nil
  local self = setmetatable({ deps = deps, member = nil, wallet = nil, invite_shown = false, capped = {},
    carry = type(saved) == "table" and type(saved.carry) == "table" and saved.carry or {},
    outbox = type(saved) == "table" and type(saved.outbox) == "table" and saved.outbox or {} }, { __index = M })
  self.snap = { is_member = false, balance = nil, items = {}, bait = {}, today = nil }
  return self
end

function M:persist()
  if self.deps.save then self.deps.save({ carry = self.carry, outbox = self.outbox }) end
end

function M:snapshot() return self.snap end

function M:publish()
  local w = self.wallet
  local next = self.member == nil and { is_member = false, balance = nil, items = {}, bait = {}, today = nil }
    or { is_member = true, balance = w and w.balance, items = w and w.items or {}, bait = w and w.bait or {}, today = w and w.today }
  local s = self.snap
  local changed = next.is_member ~= s.is_member or next.balance ~= s.balance or next.items ~= s.items or next.bait ~= s.bait
    or next.today ~= s.today
  self.snap = next
  if changed and self.deps.on_wallet then self.deps.on_wallet(next) end
end

function M:emit(event) if self.deps.on_event then self.deps.on_event(event) end end

function M:set_balance(balance)
  local w = self.wallet or {}
  self.wallet = { balance = balance, items = w.items or {}, bait = w.bait or {}, today = w.today or { coin = 0, games = 0, note = 0 } }
  self:publish()
end

-- Who is signed in (nil when no one). A change drops the old wallet and syncs the new member.
function M:set_member(id)
  if id == self.member then return end
  self.member, self.wallet, self.capped = id, nil, {}
  self:publish()
  if id then self:claim_carry(id, function() self:flush(function() self:refresh() end) end) end
end

-- store.ts earn: signed out it is carried (and the join invite shown once a run); signed in it is queued.
function M:earn(source, detail)
  local now, tz = self.deps.now(), self.deps.tz()
  local claim = M.build_claim(source, detail, now, tz, self.deps.random)
  if not claim then return nil end
  if self.member == nil then
    self.carry = M.carry_add(M.carry_prune(self.carry, M.local_day(tz, now)), claim, M.CARRY_CAP)
    self:persist()
    if not self.invite_shown then self.invite_shown = true self:emit({ type = "invite" }) end
    return claim
  end
  self.outbox = M.outbox_add(self.outbox, { memberId = self.member, key = claim.key, request = claim.request, attempts = 0, nextAt = now })
  self:persist()
  self:flush()
  return claim
end

function M:refresh(done)
  local id = self.member
  if not id then if done then done() end return end
  self.deps.request("GET", "api/wallet?tz=" .. self.deps.tz(), nil, function(status, body)
    if self.member == id and status == 200 and is_wallet(body) and type(body.today) == "table" then
      self.wallet = body
      self:publish()
    end
    if done then done() end
  end)
end

-- store.ts claimCarryOver: the carried earnings in batches of 64; a 400 drops a batch, anything else stops.
function M:claim_carry(id, done)
  local now, tz = self.deps.now(), self.deps.tz()
  self.carry = M.carry_prune(self.carry, M.local_day(tz, now))
  self:persist()
  local groups = M.chunk(self.carry, M.BATCH)
  local function step(i)
    local group = groups[i]
    if not group or self.member ~= id then return done and done() end
    local batch, keys = {}, {}
    for j, e in ipairs(group) do batch[j], keys[j] = e.request, e.key end
    self.deps.request("POST", "api/wallet/claim", { batch = batch, tzOffset = tz }, function(status, body)
      if self.member ~= id then return end
      if status == 200 or status == 400 then
        if status == 200 and type(body) == "table" and type(body.balance) == "number" then self:set_balance(body.balance) end
        self.carry = M.carry_remove(self.carry, keys)
        self:persist()
        return step(i + 1)
      end
      if done then done() end
    end)
  end
  step(1)
end

-- store.ts flushOnce: due claims one at a time. 200 credits, 400 drops, 401/409 stops, anything else backs off.
function M:flush(done)
  local id = self.member
  if not id then return done and done() end
  if self.flushing then
    self.flush_queued = true
    if done then self.after_flush = self.after_flush or {}; table.insert(self.after_flush, done) end
    return
  end
  self.flushing = true
  local due = M.outbox_due(self.outbox, id, self.deps.now())
  local function finish()
    self.flushing = false
    local waiting = self.after_flush or {}
    self.after_flush = nil
    if self.flush_queued then self.flush_queued = false; self:flush() end
    if done then done() end
    for _, f in ipairs(waiting) do f() end
  end
  local function step(i)
    local entry = due[i]
    if not entry or self.member ~= id then return finish() end
    self.deps.request("POST", "api/wallet/claim", entry.request, function(status, body)
      if self.member ~= id then return finish() end
      if status == 200 then
        self.outbox = M.outbox_remove(self.outbox, id, entry.key)
        self:persist()
        if type(body) == "table" and type(body.granted) == "number" and type(body.balance) == "number" and type(body.capped) == "boolean" then
          self:set_balance(body.balance)
          self:emit({ type = "earned", source = entry.request.source, granted = body.granted, capped = body.capped, already = body.already == true })
        end
      elseif status == 400 then
        self.outbox = M.outbox_remove(self.outbox, id, entry.key)
        self:persist()
      elseif status == 401 or status == 409 then
        return finish()
      else
        self.outbox = M.outbox_fail(self.outbox, id, entry.key, self.deps.now())
        self:persist()
      end
      step(i + 1)
    end)
  end
  step(1)
end

-- Call every frame: sends claims whose backoff has run out (store.ts scheduleRetry's timer).
function M:update()
  if self.member and not self.flushing and #M.outbox_due(self.outbox, self.member, self.deps.now()) > 0 then self:flush() end
end

-- store.ts buy: done("ok" | "insufficient" | "too_many" | "error"). An owned item comes back uncharged (server
-- rule), unless `have` says how many the buyer knows they own: then it is one more, charged once.
function M:buy(item_id, done, have)
  self:buy_request({ itemId = item_id, have = have }, done)
end

function M:buy_request(order, done)
  local id = self.member
  if not id then return done("error") end
  self.deps.request("POST", "api/wallet/buy", order, function(status, body)
    if status == 402 then return done("insufficient") end
    if status == 409 and type(body) == "table" and body.error == "price_changed" then return done("price_changed") end
    if status == 409 and type(body) == "table" and body.error == "too_many" then return done("too_many") end
    if status < 200 or status >= 300 or self.member ~= id or not is_wallet(body) then return done("error") end
    self.wallet = { balance = body.balance, items = body.items, bait = body.bait,
      today = self.wallet and self.wallet.today or { coin = 0, games = 0, note = 0 } }
    self:publish()
    done("ok")
  end)
end

return M

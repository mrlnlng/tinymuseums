-- The game's HTTP client (plan 4.3): account generations, the member header, and a retry rule per route
-- from contracts/INVENTORY.md. transport(method, url, headers, body, done) does the request and calls
-- done(status, body, headers) with status 0 for a network failure; hall.script passes http.request. No
-- Defold calls.
local M = {}

-- How a route may be retried. "safe": reads, and writes the server refuses to repeat (claim_key, an owned
-- item, a used cast ticket, a slot merge). "never": a repeat would act again, so an unknown outcome is
-- handed back and the caller reloads server state instead (plan 4.3).
M.RULES = {
  ["POST /api/wallet/claim"] = "safe",
  ["POST /api/art/sell"] = "safe",
  ["POST /api/wallet/buy"] = "safe",
  ["POST /api/paint/pots/mix"] = "safe", -- a well simply holds the recipe it is given
  ["POST /api/pond/reel"] = "safe",
  ["POST /api/pond/net"] = "safe",
  ["PUT /api/me/slots/outfit"] = "safe",
  ["POST /api/rooms/home"] = "safe",
  ["POST /api/rooms/[slug]/open"] = "safe",
  ["DELETE /api/pond/photos/[id]"] = "safe",
}
M.ATTEMPTS = 4          -- including the first
M.BACKOFF = { 0.5, 2, 6 } -- seconds before attempts 2, 3, 4 (a retry-after header wins when longer)

-- A hall page that fails backs off like rooms/hall/room.ts fetchNextSlice: 500 ms doubling per failure,
-- capped at 10 s, reset by a page that lands. The visitor keeps walking; the page is asked again.
function M.page_retry_delay(failures)
  return math.min(10, 0.5 * 2 ^ (tonumber(failures) or 0))
end

-- The rule for a method and path; [slug] and [id] stand for one path segment.
function M.rule(method, path)
  if method == "GET" then return "safe" end
  -- Callers spell a path both ways: the pond's client takes "api/pond/reel" (its base ends in "/"), the
  -- hall's "api/bootstrap" and route tables "/api/...". Normalise the one separator after the method so
  -- the same route cannot be "safe" when written one way and "never" the other.
  local function norm(s) return (s:gsub("^([A-Z]+) /", "%1 ")) end
  local key = norm(method .. " " .. path:gsub("%?.*$", ""))
  if M.RULES[key] then return M.RULES[key] end
  for pattern, rule in pairs(M.RULES) do
    local lua = "^" .. norm(pattern):gsub("([%^%$%(%)%%%.%+%-%*%?])", "%%%1"):gsub("%[%a+%]", "[^/]+") .. "$"
    if key:match(lua) then return rule end
  end
  return "never"
end

local function retryable(status) return status == 0 or status == 429 or status >= 500 end

-- M.observer: { start(body_size) -> try, finish(try, status) }, told of every try (main/gui/connection.gui_script).

-- Every live client, so the account card can ask whether a member's write has reached the server yet. Weak keys:
-- a room's client goes away with its collection.
M.instances = setmetatable({}, { __mode = "k" })

function M.new(transport, base)
  local instance = setmetatable({ transport = transport, base = base, gen = 1, member = nil, pending = {}, dropped = 0,
    inflight_write = 0 }, { __index = M })
  M.instances[instance] = true
  return instance
end

-- In-flight and queued member writes across every client (the account card's unsaved-changes warning).
-- unsaved: changes a client's owner still holds between its own tries (main/advent/advent.script).
-- skip: a client left out (the account card's own, whose name read is a PUT).
function M.pending_writes(skip)
  local n = 0
  for instance in pairs(M.instances) do
    if instance ~= skip then
      n = n + (instance.inflight_write or 0) + (instance.unsaved or 0)
      for _, job in ipairs(instance.pending) do if job.write then n = n + 1 end end
    end
  end
  return n
end

-- Sign-in, sign-out and account switch: answers to requests made before are dropped. token: an installed
-- app's native session (POST /api/native/token), sent as a bearer; the web page's cookie needs none.
function M:set_member(id, token)
  self.member = id
  self.token = token
  self.gen = self.gen + 1
  -- A keep request is the current view's own action (a cast, a reel report, a scoop): the web's fetch is
  -- not aborted by sign-in either. Let a pending retry run under the new generation instead of clearing
  -- it with the old visitor's work.
  local kept = {}
  for _, job in ipairs(self.pending) do
    if job.keep then job.gen = self.gen; kept[#kept + 1] = job end
  end
  self.pending = kept
  self.inflight_write = 0
end

-- opts: { method, path, body (string, JSON), key, keep, done(result) }. key: an Idempotency-Key the
-- route honours (POST /api/pond/photos), sent on every attempt, which makes the request safe to retry.
-- keep: the answer does not depend on who is signed in (the hall's doors), so an account change while it
-- is in flight must not drop it; the hall's own room_gen check still drops it after the hall is left.
-- result: { status, body, headers, outcome = "ok" | "failed" | "unknown", attempts }. "unknown" means a
-- write may or may not have happened: reload the state it touches before offering the action again.
function M:request(opts)
  local job = { method = opts.method or "GET", path = opts.path, body = opts.body, done = opts.done, gen = self.gen,
    -- retry = false is the web's own single fetch: a page that fails answers at once instead of
    -- backing off four times (R2-19: the decorate open's notice is shown within 0.8 s).
    rule = opts.retry == false and "never" or (opts.key and "safe" or M.rule(opts.method or "GET", opts.path)),
    attempts = 0, member = self.member, token = self.token, key = opts.key, keep = opts.keep,
    content_type = opts.content_type }
  job.write = job.member ~= nil and job.method ~= "GET"
  self:send(job)
  return job
end

function M:send(job)
  job.attempts = job.attempts + 1
  if job.write then self.inflight_write = self.inflight_write + 1; job.counted = true end
  local headers = { accept = "application/json" }
  if job.body then headers["content-type"] = job.content_type or "application/json" end
  if job.key then headers["Idempotency-Key"] = job.key end
  if job.member then headers["X-TM-Member"] = job.member end
  if job.token then headers["Authorization"] = "Bearer " .. job.token end
  local watch = M.observer
  local try = watch and watch.start(job.body and #job.body or 0)
  self.transport(job.method, self.base .. job.path, headers, job.body, function(status, body, response_headers)
    if watch then watch.finish(try, status) end
    self:answer(job, status, body, response_headers or {})
  end)
end

function M:answer(job, status, body, headers)
  if job.counted then
    job.counted = nil
    if job.gen == self.gen then self.inflight_write = self.inflight_write - 1 end
  end
  -- A member change drops answers asked for the previous visitor (lua/net.lua's set_member): their room,
  -- outfit or wallet may have changed. keep requests are not about the member (the hall's doors) and are
  -- answered even when /api/me resolved first and bumped the generation (H2-31).
  if job.gen ~= self.gen and not job.keep then self.dropped = self.dropped + 1 return end
  if retryable(status) and job.rule == "safe" and job.attempts < M.ATTEMPTS then
    local wait = M.BACKOFF[job.attempts] or M.BACKOFF[#M.BACKOFF]
    local after = tonumber(headers["retry-after"] or headers["Retry-After"])
    if after and after > wait then wait = after end
    job.retry_in = wait
    self.pending[#self.pending + 1] = job
    return
  end
  local outcome = (status >= 200 and status < 300) and "ok"
    or ((retryable(status) and job.method ~= "GET") and "unknown" or "failed")
  job.done({ status = status, body = body, headers = headers, outcome = outcome, attempts = job.attempts })
end

-- Call every frame with the seconds since the last call; sends retries that are due.
function M:update(dt)
  for i = #self.pending, 1, -1 do
    local job = self.pending[i]
    job.retry_in = job.retry_in - dt
    if job.retry_in <= 0 then
      table.remove(self.pending, i)
      if job.gen == self.gen then self:send(job) end
    end
  end
end

return M

-- Sharing a room with other visitors (apps/web/src/features/presence/lib/presence.ts): a ticket from
-- POST /api/presence/ticket, a socket to the room, hello, then our state at a heartbeat (faster while
-- moving with company), their states into lua/presence_peers.lua, chat, held items, a full room moving
-- us to the next instance and a lost socket retried with backoff. Everything outside is passed in:
--   fetch_ticket(room, seed, done) -- done(grant) with { ticket, exp (ms), url }, done(nil) when presence
--                                     is off for the site, done(nil, true) on a failure (retried)
--   connect(url, h) -> { send(text), close() }; calls h.open(), h.message(decoded JSON), h.close()
--   now() -- seconds, the frame clock; wall() -- ms since 1970, for ticket expiry and seq
--   self() -- { x, vx, facing, look = { kind, costume, bow }, top, sit, helm, cup, d, jump, flip } or nil
--   away() -- true while walking alone (or otherwise not to be seen)
--   visible() -- the page is shown; active() -- this tab has the device's turn (tab-turn.ts); both optional
--   on_said(pid, name, text, verified), on_refused(reason)
--   on_asked(pid, kind) -- another visitor asks (visit their place); on_answered(m) -- { from, kind, yes, home, pass }
--   on_left(pid) -- a visitor left the room; on_rps(m) -- the room's rock, paper, scissors game (start | result | end)
-- No Defold calls.
local Wire = require "lua.presence_wire"
local Peers = require "lua.presence_peers"

local M = {}

M.STATE_INTERVAL = 0.2 -- while someone else is here and we are moving
M.HEARTBEAT = 4        -- otherwise, and always while alone
M.SAY_GAP = 1.5        -- as the room enforces
M.HIDDEN_LIMIT = 60    -- a tab hidden this long lets go of its place in the room
local RETRY = { 1, 2, 4, 8, 15, 30 }
local TICKET_MARGIN_MS = 60000
local MOVING = 0.05
local DENIED_PATIENCE, DENIED_WAIT = 3, 120

local function same_look(a, b) return a.kind == b.kind and a.costume == b.costume and a.bow == b.bow end
local function same_pose(a, b) return a.sit == b.sit and a.helm == b.helm and a.cup == b.cup and a.top == b.top and a.shoes == b.shoes and a.hidden == b.hidden
  and (a.jump or 0) == (b.jump or 0) and (a.props or 0) == (b.props or 0) end
local function noop() end

function M.new(o)
  local p = setmetatable({ o = o, status = "idle", peers = Peers.new(o.rest_depth), instance = 0, attempts = 0, seq = 0,
    said_at = -math.huge, holds = {}, wants = {}, socket = nil, grant = nil, pid = nil }, { __index = M })
  local yes, no = function() return true end, function() return false end
  o.on_said, o.on_refused, o.away = o.on_said or noop, o.on_refused or noop, o.away or no
  o.on_asked, o.on_answered, o.on_left = o.on_asked or noop, o.on_answered or noop, o.on_left or noop
  o.on_rps = o.on_rps or noop
  o.visible, o.active = o.visible or yes, o.active or yes
  return p
end

function M:send(text) if self.socket then self.socket.send(text) end end

function M:drop()
  local closing = self.socket
  self.socket, self.pid, self.last_sent, self.had_company = nil, nil, nil, false
  self.peers:clear()
  self.holds = {}
  if closing then closing.close() end
end

function M:retry_later()
  self.status = "waiting"
  local wait = RETRY[math.min(self.attempts + 1, #RETRY)]
  -- A server that keeps turning fresh tickets away will not change its mind soon, and each try spends
  -- one of the address's tickets (the site allows 120 an hour).
  if (self.denials or 0) >= DENIED_PATIENCE then wait = DENIED_WAIT end
  self.retry_at = self.o.now() + wait
  self.attempts = self.attempts + 1
end

function M:start()
  self.status = "connecting"
  local grant = self.grant
  if grant and grant.exp - self.o.wall() >= TICKET_MARGIN_MS then return self:open(grant) end
  local token = {}
  self.fetching = token
  self.o.fetch_ticket(self.o.room, self.o.seed, function(got, failed)
    if self.fetching ~= token or self.disposed or self.status ~= "connecting" then return end
    self.fetching = nil
    self.grant = got
    -- A failed fetch retries; a site with presence turned off stays quiet.
    if not got then if failed then self:retry_later() else self.status = "off" end return end
    self:open(got)
  end)
end

function M:open(grant)
  local current, moving
  current = self.o.connect(Wire.socket_url(grant.url, self.o.room, self.instance), {
    open = function()
      if self.socket == current then self:send(Wire.hello(grant.ticket)) end
    end,
    message = function(decoded)
      if self.socket ~= current then return end
      local m = Wire.parse(decoded)
      if not m then return end
      if m.t == "full" then moving = true; self.instance = self.instance < Wire.MAX_INSTANCE and self.instance + 1 or 0 end
      if m.t == "denied" then self.grant, self.denials = nil, (self.denials or 0) + 1 end
      self:receive(m)
    end,
    close = function()
      if self.socket ~= current then return end
      self:drop()
      if self.disposed or self.status == "idle" then return end
      if moving then return self:start() end
      self:retry_later()
    end,
  })
  self.socket = current
end

function M:receive(m)
  local at = self.o.now()
  if m.t == "welcome" then
    self.status, self.pid, self.attempts, self.denials = "open", m.pid, 0, 0
    for _, peer in ipairs(m.peers) do self.peers:heard(peer, at) end
    for item, holder in pairs(m.holds) do self.holds[item] = holder end
    for item in pairs(self.wants) do if self.holds[item] ~= self.pid then self:send(Wire.claim(item)) end end
  elseif m.t == "held" then
    self.holds[m.item] = m.pid
    -- Something wanted came free (its holder left): try again.
    if not m.pid and self.wants[m.item] then self:send(Wire.claim(m.item)) end
  elseif m.t == "state" then
    self.peers:heard(m, at)
  elseif m.t == "said" then
    if self.peers:said(m.pid, m.text, at) then self.o.on_said(m.pid, self.peers:name_of(m.pid) or "", m.text, self.peers:verified(m.pid)) end
  elseif m.t == "refused" then
    self.o.on_refused(m.reason)
  elseif m.t == "leave" then
    self.peers:left(m.pid)
    self.o.on_left(m.pid)
  elseif m.t == "asked" then
    if self.peers:name_of(m.from) then self.o.on_asked(m.from, m.kind) end
  elseif m.t == "answered" then
    self.o.on_answered(m)
  elseif m.t == "rps" then
    self.o.on_rps(m)
  end
end

function M:send_state(s, at)
  self.seq = math.max(self.seq + 1, math.floor(self.o.wall()))
  self:send(Wire.state(s, self.seq))
  self.last_sent = { x = s.x, vx = s.vx, y = s.y, vy = s.vy, facing = s.facing, d = s.d, look = { kind = s.look.kind, costume = s.look.costume, bow = s.look.bow },
    top = s.top, shoes = s.shoes, sit = s.sit, helm = s.helm, cup = s.cup, hidden = s.hidden, jump = s.jump, props = s.props, at = at }
end

function M:maybe_send(at)
  local s = self.o.self()
  if not s then return end
  local company = self.peers.size > 0
  local arrived = company and not self.had_company
  self.had_company = company
  local last = self.last_sent
  local since = last and at - last.at or math.huge
  local changed = not last or not same_look(last.look, s.look) or not same_pose(last, s)
  local moved = not last or math.abs(s.x - last.x) > 0.01 or last.facing ~= s.facing
    or math.abs((s.y or 0) - (last.y or 0)) > 0.01 or (math.abs(s.vy or 0) > MOVING) ~= (math.abs(last.vy or 0) > MOVING)
    or math.abs((s.d or 0) - (last.d or 0)) > 0.005 or (math.abs(s.vx) > MOVING) ~= (math.abs(last.vx) > MOVING)
  if since >= M.HEARTBEAT or changed or arrived or (company and (moved or math.abs(s.vx) > MOVING or math.abs(s.vy or 0) > MOVING) and since >= M.STATE_INTERVAL) then
    self:send_state(s, at)
  end
end

-- Call once a frame.
function M:tick()
  if self.disposed or self.status == "off" then return end
  local at = self.o.now()
  if self.o.visible() then self.hidden_since = nil else self.hidden_since = self.hidden_since or at end
  if self.o.away() or not self.o.active() or (self.hidden_since and at - self.hidden_since > M.HIDDEN_LIMIT) then
    if self.status ~= "idle" then
      self:send(Wire.leave())
      self.status, self.retry_at, self.fetching = "idle", nil, nil
      self:drop()
    end
    return
  end
  if self.status == "idle" then self.attempts, self.denials = 0, 0; return self:start() end
  if self.status == "waiting" and self.retry_at and at >= self.retry_at then self.retry_at = nil; return self:start() end
  if self.status ~= "open" then return end
  self.peers:expire(at)
  self:maybe_send(at)
end

function M:visitors()
  return self.status == "open" and self.peers:visitors(self.o.now()) or {}
end

-- The tidied text when sent, or nil and why not ('closed' when nobody can hear it).
function M:say(raw)
  local at = self.o.now()
  if self.status ~= "open" then return nil, "closed" end
  if at - self.said_at < M.SAY_GAP then return nil, "too-soon" end
  local text, why = Wire.tidy(raw)
  if not text then return nil, why end
  self.said_at = at
  self.seq = self.seq + 1
  self:send(Wire.say(text, self.seq))
  return text
end

-- Asks the room for an item, or lets it go; claims are made again after reconnecting.
-- Ask another visitor (kind "visit"), or answer their ask. False while not in the room.
function M:ask(pid, kind)
  if self.status ~= "open" then return false end
  self:send(Wire.ask(pid, kind))
  return true
end

function M:answer(pid, yes)
  if self.status ~= "open" then return false end
  self:send(Wire.answer(pid, yes))
  return true
end

-- The game: rps("pick", round, choice), rps("again") or rps("quit"). False while not in the room.
function M:rps(act, round, choice)
  if self.status ~= "open" then return false end
  self:send(act == "pick" and Wire.rps_pick(round, choice) or Wire.rps_act(act))
  return true
end

function M:want(item, on)
  if (self.wants[item] or false) == on then return end
  self.wants[item] = on or nil
  if self.status ~= "open" then return end
  if on and self.holds[item] ~= self.pid then self:send(Wire.claim(item)) end
  if not on and self.holds[item] == self.pid then self:send(Wire.release(item)) end
end

-- Someone else holds it. Alone, offline or walking alone, nothing is ever blocked.
function M:blocked(item)
  local holder = self.status == "open" and self.holds[item] or nil
  return holder ~= nil and holder ~= self.pid
end

function M:owns(item) return self.status ~= "open" or self.holds[item] == self.pid end

-- A fresh ticket, so a changed name or outfit ownership reaches the others now.
function M:reconnect()
  self.grant = nil
  if self.status ~= "open" and self.status ~= "connecting" then return end
  self.fetching = nil
  self:drop()
  self:start()
end

function M:dispose()
  if self.disposed then return end
  self:send(Wire.leave())
  self.disposed = true
  self:drop()
end

return M

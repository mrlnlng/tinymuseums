-- The presence room's wire format (packages/core/src/presence/protocol.ts): client messages encoded as
-- JSON text, and the room's messages checked after json.decode, as parseServerMessage checks them, so a
-- bad deploy cannot break the scene. Decoded JSON null is M.NULL (the caller maps json.null to it). No
-- Defold calls.
local M = {}

M.PROTOCOL_VERSION = 1
M.MAX_INSTANCE = 99
M.MAX_PROPS = 0xffff -- protocol.ts MAX_PROPS
M.NULL = setmetatable({}, { __tostring = function() return "null" end })
M.CHARACTERS = { bunny = true, cat = true, otter = true, bruce = true, cheese = true }

local MAX_X, MAX_VX, MAX_RAW_TEXT = 1e5, 100, 400
local REFUSALS = { empty = true, long = true, contact = true, blocked = true, ["too-soon"] = true }

-- JSON text --------------------------------------------------------------------------------------

local ESCAPES = { ['"'] = '\\"', ["\\"] = "\\\\", ["\b"] = "\\b", ["\f"] = "\\f", ["\n"] = "\\n", ["\r"] = "\\r", ["\t"] = "\\t" }

local function str(s)
  return '"' .. s:gsub('[%c"\\]', function(c) return ESCAPES[c] or ("\\u%04x"):format(c:byte()) end) .. '"'
end

-- A JSON (and so JavaScript) string literal.
M.quote = str

local function num(n)
  -- %.0f for integers: %d is 32-bit in HTML5 Lua, and seq is milliseconds since 1970.
  if n == math.floor(n) and math.abs(n) < 2 ^ 53 then return ("%.0f"):format(n) end
  return (("%.6f"):format(n):gsub("0+$", ""):gsub("%.$", ""))
end

local function value(v)
  if v == nil or v == M.NULL then return "null" end
  local t = type(v)
  if t == "string" then return str(v) end
  if t == "number" then return num(v) end
  if t == "boolean" then return tostring(v) end
  error("unsupported " .. t)
end

-- Keys in the given order; a nil value is written as null only when listed in `nulls`.
local function object(nulls, ...)
  local out, list = {}, { ... }
  for i = 1, select("#", ...), 2 do
    local k, v = list[i], list[i + 1]
    if type(v) == "table" and v ~= M.NULL then out[#out + 1] = str(k) .. ":" .. v.json
    elseif v ~= nil or (nulls and nulls[k]) then out[#out + 1] = str(k) .. ":" .. value(v) end
  end
  return "{" .. table.concat(out, ",") .. "}"
end

function M.hello(ticket) return object(nil, "t", "hello", "v", M.PROTOCOL_VERSION, "ticket", ticket) end
function M.leave() return '{"t":"leave"}' end
function M.say(text, seq) return object(nil, "t", "say", "text", text, "seq", seq) end
function M.claim(item) return object(nil, "t", "claim", "item", item) end
function M.release(item) return object(nil, "t", "release", "item", item) end
-- Asking one other visitor (kind "visit": their place) and answering an ask (protocol.ts ask / answer).
function M.ask(to, kind) return object(nil, "t", "ask", "to", to, "kind", kind or "visit") end
function M.answer(to, yes) return object(nil, "t", "answer", "to", to, "yes", yes == true) end
M.ASK_KINDS = { visit = true, rps = true }
-- Rock, paper, scissors (protocol.ts rps): a pick for this round, play again, or stop.
M.RPS_CHOICES = { rock = true, paper = true, scissors = true }
function M.rps_pick(round, choice) return object(nil, "t", "rps", "act", "pick", "round", round, "choice", choice) end
function M.rps_act(act) return object(nil, "t", "rps", "act", act) end

-- self: { x, vx, y, vy, facing, look = { kind, costume, bow }, top, shoes, sit, helm, cup, d, props, jump (jumps so far), flip }. The look goes out with
-- exactly its three fields, nulls included: the room turns any other shape away.
function M.state(self, seq)
  local look = { json = object({ costume = true, bow = true }, "kind", self.look.kind, "costume", self.look.costume, "bow", self.look.bow) }
  local d = self.d and self.d ~= 0 and math.floor(math.min(1, math.max(0, self.d)) * 1000 + 0.5) / 1000 or nil
  return object({ top = true, shoes = true }, "t", "state", "x", self.x, "vx", self.vx, "y", self.y, "vy", self.vy,
    "facing", self.facing, "look", look, "top", self.top, "shoes", self.shoes,
    "sit", self.sit or false, "helm", self.helm or false, "cup", self.cup or false, "hidden", self.hidden == true and true or nil, "d", d,
    "props", (self.props or 0) > 0 and self.props or nil,
    "jump", (self.jump or 0) > 0 and self.jump or nil, "flip", (self.jump or 0) > 0 and self.flip == true and true or nil, "seq", seq)
end

-- Checking the room's messages ---------------------------------------------------------------------

local function finite(n) return type(n) == "number" and n == n and n ~= math.huge and n ~= -math.huge end
local function is_seq(n) return finite(n) and n >= 0 and n == math.floor(n) and n < 2 ^ 53 end
local function is_pid(s) return type(s) == "string" and #s >= 8 and #s <= 32 and not s:find("[^%w_%-]") end
local function is_name(s) return type(s) == "string" and #s > 0 and #s <= 160 end -- 40 UTF-16 units, at most 4 bytes each
local function is_item(s)
  return type(s) == "string" and (s == "seat" or s:match("^helm%-%d%d?%d?%d?$") ~= nil or s:match("^pond%-spot%-[1-3]$") ~= nil)
end
local function clothing(v)
  return v == M.NULL or (type(v) == "string" and #v <= 32 and v:match("^[a-z][a-z0-9%-]*$") ~= nil)
end
local function opt(v) if v == M.NULL then return nil end return v end

local function parse_look(l)
  if type(l) ~= "table" or l == M.NULL then return nil end
  local n = 0
  for _ in pairs(l) do n = n + 1 end
  -- The decoder drops a null-valued key unless nulls decode to M.NULL, so count only what came.
  if n > 3 or not M.CHARACTERS[l.kind] then return nil end
  local costume, bow = l.costume == nil and M.NULL or l.costume, l.bow == nil and M.NULL or l.bow
  if not clothing(costume) or not clothing(bow) then return nil end
  return { kind = l.kind, costume = opt(costume), bow = opt(bow) }
end

local function flag(v)
  if v == nil then return false end
  if v == true or v == false then return v end
  return nil
end

local function parse_motion(m)
  if not finite(m.x) or math.abs(m.x) > MAX_X or not finite(m.vx) or math.abs(m.vx) > MAX_VX then return nil end
  if m.y ~= nil and (not finite(m.y) or math.abs(m.y) > MAX_X) then return nil end
  if m.vy ~= nil and (not finite(m.vy) or math.abs(m.vy) > MAX_VX) then return nil end
  if m.facing ~= 1 and m.facing ~= -1 then return nil end
  local look = parse_look(m.look)
  if not look or not is_seq(m.seq) then return nil end
  local sit, helm, cup = flag(m.sit), flag(m.helm), flag(m.cup)
  local hidden = flag(m.hidden)
  if sit == nil or helm == nil or cup == nil or hidden == nil then return nil end
  if m.top ~= nil and not clothing(m.top) then return nil end
  if m.shoes ~= nil and not clothing(m.shoes) then return nil end
  if m.d ~= nil and not (finite(m.d) and m.d >= 0 and m.d <= 1) then return nil end
  if m.props ~= nil and not (is_seq(m.props) and m.props <= M.MAX_PROPS) then return nil end
  local flip = flag(m.flip)
  if flip == nil or (m.jump ~= nil and not is_seq(m.jump)) then return nil end
  return { jump = m.jump or 0, flip = flip, x = m.x, vx = m.vx, y = m.y, vy = m.vy, facing = m.facing, look = look, top = opt(m.top), shoes = opt(m.shoes), sit = sit, helm = helm, cup = cup, hidden = hidden or nil, d = m.d, props = m.props, seq = m.seq }
end

local function parse_peer(m)
  if type(m) ~= "table" or not is_pid(m.pid) or not is_name(m.name) then return nil end
  local peer = parse_motion(m)
  if not peer then return nil end
  peer.pid, peer.name = m.pid, m.name
  peer.verified = m.verified == true or nil
  if type(m.home) == "string" and m.home:match("^r%-[a-z0-9]+$") and #m.home == 10 then peer.home = m.home end
  return peer
end

-- m: the decoded message. Returns the checked message, or nil.
function M.parse(m)
  if type(m) ~= "table" or m == M.NULL then return nil end
  local t = m.t
  if t == "welcome" then
    if not is_pid(m.pid) or type(m.peers) ~= "table" then return nil end
    local peers = {}
    for i, p in ipairs(m.peers) do
      peers[i] = parse_peer(p)
      if not peers[i] then return nil end
    end
    local holds = {}
    if m.holds ~= nil and m.holds ~= M.NULL then
      if type(m.holds) ~= "table" then return nil end
      for item, pid in pairs(m.holds) do
        if not is_item(item) or not is_pid(pid) then return nil end
        holds[item] = pid
      end
    end
    return { t = t, pid = m.pid, peers = peers, holds = holds }
  elseif t == "held" then
    if not is_item(m.item) or not (m.pid == M.NULL or m.pid == nil or is_pid(m.pid)) then return nil end
    return { t = t, item = m.item, pid = opt(m.pid) }
  elseif t == "state" then
    local peer = parse_peer(m)
    if peer then peer.t = t end
    return peer
  elseif t == "said" then
    if not is_pid(m.pid) or type(m.text) ~= "string" or #m.text == 0 or #m.text > MAX_RAW_TEXT * 4 then return nil end
    return { t = t, pid = m.pid, text = m.text }
  elseif t == "refused" then
    return REFUSALS[m.reason] and { t = t, reason = m.reason } or nil
  elseif t == "leave" then
    return is_pid(m.pid) and { t = t, pid = m.pid } or nil
  elseif t == "full" or t == "denied" then
    return { t = t }
  elseif t == "asked" then
    if not is_pid(m.from) or not M.ASK_KINDS[m.kind] then return nil end
    return { t = t, from = m.from, kind = m.kind }
  elseif t == "answered" then
    if not is_pid(m.from) or not M.ASK_KINDS[m.kind] or (m.yes ~= true and m.yes ~= false) then return nil end
    local home = type(m.home) == "string" and #m.home == 10 and m.home:match("^r%-[a-z0-9]+$") and m.home or nil
    local pass = type(m.pass) == "string" and #m.pass <= 400 and m.pass or nil
    return { t = t, from = m.from, kind = m.kind, yes = m.yes, home = home, pass = pass }
  elseif t == "rps" then
    local function score(v)
      return type(v) == "table" and is_seq(v[1]) and is_seq(v[2]) and { v[1], v[2] } or nil
    end
    if not is_pid(m.with) then return nil end
    if m.ev == "end" then
      if m.why ~= "quit" and m.why ~= "gone" and m.why ~= "quiet" then return nil end
      return { t = t, ev = "end", with = m.with, why = m.why }
    end
    local round, sc = is_seq(m.round) and m.round >= 1 and m.round or nil, score(m.score)
    if not round or not sc then return nil end
    if m.ev == "start" then return { t = t, ev = "start", with = m.with, round = round, score = sc } end
    if m.ev ~= "result" or not M.RPS_CHOICES[m.you] or not M.RPS_CHOICES[m.them] then return nil end
    if m.outcome ~= "win" and m.outcome ~= "lose" and m.outcome ~= "tie" then return nil end
    local win = type(m.win) == "string" and #m.win <= 400 and m.win or nil
    return { t = t, ev = "result", with = m.with, round = round, you = m.you, them = m.them, outcome = m.outcome, score = sc, win = win }
  end
  return nil
end

-- Room names ---------------------------------------------------------------------------------------

function M.valid_base(base)
  return type(base) == "string" and (base == "atelier" or base == "pond" or base:match("^hall%-e%d+$") ~= nil
    or (base:match("^r%-[a-z0-9]+$") ~= nil and #base == 10))
end

function M.room_name(base, instance) return base .. "-s" .. instance end

-- The ticket's url (ws://, wss://, or an http(s) one) and the room: the socket's address.
function M.socket_url(url, base, instance)
  return url:gsub("^http", "ws"):gsub("/$", "") .. "/room/" .. M.room_name(base, instance)
end

-- The chat check the browser makes before sending (messages.ts checkMessage), all but the profanity rule,
-- which the room applies and answers with `refused`. Returns the tidied text, or nil and the reason.
M.MESSAGE_MAX = 100
local TLDS = {}
for tld in ("com net org io app gg co me ly xyz tv link dev art info biz uk us ca de ru cn site online shop"):gmatch("%a+") do TLDS[tld] = true end

-- messages.ts LINK (web addresses with or without a scheme, emails) and PHONE (seven or more digits
-- written with spaces, dots, dashes or brackets between them).
local function contact(text)
  local s = text:lower()
  if s:find("https?://") or s:find("www%.", 1) or s:find("@", 1, true) then return true end
  for before, tld, after in s:gmatch("([%w%-])%.(%a+)()") do
    local next_char = s:sub(after, after)
    if TLDS[tld] and not next_char:match("[%w_]") then return true end
  end
  for run in s:gmatch("[%d%s%.%(%)%-]+") do
    local _, digits = run:gsub("%d", "")
    if digits >= 7 then return true end
  end
  return false
end
M.contact = contact

function M.tidy(raw)
  -- INVISIBLE: control characters, C1 controls, zero-width marks and direction overrides.
  local text = tostring(raw or ""):gsub("\194[\128-\159]", " "):gsub("\226\128[\139-\143\168-\174]", " ")
    :gsub("\226\129[\166-\169]", " "):gsub("%c", " "):gsub("^%s+", ""):gsub("%s+$", ""):gsub("%s+", " ")
  if #text == 0 then return nil, "empty" end
  local _, chars = text:gsub("[^\128-\191]", "")
  if chars > M.MESSAGE_MAX then return nil, "long" end
  if contact(text) then return nil, "contact" end
  return text
end

return M

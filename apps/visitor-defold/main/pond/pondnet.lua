-- The pond's member and network client, shared by the room script and its GUIs ([script] shared_state = 1).
-- start(gen) builds a lua/net.lua client, finds the member (GET /api/me) and reads the pond state; answers
-- from a room that was left (Session.gen moved) are dropped.
local Net = require "lua.net"
local Session = require "main.session"
local Site = require "main.site"
local Account = require "main.account"
local Outfit = require "lua.outfit"

local M = { net = nil, member = nil, state = nil, wallet = nil, ready = false, version = 0 }

local function probe(line)
  if html5 then html5.run("console.log(" .. string.format("%q", line) .. ")") else print(line) end
end
M.probe = probe

function M.decode(body)
  local ok, value = pcall(json.decode, body or "")
  return ok and value or nil
end

-- A new pond state (GET /api/pond/state, or the state field of a cast, reel or purchase answer).
function M.set_state(state)
  if type(state) ~= "table" or type(state.stamps) ~= "number" then return end
  M.state = state
  M.version = M.version + 1
end

function M.request(opts)
  if not M.net then
    if opts.done then opts.done({ status = 0, outcome = "failed", body = "" }) end
    return
  end
  return M.net:request(opts)
end

-- POST /api/pond/trade through the shared net path; the answer's state replaces the client's bucket.
function M.trade(item, count, done, variant)
  if not M.member then
    if done then done({ status = 401, outcome = "failed", body = "" }, nil) end
    return
  end
  M.request({ method = "POST", path = "api/pond/trade", body = json.encode({ item = item, count = count or 1, variant = variant }), done = function(r)
    local body = r.outcome == "ok" and M.decode(r.body) or nil
    if type(body) == "table" and type(body.state) == "table" then M.set_state(body.state) end
    -- A granted prop (the tire swing) is owned now; keep the room's wallet copy in step for the shop.
    if type(body) == "table" and type(body.item) == "string" and type(M.wallet) == "table" then
      local items, found = M.wallet.items or {}, false
      for _, id in ipairs(items) do if id == body.item then found = true end end
      if not found then items[#items + 1] = body.item; M.wallet.items = items end
    end
    if done then done(r, body) end
  end })
end

function M.refresh(bait, chain)
  if not M.member then return end
  local q = "api/pond/state?bait=" .. (bait or "worm") .. (chain and "&chain=1" or "")
  M.request({ path = q, done = function(r)
    if r.outcome == "ok" then M.set_state(M.decode(r.body)) end
  end })
end

-- on_member(id): told once who is signed in, or nil (nobody, or no answer).
function M.start(on_member)
  on_member = on_member or function() end
  local base = Site.base("tiny.api_base")
  M.member, M.state, M.wallet, M.ready = nil, nil, nil, false
  M.version = M.version + 1
  if not base then M.net = nil; M.ready = true; return on_member(nil) end
  local room_gen = Session.gen
  M.net = Net.new(function(method, url, headers, body, done)
    http.request(url, method, function(_, _, r)
      if room_gen == Session.gen then done(r.status, r.response, r.headers) end
    end, headers, body, { timeout = 10 }) -- a pond call that never answers must end
  end, base)
  M.account_version = Account.version
  M.net:set_member(nil, Account.token)
  M.net:request({ path = "api/me", done = function(me)
    local body = me.outcome == "ok" and M.decode(me.body) or nil
    local id = type(body) == "table" and type(body.member) == "table" and body.member.id or nil
    if type(id) ~= "string" then
      M.ready = true
      M.version = M.version + 1
      on_member(nil)
      return probe("TM_POND member none")
    end
    M.member = id
    M.net:set_member(id, Account.token)
    probe("TM_POND member " .. id)
    on_member(id)
    -- The wallet says which keepsakes (the camera) the member has found.
    M.request({ path = "api/wallet", done = function(r)
      if r.outcome == "ok" then M.wallet = M.decode(r.body); M.version = M.version + 1 end
    end })
    M.request({ path = "api/pond/state?bait=worm", done = function(r)
      if r.outcome == "ok" then M.set_state(M.decode(r.body)) end
      M.ready = true
      M.version = M.version + 1
      probe("TM_POND state " .. (M.state and tostring(M.state.stamps) or "none"))
    end })
  end })
end

-- The member's saved outfit, or nil.
function M.outfit(done)
  M.request({ path = "api/me/slots", done = function(r)
    local ok, doc = pcall(function()
      local stored = json.decode(r.body, { decode_null_as_userdata = true }).slots.outfit
      for _, field in pairs(stored.doc) do if field.v == json.null then field.v = Outfit.NULL end end
      return Outfit.upgrade(stored.version, stored.doc)
    end)
    done(ok and doc or nil)
  end })
end

function M.update(dt)
  if M.net then M.net:update(dt) end
  if M.net and M.account_version ~= Account.version then M.start() end
end

return M

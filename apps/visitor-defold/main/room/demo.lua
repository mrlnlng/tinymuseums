-- The guest's demo room's Defold half (the pure half is lua/demo_room.lua): answers the room's own
-- requests on this device, keeps the room in the browser's storage between visits, and carries it into
-- an account when the guest makes one.
local Demo = require "lua.demo_room"
local Session = require "main.session"

local M = {}
local FILE = sys.get_save_file("TinyMuseums", "demo-room")

function M.active() return Session.in_demo == true end

-- The saved room, or a fresh starter room.
function M.load()
  local ok, saved = pcall(sys.load, FILE)
  Session.demo_state = Demo.restore(ok and saved or nil) or Demo.new()
  return Session.demo_state
end

local function save()
  if Session.demo_state then pcall(sys.save, FILE, Demo.dump(Session.demo_state)) end
end

function M.clear()
  Session.demo_state = nil
  pcall(sys.save, FILE, {})
end

-- A transport that answers the demo's URLs here and hands every other URL to the real one (api/me, the
-- wallet). The demo's pseudo-member header never leaves the device.
function M.transport(real, api_base)
  return function(method, url, headers, body, done)
    local path = url:sub(#api_base + 1)
    if Demo.owns(path) or Demo.owns_bootstrap(path) then
      local ok, decoded = pcall(json.decode, body or "")
      local status, resp = Demo.handle(Session.demo_state or M.load(), method, path, ok and decoded or nil)
      if method ~= "GET" and status == 200 then save() end
      return done(status or 404, json.encode(resp or {}), {})
    end
    if headers then headers["X-TM-Member"] = nil end
    return real(method, url, headers, body, done)
  end
end

-- The guest made an account: PUT the demo room's draft into the new account's own room and publish it,
-- then forget the local copy. net: a client for the signed-in member. done(ok).
function M.carry(net, done)
  local state = Session.demo_state
  if not (state and Demo.has_work(state)) then M.clear(); return done(true) end
  local Draft = require "lua.decor_draft"
  net:request({ method = "POST", path = "api/rooms/home", done = function(home)
    local ok, room = pcall(json.decode, home.body or "")
    local slug = home.outcome == "ok" and ok and type(room) == "table" and room.slug or nil
    if not slug then return done(false) end
    net:request({ path = "api/rooms/" .. slug, retry = false, done = function(r)
      local ok2, cur = pcall(json.decode, r.body or "")
      local version = r.outcome == "ok" and ok2 and type(cur) == "table" and cur.draftVersion or nil
      if not version then return done(false) end
      net:request({ method = "PUT", path = "api/rooms/" .. slug .. "/draft", body = Draft.encode(state.draft, version), done = function(p)
        local ok3, put = pcall(json.decode, p.body or "")
        if p.outcome ~= "ok" or not ok3 or type(put) ~= "table" then return done(false) end
        net:request({ method = "POST", path = "api/rooms/" .. slug .. "/publish", body = json.encode({ version = put.version }), done = function(q)
          if q.outcome == "ok" then M.clear() end
          done(q.outcome == "ok", slug)
        end })
      end })
    end })
  end })
end

return M

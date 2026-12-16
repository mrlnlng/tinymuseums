-- The guest's demo room's Defold half (the pure half is lua/demo_room.lua): answers the room's own
-- requests on this device, keeps the room in the browser's storage between visits, and carries it into
-- an account when the guest makes one.
local Demo = require "lua.demo_room"
local DemoPaint = require "lua.demo_paint"
local Session = require "main.session"

local M = {}
local FILE = sys.get_save_file("TinyMuseums", "demo-room")

-- The engine's save reaches the browser's persistent store asynchronously: on html5 FS.close starts an
-- IndexedDB sync (dmloader.js persistentSync), and a reload right after Done can get there before the
-- sync does, reading the old file. localStorage is written synchronously on this device, so keep the
-- same state there as well and read it first. Native builds have no html5 and use the save file alone.
local WEB_KEY = "tm:demo-room"

local function web_saved()
  if not html5 then return nil end
  local ok, raw = pcall(html5.run, ("(function(){try{return localStorage.getItem(%q)||''}catch(e){return ''}})()"):format(WEB_KEY))
  if not ok or type(raw) ~= "string" or raw == "" then return nil end
  local decoded, saved = pcall(json.decode, raw)
  return decoded and type(saved) == "table" and saved or nil
end

local function web_save(dump)
  if not html5 then return end
  local ok, raw = pcall(json.encode, dump)
  if not ok or type(raw) ~= "string" then return end
  pcall(html5.run, ("(function(){try{localStorage.setItem(%q,%q)}catch(e){}})()"):format(WEB_KEY, raw))
end

local function web_clear()
  if not html5 then return end
  pcall(html5.run, ("(function(){try{localStorage.removeItem(%q)}catch(e){}})()"):format(WEB_KEY))
end

function M.active() return Session.in_demo == true end

-- The saved room, or a fresh starter room.
function M.load()
  local state = Demo.restore(web_saved())
  if not state then
    local ok, saved = pcall(sys.load, FILE)
    state = Demo.restore(ok and saved or nil)
  end
  Session.demo_state = state or Demo.new()
  return Session.demo_state
end

local function save()
  local state = Session.demo_state
  if not state then return end
  local dump = Demo.dump(state)
  pcall(sys.save, FILE, dump)
  web_save(dump)
end

M.persist = function() save() end

function M.clear()
  Session.demo_state = nil
  pcall(sys.save, FILE, {})
  web_clear()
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
local carry_room
function M.carry(net, done)
  local body = Session.demo_state and DemoPaint.import_body(Session.demo_state.paint)
  if not body then return carry_room(net, done) end
  -- 201 imported, 409 already there; anything else keeps the painting on the device for another try.
  net:request({ method = "POST", path = "api/paint/import-practice", body = json.encode(body), done = function(r)
    if r.status == 201 or r.status == 409 then return carry_room(net, done) end
    done(false)
  end })
end

carry_room = function(net, done)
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
          if q.outcome ~= "ok" then return done(false, slug) end
          local swept = Demo.swept_starter_dust(state)
          if #swept == 0 then M.clear(); return done(true, slug) end
          net:request({ method = "POST", path = "api/rooms/" .. slug .. "/sweep",
            body = json.encode({ ids = swept }), done = function(result)
              if result.outcome == "ok" then M.clear() end
              done(result.outcome == "ok", slug)
            end })
        end })
      end })
    end })
  end })
end

return M

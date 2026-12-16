-- lua/demo_room.lua: the guest's on-device starter room answers the routes the room already speaks.
local Demo = require "lua.demo_room"

test("the demo bootstrap is a cozy, editable closet with the new furniture and five sweepable spots", function()
  local state = Demo.new()
  local status, r = Demo.handle(state, "GET", "api/bootstrap?room=demo-room")
  eq(status, 200)
  eq(r.room.slug, "demo-room")
  eq(r.room.canEdit, true)
  eq(r.room.width, 12)
  eq(#r.room.dust, 5)
  local refs = {}
  for _, p in ipairs(r.room.placements) do refs[p.ref] = true end
  ok(refs["starter-cupboard"] and refs["starter-succulent"] and refs["starter-window"] and refs["wallpaper-starter-cream"])
  ok(not refs["stain"])
  ok(not refs["old-canvases"], "free junk is dust, not a placement")
end)

test("a draft saves, bumps the version, and a stale version conflicts", function()
  local state = Demo.new()
  local status, r = Demo.handle(state, "PUT", "api/rooms/demo-room/draft", { placements = {}, version = 1 })
  eq(status, 200); eq(r.version, 2)
  status, r = Demo.handle(state, "PUT", "api/rooms/demo-room/draft", { placements = {}, version = 1 })
  eq(status, 409); eq(r.version, 2)
  status, r = Demo.handle(state, "GET", "api/rooms/demo-room")
  eq(r.draftVersion, 2); eq(#r.draft, 0)
  ok(Demo.has_work(state))
end)

test("publishing makes the draft the room; open and sweep answer", function()
  local state = Demo.new()
  Demo.handle(state, "PUT", "api/rooms/demo-room/draft", { placements = { { id = "a" } }, version = 1 })
  local status = Demo.handle(state, "POST", "api/rooms/demo-room/publish", { version = 2 })
  eq(status, 200)
  eq(#state.published, 1)
  Demo.handle(state, "POST", "api/rooms/demo-room/open", { open = true })
  eq(state.open, true)
  local n = #state.dust
  local swept = state.dust[1].id
  local _, r = Demo.handle(state, "POST", "api/rooms/demo-room/sweep", { ids = { swept }, done = true })
  eq(Demo.swept_starter_dust(Demo.restore(Demo.dump(state)))[1], swept)
  eq(#state.dust, n - 1)
  eq(r.reward.granted, 0)
end)

test("a free repair still saves one spot in older demo rooms and tolerates retry", function()
  local state = Demo.new()
  for _, placements in ipairs({ state.draft, state.published }) do
    placements[#placements + 1] = { id = "mess-stain", kind = "mess", ref = "stain" }
    placements[#placements + 1] = { id = "mess-peeling", kind = "mess", ref = "peeling-paper" }
  end
  local path = "api/rooms/demo-room/repair"
  local status, first = Demo.handle(state, "POST", path, { id = "mess-stain" })
  eq(status, 200)
  eq(first.version, 2)
  eq(Demo.has_work(state), true)
  for _, placements in ipairs({ state.draft, state.published }) do
    local peeling = false
    for _, p in ipairs(placements) do
      ok(p.id ~= "mess-stain")
      if p.id == "mess-peeling" then peeling = true end
    end
    ok(peeling)
  end
  local _, retry = Demo.handle(state, "POST", path, { id = "mess-stain" })
  eq(retry.version, first.version)
end)

test("the state survives a save and load, and bad saves start fresh", function()
  local state = Demo.new()
  Demo.handle(state, "PUT", "api/rooms/demo-room/draft", { placements = { { id = "z" } }, version = 1 })
  local back = Demo.restore(Demo.dump(state))
  eq(back.version, 2); eq(back.draft[1].id, "z"); eq(back.touched, true)
  eq(Demo.restore(nil), nil)
  eq(Demo.restore({ draft = 3 }), nil)
end)

-- main/room/demo.lua needs Defold's sys/json/html5; the saved shape is real lua/demo_room.lua. The fake
-- sys is the engine's file store and the fake localStorage is the page's synchronous mirror.
local function with_demo_module(fn)
  local literal
  literal = function(v)
    local t = type(v)
    if t == "table" then
      local parts = {}
      for k, x in pairs(v) do parts[#parts + 1] = "[" .. literal(k) .. "]=" .. literal(x) end
      return "{" .. table.concat(parts, ",") .. "}"
    elseif t == "string" then return string.format("%q", v)
    elseif t == "number" or t == "boolean" then return tostring(v)
    else error("cannot save a " .. t) end
  end
  local web = { raw = nil }
  local files = {}
  local session = { in_demo = true }
  local had = package.loaded["main.session"]
  package.loaded["main.session"] = session
  local env = setmetatable({}, { __index = _G })
  env.sys = {
    get_save_file = function(app, name) return app .. "/" .. name end,
    load = function(path) return files[path] end,
    save = function(path, saved) files[path] = saved end,
  }
  env.json = {
    encode = literal,
    decode = function(s)
      if type(s) ~= "string" or s == "" then return nil end
      local chunk = loadstring("return " .. s)
      local ok, value = pcall(chunk)
      return ok and value or nil
    end,
  }
  env.html5 = { run = function(js)
    if js:find("getItem", 1, true) then return web.raw or "" end
    if js:find("setItem", 1, true) then
      local quoted = js:match("setItem%(.-,%s*(\".*\")%s*%)%s*}%s*catch")
      local chunk = quoted and loadstring("return " .. quoted)
      local ok, value = pcall(chunk)
      if ok then web.raw = value end
    elseif js:find("removeItem", 1, true) then
      web.raw = nil
    end
    return ""
  end }
  local chunk = assert(loadfile("main/room/demo.lua"))
  setfenv(chunk, env)
  local ok, err = pcall(function() return fn(chunk(), session, files, web, env.json) end)
  package.loaded["main.session"] = had
  if not ok then error(err, 0) end
end

test("a demo room saved just before a reload survives the engine's delayed web flush", function()
  with_demo_module(function(room, session, files, web, json)
    local state = room.load()
    eq(#state.published, 6)
    local transport = room.transport(function() error("the demo's routes must not reach the wire") end,
      "https://api.example/")
    transport("PUT", "https://api.example/api/rooms/demo-room/draft", nil,
      json.encode({ placements = { { id = "lamp", kind = "prop", ref = "cubby", zone = "floor", x = 1 } }, version = 1 }),
      function(status) eq(status, 200) end)
    transport("POST", "https://api.example/api/rooms/demo-room/publish", nil, json.encode({ version = 2 }),
      function(status) eq(status, 200) end)
    ok(files["TinyMuseums/demo-room"].published[1].id == "lamp")
    ok(web.raw ~= nil)
    -- The browser's IndexedDB sync may not have landed before the page reloads: the file still has the
    -- starter room, while the page's localStorage has the published one.
    files["TinyMuseums/demo-room"] = nil
    session.demo_state = nil
    local back = room.load()
    eq(#back.published, 1)
    eq(back.published[1].id, "lamp")
  end)
end)

test("owns() claims only the demo's routes; the guest owns the starter items", function()
  ok(Demo.owns("api/rooms/demo-room/draft"))
  ok(Demo.owns("api/rooms/demo-room"))
  ok(not Demo.owns("api/rooms/other/draft"))
  ok(not Demo.owns("api/me"))
  local owned = {}
  for _, id in ipairs(Demo.owned({ "prop:cubby" })) do owned[id] = true end
  ok(owned["prop:cubby"])
  eq(select(1, Demo.handle(Demo.new(), "GET", "api/nope")), nil)
end)

-- lua/demo_room.lua: the guest's on-device starter room answers the routes the room already speaks.
local Demo = require "lua.demo_room"

test("the demo bootstrap is a cozy, editable closet with starter damage and a little dust", function()
  local state = Demo.new()
  local status, r = Demo.handle(state, "GET", "api/bootstrap?room=demo-room")
  eq(status, 200)
  eq(r.room.slug, "demo-room")
  eq(r.room.canEdit, true)
  eq(r.room.width, 12)
  ok(#r.room.dust > 0)
  local refs = {}
  for _, p in ipairs(r.room.placements) do refs[p.ref] = true end
  ok(refs["wall-hooks"] and refs["cubby"] and refs["stain"])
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
  local _, r = Demo.handle(state, "POST", "api/rooms/demo-room/sweep", { ids = { "dust-1" }, done = true })
  eq(#state.dust, n - 1)
  eq(r.reward.granted, 0)
end)

test("the state survives a save and load, and bad saves start fresh", function()
  local state = Demo.new()
  Demo.handle(state, "PUT", "api/rooms/demo-room/draft", { placements = { { id = "z" } }, version = 1 })
  local back = Demo.restore(Demo.dump(state))
  eq(back.version, 2); eq(back.draft[1].id, "z"); eq(back.touched, true)
  eq(Demo.restore(nil), nil)
  eq(Demo.restore({ draft = 3 }), nil)
end)

test("owns() claims only the demo's routes; the guest owns the starter items and repairs", function()
  ok(Demo.owns("api/rooms/demo-room/draft"))
  ok(Demo.owns("api/rooms/demo-room"))
  ok(not Demo.owns("api/rooms/other/draft"))
  ok(not Demo.owns("api/me"))
  local owned = {}
  for _, id in ipairs(Demo.owned({ "prop:cubby" })) do owned[id] = true end
  ok(owned["prop:cubby"] and owned["clean:mess-stain"])
  eq(select(1, Demo.handle(Demo.new(), "GET", "api/nope")), nil)
end)

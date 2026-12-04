-- lua/decor_draft.lua: the save and publish rules of PersonalRoom.tsx.
local Draft = require "lua.decor_draft"

local A = { { id = "a", kind = "prop", ref = "mug", zone = "floor", x = 2 } }
local B = { { id = "a", kind = "prop", ref = "mug", zone = "floor", x = 3 } }
local C = { { id = "a", kind = "prop", ref = "mug", zone = "floor", x = 4 } }

local function harness()
  local h = { sends = {}, publishes = {} }
  h.send = function(p, v, reply) h.sends[#h.sends + 1] = { p = p, v = v, reply = reply } end
  h.publish = function(v, reply) h.publishes[#h.publishes + 1] = { v = v, reply = reply } end
  return h
end

test("decor_draft: a change saves 0.7 s later with the version, and keeps no undo", function()
  local s, h = Draft.new(A, 3), harness()
  Draft.apply(s, B)
  eq(s.state, "unsaved")
  Draft.update(s, 0.5, h.send, h.publish); eq(#h.sends, 0)
  Draft.update(s, 0.3, h.send, h.publish); eq(#h.sends, 1); eq(h.sends[1].v, 3); eq(s.state, "saving")
  h.sends[1].reply(200, { ok = true, version = 4 })
  eq(s.state, "saved"); eq(s.version, 4); ok(not Draft.dirty(s))
  eq(s.history, nil)
  eq(Draft.undo, nil)
  eq(Draft.HISTORY_LIMIT, nil)
end)

test("decor_draft: a change made while saving is saved next, offline retries back off", function()
  local s, h = Draft.new(A, 1), harness()
  Draft.apply(s, B)
  Draft.update(s, 1, h.send, h.publish)
  Draft.apply(s, C)
  Draft.update(s, 1, h.send, h.publish); eq(#h.sends, 1, "one at a time")
  h.sends[1].reply(200, { version = 2 })
  eq(s.state, "unsaved")
  Draft.update(s, 0, h.send, h.publish); eq(#h.sends, 2); eq(h.sends[2].p, C); eq(h.sends[2].v, 2)
  h.sends[2].reply(0, nil)
  eq(s.state, "offline")
  Draft.update(s, 1.9, h.send, h.publish); eq(#h.sends, 2)
  Draft.update(s, 0.2, h.send, h.publish); eq(#h.sends, 3)
  h.sends[3].reply(503, nil)
  Draft.update(s, 3.9, h.send, h.publish); eq(#h.sends, 3)
  Draft.update(s, 0.2, h.send, h.publish); eq(#h.sends, 4)
end)

test("decor_draft: a conflict shows the server's draft, unless it is our own save", function()
  local s, h = Draft.new(A, 1), harness()
  Draft.apply(s, B)
  Draft.update(s, 1, h.send, h.publish)
  h.sends[1].reply(409, { error = "conflict", version = 5, draft = B })
  eq(s.state, "saved"); eq(s.version, 5); eq(s.notice, nil)
  Draft.apply(s, C)
  Draft.update(s, 1, h.send, h.publish)
  h.sends[2].reply(409, { error = "conflict", version = 7, draft = A })
  eq(s.draft, A); eq(s.history, nil); eq(s.notice, Draft.CHANGED_ELSEWHERE)
  Draft.apply(s, B)
  Draft.update(s, 1, h.send, h.publish)
  h.sends[3].reply(409, { error = "member_mismatch" })
  eq(s.notice, Draft.SIGNED_ELSEWHERE)
end)

test("decor_draft: a refused thing goes back to how it was saved", function()
  local s, h = Draft.new(A, 1), harness()
  local added = { A[1], { id = "b", kind = "prop", ref = "plant", zone = "floor", x = 6 } }
  Draft.apply(s, added)
  Draft.update(s, 1, h.send, h.publish)
  eq(h.sends[1].reply(400, { error = "invalid", id = "b" }), nil)
  eq(#s.draft, 1); eq(s.state, "saved"); ok(s.notice ~= nil)
end)

test("decor_draft: Done saves what is left, then publishes with the new version", function()
  local s, h = Draft.new(A, 1), harness()
  Draft.apply(s, B)
  Draft.finish(s)
  Draft.update(s, 0, h.send, h.publish); eq(#h.sends, 1); eq(#h.publishes, 0)
  h.sends[1].reply(200, { version = 2 })
  Draft.update(s, 0, h.send, h.publish); eq(#h.publishes, 1); eq(h.publishes[1].v, 2)
  h.publishes[1].reply(200, { ok = true })
  ok(s.finished.ok)
  local s2, h2 = Draft.new(A, 1), harness()
  Draft.finish(s2)
  Draft.update(s2, 0, h2.send, h2.publish); eq(#h2.sends, 0); eq(#h2.publishes, 1)
  h2.publishes[1].reply(409, { error = "conflict" })
  eq(s2.finished.ok, false); ok(s2.notice:find("another tab") ~= nil)
end)

test("decor_draft: the draft is sent as JSON with an empty list as []", function()
  eq(Draft.encode({}, nil), '{"placements":[]}')
  eq(Draft.encode({ { id = "a", kind = "prop", ref = "mug", zone = "top", x = 3.125, y = 0.62, on = "t", flip = true } }, 4),
    '{"placements":[{"id":"a","kind":"prop","ref":"mug","zone":"top","x":3.125,"y":0.62,"on":"t","flip":true}],"version":4}')
  eq(Draft.encode({ { id = 'q"', kind = "prop", ref = "x", zone = "floor", x = 1 } }), '{"placements":[{"id":"q\\u0022","kind":"prop","ref":"x","zone":"floor","x":1}]}')
  eq(Draft.encode({ { id = "v", kind = "prop", ref = "mug", zone = "top", x = 2, y = 0.7,
    on = "t", s = 1, o = 0.25, size = 1.25, d = 0.4, flip = false } }),
    '{"placements":[{"id":"v","kind":"prop","ref":"mug","zone":"top","x":2,"y":0.7,"on":"t","flip":false,"d":0.4,"size":1.25,"s":1,"o":0.25}]}')
end)

test("decor_draft: forget is a no-op and quiet publishes queue one after another", function()
  local M1 = { id = "m", kind = "mess", ref = "cobweb", zone = "wall", x = 1 }
  local s, h = Draft.new({ M1 }, 1), harness()
  Draft.apply(s, { M1, A[1] })
  Draft.replace(s, { A[1] })
  Draft.forget(s, "m")
  eq(#s.draft, 1); ok(s.draft[1] == A[1])
  eq(s.history, nil)
  Draft.replace(s, { A[1] })
  Draft.finish(s, true)
  Draft.finish(s, true)
  Draft.update(s, 0, h.send, h.publish); eq(#h.sends, 1)
  h.sends[1].reply(200, { version = 2 })
  Draft.update(s, 0, h.send, h.publish); eq(#h.publishes, 1)
  h.publishes[1].reply(200, { ok = true })
  ok(s.finished.ok and s.finished.stay)
  s.finished = nil
  Draft.update(s, 0, h.send, h.publish); eq(#h.publishes, 2)
end)

test("decor_draft: coming back online saves at once instead of waiting out the backoff", function()
  local s, h = Draft.new(A, 3), harness()
  Draft.apply(s, B)
  Draft.update(s, 0.8, h.send, h.publish); eq(#h.sends, 1)
  h.sends[1].reply(0, nil)
  eq(s.state, "offline")
  Draft.update(s, 0.1, h.send, h.publish); eq(#h.sends, 1)
  Draft.online(s)
  Draft.update(s, 0.01, h.send, h.publish); eq(#h.sends, 2)
  h.sends[2].reply(200, { version = 4 })
  eq(s.state, "saved")
  Draft.online(s)
  Draft.update(s, 0.01, h.send, h.publish); eq(#h.sends, 2)
end)

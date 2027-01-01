local Wire = require "lua.presence_wire"
local Peers = require "lua.presence_peers"
local Presence = require "lua.presence"
local N = Wire.NULL

local PID, OTHER = "abcdefgh1234", "zyxwvuts9876"
local LOOK = { kind = "cat", costume = N, bow = "kiki" }
local function peer(over)
  local p = { pid = OTHER, name = "Quiet Fox", x = 2, vx = 0, facing = 1, look = LOOK, sit = false, helm = false, cup = false, seq = 5 }
  for k, v in pairs(over or {}) do p[k] = v end
  return p
end

test("presence wire: client messages are the JSON the room parses", function()
  eq(Wire.hello("tk.sig"), '{"t":"hello","v":1,"ticket":"tk.sig"}')
  eq(Wire.leave(), '{"t":"leave"}')
  eq(Wire.say('hi "you"\n', 3), '{"t":"say","text":"hi \\"you\\"\\n","seq":3}')
  eq(Wire.claim("helm-2"), '{"t":"claim","item":"helm-2"}')
  -- seq past 2^31 stays whole (HTML5's %d is 32-bit); the look always has its three fields; top null.
  eq(Wire.state({ x = 1.5, vx = -0.25, facing = -1, look = { kind = "bunny" }, sit = false }, 1764400000123),
    '{"t":"state","x":1.5,"vx":-0.25,"facing":-1,"look":{"kind":"bunny","costume":null,"bow":null},"top":null,"shoes":null,"sit":false,"helm":false,"cup":false,"seq":1764400000123}')
  eq(Wire.state({ x = 0, vx = 0, facing = 1, look = { kind = "cat", costume = "kiki", bow = "kiki" }, top = "cardigan", shoes = "cowboy-boots", sit = true, d = 0.12345 }, 1),
    '{"t":"state","x":0,"vx":0,"facing":1,"look":{"kind":"cat","costume":"kiki","bow":"kiki"},"top":"cardigan","shoes":"cowboy-boots","sit":true,"helm":false,"cup":false,"d":0.123,"seq":1}')
end)

test("presence wire: the room's messages are checked", function()
  local w = Wire.parse({ t = "welcome", pid = PID, peers = { peer({ home = "r-abcd1234" }) }, holds = { seat = OTHER } })
  eq(w.pid, PID); eq(#w.peers, 1); eq(w.peers[1].home, "r-abcd1234"); eq(w.peers[1].look.costume, nil); eq(w.peers[1].look.bow, "kiki")
  eq(w.holds.seat, OTHER)
  eq(Wire.parse({ t = "welcome", pid = PID, peers = { peer({ facing = 0 }) } }), nil, "one bad peer spoils the welcome")
  eq(Wire.parse({ t = "welcome", pid = PID, peers = {}, holds = { couch = OTHER } }), nil)
  eq(Wire.parse(peer({ t = "state", look = { kind = "dragon", costume = N, bow = N } })), nil)
  eq(Wire.parse(peer({ t = "state", x = 2e5 })), nil)
  eq(Wire.parse(peer({ t = "state", sit = "yes" })), nil)
  eq(Wire.parse(peer({ t = "state", top = "Bad Id" })), nil)
  eq(Wire.parse(peer({ t = "state", shoes = "Bad Id" })), nil)
  eq(Wire.parse(peer({ t = "state", shoes = "cowboy-boots" })).shoes, "cowboy-boots")
  eq(Wire.parse(peer({ t = "state", d = 1.5 })), nil)
  local s = Wire.parse(peer({ t = "state", top = N, home = "not-a-home" }))
  eq(s.t, "state"); eq(s.top, nil); eq(s.home, nil)
  eq(Wire.parse({ t = "held", item = "seat", pid = N }).pid, nil)
  eq(Wire.parse({ t = "held", item = "pond-spot-4", pid = N }), nil)
  eq(Wire.parse({ t = "said", pid = OTHER, text = "hello" }).text, "hello")
  eq(Wire.parse({ t = "said", pid = OTHER, text = "" }), nil)
  eq(Wire.parse({ t = "refused", reason = "too-soon" }).reason, "too-soon")
  eq(Wire.parse({ t = "refused", reason = "rude" }), nil)
  eq(Wire.parse({ t = "leave", pid = "short" }), nil)
  eq(Wire.parse({ t = "full" }).t, "full")
  eq(Wire.parse({ t = "dance" }), nil)
  eq(Wire.parse("text"), nil)
end)

test("presence wire: room names, socket address and the chat tidy", function()
  ok(Wire.valid_base("hall-e0")); ok(Wire.valid_base("r-abcd1234")); ok(Wire.valid_base("pond"))
  ok(not Wire.valid_base("hall")); ok(not Wire.valid_base("r-abc"))
  eq(Wire.socket_url("ws://localhost:8787", "hall-e0", 0), "ws://localhost:8787/room/hall-e0-s0")
  eq(Wire.socket_url("https://p.example/", "atelier", 3), "wss://p.example/room/atelier-s3")
  eq(Wire.tidy("  hi \t there  "), "hi there")
  eq(select(2, Wire.tidy("   ")), "empty")
  eq(Wire.tidy(("é"):rep(100)), ("é"):rep(100), "100 characters, not bytes")
  eq(select(2, Wire.tidy(("a"):rep(101))), "long")
end)

test("presence peers: drawn 200 ms behind, interpolated, then extrapolated a little", function()
  local t = Peers.new()
  t:heard(peer({ x = 0, vx = 1, seq = 1 }), 10)
  t:heard(peer({ x = 0.2, vx = 1, seq = 2 }), 10.2)
  t:heard(peer({ x = 0.1, seq = 2 }), 10.25) -- repeated seq: dropped
  eq(t.size, 1)
  near(t:visitors(10.3)[1].x, 0.1, 1e-9)
  near(t:visitors(10.4)[1].x, 0.2, 1e-9)
  near(t:visitors(10.6)[1].x, 0.4, 1e-9)
  near(t:visitors(20)[1].x, 0.5, 1e-9, "extrapolation stops at 300 ms")
  ok(t:said(OTHER, "hi", 11)); ok(not t:said("nobodyhere", "hi", 11))
  eq(t:visitors(11)[1].said.text, "hi"); eq(t:name_of(OTHER), "Quiet Fox")
end)

test("presence peers: after a quiet spell the walk starts from where they stood", function()
  local t = Peers.new()
  t:heard(peer({ x = 0, seq = 1 }), 0)
  t:heard(peer({ x = 1, vx = 1, seq = 2 }), 5)
  near(t:visitors(4.95)[1].x, 0, 1e-9, "still at 0 until 200 ms before the update")
  near(t:visitors(5.2)[1].x, 1, 1e-9)
end)

test("presence wire: a jump count and its flip go out and are checked coming in", function()
  local text = Wire.state({ x = 0, vx = 0, facing = 1, look = { kind = "cat" }, jump = 4, flip = true }, 1)
  ok(text:find('"jump":4,"flip":true,"seq":1', 1, true), text)
  local s = Wire.parse(peer({ t = "state", jump = 4, flip = true }))
  eq(s.jump, 4); eq(s.flip, true)
  eq(Wire.parse(peer({ t = "state" })).jump, 0, "an older client sends none")
  eq(Wire.parse(peer({ t = "state", jump = -1 })), nil)
  eq(Wire.parse(peer({ t = "state", jump = 1, flip = "yes" })), nil)
end)

-- The highest they get and the furthest they turn, stepping at 60 fps from `from` for a second.
local function watch(t, from)
  local top, turn, tucked = 0, 0, false
  for i = 0, 60 do
    local up, pose = t:visitors(from + i / 60)[1].leap:update(from + i / 60)
    top, turn = math.max(top, up), math.max(turn, math.abs(pose.flip))
    tucked = tucked or pose.airborne
  end
  return top, turn, tucked
end

test("presence peers: a new jump count plays one jump, a repeat or a first sight none", function()
  local t = Peers.new()
  t:heard(peer({ jump = 7, seq = 1 }), 0)
  eq(watch(t, 0), 0, "jumps from before we saw them")
  t:heard(peer({ jump = 8, seq = 2 }), 2)
  eq((t:visitors(2.1)[1].leap:update(2.1)), 0, "not before the walk catches up")
  local top, turn, airborne = watch(t, 2.1)
  ok(top > 0.45 and top < 0.6, "about config.jump.height: " .. top); eq(turn, 0); ok(airborne)
  t:heard(peer({ jump = 8, seq = 3 }), 4)
  eq(watch(t, 4), 0, "a heartbeat repeats the count")
  t:heard(peer({ jump = 9, flip = true, seq = 4 }), 6)
  local high, spun = watch(t, 6)
  ok(high > top, "the flip is higher"); ok(spun > 180, "and turns them over")
  t:heard(peer({ jump = 0, seq = 5 }), 8)
  eq(watch(t, 8), 0, "a count that starts over is no jump")
end)

test("presence peers: leave and silence forget them", function()
  local t = Peers.new()
  t:heard(peer(), 0)
  t:heard(peer({ pid = PID, seq = 1 }), 0)
  t:left(OTHER); eq(t.size, 1); t:left(OTHER); eq(t.size, 1)
  t:expire(12); eq(t.size, 1)
  t:expire(12.1); eq(t.size, 0)
end)

-- A presence client wired to fakes: a clock, a ticket service and sockets the test drives.
local function rig(over)
  local h = { time = 0, wall = 1764400000000, tickets = {}, sockets = {}, said = {}, refused = {}, away = false,
    self = { x = 1, vx = 0, facing = 1, look = { kind = "bunny" }, sit = false, helm = false, cup = false } }
  local o = {
    room = "hall-e0", seed = 42,
    fetch_ticket = function(room, seed, done) h.tickets[#h.tickets + 1] = { room = room, seed = seed, done = done } end,
    connect = function(url, handlers)
      local s = { url = url, h = handlers, sent = {}, closed = false }
      s.send = function(text) s.sent[#s.sent + 1] = text end
      s.close = function() s.closed = true end
      h.sockets[#h.sockets + 1] = s
      return s
    end,
    now = function() return h.time end,
    wall = function() return h.wall end,
    self = function() return h.self end,
    away = function() return h.away end,
    visible = function() return not h.hidden end,
    active = function() return not h.elsewhere end,
    on_said = function(pid, name, text) h.said[#h.said + 1] = name .. ": " .. text end,
    on_refused = function(reason) h.refused[#h.refused + 1] = reason end,
  }
  for k, v in pairs(over or {}) do o[k] = v end
  h.p = Presence.new(o)
  h.grant = function(i) h.tickets[i or #h.tickets].done({ ticket = "TICKET", exp = h.wall + 600000, url = "ws://localhost:8787" }) end
  h.sock = function() return h.sockets[#h.sockets] end
  h.step = function(dt) h.time = h.time + (dt or 0); h.wall = h.wall + (dt or 0) * 1000; h.p:tick() end
  h.join = function(peers)
    h.step(); h.grant(); h.sock().h.open(); h.sock().h.message({ t = "welcome", pid = PID, peers = peers or {} })
  end
  return h
end

test("presence: a jump is sent the frame it leaves the floor", function()
  local h = rig(); h.join({ peer() }); h.step(0.01)
  local n = #h.sock().sent
  h.self.jump = 1; h.step(0.01)
  eq(#h.sock().sent, n + 1); ok(h.sock().sent[n + 1]:find('"jump":1', 1, true))
  h.step(0.01); eq(#h.sock().sent, n + 1, "once")
end)

test("presence: ticket, hello, welcome, then our state at once and every 4 s while alone", function()
  local h = rig()
  h.step()
  eq(#h.tickets, 1); eq(h.tickets[1].room, "hall-e0"); eq(h.tickets[1].seed, 42); eq(h.p.status, "connecting")
  h.grant()
  eq(h.sock().url, "ws://localhost:8787/room/hall-e0-s0")
  h.sock().h.open()
  eq(h.sock().sent[1], '{"t":"hello","v":1,"ticket":"TICKET"}')
  h.sock().h.message({ t = "welcome", pid = PID, peers = {} })
  eq(h.p.status, "open"); eq(h.p.pid, PID)
  h.step()
  eq(#h.sock().sent, 2); ok(h.sock().sent[2]:find('"t":"state"'))
  h.self.x = 2 -- moving alone: no faster than the heartbeat
  h.step(1); eq(#h.sock().sent, 2)
  h.step(3); eq(#h.sock().sent, 3)
end)

test("presence: with company, moving sends every 200 ms; a new look goes at once", function()
  local h = rig()
  h.join({ peer() })
  h.step(); eq(#h.sock().sent, 2, "first state")
  h.self.x, h.self.vx = 1.1, 1
  h.step(0.1); eq(#h.sock().sent, 2)
  h.step(0.1); eq(#h.sock().sent, 3)
  h.self.vx = 0
  h.step(1); eq(#h.sock().sent, 4, "stopping is news")
  h.step(1); eq(#h.sock().sent, 4, "standing still waits for the heartbeat")
  h.self.look = { kind = "cat" }
  h.step(); eq(#h.sock().sent, 5)
  local seq = tonumber(h.sock().sent[5]:match('"seq":(%d+)'))
  ok(seq >= 1764400000000, "seq starts at the wall clock, as the web's does")
end)

test("presence: others' states, chat and leaving", function()
  local h = rig()
  h.join({ peer() })
  h.step(1)
  eq(#h.p:visitors(), 1)
  h.sock().h.message(peer({ t = "state", x = 3, seq = 6, name = "Bold Owl" }))
  h.sock().h.message({ t = "said", pid = OTHER, text = "hello" })
  eq(h.said[1], "Bold Owl: hello")
  h.sock().h.message({ t = "said", pid = "unknownpid99", text = "hi" })
  eq(#h.said, 1, "a message from someone not yet seen is dropped")
  h.sock().h.message({ t = "refused", reason = "blocked" }); eq(h.refused[1], "blocked")
  h.sock().h.message({ t = "leave", pid = OTHER })
  eq(#h.p:visitors(), 0)
end)

test("presence: say tidies, is refused when closed or too soon", function()
  local h = rig()
  eq(select(2, h.p:say("hi")), "closed")
  h.join()
  eq(h.p:say("  hi  there "), "hi there")
  ok(h.sock().sent[#h.sock().sent]:find('"text":"hi there"'))
  eq(select(2, h.p:say("again")), "too-soon")
  h.step(1.5)
  eq(select(2, h.p:say("  ")), "empty")
  eq(h.p:say("again"), "again")
end)

test("presence: a full room moves to the next instance; a lost socket retries with backoff", function()
  local h = rig()
  h.step(); h.grant()
  h.sock().h.message({ t = "full" }); h.sock().h.close()
  eq(#h.sockets, 2); eq(h.sock().url, "ws://localhost:8787/room/hall-e0-s1"); eq(#h.tickets, 1, "the ticket is reused")
  h.sock().h.close()
  eq(h.p.status, "waiting")
  h.step(0.9); eq(#h.sockets, 2)
  h.step(0.2); eq(#h.sockets, 3, "1 s later")
  h.sock().h.close()
  h.step(1.9); eq(#h.sockets, 3)
  h.step(0.2); eq(#h.sockets, 4, "then 2 s")
  h.sock().h.message({ t = "denied" }); h.sock().h.close()
  h.step(5)
  eq(#h.tickets, 2, "a denied ticket is not reused")
end)

test("presence: turned away three times, it waits two minutes before another ticket", function()
  local h = rig()
  h.step(); h.grant()
  for i = 1, 3 do
    h.sock().h.message({ t = "denied" }); h.sock().h.close()
    if i < 3 then h.step(10); h.grant() end
  end
  eq(#h.tickets, 3)
  h.step(119); eq(#h.tickets, 3)
  h.step(2); eq(#h.tickets, 4)
end)

test("presence: presence off stays quiet; a failed ticket retries", function()
  local h = rig()
  h.step(); h.tickets[1].done(nil)
  eq(h.p.status, "off"); h.step(60); eq(#h.tickets, 1)
  local g = rig()
  g.step(); g.tickets[1].done(nil, true)
  eq(g.p.status, "waiting"); g.step(1.1); eq(#g.tickets, 2)
end)

test("presence: walking alone leaves the room, and coming back joins again", function()
  local h = rig()
  h.join({ peer() })
  h.away = true
  h.step()
  eq(h.p.status, "idle"); ok(h.sockets[1].closed); eq(h.sockets[1].sent[#h.sockets[1].sent], '{"t":"leave"}')
  eq(#h.p:visitors(), 0)
  h.away = false
  h.step(); eq(h.p.status, "connecting")
end)

test("presence: a tab hidden over 60 s leaves the room; another tab's turn leaves at once", function()
  local h = rig()
  h.join({ peer() })
  h.hidden = true
  h.step(1); h.step(59)
  eq(h.p.status, "open", "60 s hidden is still here")
  h.step(1.5)
  eq(h.p.status, "idle"); eq(h.sockets[1].sent[#h.sockets[1].sent], '{"t":"leave"}')
  h.hidden = false
  h.step(); eq(h.p.status, "connecting", "shown again joins again")
  local g = rig()
  g.join({ peer() })
  g.hidden = true; g.step(30); g.hidden = false; g.step(1); g.hidden = true; g.step(40)
  eq(g.p.status, "open", "the hidden time starts over when shown")
  g.elsewhere = true; g.step()
  eq(g.p.status, "idle")
  g.elsewhere = false; g.step(); eq(g.p.status, "connecting")
end)

test("presence: items are claimed, re-claimed when free, blocked when someone else has them", function()
  local h = rig()
  h.join()
  ok(not h.p:blocked("seat")); ok(not h.p:owns("seat"), "open: only a confirmed claim owns it")
  h.sock().h.message({ t = "held", item = "seat", pid = OTHER })
  ok(h.p:blocked("seat")); ok(not h.p:owns("seat"))
  h.p:want("seat", true)
  eq(h.sock().sent[#h.sock().sent], '{"t":"claim","item":"seat"}')
  h.sock().h.message({ t = "held", item = "seat", pid = N })
  eq(h.sock().sent[#h.sock().sent], '{"t":"claim","item":"seat"}', "asked again once free")
  h.sock().h.message({ t = "held", item = "seat", pid = PID })
  ok(h.p:owns("seat"))
  h.p:want("seat", false)
  eq(h.sock().sent[#h.sock().sent], '{"t":"release","item":"seat"}')
end)

test("presence: reconnect takes a fresh ticket", function()
  local h = rig()
  h.join()
  h.p:reconnect()
  ok(h.sockets[1].closed); eq(#h.tickets, 2); eq(h.p.status, "connecting")
end)

test("presence: asking to visit, being asked, the answer and a visitor leaving", function()
  local asked, answered, left = {}, {}, {}
  local h = rig({
    on_asked = function(pid, kind) asked[#asked + 1] = pid .. " " .. kind end,
    on_answered = function(m) answered[#answered + 1] = m end,
    on_left = function(pid) left[#left + 1] = pid end,
  })
  ok(not h.p:ask(OTHER, "visit"), "not in the room yet")
  h.join({ peer({ home = "r-abcd1234" }) })
  ok(h.p:ask(OTHER, "visit"))
  eq(h.sock().sent[#h.sock().sent], '{"t":"ask","to":"zyxwvuts9876","kind":"visit"}')
  ok(h.p:answer(OTHER, true))
  eq(h.sock().sent[#h.sock().sent], '{"t":"answer","to":"zyxwvuts9876","yes":true}')
  h.sock().h.message({ t = "asked", from = OTHER, kind = "visit" })
  eq(asked[1], OTHER .. " visit")
  h.sock().h.message({ t = "asked", from = "unknownpid99", kind = "visit" })
  eq(#asked, 1, "an ask from someone not yet seen is dropped")
  h.sock().h.message({ t = "answered", from = OTHER, kind = "visit", yes = true, home = "r-abcd1234", pass = "p.sig" })
  eq(answered[1].yes, true); eq(answered[1].home, "r-abcd1234"); eq(answered[1].pass, "p.sig")
  h.sock().h.message({ t = "leave", pid = OTHER })
  eq(left[1], OTHER)
end)

test("presence wire: asks and answers", function()
  eq(Wire.ask(OTHER, "visit"), '{"t":"ask","to":"zyxwvuts9876","kind":"visit"}')
  eq(Wire.answer(OTHER, false), '{"t":"answer","to":"zyxwvuts9876","yes":false}')
  eq(Wire.parse({ t = "asked", from = OTHER, kind = "visit" }).from, OTHER)
  eq(Wire.parse({ t = "asked", from = OTHER, kind = "dance" }), nil)
  local a = Wire.parse({ t = "answered", from = OTHER, kind = "visit", yes = false, home = "hall" })
  eq(a.yes, false); eq(a.home, nil)
  eq(Wire.parse({ t = "answered", from = OTHER, kind = "visit", yes = "no" }), nil)
end)

test("presence wire: rock, paper, scissors", function()
  eq(Wire.rps_pick(2, "rock"), '{"t":"rps","act":"pick","round":2,"choice":"rock"}')
  eq(Wire.rps_act("again"), '{"t":"rps","act":"again"}')
  local s = Wire.parse({ t = "rps", ev = "start", with = OTHER, round = 1, score = { 0, 0 } })
  eq(s.ev, "start"); eq(s.score[2], 0)
  local r = Wire.parse({ t = "rps", ev = "result", with = OTHER, round = 1, you = "rock", them = "scissors", outcome = "win", score = { 1, 0 }, win = "w.sig" })
  eq(r.outcome, "win"); eq(r.win, "w.sig"); eq(r.them, "scissors")
  eq(Wire.parse({ t = "rps", ev = "result", with = OTHER, round = 1, you = "lizard", them = "rock", outcome = "win", score = { 1, 0 } }), nil)
  eq(Wire.parse({ t = "rps", ev = "end", with = OTHER, why = "quit" }).why, "quit")
  eq(Wire.parse({ t = "rps", ev = "end", with = OTHER, why = "bored" }), nil)
end)

test("presence: the game's messages go to on_rps, and picks to the room", function()
  local got = {}
  local h = rig({ on_rps = function(m) got[#got + 1] = m end })
  ok(not h.p:rps("again"), "not in the room yet")
  h.join({ peer({}) })
  ok(h.p:rps("pick", 1, "paper"))
  eq(h.sock().sent[#h.sock().sent], '{"t":"rps","act":"pick","round":1,"choice":"paper"}')
  ok(h.p:rps("quit"))
  eq(h.sock().sent[#h.sock().sent], '{"t":"rps","act":"quit"}')
  h.sock().h.message({ t = "rps", ev = "start", with = OTHER, round = 1, score = { 0, 0 } })
  eq(got[1].ev, "start")
end)

test("presence: the owner's verified badge travels from the room to the names, and only true counts", function()
  eq(Wire.parse(peer({ t = "state", verified = true })).verified, true)
  eq(Wire.parse(peer({ t = "state", verified = "yes" })).verified, nil)
  eq(Wire.parse(peer({ t = "state" })).verified, nil)
  local t = Peers.new()
  t:heard(Wire.parse(peer({ t = "state", verified = true })), 1)
  eq(t:visitors(1)[1].verified, true); eq(t:verified(OTHER), true); eq(t:verified("nobody123"), false)
  t:heard(Wire.parse(peer({ t = "state", seq = 6 })), 2)
  eq(t:verified(OTHER), false, "gone once the owner takes it off")
end)

test("presence: a change of shoes alone is sent at once", function()
  local h = rig(); h.join({ peer() }); h.step(0.01)
  local n = #h.sock().sent
  h.self.shoes = "cowboy-boots"; h.step(0.01)
  eq(#h.sock().sent, n + 1); ok(h.sock().sent[n + 1]:find('"shoes":"cowboy-boots"', 1, true))
  h.step(0.01); eq(#h.sock().sent, n + 1, "once")
end)

test("presence: walking up or down the floor is sent, its stop too, and drawn between updates", function()
  local h = rig()
  h.join({ peer({ y = 10 }) })
  h.self.y, h.self.vy = 5, 0
  h.step(); eq(#h.sock().sent, 2)
  ok(h.sock().sent[2]:find('"y":5,"vy":0', 1, true), h.sock().sent[2])
  h.self.y, h.self.vy = 5.5, 3
  h.step(0.2); eq(#h.sock().sent, 3)
  h.self.vy = 0
  h.step(0.2); eq(#h.sock().sent, 4, "stopping is news")
  h.step(1); eq(#h.sock().sent, 4)

  local t = Peers.new()
  t:heard(peer({ y = 0, vy = 5, seq = 1 }), 10)
  t:heard(peer({ y = 1, vy = 5, seq = 2 }), 10.2)
  eq(math.floor(t:visitors(10.3)[1].y * 100 + 0.5), 50)
  t:heard(peer({ seq = 3 }), 10.4)
  eq(t:visitors(10.7)[1].y, nil, "no y is not y 0")
  for _, bad in ipairs({ 0 / 0, math.huge, 2e5, "1" }) do eq(Wire.parse(peer({ t = "state", y = bad })), nil) end
end)

test("presence peers: the nearest as they are seen; without y or in a room not shown, left out", function()
  local list = { { pid = "a", x = 0, y = 40 }, { pid = "b", x = 109, y = 1 }, { pid = "c", x = 0 }, { pid = "d", x = 1, y = 1, hidden = true },
    { pid = "e", x = 1, y = -5 } }
  -- The room from 100 on is shown right beside the visitor's; below 0 nothing is shown.
  local function seen(x, y) if y >= 0 then return x >= 100 and x - 100 or x end end
  local near = Peers.nearest(list, 0, 0, 1, seen)
  eq(#near, 1); eq(near[1].pid, "b")
  eq(#Peers.nearest(list, 0, 0, 8, seen), 2)
  near = Peers.nearest(list, 0, 0, 8)
  eq(#near, 4, "a room with one line shows everyone not hidden")
  eq(near[1].pid, "a"); eq(near[2].pid, "c")
end)

-- A walk in the hall, heard every 0.2 s and drawn at 60 Hz.
local Plan = require "lua.hall_plan"
local U = Plan.U
local plan = Plan.new { slots = 34, doors = 1 }
local function portal(id) for _, p in ipairs(plan.portals) do if p.id == id then return p end end end

-- `at(t)`: where they are after t seconds, and their speed. Calls look(v, t) with each frame's visitor.
local function watch(at, seconds, look)
  local t, seq = Peers.new(), 0
  for frame = 0, seconds * 60 do
    local now = frame / 60
    if frame % 12 == 0 then
      seq = seq + 1
      local x, y, vx, vy = at(now)
      t:heard({ pid = "p", seq = seq, x = x, y = y, vx = vx, vy = vy or 0, facing = 1, name = "G", look = { kind = "bunny" } }, now)
    end
    t:follow(plan)
    local v = t:visitors(now)[1]
    t:settle(plan, v)
    look(v, now)
  end
end

test("presence peers: a walk on through every side opening and shared stair is one steady move, both ways", function()
  local n = 0
  for _, p in ipairs(plan.portals) do
    if p.kind == "side" or p.kind == "stair" then
      n = n + 1
      local q = portal(p.to)
      -- Their line through p: along the floor, or up or down the stair's slope.
      local dx, dy = p.side == "right" and 1 or p.side == "left" and -1 or 0, 0
      if p.kind == "stair" then
        local way = p.side == "up" and 1 or -1
        dx, dy = way * 36 / math.sqrt(36 ^ 2 + 400 ^ 2), way * 400 / math.sqrt(36 ^ 2 + 400 ^ 2)
      end
      local speed = 200 * U
      local function at(t)
        local s = (t - 0.71) * speed
        local from = s > 0 and q or p
        return from.x + dx * s, p.y + dy * s, dx * speed, dy * speed
      end
      local before, steps
      watch(at, 1.4, function(v, t)
        ok(v.y, p.id .. " is on the floor")
        local room = plan.room_at(v.x)
        ok(room and (room.id == p.room or room.id == q.room), p.id .. " is in one of the two rooms")
        -- How far along their line, wherever the plan counts it.
        local from = room.id == p.room and p or q
        local gone = (v.x - from.x) * dx + (v.y - p.y) * dy
        near((v.x - from.x) * dy - (v.y - p.y) * dx, 0, 1e-6, p.id .. " off the line")
        if t > 0.25 then
          near(gone - before, speed / 60, 1e-6, p.id .. " at " .. t)
          steps = (steps or 0) + 1
        end
        before = gone
      end)
      ok(steps > 60)
    end
  end
  eq(n, 2 * (4 + 2 + 1 + 2), "four openings, two stairs, and the extra rooms")
end)

test("presence peers: after an arch or a trip by the map they are at the new place at once", function()
  local function trip(ax, ay, bx, by, name)
    watch(function(t) if t < 0.5 then return ax, ay, 0 end return bx, by, 0 end, 1.2, function(v)
      ok(math.abs(v.x - ax) + math.abs(v.y - ay) < 1e-9 or math.abs(v.x - bx) + math.abs(v.y - by) < 1e-9, name .. " slides")
    end)
  end
  for _, p in ipairs(plan.portals) do
    if p.kind == "arch" or p.kind == "runner" then local q = portal(p.to); trip(p.x, p.y, q.x, q.y, p.id) end
  end
  local great, foyer = plan.by_id.great, plan.by_id.foyer
  trip(great.x0 + 556 * U, 0, foyer.x0 + 1622 * U, 0, "to the room next door")
  trip(great.x0 + 556 * U, 0, great.x0 + 834 * U, Plan.UPSTAIRS, "up to the balcony")
end)

test("presence peers: steps past what was heard stop at a closed wall and go on through an opening", function()
  local function last(room, x, vx)
    local t = Peers.new()
    t:heard({ pid = "p", seq = 1, x = x, y = room.y0, vx = vx, facing = 1, name = "G", look = { kind = "bunny" } }, 0)
    t:follow(plan)
    local v = t:visitors(0.45)[1]
    t:settle(plan, v)
    return v
  end
  local pond, cafe, west = plan.by_id.pond, plan.by_id.cafe, plan.by_id.west
  ok(last(west, west.x0 + 61 * U, -900 * U).x >= west.x0)
  local v = last(cafe, cafe.x1 - 10 * U, 200 * U)
  near(v.x, pond.x0 + 40 * U, 1e-6); eq(v.y, 0)
  eq(last({ y0 = 100 * U }, pond.x0 + 900 * U, 0).y, nil, "in the air: another version's hall")
end)

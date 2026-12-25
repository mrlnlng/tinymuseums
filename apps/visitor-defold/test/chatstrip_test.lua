-- lua/chatstrip.lua: the room chat strip's state JSON and the page queue parser.
local C = require "lua.chatstrip"

local function line(pid, name, text, at)
  return { pid = pid, name = name, text = text, at = at or 1000 }
end

test("chatstrip: the self is the script berry and other pids keep a fixed palette colour", function()
  eq(C.colour("self"), C.SELF)
  local a = C.colour("pid-alpha")
  eq(C.colour("pid-alpha"), a, "same pid, same colour")
  local seen = {}
  for _, pid in ipairs({ "pid-alpha", "pid-beta", "pid-gamma", "pid-delta" }) do seen[C.colour(pid)] = true end
  ok(#C.PALETTE >= 4, "a small fixed palette")
  for _, c in pairs(seen) do ok(c ~= C.SELF, "nobody else gets the self colour") end
  eq(C.colour(nil), C.colour(""), "a missing pid is still stable")
end)

test("chatstrip: shown for every joined room, but not covered or behind the panel", function()
  ok(C.visible({ joined = true, status = "open" }), "the plain ready case")
  ok(C.visible({ joined = true, status = "waiting" }), "still connecting")
  ok(C.visible({ joined = true, status = "off" }), "presence closed after joining")
  ok(C.visible({ joined = true, status = "open", alone = true }), "visiting alone")
  ok(C.visible({ joined = true, status = "open", chat_muted = true }), "chat muted")
  eq(C.visible({ joined = false, status = "open" }), false, "no presence in the room")
  eq(C.visible({ joined = true, status = "open", covered = true }), false, "a close-up covers the room")
  eq(C.visible({ joined = true, status = "open", panel_open = true }), false, "the existing panel owns it")
  eq(C.visible({ joined = true, status = "open", web = false }), false, "native builds get nothing")
end)

test("chatstrip: connecting, muted and alone each have their notice and disable the input", function()
  local ready = C.build({ joined = true, status = "open", here = 3 })
  eq(ready.state, "ready"); eq(ready.notice, ""); eq(ready.ready, true); eq(ready.here, 3)
  local connecting = C.build({ joined = true, status = "waiting" })
  eq(connecting.state, "connecting"); eq(connecting.notice, "Finding the other visitors…")
  eq(connecting.ready, false)
  local muted = C.build({ joined = true, status = "open", chat_muted = true })
  eq(muted.state, "muted"); eq(muted.notice, "Chat is muted"); eq(muted.ready, false)
  local alone = C.build({ joined = true, status = "open", alone = true })
  eq(alone.state, "alone"); eq(alone.notice, "Visiting alone"); eq(alone.ready, false)
  eq(C.build({ joined = true, status = "open", chat_muted = true, alone = true }).state, "alone",
    "the alone notice is the more specific one")
  eq(C.build({ joined = true, status = "waiting", here = 0 }).here, 1, "the count is at least the visitor")
  local guest = C.build({ joined = true, status = "open", guest = true })
  eq(guest.state, "guest"); eq(guest.notice, ""); eq(guest.ready, false); eq(guest.guest, true)
  ok(C.json(guest):find('"guest":true', 1, true), "the page can put the sign-in button in the input's place")
  eq(C.build({ joined = true, status = "open", guest = true, alone = true }).state, "alone",
    "a guest visiting alone still sees that notice")
end)

test("chatstrip: own lines are 'You' in the self colour; the room's muting still filters", function()
  local history = {
    line("pid-a", "Ada", "first"),
    line("self", "Me", "mine"),
    line("pid-b", "Bo", "second"),
  }
  local list = C.lines(history, false, { ["pid-b"] = true })
  eq(#list, 2, "the muted visitor's line is gone")
  eq(list[1].name, "Ada"); eq(list[1].colour, C.colour("pid-a"))
  eq(list[2].name, "You", "the stored own name is not used")
  eq(list[2].colour, C.SELF)
  ok(list[2].me, "own line is marked")
  eq(#C.lines(history, true, {}), 1, "muting all chat leaves only own lines")
  eq(#C.lines(nil, false, {}), 0, "no history is an empty list")
end)

test("chatstrip: the build carries the lines, state, count, room, settings, people and ack/refusal", function()
  local st = C.build({ joined = true, status = "open", room = "hall", here = 4,
    history = { line("pid-a", "Ada", "hello"), line("self", "Me", "hi") },
    people = { { pid = "pid-a", name = "Ada" }, { pid = "pid-b", name = "Bo" } },
    muted = { ["pid-b"] = true }, chat_muted = false, alone = false,
    ack = 4, refused = 2, note = "Type something first." })
  ok(st.on)
  eq(st.room, "hall"); eq(st.state, "ready"); eq(st.here, 4)
  eq(#st.lines, 2)
  eq(st.chat_muted, false); eq(st.alone, false)
  eq(#st.people, 2); eq(st.people[1].pid, "pid-a"); eq(st.people[1].muted, false)
  eq(st.people[2].pid, "pid-b"); eq(st.people[2].muted, true)
  eq(st.ack, 4); eq(st.refused, 2); eq(st.note, "Type something first.")
  local json = C.json(st)
  ok(json:find('"on":true', 1, true))
  ok(json:find('"room":"hall"', 1, true))
  ok(json:find('"state":"ready"', 1, true))
  ok(json:find('"ready":true', 1, true))
  ok(json:find('"here":4', 1, true))
  ok(json:find('"chat_muted":false', 1, true))
  ok(json:find('"alone":false', 1, true))
  ok(json:find('"people":[{"pid":"pid-a","name":"Ada","muted":false},{"pid":"pid-b","name":"Bo","muted":true}]', 1, true))
  ok(json:find('"name":"You"', 1, true))
  ok(json:find('"colour":' .. C.SELF, 1, true), "the self colour is an integer")
  ok(json:find('"me":true', 1, true))
  ok(json:find('"ack":4', 1, true))
  ok(json:find('"refused":2', 1, true))
  ok(json:find('"note":"Type something first."', 1, true))
  ok(json:find('"sig":"', 1, true))
  local visiting = C.build({ joined = true, status = "open", alone = true })
  eq(visiting.alone, true); eq(visiting.state, "alone"); eq(visiting.ready, false)
  ok(C.json(visiting):find('"alone":true', 1, true))
end)

test("chatstrip: the signature changes with every drawn change and is stable otherwise", function()
  local o = { joined = true, status = "open", room = "hall", here = 2,
    history = { line("pid-a", "Ada", "hello") } }
  local a = C.build(o)
  local b = C.build(o)
  eq(b.sig, a.sig, "same picture, same signature")
  o.history[1].text = "hello again"
  ok(C.build(o).sig ~= a.sig, "text change")
  o.history[1].text = "hello"
  o.ack = 9
  ok(C.build(o).sig ~= a.sig, "ack change")
  o.ack = 0
  o.room = "atelier"
  ok(C.build(o).sig ~= a.sig, "room change")
  o.room = "hall"
  o.here = 3
  ok(C.build(o).sig ~= a.sig, "people count change")
  o.here = 2
  o.people = { { pid = "pid-a", name = "Ada" } }
  local people_sig = C.build(o).sig
  ok(people_sig ~= a.sig, "the people list is drawn")
  o.muted = { ["pid-a"] = true }
  ok(C.build(o).sig ~= people_sig, "a visitor's mute changes the settings rows")
  o.muted = nil
  o.people[1].name = "Adeline"
  ok(C.build(o).sig ~= people_sig, "a visitor's name changes the settings rows")
  o.people[1].name = "Ada"
  o.alone = true
  ok(C.build(o).sig ~= people_sig, "visit alone changes the settings switch")
  o.alone = false
  o.chat_muted = true
  ok(C.build(o).sig ~= a.sig, "state notice change")
  o.chat_muted = false
  local member_sig = C.build(o).sig
  o.guest = true
  ok(C.build(o).sig ~= member_sig, "guest swaps the input for the sign-in button")
  ok(not C.build({ joined = false, status = "open", history = {} }).on)
end)

test("chatstrip: strings are JSON-escaped", function()
  eq(C.jstr('a"b\\c'), '"a\\"b\\\\c"')
  eq(C.jstr("a\nb"), '"a\\nb"')
  local st = C.build({ joined = true, status = "open", room = "r", history = { line("pid-a", 'A"B', "x\\y") } })
  ok(C.json(st):find('"name":"A\\"B"', 1, true))
  ok(C.json(st):find('"text":"x\\\\y"', 1, true))
  local p = C.build({ joined = true, status = "open", room = "r", people = { { pid = 'p"1', name = "A\\B" } } })
  ok(C.json(p):find('"people":[{"pid":"p\\"1","name":"A\\\\B","muted":false}]', 1, true))
end)

test("chatstrip: one script writes the state once, paints inside the call and reads the queue", function()
  local js = C.script(C.build({ joined = true, status = "open", room = "hall", history = {} }))
  eq(select(2, js:gsub("__tmChatStrip=", "")), 1, "exactly one state write")
  ok(js:find("window.__tmChatStripDraw", 1, true), "the page paints inside this call")
  ok(js:find("window.__tmChatStripInput", 1, true), "the queue is read in the same call")
  ok(js:find("q.events", 1, true), "the events are drained")
  ok(js:find("window.__tmChatStripOn===true", 1, true), "the page's final ownership comes back")
end)

test("chatstrip: the queue parser reads sends, expand/collapse, focus, settings and ownership", function()
  local q = C.parse_reply("7|1|3:s:hi%20there%20%7C%202%21|4:e|5:c|6:f:1|8:f:0|9:o|10:m|11:a|12:p:pid%2Dada")
  eq(q.seq, 7); eq(q.shown, true)
  eq(#q.events, 9)
  eq(q.events[1].id, 3); eq(q.events[1].kind, "s"); eq(q.events[1].text, "hi there | 2!")
  eq(q.events[2].kind, "e")
  eq(q.events[3].kind, "c")
  eq(q.events[4].kind, "f"); eq(q.events[4].focus, true)
  eq(q.events[5].focus, false)
  eq(q.events[6].kind, "o")
  eq(q.events[7].kind, "m")
  eq(q.events[8].kind, "a")
  eq(q.events[9].kind, "p"); eq(q.events[9].pid, "pid-ada")
  eq(C.parse_reply("7|0|").shown, false, "the page did not take the strip")
  eq(#C.parse_reply("7|1|").events, 0, "an empty queue")
  eq(#C.parse_reply("garbage").events, 0)
  eq(C.parse_reply(nil).seq, 0)
  eq(#C.parse_reply("1|1|oops").events, 0, "an unknown event is ignored")
end)

test("chatstrip: an empty room still has an eligible empty state", function()
  local st = C.build({ joined = true, status = "open", room = "atelier" })
  ok(st.on)
  eq(#st.lines, 0)
  ok(C.json(st):find('"lines":[]', 1, true))
end)

test("chatstrip: a room's covered flag is published to the page", function()
  local old_html5 = html5
  local old_mod = package.loaded["main.presence.here"]
  local calls = {}
  html5 = { run = function(js) calls[#calls + 1] = js end }
  package.loaded["main.presence.here"] = nil
  local H = require "main.presence.here"
  H.covered = true
  H.covered = false
  H.covered = nil
  eq(H.covered, nil)
  package.loaded["main.presence.here"] = old_mod
  html5 = old_html5
  eq(#calls, 3, "one page call per change")
  ok(calls[1]:find("__tmChatStripCovered=true", 1, true), "cover on")
  ok(calls[2]:find("__tmChatStripCovered=false", 1, true), "cover off")
  ok(calls[3]:find("__tmChatStripCovered=false", 1, true), "cover cleared")
end)

test("chatstrip and toolbar: a verified visitor's badge reaches the Online list and the chat lines", function()
  local Toolbar = require "lua.toolbar"
  local o = { web = true, joined = true, status = "open", me_verified = true,
    people = { { pid = "pid-alpha", name = "Fox", verified = true }, { pid = "pid-beta", name = "Owl" } },
    history = { { pid = "pid-alpha", name = "Fox", text = "hi", at = 1000, verified = true }, line("pid-beta", "Owl", "yo") } }
  local st = Toolbar.build(o)
  eq(st.me_verified, true); eq(st.chat.people[1].verified, true); eq(st.chat.people[2].verified, nil)
  local lines = Toolbar.chat_lines(st.chat, 4)
  eq(lines[1].verified, true); eq(lines[2].verified, nil)
  local js = Toolbar.json(st)
  ok(js:find('"me":{"kind":"","verified":true}', 1, true)); ok(js:find('"home":false,"verified":true}', 1, true))
  ok(js:find('"at":1000,"verified":true}', 1, true))
  o.people[1].verified = nil
  ok(Toolbar.build(o).sig ~= st.sig, "taking the badge off repaints")
end)

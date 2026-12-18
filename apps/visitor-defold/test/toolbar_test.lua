-- lua/toolbar.lua: the bar's state, JSON and page-event queue.
local T = require "lua.toolbar"

local function line(pid, name, text, at)
  return { pid = pid, name = name, text = text, at = at or 1000 }
end

test("toolbar: web only unless the room hides it", function()
  ok(T.visible({}))
  ok(T.visible({ web = true }))
  eq(T.visible({ web = false }), false)
  eq(T.visible({ hidden = true }), false)
end)

test("toolbar: the stamp chip is a real balance or an ellipsis until known", function()
  eq(T.stamps({ balance = 42 }), "42")
  eq(T.stamps({ balance = 0 }), "0")
  eq(T.stamps({ balance = 3.9 }), "3")
  eq(T.stamps({}), "...")
  eq(T.stamps({ guest = true }), "0", "a guest's known-empty purse is a number, not an ellipsis")
  eq(T.stamps({ balance = -4 }), "0")
end)

test("toolbar: the mail badge hides at zero and caps at two digits", function()
  local none = T.mail({ unopened = 0 })
  eq(none.show, false); eq(none.count, 0)
  local two = T.mail({ unopened = 2 })
  eq(two.show, true); eq(two.count, 2)
  eq(T.mail({ unopened = 300 }).count, 99)
end)

test("toolbar: chat keeps the strip's status, lines and people", function()
  local st = T.build({ joined = true, status = "waiting", room = "hall", here = 2,
    history = { line("pid-a", "Ada", "hello"), line("self", "Me", "hi") },
    people = { { pid = "pid-a", name = "Ada" } }, balance = 7, unopened = 1 })
  eq(st.on, true); eq(st.stamps, "7"); eq(st.mail.count, 1)
  eq(st.chat.state, "connecting"); eq(st.chat.notice, "Finding the other visitors…")
  eq(st.chat.ready, false); eq(st.chat.unread, 0)
  eq(#st.chat.lines, 2)
  local json = T.json(st)
  ok(json:find('"stamps":"7"', 1, true))
  ok(json:find('"mail":{"count":1,"show":true}', 1, true))
  ok(json:find('"notice":"Finding the other visitors…"', 1, true))
  ok(json:find('"state":"connecting"', 1, true))
  ok(json:find('"name":"You"', 1, true))
end)

test("toolbar: a guest keeps the chat log but gets the sign-in state instead of the input", function()
  local st = T.build({ joined = true, status = "open", guest = true, room = "hall",
    history = { line("pid-a", "Ada", "hello") }, balance = 3 })
  eq(st.chat.guest, true); eq(st.chat.state, "guest"); eq(st.chat.notice, ""); eq(st.chat.ready, false)
  eq(#st.chat.lines, 1, "the room's lines stay readable")
  local json = T.json(st)
  ok(json:find('"guest":true', 1, true))
  ok(json:find('"lines":[{"pid":"pid-a","name":"Ada","text":"hello"', 1, true))
  ok(T.build({ joined = true, status = "open", guest = true }).sig ~= T.build({ joined = true, status = "open" }).sig,
    "members and guests paint different chat")
end)

test("toolbar: the signature changes with the balance, mail and chat unread", function()
  local a = T.build({ joined = true, status = "open", balance = 1, unopened = 0, unread = 0 })
  local b = T.build({ joined = true, status = "open", balance = 2, unopened = 0, unread = 0 })
  local c = T.build({ joined = true, status = "open", balance = 1, unopened = 1, unread = 0 })
  local d = T.build({ joined = true, status = "open", balance = 1, unopened = 0, unread = 2 })
  ok(a.sig ~= b.sig); ok(a.sig ~= c.sig); ok(a.sig ~= d.sig)
  eq(T.build({ joined = true, status = "open", balance = 1, unopened = 0, unread = 0 }).sig, a.sig)
end)

test("toolbar: the Online tab gets each visitor's avatar and house, and the visitor's own kind", function()
  local st = T.build({ joined = true, status = "open", room = "hall", here = 3, me_kind = "otter",
    people = { { pid = "pid-a", name = "Ada", kind = "cat", home = "ada" }, { pid = "pid-b", name = "Bo" } } })
  local json = T.json(st)
  ok(json:find('{"pid":"pid-a","name":"Ada","muted":false,"kind":"cat","home":true}', 1, true), json)
  ok(json:find('{"pid":"pid-b","name":"Bo","muted":false,"kind":"","home":false}', 1, true), "no room, no house")
  ok(json:find('"me":{"kind":"otter"}', 1, true))
  ok(json:find('"quiet":false', 1, true))
  local moved = T.build({ joined = true, status = "open", room = "hall", here = 3, me_kind = "otter",
    people = { { pid = "pid-a", name = "Ada", kind = "bunny", home = "ada" }, { pid = "pid-b", name = "Bo" } } })
  ok(moved.sig ~= st.sig, "a changed look repaints the row")
  ok(T.build({ joined = true, status = "open", quiet = true }).sig ~= T.build({ joined = true, status = "open" }).sig,
    "a panel over the room hides the chat panel")
end)

test("toolbar: reply parsing decodes buttons, sends, focus and settings", function()
  local q = T.parse_reply("8|1|1:b:home|2:s:hi%20there|3:f:1|4:c|5:m|6:a|7:p:pid-a|8:v:pid%2Db")
  eq(q.seq, 8); eq(q.shown, true); eq(#q.events, 8)
  eq(q.events[8].kind, "v", "the Online tab's house asks to visit"); eq(q.events[8].arg, "pid-b")
  eq(q.events[1].kind, "b"); eq(q.events[1].arg, "home")
  eq(q.events[2].kind, "s"); eq(q.events[2].arg, "hi there")
  eq(q.events[3].kind, "f"); eq(q.events[3].focus, true)
  eq(q.events[4].kind, "c")
  eq(q.events[5].kind, "m")
  eq(q.events[6].kind, "a")
  eq(q.events[7].kind, "p"); eq(q.events[7].arg, "pid-a")
  local bad = T.parse_reply("nonsense")
  eq(bad.seq, 0); eq(#bad.events, 0)
end)

test("toolbar: the script writes the state and drains exactly one queue", function()
  local st = T.build({ joined = true, status = "open", balance = 4, unopened = 1,
    history = { line("self", "Me", "hello") }, room = "pond" })
  local js = T.script(st)
  ok(js:find("window.__tmToolbar=", 1, true))
  ok(js:find("window.__tmToolbarDraw", 1, true))
  ok(js:find("window.__tmToolbarInput", 1, true))
  ok(js:find('"room":"pond"', 1, true))
  ok(js:find("window.__tmToolbarOn===true", 1, true))
end)

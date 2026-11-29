local Chat = require "lua.presence_chat"
local Wire = require "lua.presence_wire"

test("presence chat: the notes for a message that was not sent are the web's", function()
  eq(Chat.NOTES.empty, "Type something first.")
  eq(Chat.NOTES.long, "Keep it to 100 characters.")
  eq(Chat.NOTES.contact, "Messages can't include links, emails or phone numbers.")
  eq(Chat.NOTES.blocked, "That message isn't allowed.")
  eq(Chat.NOTES["too-soon"], "One moment — that was quick.")
  eq(Chat.NOTES.closed, "There's nobody here to hear it right now.")
end)

test("presence chat: links, emails and phone numbers are refused before sending (messages.test.ts)", function()
  for _, text in ipairs({ "see example.com", "www.thing", "https://x", "mail me@here", "call 555 123 4567", "dm 5551234567", "my.site.art",
    "SEE EXAMPLE.COM", "(555) 123-4567" }) do
    eq(select(2, Wire.tidy(text)), "contact", text)
  end
  for _, text in ipairs({ "room 101, 2026", "e.g. the 3rd painting, 2 rooms down", "I love this one. The blues!", "the comet", "a.commons" }) do
    eq(Wire.tidy(text), text, text)
  end
  eq(Wire.tidy("a\nb\226\128\174c"), "a b c", "control and direction marks become spaces")
  eq(Wire.tidy("x\226\128\139y"), "x y", "zero-width space")
end)

test("presence chat: a room's history keeps 20 lines within half an hour, per room, oldest first", function()
  local saved = {}
  local s = Chat.store({ get = function() return nil end, set = function(k, v) saved[k] = v end })
  local t = 1764400000000
  for i = 1, 25 do s.append("hall-e0", { pid = "p" .. i, name = "N", text = "line " .. i, at = t + i }, t + i) end
  local h = s.read("hall-e0", t + 30)
  eq(#h, 20); eq(h[1].text, "line 6"); eq(h[20].text, "line 25")
  eq(#s.read("atelier", t), 0, "another room has its own")
  s.append("atelier", { pid = "self", name = "You", text = "hi", at = t }, t)
  eq(#s.read("hall-e0", t + 30), 20, "the hall's lines survive a visit to the atelier")
  eq(#s.read("hall-e0", t + 25 + Chat.WINDOW_MS + 1), 0, "older than half an hour is dropped")
  eq(saved["tiny:chat-history:atelier"], '[{"pid":"self","name":"You","text":"hi","at":1764400000000}]', "the web's key and JSON")
end)

test("presence chat: a stored history from earlier in the tab is read back and checked", function()
  local t = 1764400000000
  local stored = { { pid = "a", name = "Plum", text = "hello", at = t - 1000 }, { pid = "b", name = "x", text = "", at = t },
    { pid = "c", name = "Old", text = "gone", at = t - Chat.WINDOW_MS - 1 }, "junk" }
  local s = Chat.store({ get = function() return stored end, set = function() error("blocked") end })
  local h = s.read("hall-e0", t)
  eq(#h, 1); eq(h[1].name, "Plum")
  local after = s.append("hall-e0", { pid = "self", name = "You", text = "hi", at = t }, t)
  eq(#after, 2, "a refused setItem keeps the line in memory")
  eq(#s.read("hall-e0", t), 2)
end)

test("presence chat: muted chat or a muted visitor stays out of the list, our own lines never", function()
  local h = { { pid = "self", text = "a" }, { pid = "p1", text = "b" }, { pid = "p2", text = "c" } }
  eq(#Chat.shown(h, false, {}), 3)
  eq(#Chat.shown(h, false, { p1 = true }), 2)
  local m = Chat.shown(h, true, {})
  eq(#m, 1); eq(m[1].pid, "self")
end)

test("presence chat: arrivals are announced when the view was empty, at most every 30 s", function()
  local a = { last = 0, at = -math.huge }
  eq(Chat.arrivals(a, 0, 0), nil)
  eq(Chat.arrivals(a, 1, 1), "Another visitor is here.")
  eq(Chat.arrivals(a, 2, 2), nil, "more arriving into company is quiet")
  eq(Chat.arrivals(a, 0, 3), nil)
  eq(Chat.arrivals(a, 3, 20), nil, "too soon after the last")
  eq(Chat.arrivals(a, 0, 25), nil)
  eq(Chat.arrivals(a, 3, 32), "3 other visitors are here.")
end)

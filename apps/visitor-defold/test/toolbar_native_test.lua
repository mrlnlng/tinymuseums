-- The native toolbar pill (top right): lua/toolbar.lua's state -> control mapping and main/presence/chat.lua's
-- one press dispatch. Both are pure/plain-Lua enough to exercise here; the GUI itself is Defold-only.
local T = require "lua.toolbar"

local function ids(list)
  local out = {}
  for i, b in ipairs(list) do out[i] = b.id end
  return table.concat(out, ",")
end

test("toolbar native: the state maps to Percy's mail and the bar's controls", function()
  local st = T.build({ joined = true, status = "open", balance = 12, unopened = 2 })
  local list = T.buttons(st)
  eq(#list, 7)
  eq(ids(list), "mail,map,home,backpack,camera,settings,stamps", "the owner's pill order: five buttons, then the stamps")
  eq(list[1].slot, "corner"); eq(list[1].kind, "mail")
  eq(list[1].badge, true, "an unopened letter shows the badge")
  eq(list[1].count, 2)
  eq(list[7].kind, "chip", "the stamp count closes the pill")
  for i = 2, 6 do eq(list[i].kind, "button", list[i].id) end
  for i = 2, 7 do
    eq(list[i].slot, "bar", list[i].id)
    eq(list[i].on, true, list[i].id)
  end
end)

test("toolbar native: a hidden bar paints no controls and no badge", function()
  local st = T.build({ joined = true, status = "open", balance = 12, unopened = 2, hidden = true })
  eq(st.on, false)
  local list = T.buttons(st)
  eq(#list, 7)
  for _, b in ipairs(list) do
    eq(b.on, false, b.id)
    if b.id == "mail" then eq(b.badge, false, "the badge goes with the bar") end
  end
  local none = T.buttons({ on = false })
  eq(none[1].badge, false)
  eq(none[2].on, false)
end)

-- main/presence/chat.lua unmodified requires Defold's globals at load; stub the little it touches and
-- restore both package.loaded and the globals after the test, so the rest of the suite is untouched.
local function with_chat(fn)
  local names = {
    "main.presence.chat", "main.presence.here", "main.presence.history", "main.session", "lua.overlays",
  }
  local loaded = {}
  for _, name in ipairs(names) do loaded[name] = package.loaded[name]; package.loaded[name] = nil end
  local saved = {
    sys = rawget(_G, "sys"), vmath = rawget(_G, "vmath"), html5 = rawget(_G, "html5"),
    window = rawget(_G, "window"), hash = rawget(_G, "hash"), print = rawget(_G, "print"),
    msg = rawget(_G, "msg"), package = rawget(_G, "package"),
  }
  _G.sys = {
    get_config_int = function() return 0 end,
    get_save_file = function() return "/tmp/tm-toolbar-test" end,
    get_sys_info = function() return { system_name = "Linux" } end,
  }
  _G.vmath = { vector4 = function(x, y, z, w) return { x = x, y = y, z = z, w = w } end }
  _G.html5 = nil
  _G.window = nil
  _G.hash = function(s) return s end
  _G.print = function() end
  local posts = {}
  _G.msg = { post = function(url, id, data) posts[#posts + 1] = { url = url, id = id, data = data } end }
  local ok, err = pcall(function()
    local Chat = require "main.presence.chat"
    local Here = require "main.presence.here"
    local Session = require "main.session"
    local Overlays = require "lua.overlays"
    Overlays.open = {}
    fn(Chat, Here, Session, Overlays, posts)
  end)
  for _, name in ipairs(names) do package.loaded[name] = loaded[name] end
  _G.sys, _G.vmath, _G.html5, _G.window, _G.hash = saved.sys, saved.vmath, saved.html5, saved.window, saved.hash
  _G.print, _G.msg = saved.print, saved.msg
  if not ok then error(err, 0) end
end

test("toolbar native: presses take the page's one dispatch", function()
  with_chat(function(Chat, Here, Session, Overlays, posts)
    Here.covered, Here.joined, Here.room = false, false, nil
    Session.room, Session.landing, Session.in_own_room = "hall", false, false
    local function clear() for i = #posts, 1, -1 do posts[i] = nil end end
    local function press(id) clear(); Chat.press_button(id); return posts end

    local p = press("home")
    eq(#p, 1); eq(p[1].url, "bootstrap:/home#home"); eq(p[1].id, "go_home")
    Session.in_own_room = true
    eq(#press("home"), 0, "the house does nothing in the visitor's own room")
    Session.in_own_room = false

    p = press("settings")
    eq(#p, 1); eq(p[1].url, "bootstrap:/hud#hud"); eq(p[1].id, "toolbar_settings")

    p = press("mail")
    eq(#p, 1); eq(p[1].url, "bootstrap:/letters#letters"); eq(p[1].id, "open")
    Session.in_own_room = true
    p = press("mail")
    eq(#p, 1); eq(p[1].url, "controls#decor"); eq(p[1].id, "letter")
    Session.in_own_room = false

    p = press("backpack")
    eq(#p, 1); eq(p[1].url, "bootstrap:/backpack#backpack"); eq(p[1].id, "toolbar_backpack")
    p = press("map")
    eq(#p, 1); eq(p[1].url, "bootstrap:/museum_map#museum_map"); eq(p[1].id, "toolbar_map")
    p = press("camera")
    eq(#p, 1); eq(p[1].url, "bootstrap:/museum_camera#museum_camera"); eq(p[1].id, "toolbar_camera")
    p = press("signin")
    eq(#p, 1); eq(p[1].url, "bootstrap:/sheets#sheets"); eq(p[1].id, "open")
    eq(p[1].data.sheet, "account"); eq(p[1].data.mode, "sign-in")
    eq(#press("chat"), 0, "chat is the panel under the pill, not a bar press")

    Here.covered = true
    eq(#press("map"), 0, "a press after the bar stood down goes nowhere")
    Here.covered = false
  end)
end)

test("toolbar native: the native frame posts the same state and only when it changes", function()
  with_chat(function(Chat, Here, Session, Overlays, posts)
    Here.covered, Here.joined, Here.room, Here.status = false, false, nil, "idle"
    Here.here, Here.people = 1, {}
    Session.room, Session.landing, Session.room_slug = "hall", false, "hall"
    Session.wallet, Session.letters = { balance = 42 }, nil
    local c = { chat_muted = false, muted = {}, chat_expanded = false, chat_focused = false,
      strip_ack = 0, strip_note_id = 0 }
    Chat.update_strip(c)
    eq(#posts, 1)
    eq(posts[1].url, "bootstrap:/toolbar#toolbar")
    eq(posts[1].id, "state")
    eq(posts[1].data.on, true)
    eq(posts[1].data.stamps, "42")
    eq(posts[1].data.mail.show, false)
    eq(posts[1].data.chat.state, "connecting")
    Chat.update_strip(c)
    eq(#posts, 1, "the same picture posts nothing new")
    Here.covered = true
    Chat.update_strip(c)
    eq(#posts, 2)
    eq(posts[2].data.on, false, "a covering panel stands the native bar down")
    Here.covered = false
    -- The GUI polls this too when the room's presence has already left (the landing page).
    eq(type(Chat.toolbar_hidden), "function")
    eq(Chat.toolbar_hidden(), false)
    Session.room = "landing"
    eq(Chat.toolbar_hidden(), true, "the landing page owns the stage")
    Session.room = "hall"
  end)
end)

test("toolbar native: the chat tab marks lines read without freezing the room; focus does; a house asks for the card", function()
  with_chat(function(Chat, Here, Session, Overlays, posts)
    Here.covered, Here.joined, Here.room, Here.status = false, false, nil, "idle"
    Here.here, Here.people = 1, {}
    Session.room, Session.landing, Session.room_slug = "hall", false, "hall"
    local c = { chat_muted = false, muted = {}, chat_expanded = false, chat_focused = false,
      strip_ack = 0, strip_note_id = 0 }
    Here.strip_chat = c
    Overlays.set_chat(false)
    Chat.queue_strip_event({ kind = "e" })
    Chat.update_strip(c)
    eq(c.chat_expanded, true, "the Chat tab is showing")
    eq(Overlays.chat, nil, "an open panel keeps the visitor walking")
    Chat.queue_strip_event({ kind = "f", focus = true })
    Chat.update_strip(c)
    eq(Overlays.chat, true, "typing holds the room's keys")
    Chat.queue_strip_event({ kind = "f", focus = false })
    Chat.queue_strip_event({ kind = "c" })
    Chat.update_strip(c)
    eq(Overlays.chat, nil); eq(c.chat_expanded, false)
    Chat.queue_strip_event({ kind = "v", arg = "pid-a" })
    Chat.update_strip(c)
    eq(Here.card_request, "pid-a", "presence.gui_script shows that visitor's card")
    Here.card_request, Here.strip_chat = nil, nil
  end)
end)

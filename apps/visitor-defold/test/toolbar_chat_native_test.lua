-- The native toolbar's chat: lua/toolbar.lua's pill/list state and main/presence/chat.lua's one event
-- bridge (the installed app's GUI queues typing/send/expand/focus; update_strip drains it through the
-- same handlers the page's queue uses). The GUI itself is Defold-only; the state and send path are not.
local T = require "lua.toolbar"
local ChatRules = require "lua.presence_chat"

local function line(pid, name, text, at)
  return { pid = pid, name = name, text = text, at = at or 1000 }
end

test("toolbar chat native: the pill shows the notice, a guest sign-in and the live draft", function()
  local connecting = T.build({ joined = true, status = "waiting" })
  local pill = T.chat_pill(connecting.chat)
  eq(pill.text, "Finding the other visitors…")
  eq(pill.notice, true)
  eq(pill.disabled, true)

  local guest = T.build({ joined = true, status = "open", guest = true })
  pill = T.chat_pill(guest.chat)
  eq(pill.text, "Sign in to chat")
  eq(pill.signin, true)

  local ready = T.build({ joined = true, status = "open" })
  pill = T.chat_pill(ready.chat)
  eq(pill.text, T.CHAT_PLACEHOLDER)
  eq(pill.placeholder, true)
  eq(pill.disabled, nil)

  eq(T.chat_pill({ ready = true, draft = "Half a th" }).text, "Half a th", "typing replaces the placeholder")
  eq(T.chat_pill({ ready = true, draft = "" }).text, T.CHAT_PLACEHOLDER)
  eq(T.chat_pill({ ready = true, notice = "Chat is muted" }).text, "Chat is muted")
end)

test("toolbar chat native: the opened list is the last four lines, oldest first", function()
  local st = T.build({ joined = true, status = "open", unread = 3, expanded = true, focused = true,
    history = {
      line("pid-1", "Ada", "one", 1),
      line("pid-2", "Bob", "two", 2),
      line("pid-1", "Ada", "three", 3),
      line("self", "Me", "four", 4),
      line("pid-2", "Bob", "five", 5),
    } })
  eq(st.chat.expanded, true)
  eq(st.chat.focused, true)
  eq(T.chat_unread(st.chat), 3)
  local lines = T.chat_lines(st.chat, 4)
  eq(#lines, 4)
  eq(lines[1].text, "Bob: two")
  eq(lines[2].text, "Ada: three")
  eq(lines[3].text, "You: four", "your own line is always You")
  eq(lines[4].text, "Bob: five")
  eq(lines[3].me, true)
  eq(#T.chat_lines(st.chat, 2), 2, "the newest lines win")
  eq(T.chat_unread({ unread = 300 }), 99)
  eq(T.chat_unread({}), 0)
end)

test("toolbar chat native: a draft is part of the one state and changes its signature", function()
  local a = T.build({ joined = true, status = "open", draft = "Half a th" })
  eq(a.chat.draft, "Half a th")
  local b = T.build({ joined = true, status = "open", draft = "Half a thi" })
  ok(a.sig ~= b.sig, "typing repaints the installed app's pill")
  ok(T.json(a):find('"draft":"Half a th"', 1, true), "the state carries the draft")
  eq(T.build({ joined = true, status = "open" }).chat.draft, "")
end)

-- main/presence/chat.lua needs some Defold globals at load; stub the little it touches and restore
-- both package.loaded and the globals, as test/toolbar_native_test.lua does.
local function with_chat(fn)
  local names = {
    "main.presence.chat", "main.presence.here", "main.presence.history", "main.session", "lua.overlays",
  }
  local loaded = {}
  for _, name in ipairs(names) do loaded[name] = package.loaded[name]; package.loaded[name] = nil end
  local saved = {
    sys = rawget(_G, "sys"), vmath = rawget(_G, "vmath"), html5 = rawget(_G, "html5"),
    window = rawget(_G, "window"), hash = rawget(_G, "hash"), print = rawget(_G, "print"),
    msg = rawget(_G, "msg"), socket = rawget(_G, "socket"), package = rawget(_G, "package"),
  }
  _G.sys = {
    get_config_int = function() return 0 end,
    get_save_file = function() return "/tmp/tm-toolbar-chat-test" end,
    get_sys_info = function() return { system_name = "Linux" } end,
    load = function() return {} end,
    save = function() end,
  }
  _G.vmath = { vector4 = function(x, y, z, w) return { x = x, y = y, z = z, w = w } end }
  _G.html5 = nil
  _G.window = nil
  _G.hash = function(s) return s end
  _G.print = function() end
  _G.socket = { gettime = function() return 1000 end }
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
  _G.print, _G.msg, _G.socket = saved.print, saved.msg, saved.socket
  if not ok then error(err, 0) end
end

local function state_post(posts)
  for i = #posts, 1, -1 do
    local p = posts[i]
    if p.url == "bootstrap:/toolbar#toolbar" and p.id == "state" then return p end
  end
end

local function room_ready(Here, Session)
  Here.covered, Here.joined, Here.room, Here.status = false, true, "hall", "open"
  Here.here, Here.people = 1, {}
  Session.room, Session.landing, Session.room_slug = "hall", false, "hall"
end

test("toolbar chat native: typed text and Send reach the room through the one say path", function()
  with_chat(function(Chat, Here, Session, Overlays, posts)
    room_ready(Here, Session)
    local said = {}
    Here.say = function(text) said[#said + 1] = text; return text end
    local c = { value = "", chat_muted = false, muted = {}, chat_expanded = true, chat_focused = true,
      strip_ack = 0, strip_note_id = 0 }
    Here.strip_chat = c

    ok(Chat.queue_strip_event({ kind = "t", edit = "text", text = "Hello" }))
    ok(Chat.queue_strip_event({ kind = "t", edit = "backspace" }))
    ok(Chat.queue_strip_event({ kind = "t", edit = "text", text = "!" }))
    ok(Chat.queue_strip_event({ kind = "s", text = "Hello!" }))
    Chat.update_strip(c)

    eq(#said, 1)
    eq(said[1], "Hello!")
    eq(c.value, "", "a sent draft is emptied")
    eq(c.strip_ack, 4)
    eq(c.strip_note_id, 0)
    local posted = state_post(posts)
    ok(posted, "the one changed state is posted back to the native bar")
    eq(posted.data.chat.draft, "")
    eq(posted.data.chat.ack, 4)
    eq(posted.data.chat.expanded, true)
    eq(posted.data.chat.focused, true)
  end)
end)

test("toolbar chat native: a refused send keeps the draft and shows the room's note", function()
  with_chat(function(Chat, Here, Session, Overlays, posts)
    room_ready(Here, Session)
    Here.say = function() return nil, "closed" end
    local c = { value = "Hello", chat_muted = false, muted = {}, chat_expanded = true, chat_focused = true,
      strip_ack = 0, strip_note_id = 0 }
    Here.strip_chat = c

    Chat.queue_strip_event({ kind = "s", text = "Hello" })
    Chat.update_strip(c)

    eq(c.strip_ack, 0)
    eq(c.strip_note_id, 1)
    eq(c.said_note, ChatRules.NOTES.closed)
    eq(c.value, "Hello", "the refused text stays in the box")
    local posted = state_post(posts)
    ok(posted, "the refused state is posted back to the native bar")
    eq(posted.data.chat.draft, "Hello")
    eq(posted.data.chat.refused, 1)
    eq(posted.data.chat.note, ChatRules.NOTES.closed)
  end)
end)

test("toolbar chat native: a tap off the text field, or Send, puts the keyboard away", function()
  with_chat(function(Chat, Here, Session)
    room_ready(Here, Session)
    Here.say = function(text) return text end
    local saved_gui = rawget(_G, "gui")
    local hidden = 0
    local over -- the node the next press lands on
    _G.gui = {
      is_enabled = function() return true end,
      pick_node = function(n) return n == over or n == "panel" end,
      hide_keyboard = function() hidden = hidden + 1 end,
      show_keyboard = function() end,
      KEYBOARD_TYPE_DEFAULT = 0,
    }
    local ok2, err = pcall(function()
      local btn = { name = "button" }
      local function fresh()
        return { button = btn, panel = "panel", field = "field", send = "send", mute_all = "mute", switch = "switch",
          signin_button = "signin", people = {}, people_pids = {}, muted = {}, open = true, focus = true,
          typing = true, value = "hi", panel_nodes = {} }
      end
      local PRESS = _G.hash("press")
      local function tap2(c, node, release_node)
        over = node
        Chat.input(c, PRESS, { pressed = true, x = 1, y = 1 })
        over = release_node
        if release_node == nil then over = node end
        Chat.input(c, PRESS, { released = true, x = 1, y = 1 })
      end
      local c = fresh()
      tap2(c, "field", "field")
      eq(hidden, 0, "the field keeps the keyboard")
      eq(c.focus, true)
      for _, node in ipairs({ "mute", "switch", "signin", "panel" }) do
        c = fresh(); hidden = 0
        tap2(c, node, node)
        eq(hidden, 1, node .. " hides the keyboard")
        eq(c.focus, false)
        eq(c.typing, false)
      end
      c = fresh(); hidden = 0
      over = "mute"
      Chat.input(c, PRESS, { pressed = true, x = 1, y = 1 })
      local pn = _G.gui.pick_node
      _G.gui.pick_node = function() return false end -- the finger has left the panel
      Chat.input(c, PRESS, { released = true, x = 1, y = 1 })
      _G.gui.pick_node = pn
      eq(hidden, 1, "a press released off the panel still hides it")
      c = fresh(); hidden = 0
      Chat.submit(c)
      ok(hidden >= 1, "submit hides the keyboard")
      eq(c.focus, false)
    end)
    _G.gui = saved_gui
    if not ok2 then error(err, 0) end
  end)
end)

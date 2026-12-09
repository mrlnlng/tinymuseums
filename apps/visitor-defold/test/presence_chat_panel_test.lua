-- main/presence/chat.lua: the native panel's guest rule. Guests get the sign-in pill and Submit does
-- nothing; a member's panel keeps the text box and send path.
package.path = "./?.lua;" .. package.path

local function with_panel(fn)
  local names = {
    "main.presence.here", "main.presence.history", "lua.presence_chat", "lua.toolbar",
    "lua.letters", "lua.text_input", "lua.presence_wire", "lua.screen", "main.session",
    "main.account", "lua.overlays",
  }
  local saved = {}
  for _, name in ipairs(names) do saved[name] = package.loaded[name]; package.loaded[name] = nil end
  local session = { guest = function() return false end }
  local account = { version = 0 }
  package.loaded["main.presence.here"] = {}
  package.loaded["main.presence.history"] = { read = function() return {} end, now = function() return 0 end }
  package.loaded["lua.presence_chat"] = { NOTES = {}, shown = function() return {} end }
  package.loaded["lua.toolbar"] = {}
  package.loaded["lua.letters"] = {}
  package.loaded["lua.text_input"] = {}
  package.loaded["lua.presence_wire"] = { MESSAGE_MAX = 100, quote = function(s) return '"' .. s .. '"' end }
  package.loaded["lua.screen"] = {}
  package.loaded["main.session"] = session
  package.loaded["main.account"] = account
  package.loaded["lua.overlays"] = { set_chat = function() end }

  local env = setmetatable({}, { __index = _G })
  env.sys = { get_save_file = function() return "presence-save" end, load = function() return {} end, save = function() end }
  env.vmath = {
    vector3 = function(x, y, z) return { x = x or 0, y = y or 0, z = z or 0 } end,
    vector4 = function(x, y, z, w) return { x = x or 0, y = y or 0, z = z or 0, w = w or 0 } end,
  }
  env.msg = { post = function() end }
  env.hash = function(s) return "hash:" .. s end
  env.html5 = nil
  env.print = function() end

  local chunk = assert(loadfile("main/presence/chat.lua"))
  setfenv(chunk, env)
  local M = chunk()

  local ok, err = pcall(fn, M, env, session, account)
  for _, name in ipairs(names) do package.loaded[name] = saved[name] end
  if not ok then error(err, 0) end
end

test("presence panel: guest means the sign-in pill, and Submit cannot send", function()
  with_panel(function(M, env, session)
    eq(M.guest(), false, "a member keeps the text box")
    session.guest = function() return true end
    eq(M.guest(), true, "a guest gets the sign-in state")

    local said = 0
    package.loaded["main.presence.here"].say = function() said = said + 1; return "hi" end
    M.submit({})
    eq(said, 0, "a guest's Submit is inert")
    session.guest = function() return false end
    M.submit({ value = "hi", chat_muted = true })
    eq(said, 1, "a member's Submit still reaches the room")
  end)
end)

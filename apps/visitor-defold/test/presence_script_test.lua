-- main/presence/presence.script: a sign-in or sign-out while a room is open must ask for a fresh
-- ticket, because the old one still says guest (or member) and the room enforces chat from it.
package.path = "./?.lua;" .. package.path

local function with_presence(fn)
  local names = {
    "lua.presence", "lua.presence_wire", "main.presence.socket", "main.presence.figure",
    "main.presence.here", "main.presence.chat", "main.session", "main.site", "main.account",
    "main.presence.history", "main.presence.page", "lua.presence_chat",
  }
  local saved = {}
  for _, name in ipairs(names) do
    saved[name] = package.loaded[name]
    package.loaded[name] = nil
  end
  local account = { version = 0, token = nil }
  package.loaded["lua.presence"] = { new = function() return nil end }
  package.loaded["lua.presence_wire"] = { valid_base = function() return true end }
  package.loaded["main.presence.socket"] = { poll = function() end, connect = function() end }
  package.loaded["main.presence.figure"] = {}
  package.loaded["main.presence.here"] = {}
  package.loaded["main.presence.chat"] = { update_strip = function() end }
  package.loaded["main.session"] = { gen = 0, guest = function() return true end }
  package.loaded["main.site"] = { base = function() return nil end }
  package.loaded["main.account"] = account
  package.loaded["main.presence.history"] = { now = function() return 0 end, append = function() end }
  package.loaded["main.presence.page"] = {
    install = function() end, poll = function() end, visible = function() return true end,
    active = function() return true end, announce = function() end,
  }
  package.loaded["lua.presence_chat"] = { arrivals = function() return nil end }

  local env = setmetatable({}, { __index = _G })
  env.sys = {
    get_save_file = function() return "presence-save" end,
    load = function() return {} end, save = function() end, get_config_int = function() return 0 end,
  }
  env.socket = { gettime = function() return 1 end }
  env.msg = { post = function() end }
  env.hash = function(s) return "hash:" .. s end
  env.html5 = nil
  env.print = function() end

  local chunk = assert(loadfile("main/presence/presence.script"))
  setfenv(chunk, env)
  local ok, err = pcall(function()
    chunk()
    fn(env, account)
  end)
  for _, name in ipairs(names) do package.loaded[name] = saved[name] end
  if not ok then error(err, 0) end
end

test("presence script: an account change reconnects once, with a fresh ticket", function()
  with_presence(function(env, account)
    local self = {}
    env.init(self)
    local reconnects = 0
    self.presence = {
      status = "open", pid = "pid-12345678", reconnect = function() reconnects = reconnects + 1 end,
      tick = function() end, visitors = function() return {} end,
    }
    self.account_version = account.version
    env.update(self, 1 / 60)
    eq(reconnects, 0, "an unchanged account keeps the ticket")

    account.version = account.version + 1
    env.update(self, 1 / 60)
    eq(reconnects, 1, "signing in asks for a member ticket")
    env.update(self, 1 / 60)
    eq(reconnects, 1, "the new version is only used once")

    account.version = account.version + 1
    env.update(self, 1 / 60)
    eq(reconnects, 2, "signing out asks for a guest ticket")
  end)
end)

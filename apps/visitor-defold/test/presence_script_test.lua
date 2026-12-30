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

test("hall presence: walk smoothly, snap across a portal and stop at the wall", function()
  with_presence(function(env, account)
    local Plan = require "lua.hall_plan"
    local view = require "lua.hall_view"
    local before = view.plan
    local plan = Plan.new { slots = 26, doors = 0 }
    view.plan = plan
    local here = require "main.presence.here"
    local figure = require "main.presence.figure"
    local peers = require("lua.presence_peers").new()
    local now, pose = 0, nil
    local self = {}
    env.init(self)
    require("main.session").room = "hall"
    here.self, here.figure = { x = 0, y = 0 }, { height = 1.36, z = Plan.z(0) }
    figure.new = function() return {} end
    figure.dress = function() end
    figure.delete = function() end
    figure.pose = function(_, _, v, b, z)
      pose = { x = v.x, y = b.centerY - b.height / 2, z = z }
      return true
    end
    self.account_version = account.version
    self.presence = { status = "open", peers = peers, tick = function() end,
      visitors = function() return peers:visitors(now) end }
    local function send(seq, x, y, vx)
      peers:heard({ pid = "visitor", seq = seq, x = x, y = y, vx = vx or 0, facing = 1,
        name = "Guest", look = { kind = "bunny" } }, now)
    end
    local function draw(t)
      now, pose = t, nil
      env.update(self, 1 / 60)
      return assert(pose)
    end
    local great, green = plan.rooms[2], plan.rooms[3]
    send(1, great.x0 + 2, 0)
    now = 0.2
    send(2, great.x0 + 3, 0)
    near(draw(0.3).x, great.x0 + 2.5)
    send(3, green.x0 + 3, 0)
    near(draw(0.31).x, green.x0 + 3)
    local at = plan.stances[7]
    send(4, at.x, at.y)
    local loft = draw(0.32)
    near(loft.y, at.y)
    ok(math.abs(loft.z - Plan.z(at.y)) < 0.03)
    peers:clear()
    send(1, at.x, 0)
    local below = draw(0.33)
    near(below.y, 0)
    ok(below.z > loft.z)
    send(2, green.x1 - 0.5, 0, 8)
    ok(draw(1).x <= green.x1)
    view.plan = before
  end)
end)

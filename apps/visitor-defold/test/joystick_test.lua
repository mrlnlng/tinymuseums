-- lua/joystick.lua: the page -> Traversal bridge for both joystick shells (the sideways-phone
-- sidebar and the tablet/iPad/native overlay; the page shares window.__tmJoystick for both).
-- Pure Lua: html5.run is stubbed, so no engine and no browser is involved.
local J = require "lua.joystick"
local Overlays = require "lua.overlays"

local function stub(reply)
  local had = html5
  local state = { reply = reply or "0.000 0 0", calls = {} }
  _G.html5 = {
    run = function(js)
      state.calls[#state.calls + 1] = js
      if js:find("__tmJoystick", 1, true) then return state.reply end
      if js:find("__tmWalkable=", 1, true) then state.walkable = js; return "" end
      if js:find("__tmButtons=", 1, true) then state.buttons = js; return "" end
      if js:find("__tmWalk=", 1, true) then state.walk = js; return "" end
      return ""
    end,
  }
  return state, had
end

local function restore(had) _G.html5 = had end

local function traversal()
  return {
    analog_x = 0, jumps = 0,
    analog = function(self, v) self.analog_x = v end,
    jump = function(self) self.jumps = self.jumps + 1 end,
  }
end

test("joystick: read parses the analog value, the held flag and the jump counter", function()
  local state, had = stub("-0.500 1 7")
  local x, active, seq = J.read()
  restore(had)
  eq(x, -0.5, "x")
  eq(active, true, "active")
  eq(seq, 7, "seq")
  ok(state.calls[1]:find("__tmJoystick", 1, true), "reads the page's shared joystick object")
end)

test("joystick: read and apply carry the vertical axis for rooms with depth", function()
  local _, had = stub("0.250 1 2 -0.750")
  local x, active, seq, y = J.read()
  eq(x, 0.25); eq(active, true); eq(seq, 2); eq(y, -0.75, "y (screen down positive)")
  local t = traversal()
  J.apply(t, true)
  near(t.analog_y, -0.75, 1e-9, "apply stores y for the pond's depth walk")
  J.apply(t, false)
  eq(t.analog_y, 0, "not walkable stops the depth walk too")
  restore(had)
end)

test("joystick: read rejects a missing/malformed page value instead of walking", function()
  local had = html5
  html5 = nil
  local x, active, seq = J.read()
  eq(x, 0); eq(active, false); eq(seq, 0)
  html5 = { run = function() return "not-a-joystick" end }
  x, active, seq = J.read()
  eq(x, 0); eq(active, false); eq(seq, 0)
  restore(had)
end)

test("joystick: apply feeds Traversal, queues one jump per page tap and stops when not walkable", function()
  local state, had = stub("-0.500 1 3")
  local t = traversal()
  J.apply(t, true)
  near(t.analog_x, -0.5, 1e-9, "analog walk")
  eq(t.jumps, 1, "one jump for the page's tap")
  eq(state.walkable ~= nil, true, "publishes the walkable heartbeat")
  ok(state.walkable:find("__tmWalkable=true", 1, true), "true while the room walks")

  -- The same seq is consumed once; a later frame must not jump again.
  J.apply(t, true)
  eq(t.jumps, 1, "same tap is not replayed")
  state.reply = "-0.500 1 4"
  J.apply(t, true)
  eq(t.jumps, 2, "a new page tap queues another jump")

  -- An overlay/chat/settings makes the room stand still: zero analog and no jump.
  t.analog_x, t.jumps = 1, 0
  J.apply(t, false)
  eq(t.analog_x, 0, "not walkable publishes centred")
  eq(t.jumps, 0, "not walkable does not jump")
  ok(state.walkable:find("__tmWalkable=false", 1, true), "false under the overlay")
  restore(had)
end)

test("joystick: an open chat forces walkable false even if the call site forgot", function()
  local state, had = stub("0.800 1 1")
  local t = traversal()
  -- Prime a true heartbeat first, so the chat change is the write we assert on.
  J.apply(t, true)
  t.analog_x, t.jumps = 0, 0
  Overlays.set_chat(true)
  J.apply(t, true)
  Overlays.set_chat(false)
  restore(had)
  eq(t.analog_x, 0, "chat keeps the character still")
  eq(t.jumps, 0, "and swallows a held joystick's jump")
  ok(state.walkable:find("__tmWalkable=false", 1, true), "chat publishes not-walkable")
end)

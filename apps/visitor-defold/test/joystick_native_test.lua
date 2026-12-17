-- lua/joystick.lua's native path: the installed app's stick (main/gui/joystick.gui_script) reports
-- touches to the module, and the module hands Traversal the same analog x/y and tap-to-jump as the
-- page path. Pure Lua: html5 is nil and no engine GUI is involved.
--
-- Extends test/joystick_test.lua, which still covers the page path with html5 stubbed; this file must
-- leave the shared module state clean so that test (and the rest of the suite) sees a fresh page.
local J = require "lua.joystick"
local Overlays = require "lua.overlays"

local function traversal()
  return {
    analog_x = 0, analog_y = 0, jumps = 0,
    analog = function(self, v) self.analog_x = v end,
    jump = function(self) self.jumps = self.jumps + 1 end,
  }
end

-- Run a test with html5 absent (the installed app). Always restore the global and the module state,
-- even when an assertion throws, so test/joystick_test.lua's html5=nil case starts from zeros.
local function nativetest(fn)
  local had = rawget(_G, "html5")
  _G.html5 = nil
  J.native_reset(true)
  local ok, err = pcall(fn)
  J.native_reset(true)
  _G.html5 = had
  if not ok then error(err, 0) end
end

-- The overlay table is shared across test files; keep this test's walkable assertions independent of
-- whatever another file left open, and put it back afterwards.
local function clean_overlays(fn)
  local open, hud, chat = Overlays.open, Overlays.hud_panel, Overlays.chat
  Overlays.open, Overlays.hud_panel, Overlays.chat = {}, nil, nil
  local ok, err = pcall(fn)
  Overlays.open, Overlays.hud_panel, Overlays.chat = open, hud, chat
  if not ok then error(err, 0) end
end

test("joystick native: the web's scaled radial dead zone maps a drag to analog -1..1", function()
  local x, y = J.analog(100, 0, 100)
  near(x, 1); near(y, 0, 1e-12, "a full right drag is +1")
  x, y = J.analog(0, 100, 100)
  near(x, 0); near(y, 1)
  x, y = J.analog(6, 0, 100)
  eq(x, 0); eq(y, 0, "inside the 12% dead zone the stick is centred")
  x, y = J.analog(12, 0, 100)
  eq(x, 0); eq(y, 0, "the dead zone's edge is still centred")
  x, y = J.analog(13, 0, 100)
  ok(x > 0 and x < 0.02, "just past the dead zone grows smoothly from 0")
  x, y = J.analog(100, 100, 100)
  near(math.sqrt(x * x + y * y), 1, 1e-9, "the rim reaches magnitude 1")
end)

test("joystick native: only the visible left-hand disc captures touches above the toolbar", function()
  for _, screen in ipairs({
    { css_w = 195, css_h = 422, panel_boost = 2, safe = { left = 0, bottom = 16 } },
    { css_w = 422, css_h = 195, panel_boost = 2, safe = { left = 24, bottom = 9 } },
  }) do
    local toolbar = screen.css_h - 55
    local pad = J.native_pad(screen, toolbar)
    ok(J.native_pad_hit(pad, pad.cx, pad.cy))
    ok(not J.native_pad_hit(pad, screen.css_w - 24, screen.css_h - 110), "bottom-right room controls stay free")
    ok(not J.native_pad_hit(pad, pad.cx, toolbar), "the toolbar stays free")
    local corner = pad.base * 0.48
    ok(not J.native_pad_hit(pad, pad.cx + corner, pad.cy + corner), "the clear corners around the disc stay free")
  end
end)

test("joystick native: begin/drag keeps its own finger, clamps to travel and release returns 0", function()
  nativetest(function()
    ok(J.native_begin(7, 100, 100, 100, 100, 40), "claim a finger on the base centre")
    local x, active, seq, y = J.read()
    eq(active, true); eq(x, 0); eq(y, 0)
    local _, _, _, id = J.native_state(); eq(id, 7)
    ok(J.native_move(7, 140, 100))
    x, active, seq, y = J.read(); near(x, 1); near(y, 0, 1e-9)
    local _, _, _, _, dx = J.native_state(); near(dx, 40)
    ok(J.native_move(7, 500, 100))
    _, _, _, _, dx = J.native_state(); near(dx, 40, 1e-9, "the knob clamps to the travel radius")
    -- A second thumb can neither drag nor release the stick.
    ok(not J.native_move(8, 100, 60), "another id cannot move it")
    ok(not J.native_end(8), "another id cannot release it")
    eq(J.native_active(), true)
    x, active, seq, y = J.read(); near(x, 1)
    ok(J.native_end(7))
    x, active, seq, y = J.read(); eq(x, 0); eq(active, false, "release centres and lets go")
  end)
end)

test("joystick native: vertical drag walks depth and a nudge inside the dead zone stays still", function()
  nativetest(function()
    J.native_begin(3, 100, 100, 100, 100, 50) -- dead zone = 6
    J.native_move(3, 104, 100)
    local x, active, seq, y = J.read()
    eq(active, true); eq(x, 0); eq(y, 0, "inside the dead zone")
    J.native_move(3, 100, 140)
    x, active, seq, y = J.read(); eq(x, 0); near(y, (40 - 6) / (50 - 6), 1e-9, "screen-down y past the dead zone")
    J.native_reset()
  end)
end)

test("joystick native: one jump per second-finger tap, applied once like the page's seq", function()
  nativetest(function()
    local t = traversal()
    J.native_begin(5, 100, 100, 100, 100, 40)
    local _, _, seq0 = J.read()
    eq(J.native_jump(), true)
    local _, _, seq1 = J.read(); eq(seq1, seq0 + 1)
    J.apply(t, true)
    eq(t.jumps, 1, "the queued tap jumps once")
    J.apply(t, true)
    eq(t.jumps, 1, "the same tap is not replayed next frame")
    J.native_move(5, 140, 100)
    J.apply(t, true)
    near(t.analog_x, 1, 1e-9, "the same apply carries the analog value")
    J.native_jump()
    J.apply(t, true)
    eq(t.jumps, 2, "a new tap jumps again")
    -- A second finger cannot hijack the held stick's analog.
    ok(not J.native_move(6, 100, 60))
    local _, _, _, _, _, dy = J.native_state(); eq(dy, 0)
    J.native_reset()
  end)
end)

test("joystick native: shows only while apply says walkable and no overlay covers the room", function()
  nativetest(function()
    clean_overlays(function()
      local t = traversal()
      J.apply(t, true)
      ok(J.native_visible(), "a walkable room shows the stick")
      J.apply(t, false)
      ok(not J.native_visible(), "not walkable hides it")
      J.apply(t, true)
      Overlays.set_hud_panel(true)
      ok(not J.native_visible(), "the HUD settings panel hides it")
      Overlays.set_hud_panel(false)
      Overlays.set_chat(true)
      ok(not J.native_visible(), "the chat sheet hides it")
      Overlays.set_chat(false)
      Overlays.set("viewer", true)
      ok(not J.native_visible(), "a full-screen overlay hides it")
      Overlays.set("viewer", nil)
      ok(J.native_visible(), "and the same walkable flag brings it back")
      -- M.apply is the one rule: a call site that forgets an overlay still stands down.
      Overlays.set("viewer", true)
      J.apply(t, true)
      ok(not J.native_visible(), "apply itself applies the overlay guard")
      Overlays.set("viewer", nil)
      J.apply(t, true)
      ok(J.native_visible(), "and a clean apply shows it again")
    end)
  end)
end)

test("joystick native: the page path is unchanged when html5 exists", function()
  local had = rawget(_G, "html5")
  J.native_reset(true)
  _G.html5 = {
    run = function(js)
      if js:find("__tmJoystick", 1, true) then return "0.300 1 9 0.200" end
      return ""
    end,
  }
  local x, active, seq, y = J.read()
  ok(not J.native_visible(), "the native overlay is dormant on the page")
  _G.html5 = had
  near(x, 0.3, 1e-9); eq(active, true); eq(seq, 9); near(y, 0.2, 1e-9)
  J.native_reset(true)
end)

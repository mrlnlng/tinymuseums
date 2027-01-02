-- main/focus_keys.lua: Tab moves the focus, Enter presses on press, Space on release.
package.path = "./?.lua;" .. package.path
local Cursor = require "lua.cursor"

local DOWN, UP = { pressed = true }, { released = true }

local function with_keys(fn)
  local page, lines = { shift = false, key = " " }, {}
  local env = setmetatable({
    hash = function(s) return s end,
    html5 = { run = function(js)
      if js:find("__tmShift", 1, true) then return page.shift and "1" or "" end
      return page.key
    end },
    require = function(name)
      if name == "main.probe" then return { lab = function(line) lines[#lines + 1] = line end } end
      return require(name)
    end,
  }, { __index = _G })
  Cursor._reset()
  Cursor._write = function() end
  Cursor.stops("menu", 10, {
    { id = "go", kind = "button", x = 10, y = 20, w = 30, h = 40 },
    { id = "about", kind = "link", x = 10, y = 70, w = 30, h = 40 },
  })
  fn(setfenv(assert(loadfile("main/focus_keys.lua")), env)(), page, lines, env)
  Cursor._reset()
end

test("focus keys: Tab and Shift+Tab walk the stops on the press only", function()
  with_keys(function(Keys, page)
    eq(Keys.tab("tab", UP), false); eq(Cursor.focused(), nil)
    eq(Keys.tab("enter", DOWN), false)
    eq(Keys.tab("tab", DOWN), true); eq(Cursor.focused().id, "go")
    eq(Keys.tab("tab", DOWN), true); eq(Cursor.focused().id, "about")
    page.shift = true
    eq(Keys.tab("tab", DOWN), true); eq(Cursor.focused().id, "go")
  end)
end)

test("focus keys: Enter presses at once, Space on its release, Up and W never", function()
  with_keys(function(Keys, page, _, env)
    local function press(...) local used, stop = Keys.press(...); return tostring(used) .. " " .. (stop and stop.id or "-") end
    eq(press("menu", "enter", DOWN), "false -", "nothing focused")
    Cursor.focus("menu", "go")
    eq(press("other", "enter", DOWN), "false -", "another owner's stop")
    eq(press("menu", "enter", DOWN), "true go"); eq(press("menu", "enter", UP), "false -")
    eq(press("menu", "jump", DOWN), "true -"); eq(press("menu", "jump", UP), "true go")
    page.key = "w"; eq(press("menu", "jump", UP), "true -"); page.key = " "
    eq(press("menu", "left", DOWN), "false -")
    -- buttons only: a link keeps Space and does nothing with it
    eq(press("menu", "jump", UP, true), "true go")
    Cursor.focus("menu", "about")
    eq(press("menu", "jump", UP), "true about"); eq(press("menu", "jump", UP, true), "true -")
    eq(press("menu", "enter", DOWN, true), "true about")
    env.html5 = nil; eq(press("menu", "jump", UP), "true -")
  end)
end)

test("focus keys: the labs' TM_FOCUS line", function()
  with_keys(function(Keys, _, lines)
    Keys.probe()
    Cursor.focus("menu", "go")
    Keys.probe()
    eq(lines[1], "TM_FOCUS none")
    eq(lines[2], "TM_FOCUS menu go 10.0 20.0 30.0 40.0 ring 6.0 16.0 38.0 48.0 2 c22252")
  end)
end)

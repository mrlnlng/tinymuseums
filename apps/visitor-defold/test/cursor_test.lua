-- lua/cursor.lua: one canvas cursor, written only on change, the highest-priority owner wins.
package.path = "./?.lua;" .. package.path
local Cursor = require "lua.cursor"

local function fresh()
  Cursor._reset()
  local writes = {}
  Cursor._write = function(css) writes[#writes + 1] = css end
  return writes
end

test("cursor writes pointer once and only on change", function()
  local w = fresh()
  eq(Cursor.set("hall", "pointer"), true)
  eq(Cursor.set("hall", "pointer"), false)
  eq(#w, 1)
  eq(w[1], "pointer")
  eq(Cursor.current(), "pointer")
  Cursor.release("hall")
  eq(#w, 2)
  eq(w[2], "")
  eq(Cursor.release("hall"), false)
  eq(#w, 2)
end)

test("cursor: a higher priority owner wins over the world", function()
  local w = fresh()
  Cursor.set("hall", "pointer", Cursor.P.world)
  Cursor.set("panel", "default", Cursor.P.modal)
  eq(Cursor.current(), "")
  eq(Cursor.owner(), "panel")
  -- The hall keeps updating underneath: nothing is written while the panel has the say.
  local n = #w
  Cursor.set("hall", "default", Cursor.P.world)
  Cursor.set("hall", "pointer", Cursor.P.world)
  eq(#w, n)
  Cursor.set("panel", "pointer", Cursor.P.modal)
  eq(Cursor.current(), "pointer")
  -- The panel closes: the world's say shows again.
  Cursor.set("panel", "default", Cursor.P.modal)
  Cursor.release("panel")
  eq(Cursor.current(), "pointer")
  eq(Cursor.owner(), "hall")
end)

test("cursor: a tie goes to whoever spoke last", function()
  fresh()
  Cursor.set("hud", "pointer", Cursor.P.hud)
  Cursor.set("home", "default", Cursor.P.hud)
  eq(Cursor.current(), "")
  Cursor.set("hud", "default", Cursor.P.hud)
  Cursor.set("hud", "pointer", Cursor.P.hud)
  eq(Cursor.current(), "pointer")
end)

test("cursor.over keeps or gives up the say", function()
  fresh()
  Cursor.set("hall", "pointer", Cursor.P.world)
  Cursor.over("hud", false, Cursor.P.hud, false)
  eq(Cursor.current(), "pointer")
  Cursor.over("hud", false, Cursor.P.hud)
  eq(Cursor.current(), "")
  Cursor.over("hud", true, Cursor.P.hud)
  eq(Cursor.current(), "pointer")
end)

test("cursor keeps an owner's priority when none is given", function()
  fresh()
  Cursor.set("sheet", "default", Cursor.P.sheet)
  Cursor.set("hall", "pointer", Cursor.P.world)
  Cursor.set("sheet", "default")
  eq(Cursor.current(), "")
end)

test("focus: Tab walks the stops in rank then list order, past the end to none", function()
  Cursor._reset()
  Cursor.stops("chrome", 20, { { id = "home", x = 0, y = 0, w = 10, h = 10 } })
  Cursor.stops("hall", 10, { { id = "poster", x = 0, y = 0, w = 10, h = 10 }, { id = "gift", x = 0, y = 0, w = 10, h = 10 } })
  eq(Cursor.tab().id, "poster")
  eq(Cursor.tab().id, "gift")
  eq(Cursor.tab().id, "home")
  eq(Cursor.tab(), nil)
  eq(Cursor.focused(), nil)
  eq(Cursor.tab().id, "poster")
  eq(Cursor.tab(true), nil)
  eq(Cursor.tab(true).id, "home")
  eq(Cursor.tab(true).id, "gift")
end)

test("focus: a stop that goes away takes the focus; clear drops it", function()
  Cursor._reset()
  Cursor.stops("hall", 10, { { id = "poster", x = 0, y = 0, w = 10, h = 10 } })
  eq(Cursor.tab().owner, "hall")
  Cursor.stops("hall", 10, {})
  eq(Cursor.focused(), nil)
  Cursor.stops("hall", 10, { { id = "poster", x = 0, y = 0, w = 10, h = 10 } })
  Cursor.tab()
  Cursor.clear()
  eq(Cursor.focused(), nil)
end)

test("focus: the ring sits outline-offset outside the stop, outline-width wide", function()
  Cursor._reset()
  Cursor.stops("hall", 10, { { id = "poster", x = 100, y = 50, w = 40, h = 60, ring = { width = 3, offset = 3, color = "c22252" } } })
  eq(Cursor.ring(), nil)
  Cursor.tab()
  local r = Cursor.ring()
  eq(r.x, 94); eq(r.y, 44); eq(r.w, 52); eq(r.h, 72); eq(r.width, 3); eq(r.color, "c22252")
end)

test("probe: describe prints the hall's richer line, and none without a focus", function()
  Cursor._reset()
  eq(Cursor.describe(nil), "TM_FOCUS none")
  Cursor.stops("hall", 10, { { id = "c4", kind = "link", item = { name = "cafe-poster-link" }, x = 100, y = 50, w = 40, h = 60,
    ring = { width = 3, offset = 3, color = "c22252" } } })
  Cursor.tab()
  eq(Cursor.describe(Cursor.focused()), "TM_FOCUS hall c4 cafe-poster-link 100.0 50.0 40.0 60.0 ring 94.0 44.0 52.0 72.0 3 c22252")
end)

test("cursor writes any CSS cursor; default is the page's own", function()
  local w = fresh()
  Cursor.set("hall", "grab", Cursor.P.world)
  eq(Cursor.current(), "grab")
  Cursor.set("hall", "grabbing", Cursor.P.world)
  eq(w[#w], "grabbing")
  Cursor.set("panel", "default", Cursor.P.modal)
  eq(Cursor.current(), "")
end)

test("focus: the page is told only when a stop gains or loses the focus", function()
  Cursor._reset()
  local flags = {}
  Cursor._flag = function(on) flags[#flags + 1] = on end
  Cursor.stops("hall", 10, { { id = "a", x = 0, y = 0, w = 1, h = 1 }, { id = "b", x = 0, y = 0, w = 1, h = 1 } })
  eq(#flags, 0)
  Cursor.tab(); Cursor.tab()
  eq(#flags, 1); eq(flags[1], true)
  Cursor.tab() -- past the end
  eq(#flags, 2); eq(flags[2], false)
  Cursor.tab(); Cursor.stops("hall", 10, nil) -- the stop goes away with the focus
  eq(#flags, 4); eq(flags[4], false)
end)

test("focus: poll gives Enter to the focused owner only; a press drops the focus", function()
  Cursor._reset()
  Cursor._flag = function() end
  local page = "1"
  Cursor._take = function() local r = page; page = "0"; return r end
  Cursor.stops("hall", 10, { { id = "poster", x = 0, y = 0, w = 1, h = 1 } })
  eq(Cursor.poll("hall"), false) -- nothing focused: the page is not asked
  eq(page, "1")
  Cursor.tab()
  eq(Cursor.poll("home"), false)
  eq(page, "1")
  eq(Cursor.poll("hall"), true)
  eq(Cursor.poll("hall"), false)
  page = "d1"
  local entered, dropped = Cursor.poll("hall")
  eq(entered, false); eq(dropped, true)
  eq(Cursor.focused(), nil)
end)

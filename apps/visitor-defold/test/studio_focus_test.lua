-- The Studio's keyboard path (lua/studio_focus.lua): stop ids, field placement, Tab/Shift+Tab from a
-- page field, scrolling a focused control into view, and Escape. Each section's own test audits its order.
package.path = "./?.lua;" .. package.path
local Focus = require "lua.studio_focus"

local function L(content_hits, fields, nav_hits)
  return {
    nav = { hits = nav_hits or { { id = "section", data = "overview", r = { x = 0, y = 0, w = 80, h = 30 }, scroll = "nav" } },
      clip = { x = 0, y = 0, w = 390, h = 40 } },
    content = { hits = content_hits, fields = fields, clip = { x = 0, y = 100, w = 390, h = 400 } },
  }
end

test("stop ids are the action and its data, tables by sorted key, repeats numbered", function()
  eq(Focus.key({ id = "save" }), "save")
  eq(Focus.key({ id = "hang_nudge", data = { piece = "w1", by = "up" } }), "hang_nudge:by=up,piece=w1")
  local order = Focus.order(L({ { id = "close", r = { x = 0, y = 0, w = 1, h = 1 } }, { id = "close", r = { x = 0, y = 9, w = 1, h = 1 } } }), "overview")
  eq(order[2].id, "close")
  eq(order[3].id, "close#2")
end)

test("disabled buttons and bare drop slots are skipped; fields sit before their control", function()
  local hits = {
    { id = "upload_back", r = { x = 0, y = 100, w = 10, h = 10 } },
    { id = "upload_pick", r = { x = 0, y = 120, w = 10, h = 10 } },
    { id = "upload_retry", r = { x = 0, y = 120, w = 10, h = 10 } },
    { id = "upload_start", enabled = false, r = { x = 0, y = 600, w = 10, h = 10 } },
    { id = "hang_noop", r = { x = 0, y = 700, w = 10, h = 10 } },
  }
  local fields = { description = { x = 0, y = 300, w = 10, h = 10 }, title = { x = 0, y = 200, w = 10, h = 10 } }
  local ids = {}
  for _, e in ipairs(Focus.order(L(hits, fields), "upload")) do ids[#ids + 1] = e.id end
  eq(table.concat(ids, " "), "section:overview upload_back upload_pick field:title field:description")
  local e = Focus.find(Focus.order(L(hits, fields), "upload"), "tm-studio-upload-title")
  eq(e and e.field, "title", "a page element id finds its field")
end)

test("Tab and Shift+Tab from a field, and leaving past either end", function()
  local order = Focus.order(L({ { id = "save", r = { x = 0, y = 500, w = 10, h = 10 } } }, { title = { x = 0, y = 200, w = 10, h = 10 } }), "paintings")
  eq(Focus.next(order, "tm-studio-paintings-title").id, "save")
  eq(Focus.next(order, "tm-studio-paintings-title", true).id, "section:overview")
  eq(Focus.next(order, "save"), nil)
  eq(Focus.next(order, "section:overview", true), nil)
end)

test("stops are scrolled as drawn; reveal brings a stop into the clip", function()
  local layout = L({ { id = "save", r = { x = 0, y = 900, w = 10, h = 40 } } }, nil,
    { { id = "section", data = "bugs", r = { x = 600, y = 0, w = 80, h = 30 }, scroll = "nav" } })
  local order = Focus.order(layout, "overview")
  local stops = Focus.stops(order, 300, 100)
  eq(stops[1].x, 500)
  eq(stops[2].y, 600)
  local scroll = Focus.reveal(layout, order[2], 0, 0)
  eq(scroll, 900 + 40 - 500 + 12)
  eq((Focus.reveal(layout, order[2], 2000, 0)), 900 - 100 - 12)
  local _, nav = Focus.reveal(layout, order[1], 0, 0)
  eq(nav, 600 + 80 - 390 + 12)
end)

test("Escape closes the open confirmation before the Studio", function()
  eq(Focus.escape({ view = "paintings", confirm_delete = true }), "delete_cancel")
  eq(Focus.escape({ view = "doors", doors = { removing = true } }), "door_unarm")
  eq(Focus.escape({ view = "paintings" }), "close")
end)

test("every page field the Studio shows has a label", function()
  for view, g in pairs(Focus.FIELD_GROUPS) do
    for _, fd in ipairs(g.fields) do ok(type(fd.label) == "string" and fd.label ~= "", view .. " " .. fd.id) end
  end
end)

test("a page field hands Tab to the Studio only while it asks, and the ring matches the canvas ring", function()
  local TextInput = require "lua.text_input"
  local place = TextInput.place_js("tm-studio", Focus.SIGNIN_FIELDS, {
    email = { x = 0, y = 0, w = 10, h = 10, px = 16 }, password = { x = 0, y = 20, w = 10, h = 10, px = 16 } }, true)
  ok(place:find("ev.key==='Tab'&&window.__tmFieldTabOn", 1, true), "Tab is kept only while a screen walks its own order")
  ok(place:find("aria-label',\"Email\"", 1, true), "the field carries its label")
  eq(TextInput.tab_js(true), "window.__tmFieldTabOn=true;window.__tmFieldTab=''")
  ok(TextInput.take_tab_js():find("document.activeElement", 1, true))
  ok(TextInput.focus_js("tm-studio-email"):find('"tm-studio-email"', 1, true))

  local Cursor = require "lua.cursor"
  Cursor._reset()
  Cursor._flag, Cursor._take = function() end, function() return "" end
  Cursor.stops(Focus.OWNER, 0, { { id = "a", x = 10, y = 20, w = 30, h = 40, ring = Focus.RING }, { id = "b", x = 0, y = 0, w = 1, h = 1 } })
  eq(Cursor.focus(Focus.OWNER, "b").id, "b")
  eq(Cursor.focus(Focus.OWNER, "missing"), nil)
  eq(Cursor.focus(Focus.OWNER, "a").id, "a")
  local want, got = Cursor.ring(), Focus.ring({ x = 10, y = 20, w = 30, h = 40 })
  for _, k in ipairs({ "x", "y", "w", "h", "width", "color" }) do eq(got[k], want[k], k) end
  Cursor._reset()
end)

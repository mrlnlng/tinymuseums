-- lua/seasonal.lua and the bootstrap sheet that draws Wally's hidden winter things
-- (main/gui/seasonal.gui_script). The sheet's nodes are screen nodes that only the room's frames move.
local Seasonal = require "lua.seasonal"

test("seasonal: a frame counts only from the room whose things the sheet holds", function()
  eq(Seasonal.frame_counts("hall", "hall"), true)
  eq(Seasonal.frame_counts("atelier", "atelier"), true)
  eq(Seasonal.frame_counts("hall", "atelier"), false)
  eq(Seasonal.frame_counts(nil, "hall"), false, "no items yet")
  eq(Seasonal.frame_counts("hall", nil), false, "a frame that names no room")
end)

-- Loads the gui script against a stand-in gui that records each node's state.
local function sheet()
  local saved = { gui = gui, vmath = vmath, msg = msg, hash = hash, html5 = html5, init = init,
    final = final, on_message = on_message }
  local loaded = { ["main.session"] = package.loaded["main.session"], ["lua.screen"] = package.loaded["lua.screen"],
    ["lua.overlays"] = package.loaded["lua.overlays"] }
  local nodes, overlay = {}, { open = false }
  local function node(kind)
    local n = { kind = kind, enabled = true, alive = true }
    nodes[#nodes + 1] = n
    return n
  end
  local noop = function() end
  gui = setmetatable({
    new_box_node = function() return node("box") end,
    new_text_node = function() return node("text") end,
    set_enabled = function(n, on) n.enabled = on end,
    delete_node = function(n) n.alive = false end,
    set_position = function(n, p) n.pos = p end,
    play_flipbook = function(n, id) n.id = id end,
  }, { __index = function() return noop end })
  vmath = { vector3 = function(x, y, z) return { x = x or 0, y = y or 0, z = z or 0 } end,
    vector4 = function(x, y, z, w) return { x = x, y = y, z = z, w = w } end }
  msg = { post = noop }
  hash = function(s) return s end
  html5 = nil
  package.loaded["main.session"] = {}
  package.loaded["lua.screen"] = { live = function()
    return { css = 1, left = 0, top = 844, css_w = 390, css_h = 844 }
  end }
  package.loaded["lua.overlays"] = { any = function() return overlay.open end }
  dofile("main/gui/seasonal.gui_script")
  local self = {}
  init(self)
  local api = { self = self, nodes = nodes, send = function(id, m) on_message(self, id, m or {}) end }
  function api.shown()
    local out = {}
    for _, n in ipairs(nodes) do if n.kind == "box" and n.alive and n.enabled and n.id then out[#out + 1] = n.id end end
    table.sort(out)
    return table.concat(out, ",")
  end
  function api.restore()
    for k, v in pairs(saved) do _G[k] = v end
    for k, v in pairs(loaded) do package.loaded[k] = v end
  end
  return api
end

local HALL = Seasonal.hall_items(2.0, 3.2)
local function hall_frame()
  return { room = "hall", items = Seasonal.rects(HALL, { css_w = 390, css_h = 844 }, { x = 3.0, y = 1.5 }, 5) }
end

test("seasonal: the paper star stays in the hall when the visitor goes through a door", function()
  local s = sheet()
  local ok_, err = pcall(function()
    s.send("items", { room = "hall", items = HALL })
    s.send("frame", hall_frame())
    eq(s.shown(), "star,wreath", "the hall shows its two things")
    -- main/rooms.script starts loading the visitor's own room. The hall's last frame must not
    -- leave the star standing on screen there, where the camera follows the visitor.
    s.send("room", { room = "personal" })
    eq(s.shown(), "", "nothing from the hall in the next room")
    s.send("frame", hall_frame())
    eq(s.shown(), "", "a late hall frame puts nothing back")
  end)
  s.restore()
  if not ok_ then error(err, 0) end
end)

test("seasonal: the atelier's tree only takes the atelier's frames", function()
  local s = sheet()
  local ok_, err = pcall(function()
    s.send("room", { room = "atelier" })
    s.send("items", { room = "atelier", items = Seasonal.ATELIER })
    s.send("frame", hall_frame())
    eq(s.shown(), "", "a hall frame neither places nor hides the tree's fresh node")
    s.send("frame", { room = "atelier", items = Seasonal.rects(Seasonal.ATELIER, { css_w = 390, css_h = 844 }, { x = 3.4, y = 1.5 }, 5) })
    eq(s.shown(), "tree")
    -- Back to the hall: its things come back with its own items.
    s.send("room", { room = "hall" })
    eq(s.shown(), "")
    s.send("items", { room = "hall", items = HALL })
    s.send("frame", hall_frame())
    eq(s.shown(), "star,wreath")
  end)
  s.restore()
  if not ok_ then error(err, 0) end
end)

-- lua/folder_tabs.lua: Decorate-style folder tabs for any panel (the Backpack first). The geometry keeps
-- every tab a real tap target, tucks the closed tabs behind the page, and the art names exist in the atlas.
local Tabs = require "lua.folder_tabs"
local B = require "lua.backpack"

local function atlas_names()
  local f = assert(io.open("main/gui/folder_tabs.atlas"))
  local names = {}
  for path in f:read("*a"):gmatch('image:%s*"([^"]+)"') do names[path:match("([^/]+)%.png$")] = true end
  f:close()
  return names
end

test("folder tabs: three tabs share the strip without overlapping", function()
  local strip = { x = 12, y = 56, w = 350, h = 56 }
  local tabs, page_y = Tabs.row(strip, 3, 2)
  eq(#tabs, 3)
  eq(page_y, 56 + 56 - Tabs.DEFAULTS.join)
  for i, t in ipairs(tabs) do
    ok(t.r.x >= strip.x - 1e-9 and t.r.x + t.r.w <= strip.x + strip.w + 1e-9, "inside the strip")
    if i > 1 then ok(tabs[i - 1].r.x + tabs[i - 1].r.w <= t.r.x + 1e-9, "no overlap") end
    ok(t.hit.h >= Tabs.MIN_HIT and t.hit.w >= Tabs.MIN_HIT, "a 44 px target")
    eq(t.hit.y + t.hit.h, page_y, "targets stop at the page")
  end
end)

test("folder tabs: the open tab stands on the page, the others drop behind it", function()
  local strip = { x = 0, y = 100, w = 300, h = 56 }
  local tabs, page_y = Tabs.row(strip, 3, 1)
  eq(tabs[1].on, true); eq(tabs[1].art, Tabs.ART.active)
  eq(tabs[2].on, false); eq(tabs[2].art, Tabs.ART.inactive)
  eq(tabs[1].r.y + tabs[1].r.h, page_y + Tabs.DEFAULTS.join, "the open tab overlaps the page rim")
  ok(tabs[2].r.y > tabs[1].r.y, "closed tabs sit lower")
  eq(tabs[2].r.y + tabs[2].r.h, tabs[1].r.y + tabs[1].r.h, "every tab meets the page at the same line")
  local icon, label = Tabs.content(tabs[2], 21, 12)
  ok(icon.cy - icon.size / 2 >= tabs[2].body.y, "icon inside the visible tab")
  ok(label.y + 6 <= tabs[2].body.y + tabs[2].body.h, "label inside the visible tab")
  eq(Tabs.probe(tabs, { "a", "b", "c" }), "a@49,124 b@150,124 c@251,124")
end)

test("folder tabs: every art name is in the atlas", function()
  local names = atlas_names()
  for _, art in pairs(Tabs.ART) do ok(names[art], art) end
end)

test("folder tabs: the backpack's tabs clear the title row and close X and name real art", function()
  local names = atlas_names()
  local Art = require "lua.dobo_art"
  local measure = function(_, s, px) return #s * px * 0.5, px * 1.3 end
  local wallet = { is_member = true, balance = 1, items = { "prop:cubby" } }
  for _, size in ipairs({ { 1366, 768 }, { 828, 309 }, { 757, 283 }, { 375, 667 }, { 820, 1180 } }) do
    local L = B.layout(B.model(wallet, "outfits", "bunny"), size[1], size[2], measure, {})
    local close
    for _, h in ipairs(L.hits) do if h.id == "close" then close = h.r end end
    local tabs = 0
    for _, h in ipairs(L.hits) do
      if h.id == "tab" then
        tabs = tabs + 1
        ok(h.r.y >= close.y + close.h, "tabs below the X")
        ok(h.r.h >= 44 and h.r.w >= 44, "44 px tabs")
        ok(h.r.y + h.r.h <= L.clip.y, "tabs above the grid")
      end
    end
    eq(tabs, 3)
    ok(L.meta.tabs:match("^objects@%d+,%d+ outfits@%d+,%d+ characters@%d+,%d+$"), L.meta.tabs)
    for _, op in ipairs(L.ops) do
      if op.k == "image" and op.texture == Tabs.TEXTURE then ok(names[op.anim], op.anim) end
      if op.k == "image" and op.texture == "doboicons" then ok(Art.icons[op.anim], op.anim) end
    end
  end
  for _, t in ipairs(B.TABS) do ok(names[t.icon] or Art.icons[t.icon], t.icon) end
end)

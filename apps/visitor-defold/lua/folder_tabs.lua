-- Folder tabs on a page's top edge, in the Decorate drawer's style (main/room/decor.gui_script build_tabs,
-- lua/room_drawer.lua tab_rect): the open tab is the cream tab_active piece, standing on the page and
-- overlapping its rim by `join` so tab and page read as one sheet; the others are the darker tab_inactive,
-- dropped a little and tucked behind the page. Pure geometry and art names in CSS px (y down), so the
-- Backpack (lua/backpack.lua) and later the Auction and Paint shop share one look. No engine calls here.
local M = {}

-- The pieces live in main/gui/folder_tabs.atlas (a small copy of the editor art, so a bootstrap GUI does not
-- pull in the room's whole editor atlas). Declare it in a .gui as textures { name: M.TEXTURE }.
M.TEXTURE = "foldertabs"
M.ATLAS = "/main/gui/folder_tabs.atlas"
M.ART = {
  active = "tab_active", inactive = "tab_inactive",
  page = "drawer_panel", slot = "slot", slot_selected = "slot_selected",
}
-- Nine-slice cuts in source pixels (the art's rounded corners plus rim).
M.CUT = { page = 64, slot = 64 }
M.MIN_HIT = 44
M.DEFAULTS = { gap = 4, drop = 7, join = 8 }

-- n tabs across strip { x, y, w, h }; `active` is the open tab's index. Returns the tabs and the page top
-- (strip bottom minus the join). Each tab: { i, on, art, r = drawn rect, body = visible part above the page,
-- hit = tap target }. An inactive tab's target still reaches the strip top, so every target is h - join tall.
function M.row(strip, n, active, o)
  o = o or {}
  local gap = o.gap or M.DEFAULTS.gap
  local drop = o.drop or M.DEFAULTS.drop
  local join = o.join or M.DEFAULTS.join
  local w = (strip.w - (n - 1) * gap) / n
  local tabs = {}
  for i = 1, n do
    local on = i == active
    local x = strip.x + (i - 1) * (w + gap)
    local y = strip.y + (on and 0 or drop)
    local h = strip.h - (on and 0 or drop)
    tabs[i] = {
      i = i, on = on, art = on and M.ART.active or M.ART.inactive,
      r = { x = x, y = y, w = w, h = h },
      body = { x = x, y = y, w = w, h = h - join },
      hit = { x = x, y = strip.y, w = w, h = strip.h - join },
    }
  end
  return tabs, strip.y + strip.h - join
end

-- An icon over a short label, centred in the tab's visible body. Returns the icon's centre and size and
-- the label's centre (pivot "c").
function M.content(tab, icon, label_px)
  local b = tab.body
  local gap = 2
  local group = icon + gap + label_px
  local top = b.y + (b.h - group) / 2 + 1
  return { cx = b.x + b.w / 2, cy = top + icon / 2, size = icon },
    { x = b.x + b.w / 2, y = top + icon + gap + label_px / 2 }
end

-- "id@cx,cy ..." for a probe line (like Decorate's TM_TABS): the centres of the tap targets.
function M.probe(tabs, ids)
  local out = {}
  for i, t in ipairs(tabs) do
    local h = t.hit
    out[#out + 1] = ("%s@%.0f,%.0f"):format(ids[i], h.x + h.w / 2, h.y + h.h / 2)
  end
  return table.concat(out, " ")
end

return M

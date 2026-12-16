-- Draws the theme chooser and the two-row piece pages over the personal room editor.
local Picker = require "lua.room_theme_picker"
local Packs = require "lua.room_packs"
local Drawer = require "lua.room_drawer"
local Decorate = require "lua.decorate"
local Spec = require "lua.cozy_spec"

local M = {}
local GROUP = "themes"

function M.draw(self, g)
  g.clear(self, GROUP)
  self.theme_controls = {}
  if not (self.theme_open and self.mode == "edit") then return end
  for _, name in ipairs({ "drawer", "tabs", "cards", "toolbar", "keep" }) do g.show(self, name, false) end

  local W, H = self.W, self.H
  local detail, compact = self.theme_step == "pieces", W < 740
  local wide, tall = detail and 1180 or 936, detail and 535 or 560
  if compact then wide, tall = 366, detail and 552 or 488 end
  local safe = self.safe or {}
  local left, right = safe.left or 0, W - (safe.right or 0)
  local top, bottom = safe.top or 0, H - (safe.bottom or 0)
  local k = math.min(1, (right - left - 22) / (wide + 25), (bottom - top - 22) / (tall + 62))
  local px = (left + right - wide * k) / 2
  local py = (top + bottom - tall * k) / 2 + (compact and 14 or 32) * k
  local function r(x, y, w, h)
    return { x = px + x * k, y = py + y * k, w = w * k, h = h * k }
  end
  local panel = r(0, 0, wide, tall)
  self.theme_panel = panel
  local function color(hex, alpha) return g.rgb(hex, alpha) end
  local function label(copy, x, y, size, hex, pivot, wrap)
    local n = g.text(self, "sniglet", color(hex or "4a2c22"), GROUP)
    g.set_text(self, n, copy, size * k, px + x * k, py + y * k, pivot or gui.PIVOT_CENTER, nil, wrap and wrap * k)
  end
  local function art(name, x, y, w, h, cut, border)
    return g.editor_art(self, name, r(x, y, w, h), GROUP, nil, nil, cut, border and border * k)
  end
  local function shape(x, y, w, h, radius, fill, edge)
    g.round_rect(self, r(x, y, w, h), color(edge or fill), radius * k, GROUP, edge, color(fill))
  end
  local function control(id, x, y, w, h, enabled)
    if enabled == false then return end
    local rect = r(x, y, w, h)
    self.theme_controls[#self.theme_controls + 1] = { id = id, r = rect, node = g.hit(self, rect, GROUP) }
  end
  local function button(id, copy, x, y, w, h, enabled, filled)
    local fill = filled and (enabled == false and "e4c4bc" or "eb8eae") or "fff7e0"
    local edge = filled and (enabled == false and "bea58b" or "77253b") or "b89070"
    shape(x, y + (filled and 4 or 0), w, h, h / 2, edge)
    shape(x, y, w, h, h / 2, fill, edge)
    label(copy, x + w / 2, y + h / 2, filled and 21 or 15, filled and (enabled == false and "866956" or "fff9ed") or "7a1f3d")
    control(id, x, y, w, h, enabled)
  end
  local function pager(page, pages, center, y, prefix)
    if pages <= 1 then return end
    button(prefix .. "-prev", "<", center - 75, y, 34, 31, page > 1)
    label(page .. " / " .. pages, center, y + 15, 14)
    button(prefix .. "-next", ">", center + 41, y, 34, 31, page < pages)
  end
  local function preview(t, x, y, w, h)
    local aspect = t.preview_aspect or 1
    local dw, dh = math.min(w, h * aspect), math.min(h, w / aspect)
    art(t.preview, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
  end
  local function stamp(x, y, size)
    local n = g.picture(self, "stamp", GROUP)
    gui.set_scale(n, vmath.vector3(1, 1, 1))
    g.place_box(self, n, r(x, y, size, size * 1.3))
  end

  local scrim = g.plain(self, color("2a1c16", 0.55), GROUP)
  g.place_box(self, scrim, { x = 0, y = 0, w = W, h = H })
  art("panel_stitched", 0, 0, wide, tall, 48, 28)
  local theme = Drawer.THEMES[self.theme_index or 1]
  local title = detail and theme.label or "Start from a theme"
  local ribbon = compact and 300 or 480
  art("ribbon_cream", (wide - ribbon) / 2, compact and -34 or -55, ribbon, compact and 62 or 89)
  label(title, wide / 2, compact and -13 or -25, compact and 19 or 28, "7a1f3d", nil, ribbon - 62)
  g.round_button(self, r(wide - 29, -22, 55, 60), "close", 26 * k, GROUP)
  control("theme-close", wide - 29, -22, 55, 60, not self.theme_request)

  local view = self.view or {}
  local quote = Picker.quote(theme.id, view.items, detail and self.theme_picked or nil)
  local balance = (g.wallet() or {}).balance or view.balance or 0
  self.theme_quote = quote
  self.theme_can_apply = false
  if not detail then
    local page = math.floor(((self.theme_index or 1) - 1) / 4) + 1
    local pages = math.ceil(#Drawer.THEMES / 4)
    local cols = compact and 2 or 4
    local pad, gap = compact and 16 or 34, compact and 10 or 14
    local card_w = (wide - 2 * pad - gap * (cols - 1)) / cols
    local card_h = compact and 125 or 212
    for i = (page - 1) * 4 + 1, math.min(#Drawer.THEMES, page * 4) do
      local t = Drawer.THEMES[i]
      local pos = (i - 1) % 4
      local x = pad + (pos % cols) * (card_w + gap)
      local y = (compact and 44 or 76) + math.floor(pos / cols) * (card_h + gap)
      local selected = t == theme
      art(selected and "theme_card_selected" or "theme_card", x, y, card_w, card_h, 64, 18)
      preview(t, x + 14, y + (compact and 9 or 20), card_w - 28, compact and 66 or 96)
      label(t.label, x + card_w / 2, y + (compact and 95 or 148), compact and 14 or 18,
        selected and "7a1f3d" or nil, nil, card_w - 20)
      control("theme:" .. i, x, y, card_w, card_h)
    end
    local info_y = compact and 318 or 308
    shape(pad, info_y, wide - 2 * pad, compact and 72 or 70, 16, "fff9ee", "e9d2b2")
    label(theme.description, pad + 16, info_y + (compact and 9 or 13), compact and 12 or 15, nil,
      gui.PIVOT_NW, wide - 2 * pad - (compact and 32 or 220))
    if not compact then
      label(theme.flavor, pad + 16, info_y + 38, 15, "7a1f3d", gui.PIVOT_NW, wide - 2 * pad - 220)
    end
    local price = quote.remaining > 0 and tostring(quote.remaining) or "Owned"
    local money_x = compact and wide - pad - 55 or wide - pad - 49
    local cost_y = info_y + (compact and 53 or 35)
    stamp(money_x - 21, cost_y - 9, 12)
    label(price, money_x + 10, cost_y, 15, "7a1f3d")
    label(quote.count .. " pieces", money_x - 67, cost_y, 14)
    button("theme-choose", "Choose pieces  >", wide / 2 - 112, compact and 396 or 398, 224, 50, true, true)
    pager(page, pages, wide / 2, compact and 450 or 480, "theme-page")
    return
  end

  local cols = compact and 3 or 5
  local page, pages, first, last = Picker.page(#quote.pieces, cols, self.theme_piece_page)
  self.theme_piece_page = page
  local gx, gy = compact and 14 or 372, compact and 164 or 129
  local gap = compact and 8 or 14
  local card_w = (wide - gx - (compact and 14 or 47) - (cols - 1) * gap) / cols
  local card_h = compact and 127 or 163
  local heading_y = gy - (compact and 14 or 23)
  label(quote.available > 0 and "Select pieces to buy" or "Pieces in this theme", gx + 4, heading_y, compact and 14 or 17, nil, gui.PIVOT_W)
  local busy = self.theme_request ~= nil
  local all = quote.available > 0 and #quote.selected == quote.available
  if quote.available > 0 then
    label(all and "Clear picks" or "Pick all", wide - (compact and 18 or 56), heading_y, 15, "7a1f3d", gui.PIVOT_E)
    control("theme-pick-all", wide - (compact and 105 or 140), heading_y - 17, 92, 34, not busy)
  end
  for i = first, last do
    local p = quote.pieces[i]
    local pos = i - first
    local x = gx + (pos % cols) * (card_w + gap)
    local y = gy + math.floor(pos / cols) * (card_h + gap)
    if p.selected then
      shape(x, y, card_w, card_h, 20, "d96090", "90533d")
      shape(x + 3, y + 3, card_w - 6, card_h - 10, 16, "f594b9")
      shape(x + 10, y + 10, card_w - 20, card_h - 26, 12, "fcf1d1")
    else
      local card = art("slot", x, y, card_w, card_h, 72, 21)
      if p.owned or p.included then gui.set_color(card, color("ffffff", 0.68)) end
    end
    local area = compact and 57 or 76
    local aspect = p.texture == "editor" and 1 or (Spec.aspect[p.ref] or (p.included and 0.52 or 1))
    local w, h = math.min(area, area * aspect), math.min(area, area / aspect)
    local icon_x, icon_y = x + (card_w - w) / 2, y + (compact and 12 or 18) + (area - h) / 2
    if p.texture == "editor" then art(p.art, icon_x, icon_y, w, h)
    else
      local n = g.plain(self, color("ffffff"), GROUP)
      gui.set_texture(n, "room")
      gui.play_flipbook(n, p.art)
      g.place_box(self, n, r(icon_x, icon_y, w, h))
    end
    label(p.name, x + card_w / 2, y + (compact and 86 or 110), compact and 11 or 13,
      p.owned and "8b7262" or nil, nil, card_w - 14)
    local caption = p.included and "With wallpaper" or p.owned and "Owned" or not p.available and "Unavailable"
      or p.price == 0 and "Free" or tostring(p.price)
    local pill_w = p.included and 96 or p.available and 50 or 75
    local pill_y = y + card_h - 29
    shape(x + (card_w - pill_w) / 2, pill_y, pill_w, 20, 10,
      p.owned and "e2e7c8" or p.available and "f2a6bf" or "efe4c8")
    label(caption, x + card_w / 2, pill_y + 10, compact and 10 or 13, p.owned and "617451" or nil)
    if p.selected then
      shape(x + card_w - 22, y - 4, 25, 25, 12, "d15b83", "8f3252")
      art("piece-check", x + card_w - 16, y + 3, 13, 11)
    end
    control("theme-item:" .. i, x, y, card_w, card_h, p.available == true and not busy)
  end

  local sx, sy, sw = compact and 138 or 50, compact and 44 or 232, compact and 214 or 281
  local view_x, view_y = compact and 13 or 50, compact and 49 or 78
  preview(theme, view_x, view_y, compact and 114 or 280, compact and 80 or 140)
  shape(sx, sy, sw, compact and 96 or 150, 15, "fff9ee", "e9d2b2")
  label("Your stamps", sx + 15, sy + (compact and 14 or 27), compact and 12 or 17, nil, gui.PIVOT_W)
  label(tostring(balance), sx + sw - 17, sy + (compact and 14 or 27), compact and 12 or 17, nil, gui.PIVOT_E)
  if not compact then stamp(sx + sw - 76, sy + 15, 14) end
  local selection = quote.available > 0 and (#quote.selected .. " of " .. quote.available .. " picked") or (quote.owned .. " owned")
  label(selection, sx + 15, sy + (compact and 35 or 60),
    compact and 12 or 17, nil, gui.PIVOT_W)
  if quote.available > 0 then
    label(tostring(quote.total), sx + sw - 17, sy + (compact and 35 or 60), compact and 12 or 17, "a62651", gui.PIVOT_E)
    if not compact then stamp(sx + sw - 76, sy + 49, 14) end
  end
  local enough = quote.total <= balance
  local changes = false
  if view.placements and view.width then
    local next = Packs.apply(view.placements, theme.id, (g.wallet() or {}).items or view.items, Decorate.sizedTheme(Spec, view.width))
    changes = not Decorate.samePlacements(next, view.placements)
  end
  local message = self.theme_error
    or (busy and "Buying your pieces…")
    or (not view.is_member and quote.available > 0 and "Sign in to buy pieces.")
    or (not enough and ("Need " .. (quote.total - balance) .. " more stamps for these pieces"))
    or (#quote.selected > 0 and "Owned pieces are included.")
    or (changes and (quote.available > 0 and "Apply what you own, or pick more pieces." or "Apply the pieces you own."))
    or (quote.available > 0 and "Pick the pieces you’d like to keep.")
    or "This theme is already in place."
  label(message, sx + sw / 2, sy + (compact and 68 or 108), compact and 12 or 15, "a62651", nil, sw - 25)
  local buy = #quote.selected > 0
  self.theme_can_apply = not busy and ((buy and view.is_member and enough) or (not buy and changes)) or false
  local confirm = buy and "Buy and apply" or "Apply theme"
  if compact then
    button("theme-confirm", confirm, 81, 480, 204, 45, self.theme_can_apply, true)
    button("theme-back", "< Themes", 15, 525, 100, 25, not busy)
  else
    local cx = sx + sw / 2
    local _, mark, disc = g.round_button(self, r(cx - 42, 397, 84, 92), "check", 46 * k, GROUP, true)
    if not self.theme_can_apply then
      gui.set_color(mark, color("ffffff", 0.48))
      gui.set_color(disc, color("ffffff", 0.60))
    end
    control("theme-confirm", cx - 52, 397, 104, 112, self.theme_can_apply)
    label(confirm, cx, 501, 15, "7a1f3d")
    button("theme-back", "< Themes", 26, 25, 100, 28, not busy)
  end
  if not busy then pager(page, pages, gx + (wide - gx - 30) / 2, compact and 437 or 485, "theme-piece-page") end
end

return M

-- The toolbar's Backpack Inventory: what the member owns, in three tabs (Objects, Outfits,
-- Characters), laid out as draw ops in CSS px (y down) for main/gui/backpack.gui_script. The item lists
-- come from the same wallet snapshot Decorate and the atelier read (Session.wallet), so the backpack is
-- only a view. Nothing here touches the engine: test/backpack_test.lua runs it under LuaJIT.
local Owned = require "lua.owned"
local Wardrobe = require "lua.wardrobe"
local Pond = require "lua.pondpanels"
local Photo = require "lua.pondphoto"
local PondArt = require "lua.pondart"
local Art = require "lua.dobo_art"
local Tabs = require "lua.folder_tabs"

local M = {}

-- icon: an outline glyph (i_<name>, doboicons) or a folder-tab atlas piece (lua/folder_tabs.lua).
M.TABS = {
  { id = "objects", label = "Objects", icon = "tab_furniture" },
  { id = "outfits", label = "Outfits", icon = "i_hanger" },
  { id = "characters", label = "Characters", icon = "i_face" },
}
M.COLS = 4
M.MIN_SLOTS = 12

local function hex(h, a)
  return { math.floor(h / 65536) / 255, math.floor(h / 256) % 256 / 255, h % 256 / 255, a or 1 }
end
M.hex = hex
local C = {
  scrim = hex(0x0d121e, 0.58),
  ink = hex(0x502d27), link = hex(0x9b2450),
  plum = hex(0x70243a), tab_ink = hex(0x8a6450),
}
M.C = C

-- The closet's pictures (lua/atelier.lua PICTURES) and the characters' portraits. aspect is width/height.
M.COSTUME_ART = {
  kiki = { "hanger-kiki", 168 / 182 }, ["cardigan-red"] = { "hanger-cardigan-red", 182 / 104 },
  ["sweater-carrot"] = { "hanger-sweater-carrot", 220 / 156 }, ["sweater-bear"] = { "hanger-sweater-bear", 220 / 161 },
  ["shirt-yellow"] = { "hanger-shirt-yellow", 220 / 156 }, ["scarf-purple"] = { "hanger-scarf-purple", 126 / 182 },
  ["blue-floral"] = { "hanger-blue-floral", 141 / 182 }, ["gold-sequin"] = { "hanger-gold-sequin", 119 / 182 },
  ["gold-cape"] = { "hanger-gold-cape", 154 / 182 }, tutu = { "hanger-tutu", 182 / 174 },
  ["cowboy-boots"] = { "hanger-cowboy-boots", 182 / 72 }, ["cheese-outfit"] = { "hanger-cheese-outfit", 220 / 155 },
}
M.BOW_ART = {
  kiki = { "head-kiki", 182 / 164 }, ["flower-crown"] = { "head-flower-crown", 182 / 96 },
  ["hibiscus-blue"] = { "head-hibiscus-blue", 175 / 182 }, ["hibiscus-yellow"] = { "head-hibiscus-yellow", 175 / 182 },
  ["hibiscus-pink"] = { "head-hibiscus-pink", 175 / 182 }, ["blue-cap"] = { "head-blue-cap", 182 / 134 },
  ["daisy-clip"] = { "head-daisy-clip", 182 / 128 }, ["bow-purple"] = { "head-bow-purple", 166 / 182 },
  ["lure-hat"] = { "head-lure-hat", 182 / 119 }, ["fish-cap"] = { "head-fish-cap", 182 / 120 },
}
M.CHARACTER_ART = {
  bunny = { "room", "prop-portrait-bunny", 1 },
  cat = { "atelier", "portrait-jiji", 100 / 98 },
  otter = { "atelier", "portrait-otter", 100 / 98 },
  bruce = { "atelier", "portrait-bruce", 100 / 93 },
  cheese = { "atelier", "portrait-cheese", 391 / 384 },
}
M.CHARACTER_LABELS = { bunny = "Bunny", cat = "Jiji", otter = "Otter", bruce = "Bruce", cheese = "Cheese" }
local OUTFIT_LABELS = {
  ["costume:kiki"] = "Purple dress", ["bow:kiki"] = "Red bow", ["cardigan-red"] = "Red cardigan", ["sweater-carrot"] = "Carrot sweater",
  ["sweater-bear"] = "Bear sweater", ["shirt-yellow"] = "Yellow shirt", ["scarf-purple"] = "Purple scarf",
  ["blue-floral"] = "Blue floral", ["gold-sequin"] = "Gold sequin", ["gold-cape"] = "Gold cape", tutu = "Tutu",
  ["flower-crown"] = "Rose tiara", ["hibiscus-blue"] = "Blue hibiscus", ["hibiscus-yellow"] = "Yellow hibiscus",
  ["hibiscus-pink"] = "Pink hibiscus", ["blue-cap"] = "Blue cap", ["daisy-clip"] = "Daisy clip", ["bow-purple"] = "Purple bow",
  ["lure-hat"] = "Fishing hat", ["cowboy-boots"] = "Cowboy boots",
  ["cheese-outfit"] = "Cheese's outfit", ["fish-cap"] = "Fish cap",
}

-- What the panel shows: guest, opening, or the wallet's things. A guest sees what this device kept (the
-- worn look and the free characters); a member's wallet is ready once its balance has arrived (lua/owned.lua M.ready).
function M.status(w)
  if not w then return "loading" end
  if w.is_member == false then return "guest" end
  if not Owned.ready(w) then return "loading" end
  return "ready"
end

local function owned_set(w)
  local set = {}
  for _, id in ipairs(w and w.items or {}) do set[id] = true end
  return set
end

-- Everyone has the camera, so everyone has the album; a guest's asks for an account when it is opened.
local ALBUM = { kind = "object", id = "album", label = "Photo album", texture = "foldertabs", anim = "photo-album",
  aspect = 351 / 385, gadget = "album" }

function M.objects(w, pond)
  if not w then return {} end
  if w.is_member == false then return { ALBUM } end
  local out, kept = {}, {}
  local function add(id, label, anim, count, gadget)
    local aw, ah = PondArt.fit(anim, 1, 1)
    out[#out + 1] = { kind = "object", id = id, label = label, texture = "fish", anim = anim,
      aspect = aw / ah, count = count, gadget = gadget }
    if gadget then kept[anim] = out[#out] end
  end
  for _, row in ipairs(Photo.gadget_rows(w)) do
    if row.id ~= "album" then add("keepsake:" .. row.id, row.name, row.icon, nil, row.id) end
  end
  out[#out + 1] = ALBUM
  local bucket = pond and pond.bucket or {}
  for _, row in ipairs(Pond.trade_rows(bucket, nil, pond and pond.fish)) do
    if kept[row.art] then kept[row.art].count = row.count
    else add("catch:" .. row.id .. ":" .. (row.variant or "normal"), row.label, row.art, row.count) end
  end
  local tires = tonumber(bucket["old-tire"]) or 0
  if tires > 0 then add("catch:old-tire", "Old tire", "junk-old-tire", tires) end
  return out
end

-- A thing to wear or be, as the backpack and the atelier's bag call and draw it: { label, texture, anim, aspect }.
function M.wearable(slot, ref)
  if slot == "character" then
    local art = M.CHARACTER_ART[ref]
    return { label = M.CHARACTER_LABELS[ref] or ref, texture = art[1], anim = art[2], aspect = art[3] }
  end
  local art = (slot == "bow" and M.BOW_ART or M.COSTUME_ART)[ref]
  return { label = OUTFIT_LABELS[slot .. ":" .. ref] or OUTFIT_LABELS[ref] or (ref:gsub("-", " ")), texture = "atelier", anim = art[1], aspect = art[2] }
end

local function outfit_item(slot, ref, art)
  local item = { kind = "outfit", id = slot .. ":" .. ref, slot = slot, ref = ref,
    label = M.wearable(slot, ref).label, texture = "atelier", anim = art[1], aspect = art[2] }
  return item
end

-- A guest has no wallet items: what this device kept is the look they wear (lua/main/outfit_store.lua).
local function guest_set(look)
  local set = {}
  if look.costume then set["costume:" .. look.costume] = true end
  if look.top then set["costume:" .. look.top] = true end
  if look.shoes then set["costume:" .. look.shoes] = true end
  if look.bow then set["bow:" .. look.bow] = true end
  return set
end

function M.outfits(w, look)
  if not w then return {} end
  local owned, out = w.is_member == false and guest_set(look or {}) or owned_set(w), {}
  for _, ref in ipairs(Wardrobe.OUTFITS) do
    if ref and owned["costume:" .. ref] and M.COSTUME_ART[ref] then out[#out + 1] = outfit_item("costume", ref, M.COSTUME_ART[ref]) end
  end
  for _, ref in ipairs(Wardrobe.HEADPIECES) do
    if ref and owned["bow:" .. ref] and M.BOW_ART[ref] then out[#out + 1] = outfit_item("bow", ref, M.BOW_ART[ref]) end
  end
  return out
end

function M.characters(w, look)
  if not w then return {} end
  local out = {}
  for _, kind in ipairs(Wardrobe.MIRROR_KINDS) do
    if Owned.allowed_character(w.is_member == false and Owned.GUEST or w, kind) then
      local art = M.CHARACTER_ART[kind]
      out[#out + 1] = { kind = "character", id = "character:" .. kind, character = kind,
        label = M.CHARACTER_LABELS[kind] or kind, texture = art[1], anim = art[2], aspect = art[3] }
    end
  end
  return out
end

-- The whole model for one open: lists, current tab and the character that is worn now.
function M.model(w, tab, look, pond)
  local status = M.status(w)
  look = type(look) == "table" and look or { kind = look or "bunny" }
  local lists = { objects = M.objects(w, pond), outfits = M.outfits(w, look), characters = M.characters(w, look) }
  local ids = {}
  for _, t in ipairs(M.TABS) do ids[t.id] = #lists[t.id] end
  return { status = status, tab = tab or "objects", objects = lists.objects, outfits = lists.outfits,
    characters = lists.characters, counts = ids, current = look.kind, look = look }
end

function M.tab_index(id)
  for i, t in ipairs(M.TABS) do if t.id == id then return i end end
  return 1
end

function M.tab_id(index)
  local t = M.TABS[index]
  return t and t.id or "objects"
end

function M.count(m, tab) return (m.counts and m.counts[tab]) or #(m[tab] or {}) end

-- Layout ----------------------------------------------------------------------------------------------

local Painter = {}
Painter.__index = Painter

function M.painter(W, H, measure)
  return setmetatable({ W = W, H = H, ops = {}, hits = {}, measure = measure, layer = "fixed" }, Painter)
end

-- A flat rectangle (the scrim, a text underline) or a Dobo panel/button/slot (`o.art`). The kit draws those itself.
function Painter:box(r, color, o)
  o = o or {}
  self.ops[#self.ops + 1] = { k = "box", layer = self.layer, r = r, art = o.art, color = color }
end

-- A Dobo picture at its natural aspect, `size` tall and centred on (cx, cy): a pack piece or an outline
-- glyph (i_<name>, from the icon atlas).
function Painter:art(name, cx, cy, size)
  local icon = Art.icons[name]
  local a = icon or Art.art[name]
  local h = size
  local w = a.w * h / a.h
  self:image(icon and "doboicons" or "dobo", name, { x = cx - w / 2, y = cy - h / 2, w = w, h = h })
end

-- Decorate's slots: one soft tan rim (pink when selected); empty ones fade so the collected things stand out.
function Painter:slot(r, selected, occupied)
  self:image(Tabs.TEXTURE, selected and Tabs.ART.slot_selected or Tabs.ART.slot, r,
    { color = { 1, 1, 1, occupied and 1 or 0.55 }, cut = Tabs.CUT.slot, border = math.min(16, r.w * 0.22) })
end

-- A folder tab from lua/folder_tabs.lua M.row, with its icon over a short Sniglet label.
function Painter:tab(t, tab)
  self:image(Tabs.TEXTURE, t.art, t.r)
  local icon, label = Tabs.content(t, t.on and 24 or 21, t.on and 13 or 12)
  if Art.icons[tab.icon] then
    self:art(tab.icon, icon.cx, icon.cy, icon.size)
  else
    self:image(Tabs.TEXTURE, tab.icon, { x = icon.cx - icon.size / 2, y = icon.cy - icon.size / 2, w = icon.size, h = icon.size })
  end
  self:text(tab.label, label.x, label.y, t.on and 13 or 12,
    { font = "sniglet", pivot = "c", color = t.on and C.plum or C.tab_ink })
end

function Painter:image(texture, anim, r, o)
  o = o or {}
  self.ops[#self.ops + 1] = { k = "image", layer = self.layer, texture = texture, anim = anim, r = r,
    color = o.color, cut = o.cut, border = o.border }
end

function Painter:text(s, x, y, px, o)
  o = o or {}
  local font = o.font or "body"
  if font == "ui" then s = s:upper() end
  local w, h = self.measure(font, s, px, o.wrap)
  self.ops[#self.ops + 1] = { k = "text", layer = self.layer, s = s, x = x, y = y, px = px, font = font,
    color = o.color or C.ink, pivot = o.pivot or "w", wrap = o.wrap, underline = o.underline }
  return w, h
end

function Painter:width(s, px, font)
  font = font or "body"
  if font == "ui" then s = s:upper() end
  return self.measure(font, s, px)
end

function Painter:height(s, px, font, wrap)
  font = font or "body"
  if font == "ui" then s = s:upper() end
  local _, h = self.measure(font, s, px, wrap)
  return h
end

function Painter:hit(id, r, data) self.hits[#self.hits + 1] = { id = id, r = r, data = data, layer = self.layer } end
function Painter:scroll(clip) self.layer = "scroll"; self.clip = clip end
function Painter:fixed() self.layer = "fixed" end

-- The title row and the folder tabs above the page; the grid's clip starts HEAD + 12 below the card top.
M.HEAD = 102
M.TAB_STRIP = { top = 56, h = 56, inset = 12 }

local function card_rect(W, H, safe, count, extra, center)
  local s = safe or {}
  local sl, sr, st = s.left or 0, s.right or 0, s.top or 0
  local avail_w = W - sl - sr
  local margin = 12
  local w = math.min(374, avail_w - 2 * margin)
  local gap, pad = 10, 12
  -- The inner width is the scroll clip's: the card minus its 16 px page inset and the 12 px pad.
  local inner_w = w - 16 - 2 * pad
  local slot_w = (inner_w - (M.COLS - 1) * gap) / M.COLS
  local slot_h = slot_w * 1.2
  local rows = math.max(3, math.ceil(math.max(count or 0, M.MIN_SLOTS) / M.COLS))
  local content = rows * slot_h + (rows - 1) * gap
  local desired = M.HEAD + 2 * pad + content + 8 + (extra or 0)
  local max_h = H - st - (s.bottom or 0) - 2 * margin
  local h = math.min(math.max(desired, 456), max_h)
  if h < 220 then h = math.max(120, max_h) end
  local x = W - sr - margin - w
  if x < sl + margin then x = sl + margin end
  local y = st + margin
  if center then -- the installed app opens it in the middle of the screen
    x = sl + (avail_w - w) / 2
    y = st + (H - st - (s.bottom or 0) - h) / 2
  end
  return { x = x, y = y, w = w, h = h, gap = gap, pad = pad, slot_w = slot_w, slot_h = slot_h,
    rows = rows, content = content, margin = margin }
end

-- The sign-in line, laid out like the fish journal's notice (lua/pondpanels.lua M.journal): the link
-- comes first and the wrapped copy continues from the left edge on the next line.
local function guest_notice(p, x, y, w, status, ask)
  local px, pad, icon, gap = 13, 14, 24, 8
  local text_x = x + pad + icon + gap
  local full_w = w - 2 * pad - icon - gap
  if status == "loading" then
    local text = "Opening your backpack…"
    local th = p:height(text, px, "body", full_w)
    local h = math.max(48, th + 16)
    p:box({ x = x, y = y, w = w, h = h }, nil, { art = "box_cream" })
    p:art("i_timer", x + pad + icon / 2, y + h / 2, icon)
    p:text(text, text_x, y + (h - th) / 2, px, { pivot = "nw", wrap = full_w, color = C.ink })
    return h
  end
  local quiet = ask == false
  local link = quiet and "" or "Sign up"
  local rest = quiet and "Kept on this device only."
    or " to keep these forever. Kept on this device only."
  local line_h = p:height("Ag", px, "body")
  local th = p:height(link .. rest, px, "body", full_w)
  local h = math.max(52, th + 16)
  local ty = y + (h - th) / 2
  p:box({ x = x, y = y, w = w, h = h }, nil, { art = "box_cream" })
  p:art("i_info", x + pad + icon / 2, y + h / 2, icon)
  if quiet then
    p:text(rest, text_x, ty, px, { pivot = "nw", wrap = full_w, color = C.ink })
    return h
  end
  local link_w, space_w = p:width(link, px), p:width(" ", px)
  local first_w = full_w - link_w - space_w
  local words, first, from = {}, "", 1
  for word in rest:gmatch("%S+") do words[#words + 1] = word end
  while from <= #words do
    local cand = first == "" and words[from] or (first .. " " .. words[from])
    if first ~= "" and p:width(cand, px) > first_w then break end
    first, from = cand, from + 1
  end
  if ask ~= false then p:text(link, text_x, ty, px, { pivot = "nw", color = C.link, underline = true }) end
  p:text(first, text_x + link_w + space_w, ty, px, { pivot = "nw", color = C.ink })
  if from <= #words then
    p:text(table.concat(words, " ", from), text_x, ty + line_h, px, { pivot = "nw", wrap = full_w, color = C.ink })
  end
  if ask ~= false then
    p:hit("signin", { x = x, y = y, w = w, h = math.max(44, h) })
    p.meta = p.meta or {}
    p.meta.signin = { x = x, y = y, w = w, h = math.max(44, h) }
    p.meta.signin_link = { x = text_x, y = ty, w = link_w, px = px }
  end
  return h
end

local function slot_image(p, item, r)
  local inner = { x = r.x + 12, y = r.y + 12, w = r.w - 24, h = r.h - 24 }
  local ar = item.aspect or 1
  local iw = math.min(inner.w, inner.h * ar)
  local ih = iw / ar
  p:image(item.texture, item.anim, { x = inner.x + (inner.w - iw) / 2, y = inner.y + (inner.h - ih) / 2, w = iw, h = ih })
end

-- The item keeps its own art, with an equipment glyph marking its outfit category.
local function item_cell(p, r, item, selected)
  p:slot(r, selected, item ~= nil)
  if not item then return end
  slot_image(p, item, r)
  if item.kind == "outfit" then
    p:art(item.slot == "bow" and "eq_1" or "eq_6", r.x + r.w - 13, r.y + r.h - 13, 22)
  elseif item.count then
    p:text("×" .. item.count, r.x + r.w - 6, r.y + r.h - 11, 11, { pivot = "e" })
  end
  p:hit("item", r, item)
end

-- Leave the right side of the title row clear for its close target.
local function sheet_head(p, c)
  p:text("Backpack", c.x + 22, c.y + 31, 20, { font = "ui" })
  local cx, cy = c.x + c.w - 30, c.y + 31
  p:art("i_close", cx, cy, 34)
  p:hit("close", { x = cx - 22, y = cy - 22, w = 44, h = 44 })
end

-- The folder tabs' row on the card (lua/folder_tabs.lua): the strip under the title and the page below it.
function M.tab_row(c, tab)
  local s = M.TAB_STRIP
  local strip = { x = c.x + s.inset, y = c.y + s.top, w = c.w - 2 * s.inset, h = s.h }
  local tabs, page_y = Tabs.row(strip, #M.TABS, M.tab_index(tab))
  return tabs, { x = c.x + 10, y = page_y, w = c.w - 20, h = c.y + c.h - 10 - page_y }
end

-- Objects / Outfits / Characters as Decorate's folder tabs: the closed ones behind the page, then the page,
-- then the open tab standing on it so the two read as one sheet.
local function tab_row(p, c, m)
  local tabs, page = M.tab_row(c, m.tab)
  local ids = {}
  for i, t in ipairs(tabs) do
    ids[i] = M.TABS[i].id
    if not t.on then p:tab(t, M.TABS[i]) end
  end
  p:image(Tabs.TEXTURE, Tabs.ART.page, page, { cut = Tabs.CUT.page, border = 20 })
  for i, t in ipairs(tabs) do
    if t.on then p:tab(t, M.TABS[i]) end
    p:hit("tab", t.hit, M.TABS[i].id)
  end
  p.meta = p.meta or {}
  p.meta.tabs = Tabs.probe(tabs, ids)
end

-- The panel for model m at W x H. Returns { ops, hits, card, clip, content, meta } as CSS px, y down.
function M.layout(m, W, H, measure, safe, center)
  local count = M.count(m, m.tab)
  -- A guest/loading notice sits above the grid: give it room so three rows still fit on a tall card.
  local c = card_rect(W, H, safe, count, m.status ~= "ready" and 80 or (m.note and 32 or 0), center)
  local p = M.painter(W, H, measure)
  p:box({ x = 0, y = 0, w = W, h = H }, C.scrim)
  p:hit("scrim", { x = 0, y = 0, w = W, h = H })

  p:box(c, nil, { art = "box_cream" })
  p:hit("card", c)
  sheet_head(p, c)
  local clip = { x = c.x + 20, y = c.y + M.HEAD + 12, w = c.w - 40, h = c.h - M.HEAD - 32 }
  tab_row(p, c, m)

  if m.status ~= "ready" then
    local h = guest_notice(p, clip.x, clip.y, clip.w, m.status, m.account_ask)
    clip = { x = clip.x, y = clip.y + h + 10, w = clip.w, h = math.max(60, clip.h - h - 10) }
  elseif m.note then
    p:text(m.note, clip.x, clip.y, 13, { pivot = "nw", wrap = clip.w })
    local h = p:height(m.note, 13, "body", clip.w) + 8
    clip = { x = clip.x, y = clip.y + h, w = clip.w, h = clip.h - h }
  end

  local items = m[m.tab] or {}
  local slots = math.max(M.MIN_SLOTS, math.ceil(#items / M.COLS) * M.COLS)
  p:scroll(clip)
  for i = 1, slots do
    local col, row = (i - 1) % M.COLS, math.floor((i - 1) / M.COLS)
    local r = { x = clip.x + col * (c.slot_w + c.gap), y = clip.y + row * (c.slot_h + c.gap), w = c.slot_w, h = c.slot_h }
    local item = items[i]
    local selected = item and (item.kind == "character" and item.character == m.current
      or item.kind == "outfit" and (item.slot == "bow" and m.look.bow == item.ref
        or item.slot == "costume" and Wardrobe.is_worn(m.look, item.ref)))
    item_cell(p, r, item, selected)
  end
  p:fixed()
  local content = c.rows * c.slot_h + (c.rows - 1) * c.gap
  return { ops = p.ops, hits = p.hits, card = c, clip = clip, content = content, meta = p.meta }
end

-- The hit under x, y (CSS px), scrolled hits offset by scroll and kept inside the clip; the last wins.
function M.hit_at(L, x, y, scroll)
  for i = #L.hits, 1, -1 do
    local h = L.hits[i]
    local r = h.r
    local yy = h.layer == "scroll" and y + (scroll or 0) or y
    local in_clip = h.layer ~= "scroll"
      or (L.clip and x >= L.clip.x and x <= L.clip.x + L.clip.w and y >= L.clip.y and y <= L.clip.y + L.clip.h)
    if in_clip and x >= r.x and x <= r.x + r.w and yy >= r.y and yy <= r.y + r.h then return h end
  end
end

function M.max_scroll(L) return L and L.clip and math.max(0, (L.content or 0) - L.clip.h) or 0 end
function M.clamp_scroll(y, L) return math.max(0, math.min(M.max_scroll(L), y or 0)) end

return M

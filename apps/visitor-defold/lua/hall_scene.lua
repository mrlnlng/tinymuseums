-- Everything that stands or hangs in the hall, from its plan (lua/hall_plan.lua): the sprites to draw and tap, and
-- the words on the signs. What has not changed is not built again. No Defold calls.
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local Mounts = require "lua.hall_mounts"
local Signs = require "lua.signs"
local GuideTalk = require "lua.guide_talk"
local Cast = require "lua.npc_cast"

local M = {}

local S, Z = Plan.S, Plan.Z

M.GIFT_SHOP_URL = "https://www.inspiratiq.art/"
M.CAFE_URL = "https://buymeacoffee.com/inspiratiq"
M.COIN = { height = 0.3 * S, aspect = 256 / 255, peek = 0.55, height_ratio = 0.35, margin = { 0.063, 0.093 } }
M.WITHDRAWN_CANVAS = { w = 2.0525, h = 2.9 } -- a slot with no picture to measure: the usual portrait
M.ODYSSEY = { title = "The Odyssey Dash" }
M.ODYSSEY_PAINTING = { title = "Paper Boat Sails",
  description = "jiji first’s sailing lessons and he’s already trying to make ocean friends … with rubber duckies? 🐥🫧" }
local DOOR_LABELS = { atelier = "Costume Atelier", pond = "Lily Pond" }
local HOME_LABEL = "Your Room"

local AHEAD, WALL_AHEAD = 0.7 * S, 1.6 * S -- how far in front of a thing, or of a wall, a visitor stops
local ON_WALL = 0.5                        -- a sign's step in front of the wall art it hangs over
local NPC_H = 1.02 * S

-- A picture's size and its painted part (x, y, w, h), in the file's pixels: the plan's heights are the painted part's.
local function art(w, h, tx, ty, tw, th)
  return { w = w, h = h, tx = tx or 0, ty = ty or 0, tw = tw or w, th = th or h }
end

local PEDESTAL_A, PEDESTAL_B = { 338, 460 }, { 291, 460 }
local function pedestal(n, size, tx, ty, tw, th, voice)
  return { name = "pedestal-" .. n, art = art(size[1], size[2], tx, ty, tw, th), interactive = true, voice = voice, holds_helm = n == 4 }
end
local function scenery(key, name, file, picture, flags)
  local out = flags or {}
  out.key, out.name, out.remote, out.art = key, name, "pieces/scenery-" .. file, picture
  return out
end
-- `sheet`: the atlas that holds the picture when it is not the hall's. `prop`: what lua/booth.lua calls it.
local function booth(name, picture, prop)
  return { name = name, sheet = "booth", art = picture, prop = prop and name or nil, interactive = prop and true or nil, mask = not prop and nil or false }
end

-- By the plan's sprite name. Without a key here, the item's key is the plan's id.
local CAT = art(418, 500, 28, 39, 350, 440)
local LOOKS = {
  ["entrance-door"] = { key = "door", name = "door", art = art(633, 858, 0, 2, 632, 856), interactive = true, mask = false },
  ["member-door"] = { key = "md", name = "member-door", art = art(515, 813, 5, 4, 506, 805), interactive = true, mask = false },
  ["member-padlock"] = { key = "mk", name = "member-padlock", art = art(143, 196, 3, 2, 139, 193) },
  ["odyssey-door"] = scenery("od", "odyssey-door", "odyssey-door", art(802, 1024, 33, 22, 768, 1002),
    { interactive = true, mask = false, odyssey = true, title = M.ODYSSEY.title }),
  ["christmas-tree"] = { key = "hall-christmas-tree", name = "hall-christmas-tree", art = art(641, 879, 3, 3, 634, 876), interactive = true },
  ["gift-left"] = { key = "hall-gift-left", name = "hall-gift-left", art = art(193, 185, 3, 5, 188, 176) },
  ["gift-right"] = { key = "hall-gift-right", name = "hall-gift-right", art = art(201, 187, 4, 3, 193, 180) },
  ["help-cat"] = { key = "help-cat-1", name = "help-cat-1", art = art(419, 460), interactive = true },
  ["help-center"] = { key = "help-center", name = "help-center", art = art(811, 1039, 14, 2, 782, 1037), blocks = true },
  signpost = { key = "signpost", name = "post", sheet = "signs", art = art(480, 466) },
  ["atelier-column"] = { key = "pl", name = "atelier-column", art = art(549, 629) },
  ["atelier-rule-book"] = { key = "pc", name = "atelier-rule-book", art = art(502, 394) },
  ["prop-plant"] = { name = "prop-plant", art = art(203, 288) },
  ["booth-rug"] = booth("rug", art(1204, 255)),
  ["booth-stage"] = booth("stage", art(931, 879)),
  ["booth-table"] = booth("table", art(267, 219, 0, 1, 266, 217)),
  ["booth-balloon-pink"] = booth("balloon_pink", art(121, 306)),
  ["booth-balloon-yellow"] = booth("balloon_yellow", art(124, 316)),
  ["booth-santa"] = booth("santa", art(164, 80), true),
  ["booth-party"] = booth("party", art(83, 130), true),
  ["booth-glasses"] = booth("glasses", art(169, 83, 0, 0, 168, 82), true),
  ["booth-moustache"] = booth("moustache", art(128, 56, 1, 1, 126, 54), true),
  ["booth-bow"] = booth("bow", art(150, 130, 0, 0, 149, 129), true),
  ["pedestal-1"] = pedestal(1, PEDESTAL_A, 63, 34, 215, 422, "owl"),
  ["pedestal-2"] = pedestal(2, PEDESTAL_A, 63, 22, 215, 434),
  ["pedestal-3"] = pedestal(3, PEDESTAL_A, 63, 41, 215, 415, "harp"),
  ["pedestal-4"] = pedestal(4, PEDESTAL_B, 36, 38, 194, 416),
  ["pedestal-5"] = pedestal(5, PEDESTAL_B, 36, 50, 194, 404),
  ["cafe-front"] = scenery("c1", "cafe-front", "cafe-front", art(1024, 475, 24, 5, 976, 458)),
  ["cafe-sign"] = scenery("c2", "cafe-sign", "cafe-sign-removebg", art(779, 159, 20, 0, 749, 159)),
  ["cafe-menu"] = scenery("c3", "cafe-menu", "cafe-menu", art(380, 263, 7, 9, 364, 244)),
  ["cafe-buy-matcha"] = scenery("c4", "cafe-poster", "cafe-buy-matcha", art(640, 422),
    { interactive = true, mask = false, url = M.CAFE_URL, track = "cafe_poster" }),
  ["cafe-thanks-board"] = scenery("c5", "cafe-thanks", "cafe-thanks-board", art(350, 420, 0, 0, 350, 419)),
  ["cafe-cat-1"] = scenery("c6", "cafe-cat", "cafe-cat-1", CAT, { interactive = true, mask_name = "cafe-cat-1", cat_frame = 1 }),
  ["guestboard-board"] = scenery("b1", "guest-board", "guestboard-board-hall", art(720, 555, 16, 12, 687, 522),
    { interactive = true, mask_name = "guestboard-board-hall" }),
  ["guestboard-sit-area"] = scenery("b3", "guest-sit", "guestboard-sit-area", art(1024, 577, 1, 0, 1018, 574),
    { blocks = true, mask_name = "guestboard-sit-area" }),
  ["sothebys-desk"] = { key = "sothebys-desk", name = "sothebys-desk", art = art(198, 284, 0, 0, 197, 283) },
  ["gift-shop"] = scenery("g1", "gift-shop", "gift-shop", art(1024, 775, 17, 29, 993, 746)),
  ["gift-shop-button"] = { key = "g6-art", name = "gift-shop-button", art = art(432, 105, 0, 2, 432, 102) },
}
local ARCH = art(716, 1024, 47, 54, 623, 945)
local ATELIER_ARCH = art(716, 1024, 46, 163, 623, 837)
local FOREST_ARCH = art(785, 1024)
-- Each main anchor's door, and the sign over it, in the plan.
local MAIN = { atelier = { door = "atelier-door", sign = "atelier-sign" }, pond = { door = "pond-forest-door", sign = "lily-pond" } }
local SIGN_ASPECT = 227 / 50 -- assets/atelier/sign-atelier.png, whose place the Atelier's sign takes

-- An item standing at floor point (fx, fy), or hanging on a wall there: `picture`'s painted part is `h` high, its
-- lower edge `lift` above the floor. x, y, w, h are the whole picture's, which taps and masks measure by.
local function stand(key, name, picture, fx, fy, lift, h, z, room, approach)
  local k = h / picture.th
  local wx, foot = Plan.world(fx, fy, lift)
  return { key = key, name = name, interactive = false, z = z, fx = fx, fy = fy, room = room, approach = approach,
    x = wx + (picture.w / 2 - picture.tx - picture.tw / 2) * k, y = foot + (picture.ty + picture.th - picture.h / 2) * k,
    w = picture.w * k, h = picture.h * k }
end

-- A plain box on a wall or thing: `like` lends it its place on the floor.
local function box(key, name, like, x, y, w, h, z)
  return { key = key, name = name, interactive = false, x = x, y = y, w = w, h = h, z = z,
    fx = x, fy = like.fy, room = like.room, approach = like.approach }
end

local function dress(item, look)
  for k, v in pairs(look) do if k ~= "key" and k ~= "art" then item[k] = v end end
  return item
end

local function free(plan, x, y)
  local nx, ny = Floor.nearest(plan, x, y)
  return { x = nx, y = ny }
end

-- Words ---------------------------------------------------------------------------------------------

local TRACKING = 0.06 -- what a sign's spaced capitals add to each letter, in ems
local function letters(text) return #(text:gsub("[\128-\191]", "")) end
-- A line's width in ems of main/signs/sign.font, a little over: most letters take 0.55, a few 0.7, the thin ones 0.27.
local function measure(text)
  local _, wide = text:gsub("[MWmw]", "")
  local _, thin = text:gsub("[ !',.:;Ii]", "")
  return math.max(0.1, 0.55 * letters(text) + 0.15 * wide - 0.28 * thin)
end
local function shorten(text, most)
  if measure(text) <= most then return text end
  local kept, room = {}, most - measure("…")
  for ch in text:gmatch("[%z\1-\127\194-\244][\128-\191]*") do
    room = room - measure(ch)
    if room < 0 then break end
    kept[#kept + 1] = ch
  end
  return (table.concat(kept):gsub("[%s%p]+$", "")) .. "…"
end

-- A painting's title within `width`: one line, else two smaller ones, else cut. Returns lines, em.
local ONE, ONE_LEAST, TWO, TWO_LEAST = 0.3 * S, 0.24 * S, 0.26 * S, 0.18 * S
function M.title_lines(text, width)
  text = text:gsub("%s+", " "):gsub("^ ", ""):gsub(" $", "")
  local one = width / measure(text)
  if one >= ONE_LEAST then return { text }, math.min(ONE, one) end
  local most = width / TWO_LEAST
  local first, second, longest
  for at in text:gmatch("() ") do
    local a, b = text:sub(1, at - 1), text:sub(at + 1)
    local wa = measure(a)
    local n = math.max(wa, measure(b))
    -- The evenest break; when no break fits, the fullest first line.
    if wa <= most and (not longest or n < longest) then first, second, longest = a, b, n end
  end
  if not first then return { shorten(text, most) }, TWO_LEAST end
  return { first, shorten(second, most) }, math.max(TWO_LEAST, math.min(TWO, width / longest))
end

local PAD, LABEL_FOOT, LABEL_H, LABEL_TALL = 0.2 * S, 0.05 * S, 0.46 * S, 0.62 * S
-- The cream label under a painting: its board (an item) and its words (a sign).
local function label(key, sign_key, painting, title, widest)
  local lines, em = M.title_lines(title, widest - PAD)
  local longest = 0
  for _, line in ipairs(lines) do longest = math.max(longest, measure(line)) end
  local w, h = math.min(widest, longest * em + PAD), #lines > 1 and LABEL_TALL or LABEL_H
  local _, y = Plan.world(0, painting.fy, LABEL_FOOT + h / 2)
  local board = box(key, "plaque", painting, painting.fx, y, w, h, Z.label)
  board.of = painting.key
  return board, { key = sign_key, kind = "title", of = painting.key, text = title, lines = lines, em = em,
    x = board.x, y = y, w = w, h = h, z = Z.label }
end

-- A sign on a wall, its lower edge at `bottom`. A long one widens it, then shrinks its words;
-- `named`: a member's own name, which wraps (lua/signs.lua fit) and glows.
local SIGN_WIDEST, SIGN_PAD = 2.9 * S, 0.3 * S
local function wall_sign(key, text, x, wall, bottom, w, h, named)
  local lines, k = { text }, 1
  if named then lines, k = Signs.fit(text) end
  local em, longest = 0.42 * h * k, 0
  if #lines > 1 then h = h * Signs.TALL / Signs.SIGN.height end
  for i, line in ipairs(lines) do
    lines[i] = line:upper()
    longest = math.max(longest, measure(lines[i]) + TRACKING * letters(line))
  end
  w = math.max(w, math.min(SIGN_WIDEST, longest * em + SIGN_PAD))
  local wx, y = Plan.world(x, wall, bottom + h / 2)
  return { key = key, kind = "door", text = text, lines = lines, em = math.min(em, (w - SIGN_PAD) / longest), tracking = true,
    x = wx, y = y, w = w, h = h, z = Z.wall_art + ON_WALL, glow = named }
end

-- The signpost's words and the arrow under them, pointing on through the arch, on its panel (lua/signs.lua lobby).
local function post_sign(post, text)
  local per = post.w / Signs.POST_BOX.width
  local x = post.x + (Signs.POST_PANEL.x - Signs.POST_BOX.width / 2) * per
  local y = post.y + post.h / 2 - Signs.POST_PANEL.y * post.h / Signs.POST_BOX.height
  local w = Signs.POST_PANEL.width * per
  local em = w * 0.136
  local words, arrow = 1.1 * em, 1.15 * em
  local total = words + 0.1 * em + arrow
  local z = post.z + 0.001
  return { key = "to-exhibition", kind = "post", text = text, lines = { text }, em = em, x = x, y = y + total / 2 - words / 2, w = w, h = words, z = z,
    arrow = { x = x, y = y - total / 2 + arrow / 2, w = 1.15 * em, h = 0.6 * 1.15 * em, z = z, up = true } }
end

-- What never changes ----------------------------------------------------------------------------------

-- A plaque stretched across its middle third only, as three items.
local function stretched(add, key, like, x, y, w, h)
  local natural = h * 811 / 400
  local ends = 0.28 * natural
  local mid = math.max(0.44 * natural, w - 2 * ends)
  local left = x - (2 * ends + mid) / 2
  add(box(key .. "l", "plaque-l", like, left + ends / 2, y, ends, h, Z.wall_art))
  add(box(key .. "m", "plaque-m", like, left + ends + mid / 2, y, mid, h, Z.wall_art))
  add(box(key .. "r", "plaque-r", like, left + ends + mid + ends / 2, y, ends, h, Z.wall_art))
end

-- The plan's picture signs: the board's key, its words' key, the words' height as a share of the board's.
local BOARDS = {
  ["fun-zone-sign"] = { board = "b2", words = "b4", share = 0.52, aspect = 495 / 75 },
  ["gift-shop-sign"] = { board = "g3", words = "g5", share = 0.5, aspect = 495 / 72 },
  ["gift-shop-note"] = { board = "g2", words = "g4", share = 0.71, aspect = 651 / 297, whole = true },
}

local function build_fixed(plan)
  local F = { items = {}, signs = {}, by_key = {}, wall_art = {}, plan_signs = {}, stands = {}, approach = {}, hung = {} }
  local function add(item)
    F.items[#F.items + 1], F.by_key[item.key] = item, item
    return item
  end
  local function sign(s) F.signs[#F.signs + 1] = s end
  local function room(x, y) local r = plan.room_at(x, y); return r and r.id end

  for _, s in ipairs(plan.stands) do
    local look = LOOKS[s.sprite]
    if look then -- the residents and the sample coin are drawn elsewhere
      local key = s.stand and "s" .. (s.stand + 1) or look.key or s.id
      local item = add(dress(stand(key, look.name, look.art, s.x, s.y, s.lift or 0, s.h, s.flat and Z.rug + ON_WALL or Plan.z(s.y),
        s.room, free(plan, s.x, s.y - AHEAD)), look))
      if s.stand then
        item.stand = s.stand
        F.stands[s.stand + 1] = { item = item, half = look.art.tw / look.art.th * s.h / 2 }
      end
      if s.sprite == "signpost" then sign(post_sign(item, s.text)) end
    end
  end
  for n = 2, 4 do
    local cat = {}
    for k, v in pairs(F.by_key.c6) do cat[k] = v end
    cat.key, cat.name, cat.remote, cat.cat_frame = "c6" .. n, "cafe-cat-" .. n, "pieces/scenery-cafe-cat-" .. n, n
    cat.interactive, cat.mask_name = false, nil
    add(cat)
  end
  -- The cup is drawn on the counter's picture: only its box is an item.
  local counter = F.by_key.c1
  local u0, u1, v0, v1 = 0.594, 0.668, 0.452, 0.633
  local matcha = add(box("c7", "matcha", counter, counter.x + ((u0 + u1) / 2 - 0.5) * counter.w,
    counter.y + ((v0 + v1) / 2 - 0.5) * counter.h, (u1 - u0) * counter.w, (v1 - v0) * counter.h, counter.z + 0.001))
  matcha.pick_only, matcha.interactive, matcha.mask = true, true, false
  matcha.approach = free(plan, matcha.x, counter.fy - AHEAD)

  for _, a in ipairs(plan.wall_art) do
    F.wall_art[a.sprite] = a
    local look = LOOKS[a.sprite]
    if look and look.key ~= "md" and look.key ~= "mk" then
      add(dress(stand(look.key, look.name, look.art, a.x, a.wall, a.bottom, a.h, Z.wall_art, a.room or room(a.x, a.wall - AHEAD),
        free(plan, a.x, a.wall - WALL_AHEAD)), look))
    end
  end
  local od = F.by_key.od
  od.approach = { x = plan.places.odyssey.x, y = plan.places.odyssey.y }
  -- The gift shop's link: the painted pill is the tap target, inside the sprite's clear rows.
  local pill, spec = F.by_key["g6-art"], F.wall_art["gift-shop-button"]
  local _, middle = Plan.world(spec.x, spec.wall, spec.bottom + spec.h / 2)
  local button = add(box("g6", "gift-shop-button", pill, pill.x, middle, pill.w, spec.h, pill.z))
  button.interactive, button.mask, button.pick_only, button.url, button.track = true, false, true, M.GIFT_SHOP_URL, "gift_shop"

  for _, s in ipairs(plan.signs) do
    F.plan_signs[s.id] = s
    local board = BOARDS[s.sprite]
    if board then
      local wx, y = Plan.world(s.x, s.wall, s.bottom + s.h / 2)
      local like = { fy = s.wall, room = s.room or room(s.x, s.wall - AHEAD), approach = free(plan, s.x, s.wall - WALL_AHEAD) }
      if board.whole then add(box(board.board, "plaque", like, wx, y, s.w, s.h, Z.wall_art))
      else stretched(add, board.board, like, wx, y, s.w, s.h) end
      add(box(board.words, s.sprite, like, wx, y, s.h * board.share * board.aspect, s.h * board.share, Z.wall_art + ON_WALL))
    elseif s.id == "visitor-center" or s.id == "the-odyssey-dash" then
      sign(wall_sign(s.id, s.text, s.x, s.wall, s.bottom, s.w, s.h))
    end
  end

  local p = plan.fixed_painting
  local wx, y = Plan.world(p.x, p.wall, p.bottom + p.h / 2)
  local op = add({ key = "op", name = "odyssey-painting", x = wx, y = y, w = p.w, h = p.h, z = Z.art, interactive = true, mask = false,
    standalone_art = true, title = M.ODYSSEY_PAINTING.title, description = M.ODYSSEY_PAINTING.description,
    remote = "pieces/scenery-odyssey-painting", placeholder = "frame", fx = p.x, fy = p.wall, room = p.room,
    approach = free(plan, p.x, p.wall - WALL_AHEAD) })
  local plaque, words = label("qop", "top", op, op.title, p.w + 0.3 * S)
  add(plaque)
  sign(words)
  return F
end

local cache = setmetatable({}, { __mode = "k" })
local function fixed(plan)
  local F = cache[plan]
  if not F then F = build_fixed(plan); cache[plan] = F end
  return F
end

-- What changes ----------------------------------------------------------------------------------------

-- GET /api/hall image.preview: the piece's small artwork JPEG, drawn in the frame until the sharp one arrives.
function M.preview_of(image)
  local p = type(image) == "table" and image.preview or nil
  if type(p) ~= "table" or type(p.url) ~= "string" or p.url == "" then return nil end
  local w, h = tonumber(p.width), tonumber(p.height)
  if not (w and h and w > 0 and h > 0) then return nil end
  return { url = p.url, width = w, height = h }
end

-- GET /api/hall image.variants: the unframed artwork JPEGs, smallest first; nil when a record has none.
function M.variants_of(image)
  local list = type(image) == "table" and image.variants or nil
  if type(list) ~= "table" then return nil end
  local out = {}
  for _, v in ipairs(list) do
    local w, h = type(v) == "table" and tonumber(v.width), type(v) == "table" and tonumber(v.height)
    if w and h and w > 0 and h > 0 and type(v.url) == "string" and v.url ~= "" then
      out[#out + 1] = { url = v.url, width = w, height = h, bytes = tonumber(v.bytes) or 0 }
    end
  end
  table.sort(out, function(a, b) return a.width < b.width end)
  return #out > 0 and out or nil
end

-- The painting place `index`: its picture, or an empty frame while its page is on the way or once it is withdrawn.
local function painting(plan, F, index, slot)
  local d = slot and slot.display
  local canvas = d and d.canvas or slot and slot.canvas or M.WITHDRAWN_CANVAS
  local m = Mounts.place(index, canvas.w, canvas.h)
  local frame = m.wide and "frame-landscape" or "frame"
  local at = F.approach[index]
  if not at then at = free(plan, m.x, m.wall - WALL_AHEAD); F.approach[index] = at end
  local wx, y = Plan.world(m.x, m.wall, m.bottom + m.h / 2)
  local item = { key = "p" .. (index + 1), name = frame, x = wx, y = y, w = m.w, h = m.h, z = Z.art, interactive = false, slot = index,
    fx = m.x, fy = m.wall, room = m.room, approach = at }
  if d then
    local name = "piece-" .. d.pieceId:sub(1, 8)
    item.name, item.interactive, item.mask, item.placeholder = name, true, false, frame
    item.piece_id, item.title, item.artist, item.slug, item.artist_id = d.pieceId, d.title, d.artistName, d.slug, d.artistId
    item.description, item.remote, item.urls = d.description, "pieces/" .. name, d.image and d.image.pngUrls
    item.preview, item.variants = M.preview_of(d.image), M.variants_of(d.image)
  elseif slot then
    item.withdrawn = true
  else
    item.loading = true
  end
  return item, m
end

-- The same, with its label and title, kept while the hall holds the same slot: a new page costs only its own.
local function hung(plan, F, index, slot)
  local kept = F.hung[index]
  if kept and kept.slot == slot then return kept end
  kept = { slot = slot }
  local item, m = painting(plan, F, index, slot)
  kept.item = item
  if item.piece_id then
    kept.board, kept.words = label("q" .. (index + 1), "t" .. (index + 1), item, item.title or "", m.label_w)
  end
  F.hung[index] = kept
  return kept
end

-- The coin peeks out from behind its painting's frame, or from behind a pedestal: also when that painting is no
-- longer on view. While the painting's page is on the way there is no coin yet, so it never moves.
local function coin_items(add, plan, F, coin, on_view, waiting)
  local spec, side = M.COIN, coin.side
  local h = spec.height
  local w = h * spec.aspect
  if coin.spot ~= "pedestal" and on_view then
    local p = on_view
    local edge = p.x + side * (0.5 - spec.margin[side < 0 and 1 or 2]) * p.w
    local y = p.y + (spec.height_ratio - 0.5) * p.h
    add(box("k", "coin", p, edge + side * (spec.peek - 0.5) * w, y, w, h, Z.art - ON_WALL))
    if coin.found then return end
    -- The painting has no mask to let a tap through, so the part that shows has a box of its own.
    local hit = add(box("kh", "coin", p, edge + side * spec.peek * w / 2, y, spec.peek * w, h * 0.8, Z.art + 0.01))
    hit.coin, hit.pick_only, hit.interactive, hit.mask = true, true, true, false
  elseif coin.spot == "pedestal" or not waiting then
    local s = F.stands[coin.index % #F.stands + 1]
    local fx, fy = s.item.fx + side * (s.half + (spec.peek - 0.5) * w), s.item.fy + 0.02
    local wx, y = Plan.world(fx, fy, h / 2)
    add({ key = "k", name = "coin", coin = not coin.found, interactive = not coin.found, x = wx, y = y, w = w, h = h, z = Plan.z(fy),
      fx = fx, fy = fy, room = s.item.room, approach = free(plan, fx, fy - AHEAD) })
  end
end

local DOOR_H, DOOR_HIGHEST, DOOR_WIDEST = 2.4 * S, 2.6 * S, 3.4 * S
local function door_items(add, sign, plan, F, i, place)
  local d, main = place.door, MAIN[place.anchor]
  local x, wall = Plan.from_mock(place.x, place.wall)
  local at = {}
  at.x, at.y = Plan.from_mock(place.stand.x, place.stand.y)
  local r = plan.room_at(x, wall - AHEAD)
  local forest = d.style == "forest"
  local picture = d.to == "atelier" and ATELIER_ARCH or forest and FOREST_ARCH or d.style == "front" and LOOKS["entrance-door"].art or ARCH
  local h = main and F.wall_art[main.door].h or math.min(DOOR_H * (d.scale or 1), DOOR_HIGHEST, DOOR_WIDEST * picture.th / picture.tw)
  -- A door kept by a guide does not open: its guide is the way through.
  local guided = type(d.guide) == "table" and type(d.guide.npc) == "string"
  local name = d.to == "atelier" and "atelier-door" or forest and "door-" .. (d.id or i) or d.style == "front" and "door" or "gallery-door"
  local item = add(stand("d" .. i, name, picture, x, wall, 0, h, Z.wall_art, r and r.id, at))
  item.interactive, item.mask, item.to = d.to == "pond" or not guided, false, d.to
  if forest and d.to ~= "atelier" then item.remote = "pieces/scenery-pond-forest-door" end

  local text = type(d.label) == "string" and d.label ~= "" and d.label or DOOR_LABELS[d.to]
  if text then
    local s = main and (F.plan_signs[main.sign] or F.wall_art[main.sign])
    local sh = s and s.h or 0.48 * S
    sign(wall_sign("d" .. i, text, x, wall, s and s.bottom or h + 0.1 * S, s and s.w or sh * SIGN_ASPECT, sh))
  end
  if not guided then return end
  local gx, gy = x + picture.tw / picture.th * h / 2 + 0.45 * S, wall - S
  local post = place.anchor == "pond" and plan.people.moss
  if post then gx, gy = post.x, post.y end
  local feet = free(plan, gx, gy)
  local _, floor_y = Plan.world(feet.x, feet.y)
  local member = Cast.member(d.guide.npc) or { anchorX = Cast.FRAME.width / 2 }
  local px = NPC_H / 192 -- a resident's painted height in its cel
  local w, high = Cast.FRAME.width * px, Cast.FRAME.height * px
  add({ key = "gd" .. i, name = "door-guide", x = feet.x - member.anchorX * px + w / 2, y = floor_y + Cast.FRAME.anchorY * px - high / 2,
    w = w, h = high, z = Plan.z(feet.y), interactive = true, guide = d.guide, to = d.to, pick_only = true,
    spot = { npc = d.guide.npc, x = feet.x, floor_y = floor_y, guide = d.guide, to = d.to, fx = feet.x, fy = feet.y, facing = -1, px = px },
    fx = feet.x, fy = feet.y, room = r and r.id, approach = free(plan, feet.x - S, feet.y - 0.4 * S) })
end

local function member_door(add, sign, plan, F, member, member_sign)
  local a, look, home = F.wall_art["member-door"], LOOKS["member-door"], plan.places.home
  local at = { x = home.x, y = home.y }
  local door = add(dress(stand("md", look.name, look.art, a.x, a.wall, a.bottom, a.h, Z.wall_art, "dressing", at), look))
  door.to, door.member_door, door.locked = "home", true, not member
  door.title = member and "Your room" or "Your room (locked)"
  if not member then
    local lock, l = F.wall_art["member-padlock"], LOOKS["member-padlock"]
    add(stand("mk", l.name, l.art, lock.x, lock.wall, lock.bottom, lock.h, Z.wall_art + 0.1, "dressing", at))
  end
  local s = F.plan_signs["your-room"]
  sign(wall_sign("md", member and member_sign and member_sign.label or HOME_LABEL, s.x, s.wall, s.bottom, s.w, s.h, member))
end

-- args: { plan, slots = list by index + 1 (gaps allowed), total, doors = lua/hall_doors.lua place(), member,
-- member_sign = { label } once the member's name is known, coin }. Items and signs are shared between builds: read
-- them, never write to them; and hand in a changed slot as a new table (lua/hall.lua add_page does).
function M.build(args)
  local plan, member = args.plan, args.member == true
  local F = fixed(plan)
  local items, signs, by_key = {}, {}, {}
  local function add(item)
    items[#items + 1], by_key[item.key] = item, item
    return item
  end
  local function sign(s) signs[#signs + 1] = s end
  for _, item in ipairs(F.items) do add(item) end
  for _, s in ipairs(F.signs) do sign(s) end
  local slots, total, coin = args.slots, args.total or 0, args.coin
  for index = 0, total - 1 do
    local p = hung(plan, F, index, slots[index + 1])
    add(p.item)
    if p.board then add(p.board); sign(p.words) end
  end
  if coin and not coin.gone then
    local p = by_key["p" .. (coin.index + 1)]
    coin_items(add, plan, F, coin, p and p.piece_id and p or nil, p ~= nil and p.loading == true)
  end
  for i, place in ipairs(args.doors) do door_items(add, sign, plan, F, i, place) end
  member_door(add, sign, plan, F, member, args.member_sign)
  return { items = items, signs = signs, by_key = by_key }
end

return M

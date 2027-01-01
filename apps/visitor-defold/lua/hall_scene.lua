-- Everything that stands or hangs in the hall, from its plan (lua/hall_plan.lua): the sprites to draw and tap, and
-- the words on the signs. What has not changed is not built again. No Defold calls.
local Data = require "lua.hall_plan_data"
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local Doors = require "lua.hall_doors"
local Shell = require "lua.hall_shell"
local Mounts = require "lua.hall_mounts"
local Signs = require "lua.signs"
local GuideTalk = require "lua.guide_talk"
local Cast = require "lua.npc_cast"
local Level = require "lua.hall_level"

local M = {}

local U, Z = Plan.U, Plan.Z
local S = 164 / 1.5 * U -- sizes below are in tiles, of which a visitor is one and a half high

M.GIFT_SHOP_URL = "https://www.inspiratiq.art/"
M.CAFE_URL = "https://buymeacoffee.com/inspiratiq"
M.COIN = { height = 0.3 * S, aspect = 256 / 255, peek = 0.55, height_ratio = 0.35, margin = { 0.063, 0.093 } }
M.WITHDRAWN_CANVAS = { w = 2.0525, h = 2.9 } -- a slot with no picture to measure: the usual portrait
M.ODYSSEY = { title = "The Odyssey Dash" }
M.ODYSSEY_PAINTING = { title = "Paper Boat Sails",
  description = "jiji first’s sailing lessons and he’s already trying to make ocean friends … with rubber duckies? 🐥🫧" }
local DOOR_LABELS = { atelier = "Costume Atelier", pond = "Lily Pond" }
local HOME_LABEL = "Your Room"

local ASIDE, WIDE = 70 * U, 300 * U -- how far beside a thing a visitor stops; in front of one this wide
local ON_WALL = 0.01                -- a sign's step in front of the wall art it hangs over
local LAYER = 0.001                 -- from one prop of the plan to the next
local NPC_H = 82 * U -- half a visitor, as in lua/npc_hall.lua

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
  ["atelier-column"] = { key = "pl", name = "atelier-column", art = art(549, 629) },
  ["atelier-rule-book"] = { key = "pc", name = "atelier-rule-book", art = art(502, 394) },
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

-- An item whose picture's painted part is `h` high, its middle at `x` and its lower edge at height `y`. x, y, w, h are
-- the whole picture's, which taps and masks measure by, and `foot` its lower edge. `approach` is where a visitor stands for it, and fy the
-- height of the surface under both.
local function stand(key, name, picture, x, y, h, z, room, approach)
  local k = h / picture.th
  return { key = key, name = name, interactive = false, z = z, fx = x, fy = approach.y, foot = y, room = room, approach = approach,
    x = x + (picture.w / 2 - picture.tx - picture.tw / 2) * k, y = y + (picture.ty + picture.th - picture.h / 2) * k,
    w = picture.w * k, h = picture.h * k }
end

-- A plain box on a wall or thing: `like` lends it its place in the hall.
local function box(key, name, like, x, y, w, h, z)
  return { key = key, name = name, interactive = false, x = x, y = y, w = w, h = h, z = z,
    fx = x, fy = like.fy, room = like.room, approach = like.approach }
end

local function dress(item, look)
  for k, v in pairs(look) do if k ~= "key" and k ~= "art" then item[k] = v end end
  return item
end

-- Is this one of the things the visitor at x, y can use: on their floor, with no closed wall between? The great hall's
-- stair is on both of its floors.
function M.responds(plan, item, x, y)
  if Level.apart(plan, x, y, item.fx, item.fy) then return true end
  local s = item.stair and plan.stairs[item.stair]
  return s ~= nil and s.room == s.to and Level.apart(plan, x, y, s.top_x, s.top_y) ~= nil
end

local function free(plan, x, y)
  local nx, ny = Floor.nearest(plan, x, y)
  return { x = nx, y = ny }
end

-- Beside a standing thing `half` its width from its middle, on the side with more room, so it stays in sight.
local function beside(plan, x, y, half)
  if 2 * half < WIDE then
    local r = plan.room_at(x)
    x = x + (x < (r.x0 + r.x1) / 2 and 1 or -1) * (half + ASIDE)
  end
  return free(plan, x, y)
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
-- The paper plaque under a painting. main/signs/placards.script writes on it, and the title over the frame.
local function plaque(key, painting, y, w, h)
  local board = box(key, "plaque", painting, painting.x, y, w, h, Z.label)
  board.under = painting.key
  return board
end

-- A sign on a wall, its lower edge at `bottom`. A long one widens it, then shrinks its words;
-- `named`: a member's own name, which wraps (lua/signs.lua fit) and glows.
local SIGN_WIDEST, SIGN_PAD = 2.9 * S, 0.3 * S
local function wall_sign(key, text, x, bottom, w, h, named)
  local lines, k = { text }, 1
  if named then lines, k = Signs.fit(text) end
  local em, longest = 0.42 * h * k, 0
  if #lines > 1 then h = h * Signs.TALL / Signs.SIGN.height end
  for i, line in ipairs(lines) do
    lines[i] = (line:upper():gsub("é", "É")) -- the only accent in the rooms' own names
    longest = math.max(longest, measure(lines[i]) + TRACKING * letters(line))
  end
  w = math.max(w, math.min(SIGN_WIDEST, longest * em + SIGN_PAD))
  return { key = key, kind = "door", text = text, lines = lines, em = math.min(em, (w - SIGN_PAD) / longest), tracking = true,
    x = x, y = bottom + h / 2, w = w, h = h, z = Z.wall_art + ON_WALL, glow = named }
end

-- A signpost: a marquee with the room's name over a board for each place, pointing the way the walk there sets off.
-- Returns the sign (main/signs/signs.script draws it), and its boards, which are tapped to walk there.
local function signpost(plan, post)
  local P = Signs.POST
  local top = post.y + P.first + P.step * (#post.to - 1) + 24 * U + P.marquee.h * P.k / 2
  local s = { key = post.id, kind = "post", lines = {}, text = post.name, name = (post.name:upper():gsub("é", "É")), room = post.room,
    x = post.x, foot = post.y, top = top, w = P.marquee.w * P.k, z = Z.prop + 0.2, blades = {} }
  for i, to in ipairs(post.to) do
    local goal = plan.places[to.place]
    local way = 1
    for _, leg in ipairs(Floor.path(plan, post.x, post.floor, goal.x, goal.y)) do
      if math.abs(leg.x - post.x) > U then way = leg.x < post.x and -1 or 1 break end
    end
    local words = (to.text:upper():gsub("é", "É"))
    local climb = goal.y > post.floor and 1 or goal.y < post.floor and -1 or 0
    local w = math.max(P.blade.least, measure(words) * P.em + P.blade.pad + (climb ~= 0 and 20 * U or 0))
    s.blades[i] = { key = post.id .. "-" .. i, text = to.text, words = words, colour = to.colour, way = way, climb = climb, go = goal,
      x = post.x + way * P.blade.lean, y = post.y + P.first + P.step * (#post.to - i), w = w, h = P.blade.h * P.blade.k }
    s.w = math.max(s.w, w + 2 * P.blade.lean)
  end
  s.h = top + P.marquee.h * P.k / 2 - post.y
  s.y = post.y + s.h / 2
  return s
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

-- Through an arch a painting of the next room shows small and out of reach, or a piece of its furniture. Shares of the
-- opening: the most a glimpse may be, the painting's lower edge, over the far skirting, and the floor the furniture stands on.
local GLIMPSE = { w = 0.56, h = 0.45, hung = 0.485, floor = 0.29 }

-- The next room's id, and its painting places, the nearest to its side of the arch first.
local function beyond(plan, portal)
  local far, list = nil, {}
  for _, p in ipairs(plan.portals) do if p.id == portal.to then far = p end end
  for index, at in pairs(plan.stances) do
    if plan.room_at(at.x).id == far.room then list[#list + 1] = { index = index, off = math.abs(at.x - far.x) } end
  end
  table.sort(list, function(a, b) if a.off ~= b.off then return a.off < b.off end return a.index < b.index end)
  return far.room, list
end

local function glimpse(spot, from)
  if spot.from == from then return spot.item end
  local way = spot.way
  local item, k = {}, math.min(GLIMPSE.w * way.w / from.w, GLIMPSE.h * way.h / from.h)
  for _, field in ipairs { "name", "sheet", "placeholder", "remote", "urls", "preview", "variants" } do item[field] = from[field] end
  item.key, item.interactive, item.x, item.w, item.h = spot.key, false, way.x, from.w * k, from.h * k
  item.y = way.y + ((from.slot and GLIMPSE.hung or GLIMPSE.floor) - 0.5) * way.h + item.h / 2
  item.z, item.fx, item.fy, item.room, item.approach = Z.wall_art, way.fx, way.fy, way.room, way.approach
  spot.from, spot.item = from, item
  return item
end

local ARCH_H = Data.arch.h * U
local GAP = 4 * U -- between a sign and what it hangs over
local STAIR_WIDE, STAIR_HIGH = 187 * U, 479 * U -- how far the picture of a stair reaches from its foot, and its posts up
local HEADS = 200 * U -- over the head of someone on a stair's top step
local RUNNER = 60 * U -- how far below the feet a runner still takes a tap

-- A way to another room: its label, and the box that a tap on it lands in.
local function way_through(add, sign, p)
  local at = { x = p.x, y = p.y }
  local function way(x, y, w, h)
    local it = add(box("way-" .. p.id, "way", { fy = p.y, room = p.room, approach = at }, x, y, w, h, Z.wall_art))
    it.portal, it.title, it.interactive, it.pick_only, it.mask = p.id, p.label, true, true, false
    return it
  end
  if p.kind == "arch" then
    sign(wall_sign("to-" .. p.id, p.label, p.x, p.y + p.h + GAP, 0, 0.32 * S))
    return way(p.x, p.y + p.h / 2, p.w, p.h)
  end
  -- In the strip of floor the view keeps below the feet, an arrow on either side pointing out at the viewer.
  local words = wall_sign("to-" .. p.id, p.label, p.x, p.y - 48 * U, 0, 0.32 * S)
  words.exit = { x = p.x, y = p.y, off = words.w / 2 + 30 * U, w = 50 * U, h = 27 * U }
  sign(words)
  way(p.x, p.y - RUNNER / 2, p.w, RUNNER)
end

-- A stair: the box over its steps, in each of its rooms, and the names of where it leads.
local function stairs(add, sign, plan, s)
  local function step(key, room, x, y, low, high)
    local it = add(box(key, "stair", { fy = y, room = room, approach = { x = x, y = y } }, x, (low + high) / 2, 2 * s.half, high - low, Z.stair))
    it.stair, it.title, it.interactive, it.pick_only, it.mask = s.n, "Stairs", true, true, false
    return it
  end
  local function named(room, y)
    for _, d in ipairs(plan.destinations) do if d.room == room and d.y == y then return d.name end end
  end
  local up, down, h = named(s.to, s.top_y), named(s.room, s.y), 0.32 * S
  local foot = step("stair-" .. s.n, s.room, s.x, s.y, s.y, s.top_y)
  if s.room == s.to then
    -- Over the opening it climbs to, clear of its posts and the rail.
    local words = wall_sign("up-" .. s.n, up, (s.x + s.top_x) / 2, s.y + STAIR_HIGH + GAP, 0, h)
    words.ground = true
    sign(words)
    foot.title = "Stairs: " .. up .. " and " .. down
  else
    sign(wall_sign("up-" .. s.n, up, (s.x + s.top_x - s.shift) / 2, Shell.STAIR_DOOR.top * U + GAP, 0, h))
    foot.title = "Stairs up: " .. up
    step("stair-" .. s.n .. "-top", s.to, s.top_x, s.top_y, s.top_y / 2, s.top_y).title = "Stairs down: " .. down
  end
  sign(wall_sign("down-" .. s.n, down, s.top_x, s.top_y + HEADS, 0, h))
end

-- The name of the room that the floor runs on into, on the wall near that end: raised over whatever may hang there.
local END_GAP = 36 * U
local function name_plates(F, add, sign, plan)
  local taken = {}
  local function take(room, x, y, w, h) taken[#taken + 1] = { room = room, x = x, y = y, w = w, h = h } end
  for _, it in ipairs(F.items) do take(it.room, it.x, it.y, it.w, it.h) end
  for index in pairs(plan.stances) do
    -- The widest and the tallest canvas between them fill all that a painting here may.
    local wide, tall = Mounts.place(index, 1000, 1), Mounts.place(index, 1, 1000)
    take(wide.room, wide.x, tall.bottom + tall.h / 2, wide.w, tall.h)
    take(wide.room, wide.x, wide.label_y, wide.label_w, wide.label_h)
  end
  for _, s in ipairs(plan.stairs) do
    take(s.room, s.x, s.y + STAIR_HIGH / 2, 2 * STAIR_WIDE, STAIR_HIGH)
    take(s.to, s.top_x, s.y + STAIR_HIGH / 2, 2 * STAIR_WIDE, STAIR_HIGH)
  end
  for _, s in ipairs(F.signs) do taken[#taken + 1] = s end
  for _, p in ipairs(plan.portals) do
    if p.kind == "side" then
      local words = wall_sign("to-" .. p.id, p.label, p.x, p.y + ARCH_H + GAP, 0, 0.32 * S)
      words.room, words.x = p.room, p.x + (p.side == "left" and 1 or -1) * (END_GAP + words.w / 2)
      local i = 1
      while taken[i] do
        local t = taken[i]
        i = i + 1
        if t.room == p.room and math.abs(t.x - words.x) < (t.w + words.w) / 2 and math.abs(t.y - words.y) < (t.h + words.h) / 2 - 1e-9 then
          words.y, i = t.y + (t.h + words.h) / 2 + GAP / 2, 1
        end
      end
      sign(words)
      local it = add(box("way-" .. p.id, "way", { fy = p.y, room = p.room, approach = { x = p.x, y = p.y } }, words.x, words.y, words.w, words.h, Z.wall_art))
      it.fx, it.portal, it.title, it.interactive, it.pick_only, it.mask = p.x, p.id, p.label, true, true, false
    end
  end
end

local function build_fixed(plan)
  local F = { items = {}, signs = {}, by_key = {}, wall_art = {}, plan_signs = {}, stands = {}, hung = {}, glimpses = {} }
  local function add(item)
    F.items[#F.items + 1], F.by_key[item.key] = item, item
    return item
  end
  local function sign(s) F.signs[#F.signs + 1] = s; s.room = s.room or plan.room_at(s.x).id end
  local function floor_of(room) return plan.by_id[room].y0 end

  for _, s in ipairs(plan.stands) do
    local look = LOOKS[s.sprite]
    if look then -- the residents and the sample coin are drawn elsewhere
      local key = s.stand and "s" .. (s.stand + 1) or look.key or s.id
      local half = look.art.tw / look.art.th * s.h / 2
      local item = add(dress(stand(key, look.name, look.art, s.x, s.y, s.h, s.z, s.room, beside(plan, s.x, floor_of(s.room), half)), look))
      if s.stand then
        item.stand = s.stand
        F.stands[s.stand + 1] = { item = item, half = half }
      end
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
    counter.y + ((v0 + v1) / 2 - 0.5) * counter.h, (u1 - u0) * counter.w, (v1 - v0) * counter.h, counter.z + LAYER / 2))
  matcha.pick_only, matcha.interactive, matcha.mask = true, true, false
  matcha.approach = free(plan, matcha.x, counter.fy)

  for _, a in ipairs(plan.wall_art) do
    F.wall_art[a.sprite] = a
    local look = LOOKS[a.sprite]
    if look and look.key ~= "md" and look.key ~= "mk" then
      add(dress(stand(look.key, look.name, look.art, a.x, a.y, a.h, Z.wall_art, a.room, free(plan, a.x, floor_of(a.room))), look))
    end
  end
  local od = F.by_key.od
  od.approach = { x = plan.places.odyssey.x, y = plan.places.odyssey.y }
  -- The gift shop's link: the painted pill is the tap target, inside the sprite's clear rows.
  local pill, spec = F.by_key["g6-art"], F.wall_art["gift-shop-button"]
  local button = add(box("g6", "gift-shop-button", pill, pill.x, spec.y + spec.h / 2, pill.w, spec.h, pill.z))
  button.interactive, button.mask, button.pick_only, button.url, button.track = true, false, true, M.GIFT_SHOP_URL, "gift_shop"

  for _, s in ipairs(plan.signs) do
    F.plan_signs[s.id] = s
    local board = BOARDS[s.sprite]
    if board then
      local at = free(plan, s.x, floor_of(s.room))
      local wx, y, like = s.x, s.y + s.h / 2, { fy = at.y, room = s.room, approach = at }
      if board.whole then add(box(board.board, "plaque", like, wx, y, s.w, s.h, Z.wall_art))
      else stretched(add, board.board, like, wx, y, s.w, s.h) end
      add(box(board.words, s.sprite, like, wx, y, s.h * board.share * board.aspect, s.h * board.share, Z.wall_art + ON_WALL))
    elseif s.id == "visitor-center" or s.id == "the-odyssey-dash" then
      sign(wall_sign(s.id, s.text, s.x, s.y, s.w, s.h))
    end
  end

  local p = plan.fixed_painting
  local at = { x = p.stance.x, y = p.stance.y }
  local op = add({ key = "op", name = "odyssey-painting", x = p.x, y = p.y + p.h / 2, w = p.w, h = p.h, z = Z.art, interactive = true, mask = false,
    standalone_art = true, title = M.ODYSSEY_PAINTING.title, description = M.ODYSSEY_PAINTING.description,
    remote = "pieces/scenery-odyssey-painting", placeholder = "frame", fx = p.x, fy = at.y, room = p.room, approach = at })
  add(plaque("qop", op, p.label_y, p.label_w, p.label_h))

  for _, w in ipairs(plan.portals) do
    if w.kind == "arch" or w.kind == "runner" then
      local way = way_through(add, sign, w)
      if way then
        local next_room, places = beyond(plan, w)
        local spot = { key = "glimpse-" .. w.id, way = way, places = places }
        F.glimpses[#F.glimpses + 1] = spot
        -- For a room with nothing hung in it: the biggest thing that stands there.
        for _, it in ipairs(F.items) do
          if it.room == next_room and it.z > Z.prop and it.z < Z.stair and not it.pick_only
            and (not spot.furniture or it.w * it.h > spot.furniture.w * spot.furniture.h) then spot.furniture = it end
        end
      end
    end
  end
  for _, s in ipairs(plan.stairs) do stairs(add, sign, plan, s) end
  for _, post in ipairs(plan.posts) do
    local s = signpost(plan, post)
    sign(s)
    for _, b in ipairs(s.blades) do
      local it = add(box(b.key, "signpost", { fy = post.floor, room = post.room, approach = b.go }, b.x, b.y, b.w, b.h, s.z))
      it.go, it.title, it.interactive, it.pick_only, it.mask = b.go, "Walk to " .. b.text, true, true, false
    end
  end
  name_plates(F, add, sign, plan)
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
  local at = plan.stances[index]
  local item = { key = "p" .. (index + 1), name = frame, x = m.x, y = m.bottom + m.h / 2, w = m.w, h = m.h, z = Z.art, interactive = false, slot = index,
    fx = at.x, fy = at.y, room = m.room, approach = at }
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

-- The same, with its plaque, kept while the hall holds the same slot: a new page costs only its own.
local function hung(plan, F, index, slot)
  local kept = F.hung[index]
  if kept and kept.slot == slot then return kept end
  kept = { slot = slot }
  local item, m = painting(plan, F, index, slot)
  kept.item = item
  if item.piece_id then
    kept.board = plaque("q" .. (index + 1), item, m.label_y, m.label_w, m.label_h)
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
    add(box("k", "coin", p, edge + side * (spec.peek - 0.5) * w, y, w, h, Z.art - 0.01))
    if coin.found then return end
    -- The painting has no mask to let a tap through, so the part that shows has a box of its own.
    local hit = add(box("kh", "coin", p, edge + side * spec.peek * w / 2, y, spec.peek * w, h * 0.8, Z.art + 0.01))
    hit.coin, hit.pick_only, hit.interactive, hit.mask = true, true, true, false
  elseif coin.spot == "pedestal" or not waiting then
    local s = F.stands[coin.index % #F.stands + 1]
    local off, room, y = s.half + (spec.peek - 0.5) * w, plan.by_id[s.item.room], s.item.foot
    -- A pedestal at a room's very end hides it on the other side.
    if s.item.fx - off - w / 2 < room.x0 then side = 1 elseif s.item.fx + off + w / 2 > room.x1 then side = -1 end
    local x = s.item.fx + side * off
    add({ key = "k", name = "coin", coin = not coin.found, interactive = not coin.found, x = x, y = y + h / 2, w = w, h = h,
      z = s.item.z - LAYER / 2, fx = x, fy = s.item.fy, room = s.item.room, approach = beside(plan, x, s.item.fy, w / 2) })
  end
end

local DOOR_H, DOOR_HIGHEST, DOOR_WIDEST = 2.4 * S, 2.6 * S, 3.4 * S
local function door_items(add, sign, plan, F, i, place)
  local d, main = place.door, MAIN[place.anchor]
  local x, y = Doors.world(plan, place)
  local at, r = { x = x, y = y }, plan.room_at(x)
  local foot = y + Data.back * U
  local forest = d.style == "forest"
  local picture = d.to == "atelier" and ATELIER_ARCH or forest and FOREST_ARCH or d.style == "front" and LOOKS["entrance-door"].art or ARCH
  local h = main and F.wall_art[main.door].h or math.min(DOOR_H * (d.scale or 1), DOOR_HIGHEST, DOOR_WIDEST * picture.th / picture.tw)
  -- A door kept by a guide does not open: its guide is the way through.
  local guided = type(d.guide) == "table" and type(d.guide.npc) == "string"
  local name = d.to == "atelier" and "atelier-door" or forest and "door-" .. (d.id or i) or d.style == "front" and "door" or "gallery-door"
  local item = add(stand("d" .. i, name, picture, x, foot, h, Z.wall_art, r.id, at))
  item.interactive, item.mask, item.to = d.to == "pond" or not guided, false, d.to
  if forest and d.to ~= "atelier" then item.remote = "pieces/scenery-pond-forest-door" end

  local text = type(d.label) == "string" and d.label ~= "" and d.label or DOOR_LABELS[d.to]
  if text then
    local s = main and (F.plan_signs[main.sign] or F.wall_art[main.sign])
    local sh = s and s.h or 0.48 * S
    sign(wall_sign("d" .. i, text, x, s and s.y or foot + h + 0.1 * S, s and s.w or sh * SIGN_ASPECT, sh))
  end
  if not guided then return end
  local gx, gy = x + picture.tw / picture.th * h / 2 + 0.45 * S, y
  local post = place.anchor == "pond" and plan.people.moss
  if post then gx, gy = post.x, post.y end
  local feet = free(plan, gx, gy)
  local floor_y = feet.y
  local member = Cast.member(d.guide.npc) or { anchorX = Cast.FRAME.width / 2 }
  local px = NPC_H / 192 -- a resident's painted height in its cel
  local w, high = Cast.FRAME.width * px, Cast.FRAME.height * px
  add({ key = "gd" .. i, name = "door-guide", x = feet.x - member.anchorX * px + w / 2, y = floor_y + Cast.FRAME.anchorY * px - high / 2,
    w = w, h = high, z = Plan.z(), interactive = true, guide = d.guide, to = d.to, pick_only = true,
    spot = { npc = d.guide.npc, x = feet.x, floor_y = floor_y, guide = d.guide, to = d.to, fx = feet.x, fy = feet.y, facing = -1, px = px },
    fx = feet.x, fy = feet.y, room = r.id, approach = free(plan, feet.x - S, feet.y) })
end

local function member_door(add, sign, plan, F, member, member_sign)
  local a, look, home = F.wall_art["member-door"], LOOKS["member-door"], plan.places.home
  local at = { x = home.x, y = home.y }
  local door = add(dress(stand("md", look.name, look.art, a.x, a.y, a.h, Z.wall_art, a.room, at), look))
  door.to, door.member_door, door.locked = "home", true, not member
  door.title = member and "Your room" or "Your room (locked)"
  if not member then
    local lock, l = F.wall_art["member-padlock"], LOOKS["member-padlock"]
    add(stand("mk", l.name, l.art, lock.x, lock.y, lock.h, Z.wall_art + LAYER, lock.room, at))
  end
  local s = F.plan_signs["your-room"]
  sign(wall_sign("md", member and member_sign and member_sign.label or HOME_LABEL, s.x, s.y, s.w, s.h, member))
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
    if p.board then add(p.board) end
  end
  for _, spot in ipairs(F.glimpses) do
    local from = spot.furniture
    for i = #spot.places, 1, -1 do
      local p = by_key["p" .. (spot.places[i].index + 1)]
      if p and not p.withdrawn then from = p end
    end
    if from then add(glimpse(spot, from)) end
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

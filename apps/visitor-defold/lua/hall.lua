-- The paginated hall: GET /api/hall pages in, the hall layout (lua/layout.lua) and the sprites each slot
-- puts on the wall out, plus which of them stand near the camera. No Defold calls.
local Layout = require "lua.layout"
local C = require "lua.config"
local GuideTalk = require "lua.guide_talk"
local Signs = require "lua.signs"
local NpcPlaces = require "lua.npc_places"

local M = {}

-- A door set under a painting: behind the floor (-0.4), in front of the skirting (-0.47).
local UNDER_DOOR_Z = -0.42
local PLAQUE = { w = 0.86, aspect = 811 / 400, gap = 0.05, clearance = 0.03, z = 0.4 } -- config.ts:64; @2x plaque
local BASEBOARD_H = 0.17                                                              -- config.ts:12
-- pedestal.ts createPedestal: variant i picks the manifest's pedestals[i % 5] (public/assets/manifest.json).
local PEDESTALS = {
  { name = "pedestal-1", aspect = 862 / 1173, voice = "owl" },
  { name = "pedestal-2", aspect = 862 / 1173 },
  { name = "pedestal-3", aspect = 862 / 1173, voice = "harp" },
  { name = "pedestal-4", aspect = 821 / 1299 },
  { name = "pedestal-5", aspect = 821 / 1299 },
}
local PEDESTAL = { h = 1.55, y = 0.6, z = 0.3 } -- config.ts:68-71
-- A withdrawn slot whose work was never framed (GET /api/hall?stable=1 canvas null): the usual portrait size.
local WITHDRAWN_CANVAS = { w = 2.0525, h = 2.9 }
-- Scenery streamed like the paintings (assets/pieces/scenery-*); aspects are the @2x art's.
local function streamed(items, key, name, art, x, y, h, aspect, z, w)
  items[#items + 1] = { key = key, name = name, x = x, y = y, w = w or h * aspect, h = w and w / aspect or h, z = z,
    interactive = false, remote = "pieces/scenery-" .. art }
end
-- A plaque stretched across its middle third only (board.ts stretchedBoard, CUTS 0.28 / 0.72).
local function sign(items, key, x, y, w, h, z)
  local natural = h * PLAQUE.aspect
  local ends = 0.28 * natural
  local mid = math.max(0.44 * natural, w - 2 * ends)
  local left = x - (2 * ends + mid) / 2
  items[#items + 1] = { key = key .. "l", name = "plaque-l", x = left + ends / 2, y = y, w = ends, h = h, z = z, interactive = false }
  items[#items + 1] = { key = key .. "m", name = "plaque-m", x = left + ends + mid / 2, y = y, w = mid, h = h, z = z, interactive = false }
  items[#items + 1] = { key = key .. "r", name = "plaque-r", x = left + ends + mid + ends / 2, y = y, w = ends, h = h, z = z, interactive = false }
end
-- door-art.ts doorArtUrl: forest -> pond/forest-door, front -> the entrance door, else the gallery door.
-- The owner redrew the forest door (the same art the pond uses), so its streamed tiers are 490x640 and
-- 785x1024 now; the aspect is the trimmed PNG's (611x798), not the web's old 1169/1740 painted door.
local DOOR_ART = { forest = { "pond-forest-door", 611 / 798 }, front = { nil, 633 / 858 } }
-- The lobby arch is fixed scenery: draw it from the hall atlas, not a runtime-streamed texture, so a
-- pooled sprite or a late texture upload can never leave it turned or mirrored.
local GALLERY_DOOR_ART = { false, 1112 / 1590 }

-- coin.ts createHiddenCoin + config.ts coin: peeking out from behind one painting's frame, or from behind
-- the pedestal after it. margin: the frame's unpainted edge (left, right) as a share of the wall's width.
M.COIN = { width = 0.3, aspect = 256 / 255, peek = 0.55, height_ratio = 0.35, margin = { 0.063, 0.093 }, frame_z = -0.05,
  pedestal = { dx = 0.2, y = 0.02, z = 0.25 } }
M.GIFT_SHOP_URL = "https://www.inspiratiq.art/" -- rooms/hall/room.ts GIFT_SHOP_URL
M.CAFE_URL = "https://buymeacoffee.com/inspiratiq" -- rooms/hall/room.ts CAFE_URL (overlay.ts CafeLink on the poster)
-- config.ts cafe.menu and cafe.cat both sit at z 0.3; the web adds the cat's mesh after the menu, so it
-- draws in front of the board. Defold orders by z, so keep the cat a hair in front (still behind the
-- counter at 0.4, whose glass shows it).
M.CAFE_CAT_Z = 0.31
-- overlay.ts GiftShopSigns / FunZoneSign: HTML over the canvas on the web, sprites here
-- (tools/export-hall-labels.mjs): mark offsets from config.ts, sizes as the web lays them out at 390x844.
local LABEL_Z = 0.45
local function label(items, key, name, x, y, w, h)
  items[#items + 1] = { key = key, name = name, x = x, y = y, w = w, h = h, z = LABEL_Z, interactive = false }
  return items[#items]
end

-- lobby-gallery-door.ts createLobbyPillar: the museum pillar left of the visitor centre (CONFIG.atelier: mock
-- unit 198, column height 225, x -1.84). The rule book from the landing page (assets/landing/book.png,
-- trimmed) rests on its capital where the web had a red cushion.
M.PILLAR = { x = -1.84, h = 225 / 198, aspect = 549 / 629, z = 0.3 }
M.BOOK = { scale = 0.8, aspect = 502 / 394, lift = 0.08, z = 0.32 }

-- The red double door at the lobby's far end, left of the Costume Atelier (the owner's hall mock): the way
-- into a member's own room. Its art is the personal room's arch door (assets/hall/member-door.png, the same
-- drawing as assets/room/room-door.png, 515x813 with 4 px clear at the foot), a little taller than the
-- gallery arch as in the mock. lift puts its painted foot on the arch's (2.8 * 25 / 1024 above
-- HALL_DOOR_FOOT). A guest finds it locked: the padlock (assets/hall/member-padlock.png, trimmed 143x196)
-- hangs on its handles, at the seam, and a tap offers an account. Once the hall knows the visitor is a
-- member the padlock goes and a tap opens their room (main/hall.script home_door).
M.MEMBER_DOOR = { x = -11.55, height = 3.1, aspect = 515 / 813, lift = 0.05, z = 0.2, label = "Your room",
  padlock = { w = 0.36, aspect = 143 / 196, dx = -0.04, foot = 0.21, z = 0.21 } }

-- Whether the hall knows the visitor is a member (GET /api/me named one). Returns true when that changed,
-- so the caller rebuilds and the padlock comes off (or goes back on after signing out).
function M:set_member(on)
  on = on == true
  if (self.member == true) == on then return false end
  self.member = on
  return true
end

-- The sign over the member's door once it unlocks: the member's own room name (their public name, as the
-- room's name board shows it), "Your room" when it has none, and no sign until the name has been read for
-- this very member, so a previous member's name can never show. nil: reading it, or a guest.
function M:set_room_name(member_id, name)
  local old = self.room_sign
  if member_id == nil then self.room_sign = nil; return old ~= nil end
  if type(name) ~= "string" then name = "" end
  self.room_sign = { member = member_id, name = name }
  return not (old and old.member == member_id and old.name == name)
end
-- A different member than the sign was read for clears it. True when something was cleared.
function M:forget_room_name(member_id)
  if self.room_sign and self.room_sign.member ~= member_id then self.room_sign = nil; return true end
  return false
end
function M:member_sign()
  local s = self.room_sign
  if not (self.member == true and s) then return nil end
  local label = s.name:gsub("^%s+", ""):gsub("%s+$", "")
  return { label = label ~= "" and label or M.MEMBER_DOOR.label }
end

-- The door and, while locked, its padlock.
function M.member_door_items(items, member)
  local spec = M.MEMBER_DOOR
  local h = spec.height
  local w = h * spec.aspect
  local foot = Layout.HALL_DOOR_FOOT + spec.lift
  items[#items + 1] = { key = "md", name = "member-door", x = spec.x, y = foot + h / 2, w = w, h = h, z = spec.z,
    interactive = true, mask = false, to = "home", member_door = true, locked = not member,
    title = member and spec.label or (spec.label .. " (locked)") }
  if member then return end
  local lock = spec.padlock
  local lh = lock.w / lock.aspect
  items[#items + 1] = { key = "mk", name = "member-padlock", x = spec.x + lock.dx, y = foot + lock.foot * h, w = lock.w, h = lh,
    z = lock.z, interactive = false }
end

-- lobby-gallery-door.ts createHallDoors: a published door's label is its sign; when GET /api/bootstrap
-- omits it (it sends only geometry), the museum-as-built's sign is the fallback, as doorName() would give.
M.DOOR_LABELS = { atelier = "Costume Atelier" }
function M.door_label(d) if type(d.label) == "string" and d.label ~= "" then return d.label end return M.DOOR_LABELS[d.to] end


-- Fetch the next page once the camera is this close to the end of what is known (scene.ts loads ahead).
M.PREFETCH = 16 -- config.ts loading.prefetchAheadUnits

local function spans_of(doors)
  local spans = {}
  for _, d in ipairs(doors or {}) do
    spans[#spans + 1] = { x = d.x, width = d.width, top = d.under and (Layout.HALL_DOOR_FOOT + d.height) or nil }
  end
  return spans
end

-- GET /api/bootstrap sends a door's geometry only; its sign and guide live on the web page. Fill the
-- sign from the museum as built when it is missing, keep a guide the caller supplied, and give the
-- hall's pond door its greeter when the published data predates guides (Wade, the pond keeper).
local function normalize_doors(doors)
  for _, d in ipairs(doors or {}) do
    if type(d.label) ~= "string" or d.label == "" then
      d.label = M.DOOR_LABELS[d.to]
      d.label_fallback = d.label ~= nil
    end
    if d.to == "pond" then
      d.guide, d.guide_fallback = GuideTalk.pond_guide(), nil
    end
  end
  return doors or {}
end

-- doors: doors.json or GET /api/bootstrap entries { x, width, height, under }.
function M.new(doors)
  return setmetatable({ doors = spans_of(doors), door_defs = normalize_doors(doors), slots = {}, next_index = 0, epoch = nil, loading = false,
    random = math.random }, { __index = M })
end

-- scene.ts load: coin.choose(totalSlots), once a visit. index is a slot index (0-based).
function M:choose_coin(total)
  if self.coin or type(total) ~= "number" or total <= 0 then return end
  local r = self.random
  local side = r() < 0.5 and -1 or 1
  self.coin = { index = math.floor(r() * total), spot = r() < 0.5 and "frame" or "pedestal", side = side, found = false }
end

-- The coin was tapped: no longer tappable, it stays drawn until CoinFound closes, then spins away
-- (coin.ts release, update) and coin_gone() takes it off the wall.
function M:find_coin() if self.coin then self.coin.found = true end end
function M:coin_gone() if self.coin then self.coin.found, self.coin.gone = true, true end end

-- GET /api/hall image.preview: the piece's small artwork JPEG (the 320 px derivative the image worker
-- already makes), drawn inside the slot's frame until the framed PNG arrives. An older record or server
-- has none; the slot then starts on its PNG tier as before.
function M.preview_of(image)
  local p = type(image) == "table" and image.preview or nil
  if type(p) ~= "table" or type(p.url) ~= "string" or p.url == "" then return nil end
  local w, h = tonumber(p.width), tonumber(p.height)
  if not (w and h and w > 0 and h > 0) then return nil end
  return { url = p.url, width = w, height = h }
end

-- GET /api/hall image.variants: the piece's unframed artwork JPEGs, smallest first, each with a real
-- size. nil for an older server or a record without any (the wall then fetches its framed PNG tiers).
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

-- The live doors (GET /api/bootstrap) replacing the bundled ones; build() lays the hall out again.
function M:set_doors(doors)
  self.doors, self.door_defs = spans_of(doors), normalize_doors(doors)
end

-- A page as the route returns it. A page from another epoch means the hall changed under the visitor:
-- returns "reset" and the caller starts again from index 0.
function M:add_page(page)
  self.loading = false
  if self.epoch and page.epochId ~= self.epoch then
    self.slots, self.next_index, self.epoch = {}, 0, nil
    return "reset"
  end
  self.epoch, self.total = page.epochId, type(page.totalSlots) == "number" and page.totalSlots or nil
  self:choose_coin(page.totalSlots)
  for _, s in ipairs(page.slots or {}) do
    -- By index: a page fetched twice adds nothing; a slot fetched again (now withdrawn) replaces itself.
    if s.display or s.withdrawn then self.slots[s.index + 1] = s end
  end
  self.next_index = page.nextIndex
  return "ok"
end

function M:complete() return self.next_index == nil end

-- H2-22's first-page trim: the bundled epoch may be longer than the live slice, so drop the extras.
-- A response with no slots at all is a valid live page; it trims the bundled slots to none instead of
-- indexing nil and aborting the HTTP callback.
function M:trim_slots(page)
  for i = #(page.slots or {}) + 1, #self.slots do self.slots[i] = nil end
end

-- room.ts cameraBounds.minX for the hall: the entrance door (GALLERY_DOOR.lobbyX) or the lobby sign,
-- whichever is wider, half of it plus 0.15 to the left. The floor still ends at lobby.minX; only the
-- camera window reaches past it, as cameras.ts boundedCameraX allows.
M.GALLERY_DOOR = { x = -9.1, height = 2.8, aspect = 1112 / 1590 }
M.LOBBY_SIGN_WIDTH = 1.977
-- The member door now stands left of that arch, so the window reaches past its left edge instead.
function M.camera_min_x()
  local arch = M.GALLERY_DOOR.x - math.max(M.GALLERY_DOOR.height * M.GALLERY_DOOR.aspect, M.LOBBY_SIGN_WIDTH) / 2 - 0.15
  local d = M.MEMBER_DOOR
  return math.min(arch, d.x - d.height * d.aspect / 2 - 0.15)
end

-- room.ts cameraBounds.maxX: the camera may go past the floor's end (the gift shop counter's middle) far
-- enough to show the whole counter, its note and its sign.
function M.camera_max_x(layout)
  if not layout.giftShopX then return layout.totalLength end
  return layout.giftShopX + math.max(2.8 * 1104 / 836 / 2, 0.042 + 2.617 / 2, -0.048 + 1.993 / 2) + 0.15
end

-- Museum.tsx stretchedForTesting (?paintings=N, test builds only): the first page's slots repeated to N,
-- with nothing more to fetch. Returns the page unchanged for anything else.
function M.stretched(page, asked)
  local count = tonumber(asked)
  local slots = page and page.slots or {}
  if not count or count ~= math.floor(count) or count <= #slots or count > 1000 or #slots == 0 then return page end
  local out = {}
  for i = 0, count - 1 do
    local s = {}
    for k, v in pairs(slots[i % #slots + 1]) do s[k] = v end
    s.index = i
    out[#out + 1] = s
  end
  local copy = {}
  for k, v in pairs(page) do copy[k] = v end
  copy.slots, copy.nextIndex, copy.totalSlots = out, nil, count
  return copy
end

-- Slots known so far, in order, stopping at the first gap.
function M:known()
  local out = {}
  for i = 1, #self.slots do
    if not self.slots[i] then break end
    out[i] = self.slots[i]
  end
  return out
end

-- The door into The Odyssey Dash: the owner's drawing (assets/pieces/scenery-odyssey-door@*.png, trimmed
-- 1668x2130), standing on the floor a door's clearance right of the painting it belongs beside.
M.ODYSSEY_DOOR = { piece_id = "af5e9007-78f3-401e-bc52-78dc3e339f50", title = "Jiji Learns to Fish",
  height = 2.4, aspect = 1668 / 2130, gap = 0.05, label = "The Odyssey Dash",
  -- Its art runs to the bottom of the image; the gallery door's leaves 25 of 1024 px clear (0.068 of its
  -- 2.8 height), so its foot stands that much above HALL_DOOR_FOOT. Without the lift this door sank below the
  -- pedestals' and the arch's floor line.
  lift = 0.068 }
-- The sailing painting (a paper boat with a black cat), framed like the hall's portraits (the frame art's
-- 0.708 aspect, the portrait canvas size) and hung a door's clearance right of the Odyssey Dash door.
-- Streamed from assets/pieces/scenery-odyssey-painting@<tier>.png.
M.ODYSSEY_PAINTING = { h = WITHDRAWN_CANVAS.h * C.piece.scale, aspect = 347 / 490, gap = 0.45,
  title = "Paper Boat Sails", description = "jiji first’s sailing lessons and he’s already trying to make ocean friends … with rubber duckies? 🐥🫧" }

-- Where that door goes in this layout, or nil while its painting is not on the wall (not loaded yet,
-- or no longer on view): { x, w, h }.
function M.odyssey_door(known, widths, layout)
  local spec = M.ODYSSEY_DOOR
  for k, s in ipairs(known) do
    local d = s.display
    if d and (d.pieceId == spec.piece_id or d.title == spec.title) then
      local h = spec.height
      local w = h * spec.aspect
      local right = layout.centerX[k] + widths[k] / 2
      local x = right + 0.45 + spec.gap + w / 2
      local p = M.ODYSSEY_PAINTING
      local pw = p.h * p.aspect
      return { x = x, w = w, h = h, painting = { x = x + w / 2 + p.gap + pw / 2, w = pw, h = p.h } }
    end
  end
end

-- The hall's layout with The Odyssey Dash's door and its painting standing in it: the paintings after "Jiji
-- Learns to Fish" make room the way they do for any door, and Jiji itself keeps its place. The studio's door
-- editor (lua/studio_doors_model.lua) uses this too, so a door dropped under a painting there stands under
-- the same painting here. apps/web/src/features/studio/game-hall.ts is the web editor's copy.
-- known: slots ({ display = { pieceId, title } }); doors: spans { x, width, top? }.
function M.layout_of(known, widths, complete, doors)
  local layout = Layout.compute(widths, complete, doors)
  local odyssey = M.odyssey_door(known, widths, layout)
  if odyssey then
    local spans = {}
    for k, d in ipairs(doors) do spans[k] = d end
    spans[#spans + 1] = { x = odyssey.x, width = odyssey.w }
    spans[#spans + 1] = { x = odyssey.painting.x, width = odyssey.painting.w }
    layout = Layout.compute(widths, complete, spans)
    layout.odysseyX = odyssey.x
  end
  return layout, odyssey
end

-- The doors that main/signs/signs.script hangs a plaque over (lua/signs.lua doors): each room door with its
-- sign, then The Odyssey Dash's door with its name, sized to its own height, while it stands in the hall.
-- The pond's little door has none (owner, 2026-12-22): it stands under a painting, and Wade says where it goes.
function M.door_signs(door_defs, layout, member_sign)
  local signed = {}
  for _, d in ipairs(door_defs or {}) do
    signed[#signed + 1] = { x = d.x, scale = d.scale, label = type(d.label) == "string" and d.to ~= "pond" and d.label or nil }
  end
  if layout and layout.odysseyX then
    signed[#signed + 1] = { x = layout.odysseyX, scale = M.ODYSSEY_DOOR.height / Signs.DOOR_HEIGHT, label = M.ODYSSEY_DOOR.label }
  end
  if member_sign and member_sign.label then
    signed[#signed + 1] = { x = M.MEMBER_DOOR.x, scale = M.MEMBER_DOOR.height / Signs.DOOR_HEIGHT, label = member_sign.label, fit = true }
  end
  return signed
end

-- The museum map's spots in the hall (lua/museum_map.lua SPOTS): where each stands in this layout, or nil
-- while that part of the hall has not loaded (the cafe and the gift shop come with later pages, the fish
-- door with its painting). entrance_x: the lobby's own spot, where the opening walk ends.
M.OCHRE_STAND = 0.75 -- beside Ochre at the gift shop's desk, so she is not hidden behind the visitor
function M.spot_x(layout, spot, entrance_x)
  if spot == "entrance" then return entrance_x end
  if not layout then return nil end
  if spot == "gallery" then return layout.centerX and layout.centerX[1] end
  if spot == "odyssey" then return layout.odysseyX end
  if spot == "cafe" then return layout.cafeX end
  if spot == "giftShop" then return layout.giftShopX end
  if spot == "ochre" then return layout.giftShopX and layout.giftShopX - M.OCHRE_STAND end
  return nil
end

-- A map trip within this distance walks there with the camera following, as to a door; farther, the floor
-- dips dark and the visitor is set down there (main/hall.script map_trip_step). At the walk's 3.4 units a
-- second, 12 units is about 3.5 s; the cafe is ~45 units in and the gift shop past 120.
M.SPOT_WALK = 12
-- Set down this far left of The Odyssey Dash's door, so the last steps to it are a walk and it opens.
M.ODYSSEY_LAND = 1.2
function M.spot_move(from_x, to_x)
  return math.abs(to_x - from_x) <= M.SPOT_WALK and "walk" or "dip"
end

-- Rebuilds the layout and every gallery sprite. Keys are stable, so the caller can diff by key.
function M:build()
  local known = self:known()
  local widths, heights = {}, {}
  for i, s in ipairs(known) do
    local canvas = s.display and s.display.canvas or s.canvas or WITHDRAWN_CANVAS
    widths[i] = canvas.w * C.piece.scale -- scene.ts wallSize: canvas (px / 400) * piece.scale
    heights[i] = canvas.h * C.piece.scale
  end
  local layout, odyssey = M.layout_of(known, widths, self:complete(), self.doors)
  local items = {}
  local plaque_h = PLAQUE.w / PLAQUE.aspect
  local plaque_y = math.max(C.displayBottomY - PLAQUE.gap - plaque_h / 2, BASEBOARD_H + PLAQUE.clearance + plaque_h / 2) -- scene.ts:323-327
  for i, s in ipairs(known) do
    local d, w, h, x, lift = s.display, widths[i], heights[i], layout.centerX[i], layout.lift[i]
    if not d then
      -- No longer on view: its place on the wall stays, holding the empty frame, so nothing moves.
      items[#items + 1] = { key = "p" .. i, name = w > h and "frame-landscape" or "frame", x = x, y = lift + C.displayBottomY + h / 2,
        w = w, h = h, z = 0, interactive = false, withdrawn = true, slot = s.index }
    else
      local name = "piece-" .. d.pieceId:sub(1, 8)
      items[#items + 1] = { key = "p" .. i, name = name, x = x, y = lift + C.displayBottomY + h / 2, w = w, h = h, z = 0,
        interactive = true, mask = false, piece_id = d.pieceId, title = d.title, artist = d.artistName, slot = s.index,
        slug = d.slug, artist_id = d.artistId, description = d.description,
        remote = "pieces/" .. name, urls = d.image and d.image.pngUrls, placeholder = w > h and "frame-landscape" or "frame",
        preview = M.preview_of(d.image), variants = M.variants_of(d.image) }
      if self.coin and not self.coin.gone and self.coin.index == s.index then
        self:coin_items(items, layout, x, lift, w, h)
      end
      items[#items + 1] = { key = "q" .. i, of = "p" .. i, name = "plaque", x = x, y = lift + plaque_y, w = PLAQUE.w, h = plaque_h, z = PLAQUE.z, interactive = false }
    end
  end
  if odyssey then -- the sailing painting's own plaque; it is not a slot, so the loop above gives it none
    items[#items + 1] = { key = "qop", of = "op", name = "plaque", x = odyssey.painting.x, y = plaque_y, w = PLAQUE.w, h = plaque_h, z = PLAQUE.z, interactive = false }
  end
  if layout.cafeX then -- cafe.ts createCafe; config.ts cafe
    local x = layout.cafeX
    streamed(items, "c1", "cafe-front", "cafe-front", x, 0.77, 2.3, 1070 / 496, 0.4)
    local counter = items[#items]
    counter.blocks = true -- cafe.ts hitTestCat: the counter in front of the cat
    -- config.ts matcha.cup: the cup on the counter, by the counter's uv (cafe.ts hitTestMatcha).
    local u0, u1, v0, v1 = 0.594, 0.668, 0.452, 0.633
    items[#items + 1] = { key = "c7", name = "matcha", pick_only = true, interactive = true, mask = false, z = 0.41,
      x = counter.x - counter.w / 2 + (u0 + u1) / 2 * counter.w, y = counter.y - counter.h / 2 + (v0 + v1) / 2 * counter.h,
      w = (u1 - u0) * counter.w, h = (v1 - v0) * counter.h }
    streamed(items, "c2", "cafe-sign", "cafe-sign-removebg", x, 2.75, nil, 779 / 159, 0.3, 2.6)
    streamed(items, "c3", "cafe-menu", "cafe-menu", x + 0.95, 1.95, 1.0, 380 / 263, 0.3)
    streamed(items, "c4", "cafe-poster", "cafe-buy-matcha", x - 0.75, 1.9, 1.1, 640 / 422, 0.3)
    items[#items].interactive, items[#items].mask, items[#items].url, items[#items].track = true, false, M.CAFE_URL, "cafe_poster"
    streamed(items, "c5", "cafe-thanks", "cafe-thanks-board", x + 2.45, 2.4, 1.1, 350 / 420, 0.3)
    -- The cat loops four frames (cafe.ts catFrameMs); frames 2-4 stream beside the first and only take
    -- over once loaded. Taps go to the first frame's mask.
    streamed(items, "c6", "cafe-cat", "cafe-cat-1", x + 0.55, 0.4 + 1.7 / 2, 1.7, 418 / 500, M.CAFE_CAT_Z)
    items[#items].interactive, items[#items].mask_name, items[#items].cat_frame = true, "cafe-cat-1", 1
    for n = 2, 4 do
      streamed(items, "c6" .. n, "cafe-cat-" .. n, "cafe-cat-" .. n, x + 0.55, 0.4 + 1.7 / 2, 1.7, 418 / 500, M.CAFE_CAT_Z)
      items[#items].cat_frame = n
    end
  end
  if layout.guestBoardX then -- guestboard.ts createGuestBoard; config.ts guestBoard
    local x = layout.guestBoardX
    streamed(items, "b1", "guest-board", "guestboard-board-hall", x, 1.93, nil, 720 / 555, 0.3, 3.0)
    items[#items].interactive, items[#items].mask_name = true, "guestboard-board-hall" -- guestboard.ts hitTest opens the board
    sign(items, "b2", x, 3.45, 1.993, 0.43, 0.2)
    label(items, "b4", "fun-zone-sign", x - 0.027, 3.47, 1.5147, 0.2233)
    streamed(items, "b3", "guest-sit", "guestboard-sit-area", x + 0.072, 0.893, 2.47, 1349 / 760, 0.35)
    items[#items].blocks, items[#items].mask_name = true, "guestboard-sit-area"
    local desk = NpcPlaces.SOTHEBYS_DESK
    items[#items + 1] = { key = "sothebys-desk", name = "sothebys-desk", x = x + desk.dx,
      y = desk.foot_y + desk.h / 2, w = desk.h * desk.aspect, h = desk.h, z = 0.4, interactive = false }
  end
  if layout.giftShopX then -- giftshop.ts createGiftShop; config.ts giftShop
    local x = layout.giftShopX
    streamed(items, "g1", "gift-shop", "gift-shop", x, 1.16, 2.8, 1104 / 836, 0.4)
    items[#items + 1] = { key = "g2", name = "plaque", x = x + 0.042, y = 3.654, w = 2.617, h = 1.28, z = 0.2, interactive = false }
    sign(items, "g3", x - 0.048, 2.664, 1.993, 0.43, 0.2)
    label(items, "g4", "gift-shop-note", x - 0.002, 3.662, 2.0002, 0.9101)
    label(items, "g5", "gift-shop-sign", x - 0.075, 2.684, 1.5147, 0.2132)
    -- The button sprite is 432x105 with the pill on rows 2-103: the exporter's pulse capture left two
    -- transparent rows above and one below the web's 1.327x0.31 box. The pill fills the sprite's 432 px
    -- width, so the pulse added no horizontal margin: its rest width is the web's measured 1.3274.
    -- Keep the tap target at that rest rect (g6) and draw the padded sprite (g6-art) so the pill itself
    -- is the same rect: taller by the padding, and shifted down half a pixel so the pill's middle, not
    -- the image's, sits at the web's centreY (H2-37).
    local BUTTON_W, BUTTON_H = 1.3274, 0.31
    local BUTTON_ART_H = BUTTON_H * 105 / 102
    local button = label(items, "g6", "gift-shop-button", x - 0.05, 2.152, BUTTON_W, BUTTON_H)
    -- The rect item keeps the web's box for taps (mask=false) and TM_WHERE; its own sprite sits behind
    -- the room so only the padded g6-art above draws the pill.
    button.z = -1
    button.interactive, button.mask, button.url, button.track = true, false, M.GIFT_SHOP_URL, "gift_shop"
    label(items, "g6-art", "gift-shop-button", x - 0.05, 2.152 + 0.5 / 105 * BUTTON_ART_H, BUTTON_W, BUTTON_ART_H)
  end
  local plaques = {}
  for _, q in ipairs(items) do
    if q.name == "plaque" and q.key:match("^q") then plaques[#plaques + 1] = q end
  end
  for i, d in ipairs(self.door_defs) do -- lobby-gallery-door.ts createHallDoors; gallery-door.ts
    local atelier = d.to == "atelier"
    local art = DOOR_ART[d.style] or GALLERY_DOOR_ART
    local h = (d.height or 2.8 * (d.scale or 1))
    -- The owner's redrawn pond door keeps its own wider aspect even when the web's bootstrap sends the
    -- old painted door's width.
    local w = atelier and h * 716 / 1024 or art[1] == "pond-forest-door" and h * art[2] or (d.width or h * art[2])
    local y, z = Layout.HALL_DOOR_FOOT + h / 2, d.under and UNDER_DOOR_Z or 0.2 -- INSET_DOOR_Z sits behind the floor
    if d.under then -- the door stands in front of the plaque it overlaps, words and all
      for _, q in ipairs(plaques) do
        if math.abs(q.x - d.x) < (q.w + w) / 2 and y + h / 2 > q.y - q.h / 2 then q.z = UNDER_DOOR_Z - 0.02 end
      end
    end
    -- A door kept by a guide does not open: its guide is the way through (lobby-gallery-door.ts locked).
    local guided = type(d.guide) == "table" and type(d.guide.npc) == "string"
    local interactive = d.to == "pond" or not guided
    if atelier then
      items[#items + 1] = { key = "d" .. i, name = "atelier-door", x = d.x, y = y, w = w, h = h, z = z,
        interactive = interactive, mask = false, to = d.to }
    elseif art[1] then
      items[#items + 1] = { key = "d" .. i, name = "door-" .. (d.id or i), x = d.x, y = y, w = w, h = h, z = z,
        interactive = interactive, mask = false, to = d.to, remote = "pieces/scenery-" .. art[1] }
    else
      -- false: the gallery arch from hall.atlas; nil: the front door from hall.atlas.
      local name = art[1] == false and "gallery-door" or "door"
      items[#items + 1] = { key = "d" .. i, name = name, x = d.x, y = y, w = w, h = h, z = z, interactive = interactive, mask = false, to = d.to }
    end
    if guided then
      local rects = {}
      for k, q in ipairs(plaques) do rects[k] = { l = q.x - q.w / 2, r = q.x + q.w / 2, b = q.y - q.h / 2, t = q.y + q.h / 2 } end
      local spot = GuideTalk.spot(d, w, rects)
      local b = GuideTalk.box(spot)
      items[#items + 1] = { key = "gd" .. i, name = "door-guide", x = b.x, y = b.y, w = b.w, h = b.h, z = 0.6, interactive = true,
        guide = d.guide, to = d.to, spot = spot, pick_only = true }
    end
  end
  if odyssey then -- a tap walks the bunny to it and opens The Odyssey Dash (main/hall.script)
    items[#items + 1] = { key = "od", name = "odyssey-door", x = odyssey.x, y = Layout.HALL_DOOR_FOOT + M.ODYSSEY_DOOR.lift + odyssey.h / 2,
      w = odyssey.w, h = odyssey.h, z = 0.2, interactive = true, mask = false, odyssey = true, title = "The Odyssey Dash",
      remote = "pieces/scenery-odyssey-door" }
    local p = odyssey.painting
    items[#items + 1] = { key = "op", name = "odyssey-painting", x = p.x, y = C.displayBottomY + p.h / 2, w = p.w, h = p.h, z = 0,
      interactive = true, mask = false, standalone_art = true, title = M.ODYSSEY_PAINTING.title,
      description = M.ODYSSEY_PAINTING.description, remote = "pieces/scenery-odyssey-painting", placeholder = "frame" }
  end
  M.member_door_items(items, self.member == true)
  -- The lobby pillar and the rule book on it (lobby-gallery-door.ts createLobbyPillar): local hall art, so
  -- they stand with the lobby and never stream.
  local pillar = M.PILLAR
  local pw = pillar.h * pillar.aspect
  items[#items + 1] = { key = "pl", name = "atelier-column", x = pillar.x, y = Layout.HALL_DOOR_FOOT + pillar.h / 2,
    w = pw, h = pillar.h, z = pillar.z, interactive = false }
  local cw = pw * M.BOOK.scale
  local ch = cw / M.BOOK.aspect
  items[#items + 1] = { key = "pc", name = "atelier-rule-book", x = pillar.x,
    y = Layout.HALL_DOOR_FOOT + pillar.h - ch * M.BOOK.lift + ch / 2, w = cw, h = ch, z = M.BOOK.z, interactive = false }
  for i, x in ipairs(layout.pedestalX) do
    local p = PEDESTALS[(i - 1) % #PEDESTALS + 1]
    items[#items + 1] = { key = "s" .. i, name = p.name, x = x, y = PEDESTAL.y, h = PEDESTAL.h, w = PEDESTAL.h * p.aspect, z = PEDESTAL.z, interactive = true, voice = p.voice,
      holds_helm = p.name == "pedestal-4", stand = i - 1 } -- helm.ts: pedestal-4 carries the helmet; stand = scene.ts index
  end
  return layout, items
end

-- coin.ts attach: the coin's sprite behind the frame (or the pedestal) and, for the frame, a tap target over
-- only the part that peeks out, since the painting's sprite has no hit mask to let the tap through.
function M:coin_items(items, layout, x, lift, w, h)
  local c, spec = self.coin, M.COIN
  local cw = spec.width
  local ch = cw / spec.aspect
  local pedestal
  for _, px in ipairs(layout.pedestalX) do
    if math.abs(px - (x + w / 2 + C.piece.gap / 2)) < 1e-3 then pedestal = px end
  end
  if c.spot == "pedestal" and pedestal then
    items[#items + 1] = { key = "k", name = "coin", coin = not c.found, interactive = not c.found, x = pedestal + c.side * spec.pedestal.dx,
      y = lift + spec.pedestal.y, w = cw, h = ch, z = spec.pedestal.z }
    return
  end
  local margin = spec.margin[c.side < 0 and 1 or 2] * w
  local cx = x + c.side * (w / 2 - margin - (1 - spec.peek) * cw + cw / 2)
  local cy = lift + C.displayBottomY + h * spec.height_ratio
  items[#items + 1] = { key = "k", name = "coin", x = cx, y = cy, w = cw, h = ch, z = spec.frame_z, interactive = false }
  if c.found then return end
  local edge, outer = x + c.side * (w / 2 - margin), x + c.side * (w / 2 - margin + spec.peek * cw)
  items[#items + 1] = { key = "kh", name = "coin", coin = true, pick_only = true, interactive = true, mask = false,
    x = (edge + outer) / 2, y = cy, w = spec.peek * cw, h = ch * 0.8, z = 0.01 }
end

-- True when the next page should be requested now: scene.ts needsMore, PREFETCH units before the last
-- known painting's centre. Measuring from totalLength instead waited for the floor's end, a page late:
-- the live hall (and the minimap's joined gallery) then lagged the web's.
function M:wants_page(camera_x, layout)
  if self.loading or self.next_index == nil then return false end
  local laid = layout.known or 0
  if laid == 0 then return true end
  return camera_x > (layout.centerX[laid] or 0) - M.PREFETCH
end

-- Items overlapping [x - half, x + half].
-- The guest board's computer: the sit-area art's u 0.6-0.8, v 0.355-0.68 (config.ts guestBoard.sitArea.desktop,
-- guestboard.ts hitTestDesktop), a padded box round the drawn screen.
function M.computer_at(items, wx, wy)
  for _, it in ipairs(items or {}) do
    if it.key == "b3" then
      local u, v = (wx - (it.x - it.w / 2)) / it.w, (wy - (it.y - it.h / 2)) / it.h
      return u >= 0.6 and u <= 0.8 and v >= 0.355 and v <= 0.68
    end
  end
  return false
end

-- Where (wx, wy) falls on the sit area's art (u across, v up from its foot), or nil off it.
function M.sit_area_uv(items, wx, wy)
  for _, it in ipairs(items or {}) do
    if it.key == "b3" then
      local u, v = (wx - (it.x - it.w / 2)) / it.w, (wy - (it.y - it.h / 2)) / it.h
      if u >= 0 and u <= 1 and v >= 0 and v <= 1 then return u, v end
      return nil
    end
  end
end

function M.near(items, x, half, y, half_y)
  half_y = half_y or half
  local out = {}
  for _, it in ipairs(items) do
    if it.x + it.w / 2 >= x - half and it.x - it.w / 2 <= x + half
      and (not y or (it.y + it.h / 2 >= y - half_y and it.y - it.h / 2 <= y + half_y)) then
      out[#out + 1] = it
    end
  end
  return out
end

return M

-- The paginated hall: GET /api/hall pages in, its doors, the member's sign and the hidden coin, and which items
-- stand near the camera. layout_of is the straight corridor of the installed games, for the door editor. No Defold calls.
local Layout = require "lua.layout"
local C = require "lua.config"
local GuideTalk = require "lua.guide_talk"

local M = {}

-- A withdrawn slot whose work was never framed (GET /api/hall?stable=1 canvas null): the usual portrait size.
local WITHDRAWN_CANVAS = { w = 2.0525, h = 2.9 }


-- The member's own door when their room has no name (lua/hall_scene.lua hangs the door and its padlock).
M.MEMBER_DOOR = { label = "Your room" }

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

-- lobby-gallery-door.ts createHallDoors: a published door's label is its sign; when GET /api/bootstrap
-- omits it (it sends only geometry), the museum-as-built's sign is the fallback, as doorName() would give.
M.DOOR_LABELS = { atelier = "Costume Atelier" }
function M.door_label(d) if type(d.label) == "string" and d.label ~= "" then return d.label end return M.DOOR_LABELS[d.to] end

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

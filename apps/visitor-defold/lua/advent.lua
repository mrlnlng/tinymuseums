-- The Advent Hunt: 22 Christmas treats hide in the hall, the Costume Gallery and the pond, and the member
-- hangs what they find on their own tree. Data and pure rules; no Defold calls.
-- Nothing hides until the member starts the hunt at the hall's Christmas tree (M.start), then all 22 do.
-- The doc is the member slot `advent` (packages/core/src/slots/advent.ts):
--   { started = ms or 0, found = { 1, 5 }, hung = { ["1"] = { v = { x, y } or false (taken down), at = ms } } }
-- x, y: the treat's centre in thousandths of M.BOX, y down, so a tree looks the same on every screen.
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local M = {}

-- The whole event. false: no treats, and the hall's tree only sways.
M.ON = true

M.VERSION = 1
M.COUNT = 22
M.KEY = "advent"

-- w, h: the picture's own size. x, y: its place on the finished tree (the mock's full_tree_screen.json),
-- used when a treat is tapped instead of dragged.
M.ITEMS = {
  { id = "snowman", name = "Snowman", w = 157, h = 174, x = 597, y = 344 },
  { id = "wreath", name = "Wreath", w = 173, h = 176, x = 288, y = 605 },
  { id = "gingerbread_house", name = "Gingerbread house", w = 202, h = 188, x = 505, y = 273 },
  { id = "little_tree", name = "Little tree", w = 155, h = 226, x = 813, y = 613 },
  { id = "reindeer", name = "Reindeer", w = 156, h = 197, x = 185, y = 515 },
  { id = "holly_cupcake", name = "Holly cupcake", w = 149, h = 174, x = 633, y = 605 },
  { id = "gift_box", name = "Gift box", w = 202, h = 195, x = 343, y = 704 },
  { id = "stocking_ornament", name = "Stocking ornament", w = 125, h = 193, x = 434, y = 423 },
  { id = "berry_sprig", name = "Berry sprig", w = 140, h = 176, x = 122, y = 609 },
  { id = "snow_globe", name = "Snow globe", w = 168, h = 192, x = 512, y = 507 },
  { id = "lollipop", name = "Lollipop", w = 152, h = 210, x = 749, y = 436 },
  { id = "star_ornament", name = "Star ornament", w = 117, h = 164, x = 409, y = 346 },
  { id = "hot_cocoa", name = "Hot cocoa", w = 145, h = 166, x = 461, y = 600 },
  { id = "santa", name = "Santa", w = 183, h = 165, x = 268, y = 427 },
  { id = "snowman_stamp", name = "Snowman stamp", w = 170, h = 171, x = 813, y = 521 },
  { id = "holiday_card", name = "Holiday card", w = 167, h = 141, x = 166, y = 698 },
  { id = "wrapped_candies", name = "Wrapped candies", w = 236, h = 136, x = 678, y = 511 },
  { id = "tree_stamp", name = "Tree stamp", w = 161, h = 162, x = 838, y = 698 },
  { id = "holly", name = "Holly", w = 152, h = 148, x = 595, y = 443 },
  { id = "star_cookie", name = "Star cookie", w = 142, h = 143, x = 346, y = 511 },
  { id = "tree_cookie", name = "Tree cookie", w = 153, h = 183, x = 647, y = 702 },
  { id = "big_stocking", name = "Big stocking", w = 150, h = 210, x = 500, y = 705 },
}

-- The tree and its carpet in the box a treat can hang in, in the mock's full-tree px.
M.BOX = { w = 518, h = 745, tree = { x = 0, y = 0, w = 518, h = 660 }, carpet = { x = 19, y = 592, w = 480, h = 153 } }
-- A treat's square, as a share of the box's height.
M.TREAT = 0.086

-- The painted tree's and carpet's left and right edges every 50 thousandths down the box.
local EDGE = { { 480, 530 }, { 421, 602 }, { 338, 672 }, { 319, 687 }, { 340, 670 }, { 305, 703 }, { 247, 749 },
  { 232, 776 }, { 193, 820 }, { 180, 830 }, { 120, 884 }, { 95, 905 }, { 85, 911 }, { 40, 960 }, { 30, 965 },
  { 68, 944 }, { 250, 750 }, { 77, 915 }, { 39, 946 }, { 95, 876 }, { 150, 830 } }
local INSET = 25 -- a treat's middle stays this far inside the edge
local REACH = 130 -- a drop this close beside the tree still lands on it

local function round(v) return math.floor(v + 0.5) end
local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

-- The painted left and right edges at y, 0-1000.
local function edges(y)
  local i = math.min(20, math.floor(y / 50) + 1)
  local t = (y - (i - 1) * 50) / 50
  return EDGE[i][1] + (EDGE[i + 1][1] - EDGE[i][1]) * t, EDGE[i][2] + (EDGE[i + 1][2] - EDGE[i][2]) * t
end

-- Whether x, y is on the painted tree or its carpet, with a finger's width of forgiveness.
local SLACK = 30
function M.touches(x, y)
  if y < -SLACK or y > 1000 + SLACK then return false end
  local lo, hi = edges(clamp(y, 0, 1000))
  return x >= lo - SLACK and x <= hi + SLACK
end

-- Where a drop at x, y lands: on the tree or carpet, slid in from just beside it, or nil when it missed.
function M.land(x, y)
  if y < -REACH or y > 1000 + REACH or x < -REACH or x > 1000 + REACH then return nil end
  y = clamp(round(y), 0, 1000)
  local lo, hi = edges(y)
  lo, hi = lo + INSET, hi - INSET
  if hi < lo then lo, hi = (lo + hi) / 2, (lo + hi) / 2 end
  if x < lo - REACH or x > hi + REACH then return nil end
  return round(clamp(x, lo, hi)), y
end

-- The slot ----------------------------------------------------------------------------------------------

function M.empty() return { started = 0, found = {}, hung = {} } end

local function whole(v, lo, hi)
  return type(v) == "number" and v == math.floor(v) and v >= lo and v <= hi
end
local MAX_TIME = 9007199254740991

-- A decoded slot, checked and copied, or nil. JSON's null arrives as nil or json.null.
function M.parse_slot(raw)
  if type(raw) ~= "table" or not whole(raw.started, 0, MAX_TIME) or type(raw.found) ~= "table"
    or type(raw.hung) ~= "table" then return nil end
  local out, seen = M.empty(), {}
  out.started = raw.started
  for _, day in ipairs(raw.found) do
    if not whole(day, 1, M.COUNT) or seen[day] then return nil end
    seen[day] = true
    out.found[#out.found + 1] = day
  end
  table.sort(out.found)
  for key, e in pairs(raw.hung) do
    local day = tonumber(key)
    if not whole(day, 1, M.COUNT) or type(e) ~= "table" or not whole(e.at, 0, MAX_TIME) then return nil end
    local v = false
    if type(e.v) == "table" then
      if not whole(e.v.x, 0, 1000) or not whole(e.v.y, 0, 1000) then return nil end
      v = { x = e.v.x, y = e.v.y }
    elseif type(e.v) == "string" or type(e.v) == "number" then
      return nil
    end
    out.hung[tostring(day)] = { v = v, at = e.at }
  end
  return out
end

local function encode_place(v) return v and ('{"x":%d,"y":%d}'):format(v.x, v.y) or "null" end

-- "%.0f": a time in ms overflows %d, which is 32-bit in HTML5 Lua.
function M.encode_slot(doc)
  local found, hung = {}, {}
  for i, day in ipairs(doc.found) do found[i] = tostring(day) end
  for day = 1, M.COUNT do
    local e = doc.hung[tostring(day)]
    if e then hung[#hung + 1] = ('"%d":{"v":%s,"at":%.0f}'):format(day, encode_place(e.v), e.at) end
  end
  return ('{"started":%.0f,"found":[%s],"hung":{%s}}'):format(doc.started, table.concat(found, ","), table.concat(hung, ","))
end

local function copy(doc) return M.parse_slot(doc) end

-- merge.ts `latest`: the later choice, and at equal times the greater JSON text, so every device agrees.
local function later(a, b)
  if not a or not b then return a or b end
  if a.at ~= b.at then return a.at > b.at and a or b end
  return encode_place(a.v) >= encode_place(b.v) and a or b
end

function M.merge_slot(a, b)
  local out = copy(a)
  if a.started == 0 or (b.started ~= 0 and b.started < a.started) then out.started = b.started end
  local have = {}
  for _, day in ipairs(out.found) do have[day] = true end
  for _, day in ipairs(b.found) do if not have[day] then out.found[#out.found + 1] = day end end
  table.sort(out.found)
  for day = 1, M.COUNT do
    local key = tostring(day)
    local e = later(a.hung[key], b.hung[key])
    out.hung[key] = e and { v = e.v, at = e.at } or nil
  end
  return out
end

-- Reads -------------------------------------------------------------------------------------------------

function M.is_found(doc, day)
  for _, d in ipairs(doc.found) do if d == day then return true end end
  return false
end

-- Where a treat hangs, or nil.
function M.place(doc, day)
  local e = doc.hung[tostring(day)]
  return e and e.v and M.is_found(doc, day) and e.v or nil
end

-- "hung", "ready" (found, not on the tree) or "hidden".
function M.state(doc, day)
  if not M.is_found(doc, day) then return "hidden" end
  return M.place(doc, day) and "hung" or "ready"
end

function M.counts(doc)
  local hung = 0
  for day = 1, M.COUNT do if M.place(doc, day) then hung = hung + 1 end end
  return { found = #doc.found, hung = hung, hidden = M.COUNT - #doc.found }
end

function M.complete(doc) return M.counts(doc).hung == M.COUNT end

-- The member's own tree in their room (lua/room.lua, the prop `advent-tree`).
M.TREE = "advent-tree"

function M.owns_tree(doc) return M.ON and doc ~= nil and doc.started ~= 0 end

-- The hung treats of a tree drawn w by h, each { image, dx, dy (up) from its centre, w, h }. flip: mirrored.
function M.on_tree(hung, w, h, flip)
  local out = {}
  for _, e in ipairs(hung or {}) do
    local it = M.ITEMS[e.day]
    if it and type(e.x) == "number" and type(e.y) == "number" then
      local k = h * M.TREAT / math.max(it.w, it.h)
      out[#out + 1] = { image = it.id, dx = (e.x / 1000 - 0.5) * w * (flip and -1 or 1), dy = (0.5 - e.y / 1000) * h,
        w = it.w * k, h = it.h * k }
    end
  end
  return out
end

-- The treats on the tree, back to front: the one hung last is on top.
function M.hung_list(doc)
  local out = {}
  for day = 1, M.COUNT do
    local v = M.place(doc, day)
    if v then out[#out + 1] = { day = day, x = v.x, y = v.y, at = doc.hung[tostring(day)].at } end
  end
  table.sort(out, function(a, b) if a.at ~= b.at then return a.at < b.at end return a.day < b.day end)
  return out
end

-- Changes: each returns a new doc, or nil when nothing changes ----------------------------------------------

function M.start(doc, now)
  if doc.started ~= 0 then return nil end
  local out = copy(doc)
  out.started = math.max(1, math.floor(now))
  return out
end

function M.find(doc, day)
  if doc.started == 0 or not M.ITEMS[day] or M.is_found(doc, day) then return nil end
  local out = copy(doc)
  out.found[#out.found + 1] = day
  table.sort(out.found)
  return out
end

local function put(doc, day, v, now)
  local out, key = copy(doc), tostring(day)
  local old = out.hung[key]
  out.hung[key] = { v = v, at = math.max(math.floor(now), old and old.at + 1 or 0) }
  return out
end

function M.hang(doc, day, x, y, now)
  if not M.is_found(doc, day) then return nil end
  return put(doc, day, { x = clamp(round(x), 0, 1000), y = clamp(round(y), 0, 1000) }, now)
end

function M.take_down(doc, day, now)
  if not M.place(doc, day) then return nil end
  return put(doc, day, false, now)
end

-- Words -------------------------------------------------------------------------------------------------

M.TITLE = "Advent Hunt"
M.SUBTITLE = "22 treats are hiding in the museum. Can you find them all?"
M.LEGEND = { hung = "On your tree", ready = "Ready to hang", hidden = "Still hiding" }
M.ASK = { title = "Advent Hunt", body = "Treats are hiding in the museum!\nWant to find them?", yes = "START", no = "Not now" }
M.DONE_TITLE = "You found them all!"
M.DONE_LINE = "22 of 22 treats on your tree"
M.GUEST = "Sign in to decorate your own tree!"
M.TROUBLE = "Your tree isn't ready yet. Try again soon!"

function M.pill(doc)
  local n = M.counts(doc).hung
  return ("My tree · %d %s"):format(n, n == 1 and "treat" or "treats")
end
function M.badge(doc) return ("%d of %d found"):format(#doc.found, M.COUNT) end
function M.tip(doc)
  local n = M.counts(doc)
  if n.found > n.hung then return "Wally says: Put your treat on the tree!" end
  if n.hidden == 0 then return "Wally says: Your tree is beautiful!" end
  if n.hidden == 1 then return "Wally says: 1 treat is still hiding. Go and look!" end
  return ("Wally says: %d treats are still hiding. Go and look!"):format(n.hidden)
end
function M.found_line(day)
  local it = M.ITEMS[day]
  if not it then return "" end
  local name = it.id == "santa" and it.name or "the " .. it.name:lower()
  return "You found " .. name .. "! Hang it on your tree."
end

-- Hiding spots --------------------------------------------------------------------------------------------
-- World units, x, y = the picture's centre, s = its longer side. z puts it just behind what it hides behind
-- (main/fixture.lua, lua/layers.lua). In the hall: the room and its place there in room units (lua/hall_plan.lua
-- from_room), s too; the visitor walks to right under it.
M.MIN_TAP = 44 -- CSS px
M.SPOTS = {
  hall = {
    { day = 1, room = "foyer", rx = 606, ry = 869, s = 58 }, -- between Your Room and the Atelier's door
    { day = 11, room = "foyer", rx = 1004, ry = 869, s = 58 }, -- beside the rule book's column
    { day = 7, room = "foyer", rx = 2508, ry = 871, s = 55 }, -- beside the Christmas tree's presents
    { day = 20, room = "green", rx = 1260, ry = 874, s = 51 }, -- beside the green gallery's plant
    { day = 13, room = "cafe", rx = 748, ry = 869, s = 58 }, -- beside the cafe counter
    { day = 3, room = "fun", rx = 707, ry = 871, s = 58 }, -- beside the beanbag
    { day = 16, room = "pond", rx = 1514, ry = 874, s = 55 }, -- beside the pond bay's plant, past the paper boat
    { day = 19, room = "bluewest", rx = 828, ry = 872, s = 55 }, -- beside the blue west bay's plant
    { day = 17, room = "blueeast", rx = 1284, ry = 881, s = 58 }, -- beside the blue east bay's plant
    { day = 15, room = "gift", rx = 872, ry = 869, s = 58 }, -- beside the gift shop
  },
  atelier = {
    { day = 12, x = -0.66, y = 1.12, s = 0.42, z = 0.26 }, -- on the cabinet
    { day = 8, x = 1.95, y = 0.25, s = 0.6, z = 0.19 }, -- behind the crown's column
    { day = 4, x = 12.2, y = 3.3, s = 0.7, z = 0.19 }, -- on top of the wardrobe
    { day = 5, x = 14.78, y = 0.35, s = 0.6, z = 0.19 }, -- behind the wardrobe
    { day = 9, x = 18.25, y = 0.25, s = 0.55, z = 0.45 }, -- in the tutu's flowers
  },
  pond = {
    { day = 18, x = -4.1, y = -0.1, s = 0.45, z = 0.3 }, -- in the grass by the gate
    { day = 6, x = -1.9, y = 0.55, s = 0.55, z = -0.21 }, -- behind the noticeboard
    { day = 14, x = -0.75, y = 2.72, s = 0.6, z = -0.21 }, -- on the bait shop's roof
    { day = 2, x = 6.32, y = 3.4, s = 0.5, z = 0.1 }, -- on the bridge's middle post
    { day = 10, x = 7.35, y = 0.65, s = 0.5, z = 0.1 }, -- on the big lily pad
    { day = 21, x = 9.98, y = 0.45, s = 0.5, z = 0.1 }, -- at the foot of the reeds
    { day = 22, x = 13.55, y = 0.7, s = 0.65, z = -0.21 }, -- behind the journal stump
  },
}

-- The room's treats still to find, placed: { day, id, x, y, w, h, z, hit }. The hall's wait for its plan, and have
-- `at`, where the visitor stands to take them.
function M.active(doc, room, plan)
  local out = {}
  if not M.ON or not doc or doc.started == 0 or room == "hall" and not plan then return out end
  for _, s in ipairs(M.SPOTS[room] or {}) do
    if not M.is_found(doc, s.day) then
      local it = M.ITEMS[s.day]
      local k = s.s / math.max(it.w, it.h)
      local w, h, x, y, z = it.w * k, it.h * k, s.x, s.y, s.z
      local at
      if s.room then
        w, h = w * Plan.U, h * Plan.U
        for _, r in ipairs(plan.rooms) do if r.id == s.room then x, y = Plan.from_room(r, s.rx, s.ry) end end
        z = Plan.Z.prop - 0.02
        local ax, ay = Floor.nearest(plan, x, y - h / 2)
        at = { x = ax, y = ay }
      end
      out[#out + 1] = { day = s.day, id = it.id, x = x, y = y, w = w, h = h, z = z, at = at, hit = { x = x, y = y, w = w, h = h } }
    end
  end
  return out
end

-- The treat at a world point, or nil. px: CSS px per world unit, so a small one is still easy to tap.
function M.pick(active, wx, wy, px)
  local min = M.MIN_TAP / math.max(px or 100, 1)
  for i = #active, 1, -1 do
    local b = active[i].hit
    if math.abs(wx - b.x) <= math.max(b.w, min) / 2 and math.abs(wy - b.y) <= math.max(b.h, min) / 2 then return active[i] end
  end
  return nil
end

-- In the hall a treat is taken by a visitor who has walked up to it, not from another level.
M.REACH = 300 * Plan.U
function M.in_reach(plan, treat, x, y)
  local walk = Floor.reach(plan, x, y, treat.at.x, treat.at.y)
  return walk ~= nil and walk <= M.REACH
end

return M

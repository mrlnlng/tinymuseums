-- Where paintings and their plaques hang (lua/hall_mounts.lua), clear of each other and of all else on the walls.
local Plan = require "lua.hall_plan"
local Mounts = require "lua.hall_mounts"
local Doors = require "lua.hall_doors"
local U = Plan.U

local SHAPES = { { 3, 1 }, { 1.413, 1 }, { 1, 1 }, { 1, 1.413 }, { 1, 3 } }
-- Painted width over height of what stands or hangs in the hall (lua/hall_scene.lua LOOKS).
local ASPECT = {
  ["entrance-door"] = 632 / 856, ["member-door"] = 506 / 805, ["member-padlock"] = 139 / 193, ["atelier-door"] = 623 / 837, ["atelier-sign"] = 227 / 50,
  ["odyssey-door"] = 768 / 1002, ["pond-forest-door"] = 785 / 1024, ["christmas-tree"] = 634 / 876, ["gift-left"] = 188 / 176, ["gift-right"] = 193 / 180,
  ["help-cat"] = 419 / 460, ["help-center"] = 782 / 1037, signpost = 480 / 466, ["atelier-column"] = 549 / 629, ["atelier-rule-book"] = 502 / 394,
  ["booth-stage"] = 931 / 879, ["booth-table"] = 266 / 217, ["booth-balloon-pink"] = 121 / 306,
  ["booth-balloon-yellow"] = 124 / 316, ["booth-santa"] = 164 / 80, ["booth-party"] = 83 / 130, ["booth-glasses"] = 168 / 82,
  ["booth-moustache"] = 126 / 54, ["booth-bow"] = 149 / 129, ["pedestal-1"] = 215 / 422, ["pedestal-2"] = 215 / 434, ["pedestal-3"] = 215 / 415,
  ["pedestal-4"] = 194 / 416, ["pedestal-5"] = 194 / 404, ["cafe-front"] = 976 / 458, ["cafe-sign"] = 749 / 159, ["cafe-menu"] = 364 / 244,
  ["cafe-buy-matcha"] = 640 / 422, ["cafe-thanks-board"] = 350 / 419, ["cafe-cat-1"] = 350 / 440, ["guestboard-board"] = 687 / 522,
  ["guestboard-sit-area"] = 1018 / 574, ["sothebys-desk"] = 197 / 283, ["npc-sothebys"] = 0.7, ["gift-shop"] = 993 / 746, ["npc-ochre"] = 1,
  ["gift-shop-button"] = 432 / 102, coin = 1,
}

local function box(id, x, bottom, w, h) return { id = id, x0 = x - w / 2, x1 = x + w / 2, y0 = bottom, y1 = bottom + h } end
local function overlap(a, b) return a.x0 < b.x1 - 1e-9 and b.x0 < a.x1 - 1e-9 and a.y0 < b.y1 - 1e-9 and b.y0 < a.y1 - 1e-9 end

-- What a painting or plaque may not touch: doors, signs, props, openings and stairs.
local function obstacles(plan, doors)
  local out = {}
  for _, list in ipairs { plan.wall_art, plan.signs, plan.stands } do
    for _, s in ipairs(list) do out[#out + 1] = box(s.id, s.x, s.y, s.w or s.h * assert(ASPECT[s.sprite], s.sprite), s.h) end
  end
  for _, p in ipairs(plan.portals) do if p.kind == "arch" then out[#out + 1] = box(p.id, p.x, p.y, p.w, p.h) end end
  for _, st in ipairs(plan.stairs) do
    out[#out + 1] = box("stair " .. st.n, st.x, 0, 2 * st.half, Plan.UPSTAIRS)
  end
  for n = 0, doors * 3 - 1 do
    local x = Doors.world(plan, { anchor = "door-" .. n, x = Doors.at("door-" .. n).x })
    out[#out + 1] = box("door-" .. n, x, 49.5 * U, 218 * U, 284 * U) -- the largest a door gets (lua/hall_scene.lua)
  end
  return out
end

test("hall mounts: the great hall's lower picture fits under its balcony, the upper one hangs above it", function()
  local low, high = Mounts.place(2, 2.9, 2.0525), Mounts.place(7, 2.0525, 2.9)
  ok(low.bottom > 0 and low.bottom + low.h <= 360 * U) -- and its title over it
  near(high.h, 463 * U, 1e-6) near(high.bottom, 552 * U, 1e-6)
  eq(low.room .. high.room, "greatgreat")
end)

test("hall mounts: any shape is whole and clear of its neighbours, doors, props, arches and stairs", function()
  local plan = Plan.new { slots = 60, doors = 8 }
  local others = obstacles(plan, 8)
  for _, shape in ipairs(SHAPES) do
    local all = {}
    local function hang(name, room, x, bottom, w, h, label_y, label_w, label_h)
      local r
      for _, q in ipairs(plan.rooms) do if q.id == room then r = q end end
      ok(x - w / 2 >= r.x0 and x + w / 2 <= r.x1 and bottom + h < r.y1 - 50 * U, name .. " leaves the wall")
      all[#all + 1] = box(name, x, bottom, w, h)
      all[#all + 1] = box(name .. "'s plaque", x, label_y - label_h / 2, label_w, label_h)
      ok(label_y + label_h / 2 < bottom and label_y - label_h / 2 > (r.balcony and bottom > r.balcony and r.balcony or r.y0) + 69.5 * U, name .. "'s plaque is between it and the skirting")
    end
    for i = 0, 59 do
      local m = Mounts.place(i, shape[1], shape[2])
      near(m.w / m.h, shape[1] / shape[2], 1e-9, "stretched " .. i)
      eq(m.wide, shape[1] > shape[2])
      eq(plan.room_at(m.x).id, m.room)
      -- Whoever reads it stands beside it, and has it whole in view on a phone.
      local aside = math.abs(plan.stances[i].x - m.x)
      ok(aside > m.label_w / 2 + 45 * U and aside < 150 * U, "face on plaque " .. i)
      hang("painting " .. i, m.room, m.x, m.bottom, m.w, m.h, m.label_y, m.label_w, m.label_h)
    end
    local p = plan.fixed_painting
    hang("the paper boat", p.room, p.x, p.y, p.w, p.h, p.label_y, p.label_w, p.label_h)
    for i, a in ipairs(all) do
      for j = i + 1, #all do ok(not overlap(a, all[j]), a.id .. " on " .. all[j].id) end
      for _, b in ipairs(others) do ok(not overlap(a, b), a.id .. " on " .. b.id) end
    end
  end
end)

test("hall plan: doors, signs, props and arches do not hide each other", function()
  local plan = Plan.new { slots = 60, doors = 8 }
  local all = obstacles(plan, 8)
  -- Things that belong together: a sign on its door, what lies on a table, what stands before a poster.
  local groups = { booth = "^booth%-[^t]", booth_table = "^booth%-table$", help = "^help%-", gift = "^gift%-shop", ochre = "^npc%-ochre", member = "^member%-",
    atelier = "^atelier%-[rc]", cafe = "^cafe%-[cf]", desk = "sothebys", tree = "^christmas%-tree$", presents = "^gift%-[lr]" }
  local family = { booth_table = "booth", ochre = "gift", presents = "tree" }
  local function group(id)
    for name, pattern in pairs(groups) do if id:find(pattern) then return family[name] or name end end
    return id
  end
  for i, a in ipairs(all) do
    for j = i + 1, #all do
      local b = all[j]
      if group(a.id) ~= group(b.id) then ok(not overlap(a, b), a.id .. " on " .. b.id) end
    end
  end
end)

test("hall mounts: three or four to an ordinary room, and four more to each extra one", function()
  local count = {}
  for i = 0, 59 do local room = Mounts.place(i, 1, 1.4).room; count[room] = (count[room] or 0) + 1 end
  for room, n in pairs { great = 2, green = 2, pond = 3, westbay = 4, bluewest = 4, blue = 4, blueeast = 3, foyer = 2, cafe = 1, fun = 1, ["annex-0"] = 4, ["annex-8"] = 2 } do eq(count[room], n, room) end
  for slots, columns in pairs { [0] = 0, [26] = 0, [27] = 1, [30] = 1, [31] = 2, [60] = 9 } do eq(Mounts.columns(slots), columns) end
end)

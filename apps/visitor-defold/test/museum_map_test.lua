local Card, Map, Plan, Floor = require "lua.museum_map", require "lua.hall_minimap", require "lua.hall_plan", require "lua.hall_floor"

test("museum map: the card, its tiles and its places fit every screen and can be tapped", function()
  local plan = Plan.new { slots = 26, doors = 0 }
  local none = {}
  local notch, sides = { top = 59, bottom = 34 }, { left = 59, right = 59, bottom = 21 }
  for _, s in ipairs { { 320, 568, none, 1 }, { 390, 844, none, 1 }, { 390, 844, notch, 1 }, { 844, 390, none, 1 }, { 844, 390, sides, 1 },
    { 1298, 600, none, 1.54 }, { 1280, 720, none, 1 }, { 1920, 1080, none, 1 }, { 3440, 1440, none, 1 } } do
    local w, h, safe, px = s[1], s[2], s[3], s[4]
    local name = w .. "x" .. h
    local card = Card.card(w, h, safe, px, function(...) return Map.new(plan, ...) end)
    local function within(r, o, what)
      ok(r.x >= o.x - 1e-6 and r.y >= o.y - 1e-6 and r.x + r.w <= o.x + o.w + 1e-6 and r.y + r.h <= o.y + o.h + 1e-6, name .. " " .. what)
    end
    within(card, { x = safe.left or 0, y = safe.top or 0, w = w - (safe.left or 0) - (safe.right or 0), h = h - (safe.top or 0) - (safe.bottom or 0) }, "card")
    within(card.window, card, "window"); within(card.close, card, "close")
    ok(card.close.y + card.close.h <= card.window.y + 1e-6 or card.close.x >= card.window.x + card.window.w, name .. " close is over no tile")
    near(card.window.y + card.window.h, card.y + card.h - Card.PAD)
    eq(#card.places, w / px >= 1280 and 5 or 0, name)
    local rooms = { personal = "foyer", atelier = "foyer", odyssey = "pond", ["lily-pond"] = "pond", ochre = "gift" }
    for _, p in ipairs(card.places) do
      local tile = card.map.by_id[rooms[p.id]]
      within(p, tile, p.id)
      ok(p.w >= 44 * px and p.h >= 44 * px, name .. " " .. p.id)
      ok(p.y > tile.y + tile.h / 2, "room centre is clear")
      for _, other in ipairs(tile.doors) do
        ok(other == p or other.x + other.w <= p.x or p.x + p.w <= other.x)
      end
    end
    for _, t in ipairs(card.map.tiles) do ok(t.w >= 40 * px - 1e-6 and t.h >= 40 * px - 1e-6, name .. " " .. t.id) end
    ok(card.map.w <= card.window.w + 1e-6 and card.map.h <= card.window.h + 1e-6, name .. " shows the whole plan")
  end
end)

test("museum map: the trips that are not rooms of the hall, none with a tile's id", function()
  local plan = Plan.new { slots = 26, doors = 0 }
  local rooms, tiles = {}, {}
  for _, d in ipairs(plan.destinations) do tiles[d.id] = true end
  for _, p in ipairs(Card.PLACES) do
    rooms[#rooms + 1] = p.room .. (p.spot and ":" .. p.spot or "")
    ok(not tiles[p.id], p.id)
    if p.spot then ok(Card.SPOTS[p.spot] and plan.places[Plan.spot(p.spot)], p.spot) end
  end
  eq(table.concat(rooms, " "), "personal atelier hall:odyssey pond hall:ochre")
end)

test("museum map: Your Room is locked for a guest only", function()
  ok(Card.locked("personal", true))
  ok(not Card.locked("personal", false))
  ok(not Card.locked("hall", true))
  ok(not Card.locked("personal", nil))
end)

test("museum map: the line names the room and its floor", function()
  local map = Map.new(Plan.new { slots = 26, doors = 0 }, 358, 700, false, 40)
  eq(Card.where(map.by_id.foyer), "You are in the Foyer, ground floor.")
  eq(Card.where(map.by_id.balcony), "You are in the Great hall balcony, upstairs.")
  ok(not Card.where(nil):find("You are"))
end)

test("museum map: every stop in the hall is a place on its plan that a visitor can walk to", function()
  local plan = Plan.new { slots = 26, doors = 0 }
  local from = plan.places.entrance
  for id in pairs(Card.SPOTS) do
    local at = plan.places[Plan.spot(id)]
    ok(Floor.contains(plan, at.x, at.y), id)
    ok(at == from or Floor.reach(plan, from.x, from.y, at.x, at.y), id)
  end
end)

test("museum map: stale or missing destinations return to the entrance", function()
  local plan = Plan.new { slots = 26, doors = 0 }
  eq(Card.destination(plan, nil, 60), nil)
  eq(Card.destination(plan, { spot = "ochre", at = 59 }, 60), "ochre")
  eq(Card.destination(plan, { spot = "ochre", at = 29 }, 60), "entrance")
  eq(Card.destination(plan, { spot = "removed", at = 59 }, 60), "entrance")
  plan.places[Plan.spot("ochre")] = nil
  eq(Card.destination(plan, { spot = "ochre", at = 59 }, 60), "entrance")
end)

test("museum map: door pictures clear the pin and stay at least 44 CSS px on scaled screens", function()
  local plan = Plan.new { slots = 26, doors = 0 }
  local px = 1.4
  local card = Card.card(1920, 1080, {}, px, function(...) return Map.new(plan, ...) end)
  eq(#card.places, 5)
  for _, d in ipairs(card.places) do
    local at = plan.places[d.place.anchor]
    local _, y, t = Map.pin(card.map, at.x, at.y)
    eq(t, d.tile)
    ok(y < d.y, d.id)
    ok(d.w >= 44 * px and d.h >= 44 * px, d.id)
  end
end)

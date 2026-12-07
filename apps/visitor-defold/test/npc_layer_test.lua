-- lua/npc_layer.lua: the hall's cast stays small and stable, walk cels follow distance.
local Layer = require "lua.npc_layer"
local Places = require "lua.npc_places"
local Cast = require "lua.npc_cast"

local WANDERERS = {}
for _, id in ipairs(Cast.WANDERER_IDS) do WANDERERS[id] = true end

local function hall_info()
  return Places.hall_info({ centerX = { 8, 11, 14, 17, 20, 23 }, pedestalX = { 9.5, 15.5 }, totalLength = 26, cafeX = 25 }, -3.6)
end

test("npc layer: the hall draws at most four NPCs, the residents nearest the entrance first", function()
  local seq = 0
  local layer = Layer.new("hall", function() seq = (seq * 9301 + 49297) % 233280; return seq / 233280 end)
  local info = hall_info()
  local clock = 1795000000000
  local saw_wanderer, ids_seen = false, {}
  for i = 0, 3600 do
    local out = layer:update({ dt = 1 / 4, now = i * 250, clock = clock + i * 250, info = info, player_x = 2 })
    ok(#out <= 4, "drew " .. #out)
    for _, d in ipairs(out) do
      ok(d.x >= info.minX and d.x <= info.maxX)
      ok(d.facing == 1 or d.facing == -1)
      ok((d.sheet == "walk" and d.cel >= 0 and d.cel < 6) or (d.sheet == "idle" and d.cel >= 0 and d.cel < 4))
      ids_seen[d.id] = true
      if WANDERERS[d.id] then saw_wanderer = true end
    end
  end
  ok(saw_wanderer, "the hall's one local wanderer was drawn")
  -- A door's guide is never drawn walking about.
  local out = layer:update({ dt = 0.1, now = 1e7, clock = clock, info = info, player_x = 2, guides = { opal = true, pip = true } })
  for _, d in ipairs(out) do ok(d.id ~= "opal" and d.id ~= "pip") end
end)

test("npc layer: a walk lands on cel 0 at each loop; standing runs the idle timeline from the stop", function()
  local v = { id = "pip" } -- stride 0.355
  local sheet, cel = Layer.cel(v, { length = 0.71, done = 0 }, 0)
  eq(sheet, "walk"); eq(cel, 0)
  _, cel = Layer.cel(v, { length = 0.71, done = 0.355 }, 0); eq(cel, 0)
  _, cel = Layer.cel(v, { length = 0.71, done = 0.2 }, 0); eq(cel, 3)
  sheet, cel = Layer.cel(v, nil, 1000); eq(sheet, "idle"); eq(cel, 0)
  _, cel = Layer.cel(v, nil, 1700); eq(cel, 1)
  _, cel = Layer.cel(v, nil, 1700, true); eq(cel, 0)
end)

test("npc layer: a side room fades a face in over 250 ms; the hall draws it at once", function()
  local info = Places.atelier_info(-3.1, (2497 - 297) / 198 - 0.45)
  local clock = 1795000000000
  local atelier = Layer.new("atelier", function() return 0.5 end)
  local first
  for i = 0, 80 do
    local out = atelier:update({ dt = 1 / 4, now = i * 250, clock = clock + i * 250, info = info, player_x = 0 })
    if #out > 0 then first = out[1]; break end
  end
  ok(first, "a resident appeared")
  eq(first.opacity, 0) -- the first frame appears at opacity 0, then eases to 1
  local out = atelier:update({ dt = 1 / 4, now = 250, clock = clock + 250, info = info, player_x = 0 })
  ok(out[1] and out[1].opacity > 0 and out[1].opacity <= 1)
  local hall = Layer.new("hall", function() return 0.5 end)
  local hout = hall:update({ dt = 1 / 4, now = 0, clock = clock, info = hall_info(), player_x = 2 })
  for _, d in ipairs(hout) do eq(d.opacity, 1) end
end)

test("npc layer: a talked-to face stops walking and turns to the player", function()
  local seq = 0
  local layer = Layer.new("hall", function() seq = (seq * 9301 + 49297) % 233280; return seq / 233280 end)
  local info = hall_info()
  local clock = 1795000000000
  local first = layer:update({ dt = 0.1, now = 0, clock = clock, info = info, player_x = 20 })
  local id = first[1].id
  local x = first[1].x
  for i = 1, 30 do
    local out = layer:update({ dt = 0.1, now = i * 100, clock = clock + i * 100, info = info, player_x = -20, talk = id })
    local found
    for _, d in ipairs(out) do if d.id == id then found = d end end
    ok(found, id .. " kept drawing while talking")
    near(found.x, x, 1e-9, id .. " stayed put while talking")
    eq(found.facing, -1, id .. " faces the visitor on its left")
    eq(found.emote, nil, id .. " does not wave while talking")
  end
end)

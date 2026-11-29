-- Port of apps/web/src/features/hall/scene/layout.ts: where each painting, pedestal, the cafe, the
-- guest board and the gift shop stand along the hall, and the rooms the hall is cut into.
-- tools/parity.mjs checks it against computeLayout. No Defold calls.
local C = require "lua.config"
local M = {}

M.HALL_DOOR_FOOT = -0.26
local DOOR_CLEARANCE = 0.45
local UNDER_ROOM = 0.08

-- Groups spans into rooms: entrance, cafe and gift shop alone; runs of paintings split into galleries
-- no wider than galleryRoom.maxWidth; joins fall mid-gap.
function M.cut_rooms(spans)
  local rooms, galleries, open = {}, 0, nil
  for i, span in ipairs(spans) do
    local previous = spans[i - 1]
    local cut = previous and (previous.endX + span.startX) / 2 or span.startX
    if open and span.kind == "gallery" and span.endX - open.startX <= C.galleryRoom.maxWidth then
      open.endX = span.endX
    else
      if #rooms > 0 then rooms[#rooms].endX = cut end
      local key = span.kind
      if span.kind == "gallery" then galleries = galleries + 1; key = "gallery-" .. galleries end
      open = { key = key, kind = span.kind, startX = cut, endX = span.endX }
      rooms[#rooms + 1] = open
      if span.kind ~= "gallery" then open = nil end
    end
  end
  return rooms
end

local function has_pedestal(index)
  local noise = math.sin((index + 1) * 12.9898) * 43758.5453
  return noise - math.floor(noise) < C.pedestal.frequency
end

-- door: { style, scale, x, under } with width already resolved -> { x, width, top? }.
function M.door_span(x, width, under, scale, door_height)
  return { x = x, width = width, top = under and (M.HALL_DOOR_FOOT + door_height * scale) or nil }
end

-- widths: painting widths in world units, in hall order (0-based index i in the TS is i - 1 here).
function M.compute(widths, is_complete, doors)
  doors = doors or {}
  local blocked = {}
  for _, d in ipairs(doors) do
    if d.top == nil then blocked[#blocked + 1] = { start = d.x - d.width / 2 - DOOR_CLEARANCE, ["end"] = d.x + d.width / 2 + DOOR_CLEARANCE } end
  end
  table.sort(blocked, function(a, b) return a.start < b.start end)
  local function clear(start, width)
    for _, d in ipairs(blocked) do
      if start < d["end"] and start + width > d.start then start = d["end"] end
    end
    return start
  end
  local centerX, pedestalX = {}, {}
  local cafeX, guestBoardX
  local spans = { { kind = "entrance", startX = C.lobby.minX, endX = C.lobby.length } }
  local function place_cafe(from)
    local start = clear(from, C.cafe.lead + C.cafe.trail + C.guestBoard.lead + C.guestBoard.trail)
    cafeX = start + C.cafe.lead
    guestBoardX = cafeX + C.cafe.trail + C.guestBoard.lead
    local e = guestBoardX + C.guestBoard.trail
    spans[#spans + 1] = { kind = "cafe", startX = start, endX = e }
    return e
  end
  local n = #widths
  local after -- 0-based index the cafe follows, as cafeAfterIndex
  if n > 10 then after = 9 elseif is_complete then after = n - 1 end
  local cursor = C.lobby.length
  for k, w in ipairs(widths) do
    local i = k - 1
    cursor = clear(cursor, w)
    centerX[k] = cursor + w / 2
    spans[#spans + 1] = { kind = "gallery", startX = cursor, endX = cursor + w }
    cursor = cursor + w
    if i < n - 1 then
      if after == i then
        cursor = place_cafe(cursor)
      else
        local pedestal = cursor + C.piece.gap / 2
        local free = true
        for _, d in ipairs(doors) do
          if math.abs(d.x - pedestal) <= d.width / 2 + DOOR_CLEARANCE then free = false end
        end
        if has_pedestal(i) and free then pedestalX[#pedestalX + 1] = pedestal end
        cursor = cursor + C.piece.gap
      end
    end
  end
  if is_complete and after == n - 1 then cursor = place_cafe(cursor) end
  if is_complete then cursor = clear(cursor, C.giftShop.length * 2) end
  local giftShopX = is_complete and cursor + C.giftShop.length or nil
  local lift = {}
  for k, x in ipairs(centerX) do
    local l = 0
    for _, d in ipairs(doors) do
      if d.top ~= nil and math.abs(d.x - x) < (widths[k] + d.width) / 2 then l = math.max(l, d.top + UNDER_ROOM - C.displayBottomY) end
    end
    lift[k] = l
  end
  if giftShopX then
    spans[#spans + 1] = { kind = "giftShop", startX = giftShopX - C.giftShop.length, endX = giftShopX + C.giftShop.length }
  end
  local past = #blocked > 0 and blocked[#blocked]["end"] or -math.huge
  return {
    centerX = centerX, lift = lift, pedestalX = pedestalX,
    totalLength = giftShopX or math.max(cursor + C.piece.gap, past),
    known = n, giftShopX = giftShopX, cafeX = cafeX, guestBoardX = guestBoardX,
    rooms = M.cut_rooms(spans),
  }
end

return M

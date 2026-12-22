-- A door kept by a guide (hall/scene/door-guide.ts, components/GuideTalk.tsx, rooms/hall/room.ts): where the
-- guide stands, when the "…" shows, what they say (a guest also hears the account invite), the offer to go
-- through, and the speech card's boxes (museum.css .guide-talk-*), in CSS pixels, y down. No Defold calls.
local Cast = require "lua.npc_cast"
local Layout = require "lua.layout"

local M = {}

M.NEAR = 1.6
M.GUIDE_AT_WALL = -0.08
M.BODY_HALF = 0.4 -- half the drawn body's width (the cel is 0.91 wide, mostly clear around the figure)
M.ACCOUNT_INVITE = "Psst, you can have your very own room here! Make an account to open it."
M.ROOMS = { hall = "the hall", atelier = "the fashion area", pond = "the pond" } -- core rooms/doors.ts ROOM_LABEL
M.INK, M.ROLE, M.BORDER, M.PINK = 0x6d402e, 0x8b6351, 0x5b3a25, 0xffa1bd
M.SCRIM = { 30 / 255, 10 / 255, 18 / 255, 0.28 }

local WPP = Cast.WORLD_PER_PX
local F = Cast.FRAME

-- door: { x, under, guide = { npc, lines } }, width: the door's width. Feet just past the right-hand post.
-- The spot keeps the guide and its room so the hall's bubble can use the owner's lines and the pond's
-- own door. A guide with `bubble = true` greets in a Marlow-style bubble and takes a tap straight
-- through, instead of opening the full talk card.
-- avoid: optional wall rects { l, r, b, t } (the painting plaques) the guide's drawn body must stand clear of.
function M.spot(door, width, avoid)
  local floor_y = door.under and M.GUIDE_AT_WALL or Layout.HALL_DOOR_FOOT
  local head = floor_y + F.anchorY * WPP
  -- Where the guide stands on one side, and how far a plaque pushed them from the door. A plaque they would
  -- stand in front of moves them along the wall until the body (feet to head, M.BODY_HALF either side) is
  -- clear of it and of any plaque beyond.
  local function stand(left)
    local x = left and door.x - width / 2 - 0.22 or door.x + width / 2 + 0.22
    local beside = x
    for _ = 1, #(avoid or {}) do
      local moved = false
      for _, r in ipairs(avoid) do
        if r.t > floor_y and r.b < head and x + M.BODY_HALF > r.l and x - M.BODY_HALF < r.r then
          x = left and r.l - M.BODY_HALF or r.r + M.BODY_HALF
          moved = true
        end
      end
      if not moved then break end
    end
    return x, math.abs(x - beside)
  end
  -- Wade (moss) waits on the left of the pond door; the others on the right. When a plaque would push the
  -- guide off that side, they take the other side if it keeps them closer to the door.
  local left = door.guide.side == "left" or door.guide.npc == "moss"
  local x, pushed = stand(left)
  if pushed > 0 then
    local other, other_pushed = stand(not left)
    if other_pushed < pushed then x = other end
  end
  return { npc = door.guide.npc, x = x, floor_y = floor_y, guide = door.guide, to = door.to }
end

-- The pond's door guide: Wade waits beside the hall door that leads to the water. The hall adds him
-- to a pond door even when the published door data predates guides, so the passage always has its
-- greeter.
function M.pond_guide()
  return { npc = "moss", bubble = true, lines = {
    "Come on in, friend!",
    "Fish are biting. In you come!",
    "I've got a big fish story. Step inside!",
  } }
end

function M.bubble_guide(spot) return type(spot) == "table" and type(spot.guide) == "table" and spot.guide.bubble == true end

-- The bubble's rotating line: one short line each time the visitor walks up.
function M.bubble_line(spot, n)
  local lines = type(spot) == "table" and type(spot.guide) == "table" and spot.guide.lines or nil
  if type(lines) ~= "table" or #lines == 0 then return "Come on in, friend!" end
  return lines[(math.max(1, tonumber(n) or 1) - 1) % #lines + 1]
end


-- The guide's button: the whole cel, its anchor (feet) at the spot.
function M.box(spot)
  local member = Cast.member(spot.npc) or { anchorX = F.width / 2 }
  local left, top = spot.x - member.anchorX * WPP, spot.floor_y + F.anchorY * WPP
  return { x = left + F.width * WPP / 2, y = top - F.height * WPP / 2, w = F.width * WPP, h = F.height * WPP,
    hint_x = left + F.width * WPP / 2, hint_y = top - 0.08 * F.height * WPP }
end

function M.near(spot, player_x) return math.abs(player_x - spot.x) < M.NEAR end
function M.facing(spot, player_x) return player_x < spot.x and -1 or 1 end

-- ask is false while the visitor is still playing the demo before letter 4: the guide keeps its own
-- lines and the locked door, but does not invite a sign-up yet.
function M.lines(guide, signed_in, ask)
  local out = {}
  for i, l in ipairs(guide.lines or {}) do out[i] = l end
  if signed_in or ask == false then return out end
  for _, l in ipairs(out) do if l == M.ACCOUNT_INVITE then return out end end
  out[#out + 1] = M.ACCOUNT_INVITE
  return out
end

function M.offer(to) return "Take me to " .. (M.ROOMS[to] or to) end

-- The card. measure(font, px, text, width?) -> width, height of the text (wrapped to width when given).
-- buttons: their labels, quiet first, as the row lays them out left to right.
function M.layout(W, H, line, buttons, measure)
  local narrow = W <= 420
  local cw = math.min(W - 32, 520)
  local card = { x = (W - cw) / 2, w = cw }
  local cx, cwi = card.x + 2 + 18, cw - 4 - 36 -- the content box
  local fw = narrow and 64 or 128
  local words_x = cx + fw - 24 + 14
  local words_w = cwi - (fw - 24) - 14
  local line_px = narrow and 15 or 16
  local _, raw_lh, nlines = measure("body", line_px, line, words_w)
  local lh = math.max(raw_lh, line_px * 2.9)
  nlines = nlines or math.max(1, math.floor(raw_lh / (line_px * 1.45) + 0.5))
  -- .guide-talk-who's line box: 12 px text with an 18 px strong on its normal line height is 17 px high
  -- (measured at se/ph/d1080), not 22.5; the extra 5.5 made the card taller than the web's.
  local who_h = 17
  local bs, row_w = {}, 0
  for i, label in ipairs(buttons) do
    local tw = measure("ui", 14, label:upper()) + 0.04 * 14 * #label
    bs[i] = { label = label, w = tw + 32, h = 44 }
    row_w = row_w + bs[i].w + (i > 1 and 8 or 0)
  end
  local wrapped = row_w > words_w
  local actions_h = wrapped and (44 * #bs + 8 * (#bs - 1)) or 44
  local content_h = who_h + 6 + lh + 12 + actions_h
  card.h = content_h + 32 + 4
  card.y = H - 20 - card.h
  local cy = card.y + 2 + 16
  local ay = cy + who_h + 6 + lh + 12
  local right = words_x + words_w
  if wrapped then
    for i, b in ipairs(bs) do b.x, b.y = right - b.w, ay + (i - 1) * 52 end
  else
    local x = right
    for i = #bs, 1, -1 do bs[i].x, bs[i].y = x - bs[i].w, ay; x = x - bs[i].w - 8 end
  end
  local face_h = fw * F.height / F.width
  return {
    card = card,
    face = { x = cx - 14, y = cy + content_h + 16 - face_h, w = fw, h = face_h },
    who = { x = words_x, y = cy, h = who_h },
    line = { x = words_x, y = cy + who_h + 6, w = words_w, h = lh, px = line_px, lines = nlines },
    buttons = bs,
  }
end

return M

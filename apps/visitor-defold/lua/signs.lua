-- How the hall's signs are drawn (lua/hall_scene.lua says which there are): the board of a door's sign, its words, and which signs stand near the camera. In world units. No Defold calls.
local Plan = require "lua.hall_plan"

local M = {}

M.SIGN = { width = 1.977, height = 0.427 } -- config.ts lobby.sign
-- A signpost (assets/signs, 2 px to a room unit before `k`): heights above its foot, the lowest board's first.
local PU = Plan.U
M.POST = { k = 0.85 * PU / 2, first = 150 * PU, step = 50 * PU, blade = { h = 108, k = 0.9 * PU / 2, pad = 74 * PU, least = 150 * PU, lean = 16 * PU },
  marquee = { w = 560, h = 248, x = 35, y = 36, face = 360 }, pole = 32, foot = { w = 128, h = 44 }, em = 21 * PU }
-- A name a member chose (a door's `fit` flag) stays readable on a phone: past FIT_FULL characters (what the
-- plaque holds at the web's size; the longest fixed sign, "Costume Atelier", has 15) it wraps onto two lines
-- of a taller plaque, at no less than FIT_MIN of that size, and a line still too long is cut with "...".
-- Characters, not bytes: a name may carry accents. Returns the lines and their scale.
M.FIT_FULL, M.FIT_MIN = 15, 0.8
local FIT_MOST = math.floor(M.FIT_FULL / M.FIT_MIN)
local function chars(text) return #(text:gsub("[\128-\191]", "")) end
local function cut(text)
  if chars(text) <= FIT_MOST then return text end
  local kept = {}
  for ch in text:gmatch("[%z\1-\127\194-\244][\128-\191]*") do
    if #kept == FIT_MOST - 3 then break end
    kept[#kept + 1] = ch
  end
  return (table.concat(kept):gsub("[%s%.]+$", "")) .. "..."
end
function M.fit(text)
  if chars(text) <= M.FIT_FULL then return { text }, 1 end
  -- The break that leaves the second line whole, else the fullest first line; the most even of those.
  local best, best_cost
  for at in text:gmatch("()%s+") do
    local first, second = text:sub(1, at - 1), text:sub(at):gsub("^%s+", "")
    local a, b = chars(first), chars(second)
    if first ~= "" and second ~= "" then
      local cost = math.max(a, b)
      if a > FIT_MOST then cost = cost + 1000 elseif b > FIT_MOST then cost = 500 - a end
      if not best_cost or cost < best_cost then best, best_cost = { first, second }, cost end
    end
  end
  if not best or best_cost >= 1000 then best = { text } end
  local longest = 0
  for i, line in ipairs(best) do best[i] = cut(line); longest = math.max(longest, chars(best[i])) end
  return best, math.min(1, M.FIT_FULL / longest)
end

-- The member's own sign glows: a soft warm light behind its plaque.
M.TALL = 0.62 -- a two-line plaque
M.GLOW = { w = 1.45, h = 3, color = { 1, 0.8, 0.42, 0.85 } } -- in plaque widths and heights

-- The cream label's art (assets/dobo/label_cream.png), nine-sliced (main/signs/plaque.go): one of its pixels is
-- BOARD_PX units on every board, so all have the same edge and tails whatever their size.
M.BOARD_PX = 0.7 * Plan.U
-- Every board, then all their words: two draws.
M.BOARD_Z, M.WORDS_Z = Plan.Z.label, Plan.Z.label + 0.1
local TAIL = 16 * M.BOARD_PX -- how far a ribbon tail cuts into each end of a board
local AIR = 6 * Plan.U

-- The size of a sign's words, from its longest line's real width in ems: as large as its board holds.
function M.em(s, longest)
  local fits = (s.w - 2 * (TAIL + AIR)) / longest
  return math.min(s.em, fits)
end

-- The middle of line i.
function M.line_y(s, i, em)
  return s.y + ((#s.lines + 1) / 2 - i) * 1.25 * em
end

-- The great hall's two floors are seen at once, but only the names of the visitor's own are shown: whether the view is
-- the ground floor's, and which names that hides. `ground`: a name for down there that hangs higher.
function M.low(cam) return cam.y + cam.h / 2 < Plan.WALL + Plan.UPSTAIRS / 2 end
function M.hidden(s, plan, low)
  local room = s.kind ~= "post" and plan.room_at(s.x)
  if not (room and room.balcony) then return false end
  return (s.ground or s.y < room.balcony) ~= low
end

-- A way out towards the viewer: how far its arrows bob, and whether a visitor at x, y is where Down takes it.
M.BOB = 3 * Plan.U
local REACH = 90 * Plan.U -- lua/hall_walk.lua's
function M.at_exit(exit, x, y) return math.abs(y - exit.y) < 1e-6 and math.abs(x - exit.x) <= REACH end

-- Signs are made MARGIN ahead of the view; the set is looked at again once the view has moved STEP or changed size.
M.MARGIN, M.STEP = 700 * Plan.U, 100 * Plan.U
function M.moved(seen, cam)
  return math.abs(cam.x - seen.x) > M.STEP or math.abs(cam.y - seen.y) > M.STEP or cam.w ~= seen.w or cam.h ~= seen.h
end

return M

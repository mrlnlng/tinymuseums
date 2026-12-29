-- How the hall's signs are drawn (lua/hall_scene.lua says which there are): the board of a door's sign or a
-- painting's label, its words, and which signs stand near the camera. In world units. No Defold calls.
local Plan = require "lua.hall_plan"

local M = {}

M.SIGN = { width = 1.977, height = 0.427 } -- config.ts lobby.sign
M.POST_BOX = { width = 240, height = 233 }
M.POST_PANEL = { x = 120, y = 88, width = 190 }
M.INK = { 109 / 255, 64 / 255, 46 / 255 }   -- --ink
M.FLOOR = { 98 / 255, 51 / 255, 32 / 255 }  -- --floor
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
M.BOARD_PX = 0.0095
-- Every board, then all their words: two draws.
M.BOARD_Z, M.WORDS_Z = Plan.Z.label, Plan.Z.label + 0.1
local TAIL = 16 * M.BOARD_PX -- how far a ribbon tail cuts into each end of a board
local AIR = 0.08

-- The size of a sign's words, from its longest line's real width in ems: as large as its board holds.
function M.em(s, longest)
  if s.kind == "post" then return s.em end
  local fits = (s.w - 2 * (TAIL + AIR)) / longest
  if s.kind == "door" then return math.min(s.em, fits) end
  return math.min(s.h * (#s.lines > 1 and 0.38 or 0.62), fits)
end

-- The middle of line i.
function M.line_y(s, i, em)
  return s.y + ((#s.lines + 1) / 2 - i) * (s.kind == "door" and 1.25 or 1.15) * em
end

-- Signs are made MARGIN ahead of the view; the set is looked at again once the view has moved STEP or changed size.
M.MARGIN, M.STEP = 4, 2
function M.moved(seen, cam)
  return math.abs(cam.x - seen.x) > M.STEP or math.abs(cam.y - seen.y) > M.STEP or cam.w ~= seen.w or cam.h ~= seen.h
end
function M.near(s, cam)
  return math.abs(s.x - cam.x) <= (s.w + cam.w) / 2 + M.MARGIN and math.abs(s.y - cam.y) <= (s.h + cam.h) / 2 + M.MARGIN
end

return M

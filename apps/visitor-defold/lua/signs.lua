-- How the hall's signs are drawn (lua/hall_scene.lua says which there are): the board of a door's sign or a
-- painting's label, its words, and which signs stand near the camera. In world units. No Defold calls.
local Layers = require "lua.layers"
local Plan = require "lua.hall_plan"

local M = {}

M.SIGN = { x = 0.165, centerY = 3.007, width = 1.977, height = 0.427, z = 0.2 } -- config.ts lobby.sign
M.POST = { x = 6.1, top = 0.904, foot = -0.266, width = 1.2, z = 0.5 }          -- config.ts lobby.post
M.POST_BOX = { width = 240, height = 233 }
M.POST_PANEL = { x = 120, y = 88, width = 190 }
M.DOOR_HEIGHT, M.DOOR_FOOT = 2.8, -0.26 -- gallery-door.ts GALLERY_DOOR, layout HALL_DOOR_FOOT
-- The pack's label_cream, split into fixed caps and a stretchable centre.
M.PLAQUE_ASPECT = 244 / 56
local CAP = 30 / 244
M.INK = { 109 / 255, 64 / 255, 46 / 255 }   -- --ink
M.FLOOR = { 98 / 255, 51 / 255, 32 / 255 }  -- --floor
-- The web paints these labels in the hall's overlay (under the character host), and its NPC layer under
-- that: above the plaques, below the visitor and its floor shadow (PLAYER - 0.02). The visitor must cover
-- a label it walks in front of.
M.LABEL_Z = Layers.PLAYER - 0.03

-- Keep the ribbon tails at their natural aspect as the centre stretches.
function M.plaque(x, y, w, h, z)
  local natural = h * M.PLAQUE_ASPECT
  local ends = CAP * natural
  local mid = math.max(0.01, w - 2 * ends)
  local left = x - (2 * ends + mid) / 2
  return {
    { image = "plaque-l", x = left + ends / 2, y = y, w = ends, h = h, z = z },
    { image = "plaque-m", x = left + ends + mid / 2, y = y, w = mid, h = h, z = z },
    { image = "plaque-r", x = left + ends + mid + ends / 2, y = y, w = ends, h = h, z = z },
  }
end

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

-- .lobby-sign: uppercase, 0.06em apart, in --ink; the font ratio 0.12 of the mark (the plaque at 76%).
local function sign_label(text, x, y, k)
  return { text = text:upper(), x = x, y = y, em = M.SIGN.width * 0.76 * 0.12 * (k or 1), color = M.INK, tracking = true }
end

-- The member's own sign glows: a soft warm light behind its plaque.
M.TALL = 0.62 -- a two-line plaque
M.GLOW = { w = 1.45, h = 3, color = { 1, 0.8, 0.42, 0.85 } } -- in plaque widths and heights

-- The straight hall's door signs: lua/hall.lua door_signs and main/hall.script are the last to use them, and with
-- them SIGN.x, DOOR_*, LABEL_Z and plaque() can go.
-- doors: the hall's door definitions (GET /api/bootstrap). A door with a label gets a plaque over its top,
-- as high above it as the lobby's plaque is above the entrance; one without has none (its name is only
-- for screen readers on the web).
function M.doors(doors)
  local above = M.SIGN.centerY - (M.DOOR_FOOT + M.DOOR_HEIGHT)
  local plaques, labels = {}, {}
  for _, d in ipairs(doors or {}) do
    if type(d.label) == "string" and d.label ~= "" and type(d.x) == "number" then
      local h = M.DOOR_HEIGHT * (type(d.scale) == "number" and d.scale or 1)
      local y = M.DOOR_FOOT + h + above
      local lines, k = { d.label }, 1
      if d.fit then lines, k = M.fit(d.label) end
      local high = #lines > 1 and M.TALL or M.SIGN.height
      y = y + (high - M.SIGN.height) / 2 -- a taller plaque grows upward, off the door
      if d.fit then
        plaques[#plaques + 1] = { image = "glow", x = d.x, y = y, w = M.SIGN.width * M.GLOW.w, h = high * M.GLOW.h,
          z = M.SIGN.z - 0.01, color = M.GLOW.color }
      end
      for _, p in ipairs(M.plaque(d.x, y, M.SIGN.width, high, M.SIGN.z)) do plaques[#plaques + 1] = p end
      for i, line in ipairs(lines) do
        local l = sign_label(line, d.x, y, k)
        l.y = y + ((#lines + 1) / 2 - i) * 1.25 * l.em
        labels[#labels + 1] = l
      end
    end
  end
  return { plaques = plaques, labels = labels, marks = {} }
end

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

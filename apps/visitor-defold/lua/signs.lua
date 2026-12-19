-- The text the web lays over the hall's signs (hall/scene/overlay.ts LobbySigns, lobby-gallery-door.ts):
-- "Visitor Center" on the lobby plaque, "To Exhibition" on the signpost, and each labelled door's name on
-- a plaque over it. In world units; a label's em is the mark's width times the web's font ratio
-- (placeLabel: font-size = width px * ratio), so it holds at any screen size. No Defold calls.
local Layers = require "lua.layers"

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

-- A name a member chose (a door's `fit` flag) that does not fit the plaque at full size shrinks to at most FIT_MIN of it, and past that is cut
-- with "...": the plaque holds FIT_FULL characters at the web's size (the longest fixed sign, "Costume
-- Atelier", has 15). Characters, not bytes: a name may carry accents.
M.FIT_FULL, M.FIT_MIN = 15, 0.7
local function chars(text) return #(text:gsub("[\128-\191]", "")) end
function M.fit(text)
  local n = chars(text)
  if n <= M.FIT_FULL then return text, 1 end
  local most = math.floor(M.FIT_FULL / M.FIT_MIN)
  if n > most then
    local cut, count = {}, 0
    for ch in text:gmatch("[%z\1-\127\194-\244][\128-\191]*") do
      count = count + 1
      if count > most - 3 then break end
      cut[#cut + 1] = ch
    end
    return table.concat(cut):gsub("%s+$", "") .. "...", M.FIT_MIN
  end
  return text, M.FIT_FULL / n
end

-- .lobby-sign: uppercase, 0.06em apart, in --ink; the font ratio 0.12 of the mark (the plaque at 76%).
local function sign_label(text, x, y, fit)
  local w = M.SIGN.width * 0.76
  local shown, k = text, 1
  if fit then shown, k = M.fit(text) end
  return { text = shown:upper(), x = x, y = y, em = w * 0.12 * k, color = M.INK, tracking = true }
end

function M.lobby()
  local S, P = M.SIGN, M.POST
  local post_h = P.top - P.foot
  local per = P.width / M.POST_BOX.width
  local dx, dy = P.x + (M.POST_PANEL.x - M.POST_BOX.width / 2) * per, P.top - M.POST_PANEL.y * (post_h / M.POST_BOX.height)
  local em = M.POST_PANEL.width * per * 0.136
  -- .lobby-direction: a column, the words at line-height 1.1, 0.1em apart, the arrow at 1.15em, line-height 0.9.
  local words_h, gap, arrow_h = 1.1 * em, 0.1 * em, 0.9 * 1.15 * em
  local total = words_h + gap + arrow_h
  return {
    plaques = M.plaque(S.x, S.centerY, S.width, S.height, S.z),
    labels = {
      sign_label("Visitor Center", S.x, S.centerY),
      { text = "To Exhibition", x = dx, y = dy + total / 2 - words_h / 2, em = em, color = M.FLOOR },
    },
    -- The arrow as a sprite (Inspiratiq has no U+2192): one em wide, 0.6 em tall.
    marks = { { image = "arrow", x = dx, y = dy - total / 2 + arrow_h / 2, w = 1.15 * em, h = 0.6 * 1.15 * em, z = M.LABEL_Z } },
  }
end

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
      for _, p in ipairs(M.plaque(d.x, y, M.SIGN.width, M.SIGN.height, M.SIGN.z)) do plaques[#plaques + 1] = p end
      labels[#labels + 1] = sign_label(d.label, d.x, y, d.fit)
    end
  end
  return { plaques = plaques, labels = labels, marks = {} }
end

return M

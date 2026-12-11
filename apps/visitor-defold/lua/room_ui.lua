-- Small pure helpers for the personal room's drawer (F1-A/F12) and its transitions (F6-A/F2-B).
-- No Defold calls: the geometry, colour and easing are unit tested under test/run.lua.
local M = {}

-- The house palette (museum.css): cream, brown, pink, raspberry, gold, teal.
M.CREAM = "fff8e8"
M.CREAM_WARM = "fff1d2"
M.BROWN = "4a2e22"
M.PINK = "ec7096"
M.RASPBERRY = "7a1c3c"
M.GOLD = "d6a448"
M.TEAL = "5f9696"

-- "#rrggbb" to { r, g, b } in 0..1, so a caller can build vmath.vector4 without a second copy.
function M.rgb(hex)
  return tonumber(hex:sub(1, 2), 16) / 255, tonumber(hex:sub(3, 4), 16) / 255, tonumber(hex:sub(5, 6), 16) / 255
end

function M.clamp(v, lo, hi)
  if v < lo then return lo end
  if v > hi then return hi end
  return v
end

function M.inside(r, x, y)
  return r ~= nil and x >= r.x and x <= r.x + r.w and y >= r.y and y <= r.y + r.h
end

-- Fit a picture into a box without stretching it: returns w, h.
function M.fit(w, h, max_w, max_h)
  if w <= 0 or h <= 0 then return 0, 0 end
  local k = math.min(max_w / w, max_h / h)
  if k > 1 then k = 1 end
  return w * k, h * k
end

-- A horizontal scroll offset, clamped to [0, max].
function M.scroll(current, delta, max)
  return M.clamp((current or 0) + delta, 0, math.max(0, max))
end

-- A finger or mouse drag of `moved` px along a row that scrolls (x for a sideways row, y for a
-- column, CSS px with y down). The row follows the finger, as a phone's lists do: moving it left or
-- up brings the next things in (the scroll grows), right or down brings back the earlier ones.
function M.drag_scroll(current, moved, max)
  return M.scroll(current, -(moved or 0), max)
end

-- Where a tile's picture sits inside its tile: centred, with a little more room for badges.
function M.tile_art(tile, inset)
  inset = inset or 10
  return { x = tile.x + inset, y = tile.y + inset, w = math.max(0, tile.w - 2 * inset), h = math.max(0, tile.h - 2 * inset) }
end

-- Three size steps: small, normal, big. The model lane owns the placement's `size` field; this is
-- only the drawer/toolbar's view of the step (F5-A).
M.SIZE_STEPS = { 0.75, 1, 1.25 }
function M.size_index(size)
  local best, index = math.huge, 2
  for i, value in ipairs(M.SIZE_STEPS) do
    local d = math.abs((size or 1) - value)
    if d < best then best, index = d, i end
  end
  return index
end
function M.size_step(size, delta)
  return M.SIZE_STEPS[M.clamp(M.size_index(size) + (delta or 0), 1, #M.SIZE_STEPS)]
end

-- Hold-to-start (F2-B): a 0.6 s pink ring fills from the top, clockwise. Returns the pie fill angle
-- in degrees and a 0..1 alpha for the ring, plus whether the hold has completed.
M.HOLD_SECONDS = 0.6
function M.hold(seconds)
  local t = M.clamp((seconds or 0) / M.HOLD_SECONDS, 0, 1)
  -- A little ease-out so the ring starts visibly and settles onto a full circle.
  local eased = 1 - (1 - t) * (1 - t)
  return -360 * eased, t >= 1, t
end

-- The roller wipe (F6-A): about 0.4 s, left to right, fast then soft.
M.WIPE_SECONDS = 0.4
function M.wipe(seconds)
  local t = M.clamp((seconds or 0) / M.WIPE_SECONDS, 0, 1)
  return 1 - (1 - t) * (1 - t) * (1 - t), t
end

-- Items are a list of wallet ids ("prop:mug"), possibly repeating; a table maps id -> count. Both
-- shapes are accepted so the drawer works before and after the model lane adds owned counts.
function M.counts(items)
  local out = {}
  if type(items) ~= "table" then return out end
  for key, value in pairs(items) do
    if type(key) == "number" and type(value) == "string" then
      out[value] = (out[value] or 0) + 1
    elseif type(key) == "string" and type(value) == "number" then
      out[key] = value
    end
  end
  return out
end

-- Which owned things the drawer has not shown yet. The first run marks everything seen and sparkles
-- nothing; after that, new refs are the ones the saved `seen` table has not recorded.
function M.new_refs(refs, seen)
  seen = seen or {}
  local out = {}
  if seen.__baseline ~= true then
    for _, ref in ipairs(refs or {}) do seen[ref] = true end
    seen.__baseline = true
    return out, true
  end
  for _, ref in ipairs(refs or {}) do
    if seen[ref] ~= true then out[ref] = true end
  end
  return out, false
end

-- A saved-state dot's colour key: saved / saving / unsaved / offline (the old drawer's DOTS table).
function M.save_state(view)
  if not view then return "saving" end
  if view.state == "offline" then return "offline" end
  if view.saving or view.state == "saving" then return "saving" end
  return "saved"
end

-- Which room part a decorate-mode tap is on (F6-C): wall and wainscot open Wallpaper, the floor
-- opens Floors. `y` is CSS px from the top, `floor` the floor line as a fraction of the stage. While
-- decorating the camera is lowered to clear the drawer, so the floor line sits at about half the
-- stage (not the resting 0.7766); the drawer's rise moves it between ~0.48 and ~0.72.
function M.part_at(y, h, floor)
  floor = floor or 0.52
  if y >= h * (floor - 0.09) then return "floor" end
  return "wall"
end

return M

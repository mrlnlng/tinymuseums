-- The card over another visitor (features/presence/scene/player-card.ts, museum.css .player-card*): what
-- GET /api/rooms/<their home> says about their room (open, its wallpaper and hearts) and where the card's
-- parts go, in CSS pixels from the top left, as measured from the web at 390x844. No Defold calls.
local Decorate = require "lua.decorate"
local Room = require "lua.room"

local M = {}

M.WINDOW_W, M.WINDOW_H = 50, 58
M.HEART_W, M.HEART_GAP, M.HEART_H = 7.7, 1, 13
M.NAME_PX, M.NAME_LINE, M.NAME_MAX = 13, 13 * 1.1, 9 * 13
M.DOOR = 42
M.POP = 0.22

local KINDS = { prop = true, painting = true, game = true, finish = true, mess = true }

-- placements.ts parsePlacements: every entry well formed, ids unique, or nothing at all.
local function placements(raw)
  if type(raw) ~= "table" then return nil end
  local out, ids = {}, {}
  for i, p in ipairs(raw) do
    if type(p) ~= "table" or type(p.id) ~= "string" or not p.id:match("^[%w_%-]+$") or #p.id < 4 or #p.id > 40 or ids[p.id]
      or not KINDS[p.kind] or type(p.ref) ~= "string" or #p.ref > 80 or type(p.zone) ~= "string" or #p.zone == 0
      or type(p.x) ~= "number" then
      return nil
    end
    ids[p.id] = true
    out[i] = p
  end
  return out
end

-- doorOf: closed unless the room answers 200 with open = true; then its wallpaper and hearts.
function M.door(status, body)
  local closed = { open = false, wallpaper = nil, hearts = 0, max_hearts = 5 }
  if status ~= 200 or type(body) ~= "table" or body.open ~= true then return closed end
  local list = placements(body.published) or {}
  local level = Decorate.cozyLevel(list)
  return { open = true, wallpaper = Room.finish_in(list, "wallpaper"), hearts = level.hearts, max_hearts = level.maxHearts }
end

-- The label the door button carries for a screen reader (and the lab).
function M.door_label(door, name)
  if door == nil then return ("Checking %s's room"):format(name) end
  if door.open then return ("Visit %s's room"):format(name) end
  return ("%s's room is closed"):format(name)
end

-- name_w, name_h: the name's size (uppercase, wrapped at 9em). door: nil while asking. x, head: the
-- visitor's centre and the top of their head on screen; view: the screen's width.
function M.layout(name_w, name_h, door, x, head, view)
  local hearts = door and door.open and door.max_hearts or 0
  local hearts_w = hearts > 0 and hearts * M.HEART_W + (hearts - 1) * M.HEART_GAP or 0
  local col_w = math.max(math.min(name_w, M.NAME_MAX), hearts_w)
  local col_h = name_h + 4 + (hearts > 0 and M.HEART_H or 0)
  local w = 10 + M.WINDOW_W + 10 + col_w + 26
  local h = math.max(M.WINDOW_H, col_h) + 20
  local cx = math.min(view - 8 - w / 2, math.max(8 + w / 2, x))
  local left, top = cx - w / 2, head - 30 - h
  local col_x, col_y = left + 10 + M.WINDOW_W + 10, top + (h - col_h) / 2
  local L = {
    card = { x = left, y = top, w = w, h = h },
    window = { x = left + 10, y = top + (h - M.WINDOW_H) / 2, w = M.WINDOW_W, h = M.WINDOW_H },
    name = { x = col_x, y = col_y, w = col_w, h = name_h },
    hearts = {},
    door = { x = left + w + 14 - M.DOOR, y = top - 14, w = M.DOOR, h = M.DOOR },
    tail = math.max(16 - w / 2, math.min(w / 2 - 16, x - cx)),
  }
  for i = 1, hearts do
    L.hearts[i] = { x = col_x + (i - 1) * (M.HEART_W + M.HEART_GAP), y = col_y + name_h + 4, full = i <= door.hearts }
  end
  return L
end

-- player-card-pop: opacity 0 -> 1 and scale 0.85 -> 1 over 0.22 s on cubic-bezier(0.34, 1.5, 0.5, 1).
local function bezier(p1x, p1y, p2x, p2y, t)
  local function at(a, b, u) return 3 * a * u * (1 - u) ^ 2 + 3 * b * u * u * (1 - u) + u ^ 3 end
  local lo, hi = 0, 1
  for _ = 1, 30 do
    local mid = (lo + hi) / 2
    if at(p1x, p2x, mid) < t then lo = mid else hi = mid end
  end
  return at(p1y, p2y, (lo + hi) / 2)
end

function M.pop(age)
  if age >= M.POP then return 1, 1 end
  local k = bezier(0.34, 1.5, 0.5, 1, math.max(0, age) / M.POP)
  return math.min(1, k), 0.85 + 0.15 * k
end

-- player-card-glow: the lit door's ring, 0 -> 1 -> 0 every 1.6 s, eased in and out.
function M.glow(t)
  local u = (t % 1.6) / 1.6
  local v = u < 0.5 and u * 2 or (1 - u) * 2
  return v < 0.5 and 2 * v * v or 1 - (-2 * v + 2) ^ 2 / 2
end

return M

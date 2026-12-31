-- The hall's air, as plain numbers: dust motes, landing puffs and
-- the edge shade (ambience.ts), petals at the pond door (petals.ts), contact shadows under props
-- (shadow.ts), the tree's topper glow (lobby.ts), the statue's rising notes (pedestal.ts createNotes), the
-- coin's wiggle and spin away (coin.ts) and the cats' frame loops (cafe.ts, lobby.ts). No Defold calls.
local Plan = require "lua.hall_plan"

local M = {}

local TAU = math.pi * 2
local U = 164 * Plan.U / 1.36 -- the web's sizes are for a visitor 1.36 high

-- config.ts ambience / coin / pedestal.notes / lobby.treeLights. Dust and the edge shade belong to the screen, not to a room.
M.DUST = { count = 14, minSize = 0.02 * U, maxSize = 0.05 * U, margin = 1,
  rise = 0.03 * U, wander = 0.04 * U, z = 12.8,
  tint = { 0.14, 0.14 * 0xe6 / 255, 0.14 * 0xc0 / 255 }, life = { 5, 11 } }
M.PUFF = { blobs = 4, capacity = 18, offset = 0.3 * U, speedMin = 0.9 * U, speedMax = 2.2 * U, rise = 0.14 * U,
  startSize = 0.1 * U, endSize = 0.26 * U,
  seconds = 0.5, startOpacity = 0.38, color = { 0xf0 / 255, 0xd6 / 255, 0xbe / 255 } }
-- The light on a painting, from the ceiling of its floor: under the cornice, or the balcony's boards.
M.SPOT = { spread = 1.15, reach = 0.55, opacity = 0.22, z = Plan.Z.wall_art + 1 }
-- Over everything that stands (lua/hall_plan.lua Z ends at 0).
M.VIGNETTE = { scale = 1.04, z = 13 }
M.PETAL = { count = 7, z = Plan.Z.wall_art + 1, fall_margin = 0.35 * U, opacity = 0.92 }
M.SHADOW_Z = Plan.Z.prop - 1 -- on the floor, over the walls' art and under everything that stands
M.TREE = { topper = { 0.49, 0.063 }, glow = 0.2, min = 0.22, max = 0.34, color = { 0xff / 255, 0xd8 / 255, 0xa0 / 255 } }
M.NOTES = { width = 0.594, aspect = 288 / 214, offsetX = 0.297, offsetY = 0.477, rise = 0.271, z = 0.06, seconds = 3.2 }
M.COIN = { wiggleEvery = 3.2, vanishSeconds = 0.35 }
M.CAFE_CAT = { frames = 4, ms = 200 }

-- mulberry32, as ambience.ts and petals.ts seed theirs. LuaJIT and Defold both carry the bit module.
local bit = require "bit"
function M.random(seed)
  local state = bit.tobit(seed)
  return function()
    state = bit.tobit(state + 0x6d2b79f5)
    local t = bit.tobit(state)
    t = M.imul(bit.bxor(t, bit.rshift(t, 15)), bit.bor(1, t))
    t = bit.bxor(bit.tobit(t + M.imul(bit.bxor(t, bit.rshift(t, 7)), bit.bor(61, t))), t)
    local u = bit.bxor(t, bit.rshift(t, 14))
    if u < 0 then u = u + 4294967296 end
    return u / 4294967296
  end
end

-- 32-bit integer multiply (Math.imul): split into 16-bit halves so no product leaves a double's precision.
function M.imul(a, b)
  local ah, al = bit.band(bit.rshift(a, 16), 0xffff), bit.band(a, 0xffff)
  local bh, bl = bit.band(bit.rshift(b, 16), 0xffff), bit.band(b, 0xffff)
  return bit.tobit(al * bl + bit.lshift(bit.tobit(ah * bl + al * bh), 16))
end

-- Whether a thing { x, y, w, h } is in the view, through any of the strips that show its room (lua/hall_view.lua).
function M.in_view(it, cam, strips, plan)
  if math.abs(it.y - cam.y) > (it.h + cam.h) / 2 then return false end
  local room = plan.room_at(it.x)
  for _, s in ipairs(strips) do
    if room and s.room == room.id and it.x + it.w / 2 + s.dx >= s.x0 and it.x - it.w / 2 + s.dx <= s.x1 then return true end
  end
  return false
end

-- Spotlights -------------------------------------------------------------------------------------------

function M.beam(it, plan)
  local S, room = M.SPOT, plan.by_id[it.room]
  local under = room.balcony and it.y < room.balcony
  local top = under and room.balcony - 8 * Plan.U or room.y1 - 36 * Plan.U
  local low = it.y - it.h / 2 + it.h * (1 - S.reach)
  return { x = it.x, y = (top + low) / 2, w = it.w * S.spread, h = top - low, z = S.z }
end

-- Dust -------------------------------------------------------------------------------------------------

-- x and y are shares of the view until the first step puts them in it.
function M.dust(random)
  local D, motes = M.DUST, {}
  for i = 1, D.count do
    motes[i] = {
      x = random(), y = random(),
      rise = D.rise * (0.7 + random() * 0.6), wander = D.wander * (0.6 + random() * 0.8),
      phase = random() * TAU, life = random(),
      lifespan = D.life[1] + random() * (D.life[2] - D.life[1]),
      size = D.minSize + random() * (D.maxSize - D.minSize), drawn = 0,
    }
  end
  return motes
end

local function wrap(v, from, span) return from + (v - from) % span end

-- Moves the motes one frame inside the view `cam`; a mote swells and shrinks away over its life (`drawn`, its size
-- this frame), so all of them keep one tint and draw together. still: reduced motion.
function M.dust_step(motes, random, now, dt, cam, still)
  local D = M.DUST
  local step = math.min(dt, 0.05)
  local w, h = cam.w + D.margin * 2, cam.h + D.margin * 2
  local left, bottom = cam.x - w / 2, cam.y - h / 2
  for _, m in ipairs(motes) do
    if not motes.placed then m.x, m.y = left + m.x * w, bottom + m.y * h end
    if not still then
      m.life = m.life + step / m.lifespan
      if m.life >= 1 then
        m.life = m.life - 1
        m.x, m.y = left + random() * w, bottom + random() * h
      end
      m.y = m.y + m.rise * step
      m.x = m.x + math.sin(now * 0.6 + m.phase) * m.wander * step
    end
    m.x, m.y = wrap(m.x, left, w), wrap(m.y, bottom, h)
    m.drawn = m.size * (still and 1 or math.sin(math.pi * m.life))
  end
  motes.placed = true
end

-- Puffs ------------------------------------------------------------------------------------------------

function M.puffs()
  local list = { cursor = 1 }
  for i = 1, M.PUFF.capacity do list[i] = { visible = false, x = 0, y = 0, z = 0, vx = 0, age = 0, size = 0, alpha = 0 } end
  return list
end

-- Where the visitor lands a jump (world x and y, and the depth to draw at): dust kicked out beside the feet (ambience.ts puff).
function M.puff(list, random, x, y, z)
  local P = M.PUFF
  for i = 1, P.blobs do
    local p = list[list.cursor]
    list.cursor = list.cursor % #list + 1
    local side = i <= P.blobs / 2 and -1 or 1
    p.age, p.visible = 0, true
    p.vx = side * (P.speedMin + random() * (P.speedMax - P.speedMin))
    p.x, p.y, p.z = x + side * P.offset, y + random() * 0.04 * U, z
    p.size, p.alpha = P.startSize, P.startOpacity
  end
end

function M.puff_step(list, dt)
  local P = M.PUFF
  local step = math.min(dt, 0.05)
  for _, p in ipairs(list) do
    if p.visible then
      p.age = p.age + step
      if p.age >= P.seconds then
        p.visible, p.alpha = false, 0
      else
        local progress = p.age / P.seconds
        p.vx = p.vx * math.exp(-step * 6)
        p.x = p.x + p.vx * step
        p.y = p.y + P.rise / P.seconds * step
        p.size = P.startSize + (P.endSize - P.startSize) * progress
        p.alpha = P.startOpacity * (1 - progress)
      end
    end
  end
end

-- Petals -----------------------------------------------------------------------------------------------

-- door: { x, width, base, height }.
function M.petals(door)
  local random = M.random(bit.bxor(0x5eed0f10, math.floor(door.x * 1000 + 0.5)))
  local floor, top, span = door.base + 0.04 * U, door.base + door.height, door.width + 0.7 * U
  local s = { door = door, random = random, floor = floor, top = top, span = span }
  for i = 1, M.PETAL.count do
    local size = (0.055 + random() * 0.04) * U
    s[i] = { origin = door.x + (random() - 0.5) * span, y = floor + random() * (top + M.PETAL.fall_margin - floor),
      speed = (0.07 + random() * 0.08) * U, sway = (0.05 + random() * 0.12) * U, sway_speed = 0.35 + random() * 0.35,
      phase = random() * TAU, angle = random() * TAU, spin = (random() - 0.5) * 0.9, size = size }
  end
  return s
end

-- now in seconds. Each petal gets x, y, w, h, rot (radians).
function M.petals_step(s, now, dt)
  local step = math.min(math.max(dt, 0), 0.05)
  for i = 1, M.PETAL.count do
    local p = s[i]
    p.y = p.y - p.speed * step
    if p.y < s.floor - p.size then
      p.origin = s.door.x + (s.random() - 0.5) * s.span
      p.y = s.top + M.PETAL.fall_margin + s.random() * 0.4 * U
      p.phase = s.random() * TAU
    end
    p.px = p.origin + math.sin(now * p.sway_speed + p.phase) * p.sway
    p.rot = p.angle + now * p.spin
    p.w, p.h = p.size, p.size * 0.82
  end
end

-- Shadows ----------------------------------------------------------------------------------------------

-- How wide the contact shadow under each thing is, as a share of its picture (lobby.ts, pedestal.ts, cafe.ts,
-- giftshop.ts). The tree's skirt lies on the floor, so its shadow spreads under the whole of it.
local SHADOW = { ["cafe-front"] = 0.9, ["gift-shop"] = 0.9, ["help-center"] = 0.9, ["hall-christmas-tree"] = 1.05,
  ["atelier-column"] = 0.85, ["sothebys-desk"] = 0.9, table = 0.85, post = 0.45,
  stage = 0.95, balloon_pink = 0.5, ["hall-gift-left"] = 0.95, ["hall-gift-right"] = 0.95, ["guest-sit"] = 0.95 }
for n = 1, 5 do SHADOW["pedestal-" .. n] = 0.85 end

-- The contact shadow under an item of the hall, or nil.
function M.shadow_for(it)
  local share = SHADOW[it.name]
  if not share or not it.foot then return nil end -- a glimpse through an arch has no floor to lie on
  local w = it.w * share
  local up = it.name == "hall-christmas-tree" and it.h * 0.05 or 0.05
  return { x = it.x, y = it.foot + up, w = w, h = math.min(0.28 * U, math.max(0.07 * U, w * 0.2)), z = M.SHADOW_Z }
end

-- The tree -------------------------------------------------------------------------------------------

-- turn: how far the tapped tree leans about its foot (lua/seasonal.lua tree_step); the halo leans with it.
function M.tree_glow(tree, t, still, turn)
  local T = M.TREE
  local alpha = still and (T.min + T.max) / 2 or T.min + (T.max - T.min) * (0.5 + 0.5 * math.sin(t * 0.35))
  local ox, up = (T.topper[1] - 0.5) * tree.w, (1 - T.topper[2]) * tree.h -- from the foot
  local c, n = math.cos(turn or 0), math.sin(turn or 0)
  return { x = tree.x + ox * c - up * n, y = tree.y - tree.h / 2 + ox * n + up * c, w = T.glow * tree.w, h = T.glow * tree.w,
    z = tree.z + 0.01, alpha = alpha }
end

-- Notes, coin, cats ------------------------------------------------------------------------------------

-- The notes over a singing statue (sizes in shares of its height) `elapsed` seconds after its chime: nil once they are gone.
function M.notes(pedestal, elapsed)
  local N = M.NOTES
  local progress = elapsed / N.seconds
  if progress >= 1 or progress < 0 then return nil end
  local alpha = math.min(math.min(1, progress / 0.2), math.min(1, (1 - progress) / 0.5))
  local k = pedestal.h
  return { x = pedestal.x + N.offsetX * k, y = pedestal.y + (N.offsetY + N.rise * progress) * k, w = N.width * k,
    h = N.width * k / N.aspect, z = pedestal.z + N.z, alpha = alpha }
end

-- The coin's little shake every few seconds while it hides (radians).
function M.coin_wiggle(elapsed)
  local t = elapsed % M.COIN.wiggleEvery
  return math.sin(t * 28) * 0.18 * (math.max(0, 0.45 - t) / 0.45)
end

-- The coin spinning away: its scale and turn `elapsed` seconds after the card closed; scale 0 is gone.
function M.coin_vanish(elapsed)
  local left = math.max(0, 1 - elapsed / M.COIN.vanishSeconds)
  return left, elapsed * 9
end

-- Which frame (1-based) a looping sprite shows after `elapsed` seconds.
function M.frame(elapsed, ms, count)
  return math.floor(elapsed / (ms / 1000)) % count + 1
end

return M

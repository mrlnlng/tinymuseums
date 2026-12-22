-- The hall's light and air, as plain numbers: spotlight beams (spotlight.ts), dust motes, landing puffs and
-- the edge shade (ambience.ts), petals at the pond door (petals.ts), contact shadows under props
-- (shadow.ts), the tree's topper glow (lobby.ts), the statue's rising notes (pedestal.ts createNotes), the
-- coin's wiggle and spin away (coin.ts) and the cats' frame loops (cafe.ts, lobby.ts). No Defold calls.
local Layers = require "lua.layers"

local M = {}

local TAU = math.pi * 2

-- config.ts spotlight / ambience / coin / pedestal.notes / lobby.treeLights
M.SPOT = { topY = 6.2, topWidth = 0.55, spread = 1.15, reach = 0.55, opacity = 0.22, z = -0.2, halo = 0.11, pool = 0.08, nearMargin = 1.3,
  halo_color = { 0xff / 255, 0xce / 255, 0x8c / 255 }, pool_color = { 0xff / 255, 0xc8 / 255, 0x8c / 255 } }
M.DUST = { count = 14, minSize = 0.02, maxSize = 0.05, minBrightness = 0.06, maxBrightness = 0.22, minY = 0.4, margin = 1,
  rise = 0.03, wander = 0.04, z = -0.24, color = { 0xff / 255, 0xe6 / 255, 0xc0 / 255 }, life = { 5, 11 } }
M.PUFF = { blobs = 4, capacity = 18, offset = 0.3, speedMin = 0.9, speedMax = 2.2, rise = 0.14, startSize = 0.1, endSize = 0.26,
  seconds = 0.5, startOpacity = 0.38, z = -0.35, color = { 0xf0 / 255, 0xd6 / 255, 0xbe / 255 } }
-- The web draws the vignette in the canvas (render order 999), under the character host.
M.VIGNETTE = { scale = 1.04, z = Layers.AMBIENCE }
M.PETAL = { count = 7, z = 0.36, fall_margin = 0.35, opacity = 0.92 }
M.SHADOW_Z = -0.36
M.TREE = { topper = { 0.49, 0.063 }, glow = 0.45, min = 0.22, max = 0.34, color = { 0xff / 255, 0xd8 / 255, 0xa0 / 255 } }
M.NOTES = { width = 0.92, aspect = 288 / 214, offsetX = 0.46, offsetY = 0.74, rise = 0.42, z = 0.06, seconds = 3.2 }
M.COIN = { wiggleEvery = 3.2, vanishSeconds = 0.35 }
M.CAFE_CAT = { frames = 4, ms = 200 }
-- config.ts virtualization.mountRadiusUnits: things further from the camera than this stand still.
M.NEAR = 9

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

-- Spotlights -------------------------------------------------------------------------------------------

-- A painting { x, y, w, h } (y its centre, lift included): the beam, halo and pool rectangles.
function M.light(p)
  local S = M.SPOT
  local bottom = p.y - p.h / 2
  local lift = bottom - 0.47 -- config.ts displayBottomY: the group stands at the slot's lift
  local top, lower = lift + S.topY, bottom + p.h * (1 - S.reach)
  return {
    beam = { x = p.x, y = (top + lower) / 2, w = p.w * S.spread, h = top - lower, z = S.z },
    halo = { x = p.x, y = bottom + p.h / 2, w = p.w * 1.55, h = p.h * 1.4, z = -0.21 },
    pool = { x = p.x, y = lift - 0.5, w = p.w * 1.25, h = 0.62, z = -0.38 },
  }
end

-- The light eases towards 1 near the camera and 0 away from it (scene.ts update, spotlight.ts update).
function M.light_level(current, p, camera_x, dt)
  local level = math.abs(camera_x - p.x) < p.w / 2 + M.SPOT.nearMargin and 1 or 0
  return current + (level - current) * (1 - math.exp(-dt / 0.6))
end

-- Opacities of beam, halo and pool at a light level.
function M.light_alpha(c)
  local S = M.SPOT
  return S.opacity * (0.8 + 0.2 * c), S.halo * (0.6 + 0.4 * c), S.pool * (0.6 + 0.4 * c)
end

-- Dust -------------------------------------------------------------------------------------------------

function M.dust(random)
  local D, motes = M.DUST, {}
  for i = 1, D.count do
    motes[i] = {
      x = (random() - 0.5) * 16, y = D.minY + random() * 4,
      rise = D.rise * (0.7 + random() * 0.6), wander = D.wander * (0.6 + random() * 0.8),
      phase = random() * TAU, life = random(),
      lifespan = D.life[1] + random() * (D.life[2] - D.life[1]),
      brightness = D.minBrightness + random() * (D.maxBrightness - D.minBrightness),
      size = D.minSize + random() * (D.maxSize - D.minSize),
    }
  end
  return motes
end

-- Moves the motes one frame across the view [left, left + width] up to view_top; each mote's `glow` is
-- its brightness this frame (it fades in and out over its life). still: reduced motion.
function M.dust_step(motes, random, now, dt, left, width, view_top, still)
  local D = M.DUST
  local step = still and 0 or math.min(dt, 0.05)
  local span, from = width + D.margin * 2, left - D.margin
  local t = still and 0 or now
  for _, m in ipairs(motes) do
    if not still then
      m.life = m.life + step / m.lifespan
      if m.life >= 1 then
        m.life = m.life - 1
        m.x = from + random() * span
        m.y = D.minY + random() * math.max(0.01, view_top - D.minY)
      end
      m.y = m.y + m.rise * step
      if m.y > view_top then m.y = D.minY end
      m.x = m.x + math.sin(t * 0.6 + m.phase) * m.wander * step
    end
    m.x = from + ((m.x - from) % span + span) % span
    m.glow = m.brightness * (still and 1 or math.sin(math.pi * m.life))
  end
end

-- Puffs ------------------------------------------------------------------------------------------------

function M.puffs()
  local list = { cursor = 1 }
  for i = 1, M.PUFF.capacity do list[i] = { visible = false, x = 0, y = 0, vx = 0, age = 0, size = 0, alpha = 0 } end
  return list
end

-- Where the visitor lands a jump: dust kicked out beside the feet (ambience.ts puff).
function M.puff(list, random, x, y)
  local P = M.PUFF
  for i = 1, P.blobs do
    local p = list[list.cursor]
    list.cursor = list.cursor % #list + 1
    local side = i <= P.blobs / 2 and -1 or 1
    p.age, p.visible = 0, true
    p.vx = side * (P.speedMin + random() * (P.speedMax - P.speedMin))
    p.x, p.y = x + side * P.offset, y + random() * 0.04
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

-- The edge shade covers the view, a little larger than it.
function M.vignette(camera_x, camera_y, view_w, view_h)
  return { x = camera_x, y = camera_y, w = view_w * M.VIGNETTE.scale, h = view_h * M.VIGNETTE.scale, z = M.VIGNETTE.z }
end

-- Petals -----------------------------------------------------------------------------------------------

-- door: { x, width, base, height }.
function M.petals(door)
  local random = M.random(bit.bxor(0x5eed0f10, math.floor(door.x * 1000 + 0.5)))
  local floor, top, span = door.base + 0.04, door.base + door.height, door.width + 0.7
  local s = { door = door, random = random, floor = floor, top = top, span = span }
  for i = 1, M.PETAL.count do
    local size = 0.055 + random() * 0.04
    s[i] = { origin = door.x + (random() - 0.5) * span, y = floor + random() * (top + M.PETAL.fall_margin - floor),
      speed = 0.07 + random() * 0.08, sway = 0.05 + random() * 0.12, sway_speed = 0.35 + random() * 0.35,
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
      p.y = s.top + M.PETAL.fall_margin + s.random() * 0.4
      p.phase = s.random() * TAU
    end
    p.px = p.origin + math.sin(now * p.sway_speed + p.phase) * p.sway
    p.rot = p.angle + now * p.spin
    p.w, p.h = p.size, p.size * 0.82
  end
end

-- Shadows ----------------------------------------------------------------------------------------------

local function shadow(width, x, y)
  return { x = x, y = y, w = width, h = math.max(0.07, width * 0.2), z = M.SHADOW_Z }
end
local function foot(it) return math.min(-0.02, it.y - it.h / 2 + 0.03) end

-- The contact shadow under a lobby or hall prop (lobby.ts, pedestal.ts, cafe.ts, giftshop.ts), or nil.
function M.shadow_for(it)
  if it.name and it.name:match("^pedestal%-%d$") then return shadow(it.w * 0.85, it.x, foot(it)) end
  if it.key == "c1" or it.key == "g1" or (not it.key and it.name == "help-center") then return shadow(it.w * 0.9, it.x, foot(it)) end
  if not it.key and it.name == "door" then return shadow(it.w * 0.75, it.x, foot(it)) end
  -- The skirt lies on the floor, so its shadow spreads under the whole rug, not just the trunk.
  if not it.key and it.name == "hall-christmas-tree" then return shadow(it.w * 1.05, it.x, it.y - it.h / 2 + it.h * 0.06) end
  return nil
end

-- The tree -------------------------------------------------------------------------------------------

-- turn: how far the tapped tree leans about its foot (lua/seasonal.lua tree_step); the halo leans with it.
function M.tree_glow(tree, t, still, turn)
  local T = M.TREE
  local alpha = still and (T.min + T.max) / 2 or T.min + (T.max - T.min) * (0.5 + 0.5 * math.sin(t * 0.35))
  local ox, up = (T.topper[1] - 0.5) * tree.w, (1 - T.topper[2]) * tree.h -- from the foot
  local c, n = math.cos(turn or 0), math.sin(turn or 0)
  return { x = tree.x + ox * c - up * n, y = tree.y - tree.h / 2 + ox * n + up * c, w = T.glow, h = T.glow,
    z = tree.z + 0.01, alpha = alpha }
end

-- Notes, coin, cats ------------------------------------------------------------------------------------

-- The notes over a singing statue `elapsed` seconds after its chime: nil once they are gone.
function M.notes(pedestal, elapsed)
  local N = M.NOTES
  local progress = elapsed / N.seconds
  if progress >= 1 or progress < 0 then return nil end
  local alpha = math.min(math.min(1, progress / 0.2), math.min(1, (1 - progress) / 0.5))
  return { x = pedestal.x + N.offsetX, y = pedestal.y + N.offsetY + N.rise * progress, w = N.width, h = N.width / N.aspect,
    z = pedestal.z + N.z, alpha = alpha }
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

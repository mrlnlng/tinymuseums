-- Color Recall (features/colorgame): the OKLab colour maths (lib/color.ts), the round maker
-- (lib/round.ts) and the game's phases and timers (components/ColorRecall.tsx). No Defold calls.
local M = {}

local sqrt, floor, min, max, cos, sin, atan2 = math.sqrt, math.floor, math.min, math.max, math.cos, math.sin, math.atan2

local function cbrt(x) return x < 0 and -((-x) ^ (1 / 3)) or x ^ (1 / 3) end
local function hypot(a, b, c) return sqrt(a * a + b * b + (c or 0) * (c or 0)) end

M.GAMUT_EPSILON = 1e-4

local function to_linear(c) return c <= 0.04045 and c / 12.92 or ((c + 0.055) / 1.055) ^ 2.4 end
local function to_srgb(c) return c <= 0.0031308 and 12.92 * c or 1.055 * (c < 0 and -((-c) ^ (1 / 2.4)) or c ^ (1 / 2.4)) - 0.055 end

function M.linear_to_oklab(r, g, b)
  local l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  local m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  local s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return { L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s }
end

function M.oklab_to_linear(lab)
  local l = (lab.L + 0.3963377774 * lab.a + 0.2158037573 * lab.b) ^ 3
  local m = (lab.L - 0.1055613458 * lab.a - 0.0638541728 * lab.b) ^ 3
  local s = (lab.L - 0.0894841775 * lab.a - 1.291485548 * lab.b) ^ 3
  return 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
end

function M.oklch(L, C, h)
  local rad = h * math.pi / 180
  return { L = L, a = C * cos(rad), b = C * sin(rad) }
end

function M.in_gamut(lab, eps)
  eps = eps or M.GAMUT_EPSILON
  local r, g, b = M.oklab_to_linear(lab)
  return r >= -eps and r <= 1 + eps and g >= -eps and g <= 1 + eps and b >= -eps and b <= 1 + eps
end

local function byte(c) return floor(min(1, max(0, to_srgb(c))) * 255 + 0.5) end

function M.to_hex(lab)
  local r, g, b = M.oklab_to_linear(lab)
  return ("#%02x%02x%02x"):format(byte(r), byte(g), byte(b))
end

-- "#rrggbb" to 0..1 channels (sRGB).
function M.rgb(hex)
  return tonumber(hex:sub(2, 3), 16) / 255, tonumber(hex:sub(4, 5), 16) / 255, tonumber(hex:sub(6, 7), 16) / 255
end

function M.hex_to_oklab(hex)
  local r, g, b = M.rgb(hex)
  return M.linear_to_oklab(to_linear(r), to_linear(g), to_linear(b))
end

function M.delta_e(p, q) return hypot(p.L - q.L, p.a - q.a, p.b - q.b) end

function M.separation(streak) return max(0.018, 0.05 * 0.93 ^ streak) end
function M.show_s(streak) return max(700, 1400 - 50 * streak) / 1000 end

local KINDS = { "lightness", "chroma", "hue" }
local function between(rng, lo, hi) return lo + min(1, max(0, rng())) * (hi - lo) end

local function random_target(rng)
  for _ = 1, 200 do
    local lab = M.oklch(between(rng, 0.45, 0.85), between(rng, 0.06, 0.17), between(rng, 0, 360))
    if M.in_gamut(lab) then return lab end
  end
end

local function direction(kind, base, rng)
  local sign = rng() < 0.5 and -1 or 1
  local function jitter() return (rng() - 0.5) * 0.25 end
  local d
  if kind == "lightness" then
    d = { L = sign, a = jitter(), b = jitter() }
  else
    local hue = atan2(base.b, base.a)
    local c, s = cos(hue), sin(hue)
    if kind == "chroma" then d = { L = jitter() * 0.5, a = c * sign + jitter(), b = s * sign + jitter() }
    else d = { L = jitter() * 0.5, a = -s * sign + jitter(), b = c * sign + jitter() } end
  end
  local n = hypot(d.L, d.a, d.b)
  return { L = d.L / n, a = d.a / n, b = d.b / n }
end

local function distractor(base, distance, kind, rng)
  for _ = 1, 80 do
    local d = direction(kind, base, rng)
    local cand = { L = base.L + d.L * distance, a = base.a + d.a * distance, b = base.b + d.b * distance }
    if M.in_gamut(cand) then
      local hex = M.to_hex(cand)
      local lab = M.hex_to_oklab(hex)
      if M.in_gamut(lab) and math.abs(M.delta_e(base, lab) - distance) <= distance * 0.1 + 1e-9 then
        return { hex = hex, lab = lab }
      end
    end
  end
end

local function shuffled(items, rng)
  local out = {}
  for i, v in ipairs(items) do out[i] = v end
  for i = #out, 2, -1 do
    local j = floor(min(1, max(0, rng())) * i) + 1
    if j > i then j = i end
    out[i], out[j] = out[j], out[i]
  end
  return out
end

local function index_of(list, v) for i, x in ipairs(list) do if x == v then return i end end end

-- A fixed palette keeps a pathological rng from ever hanging the game.
local function fallback(distance, rng)
  local base = M.oklch(0.62, 0.06, 30)
  local hexes = { M.to_hex(base) }
  for _, o in ipairs({ { 1, 0, 0 }, { 0, 1, 0 }, { 0, 0, 1 } }) do
    hexes[#hexes + 1] = M.to_hex({ L = base.L + o[1] * distance, a = base.a + o[2] * distance, b = base.b + o[3] * distance })
  end
  local options = shuffled(hexes, rng)
  return { target = hexes[1], options = options, answer = index_of(options, hexes[1]) }
end

-- { target = "#rrggbb", options = { 4 hexes }, answer = index of target (1-based) }.
function M.make_round(streak, rng)
  local distance = M.separation(streak)
  for _ = 1, 24 do
    local target_lab = random_target(rng)
    if not target_lab then break end
    local target = M.to_hex(target_lab)
    local base = M.hex_to_oklab(target)
    if M.in_gamut(base) then
      local ds, valid = {}, true
      for _, kind in ipairs(KINDS) do
        local c = distractor(base, distance, kind, rng)
        if not c then valid = false break end
        for _, other in ipairs(ds) do
          if M.delta_e(c.lab, other.lab) < 0.7 * distance then valid = false end
        end
        if not valid then break end
        ds[#ds + 1] = c
      end
      if valid then
        local options = shuffled({ target, ds[1].hex, ds[2].hex, ds[3].hex }, rng)
        return { target = target, options = options, answer = index_of(options, target) }
      end
    end
  end
  return fallback(distance, rng)
end

-- The game (ColorRecall.tsx). Phases: intro, show, mask, pick, over. Actions return a list of events
-- for the GUI: { sound = name }, { earn = { game, score } }, { quest = "color-recall", score = run },
-- { best = n }. A run's score is its final streak.
M.MASK_S, M.FEEDBACK_S = 0.35, 0.5
local Game = {}
Game.__index = Game

function M.new(best, rng)
  return setmetatable({ phase = "intro", streak = 0, best = best or 0, rng = rng or math.random, t = 0 }, Game)
end

function Game:next_round(streak)
  self.picked, self.correct = nil, false
  self.round = M.make_round(streak, self.rng)
  self.phase, self.t = "show", 0
end

function Game:start()
  self.streak = 0
  self:next_round(0)
  return { { sound = "click" } }
end

-- dt in seconds; moves show -> mask -> pick, and on past a right answer after a beat.
function Game:tick(dt)
  self.t = self.t + dt
  if self.phase == "show" and self.t >= M.show_s(self.streak) then self.phase, self.t = "mask", 0
  elseif self.phase == "mask" and self.t >= M.MASK_S then self.phase, self.t = "pick", 0
  elseif self.phase == "pick" and self.correct and self.t >= M.FEEDBACK_S then self:next_round(self.streak) end
end

function Game:choose(i)
  if self.phase ~= "pick" or self.correct or not self.round then return {} end
  self.picked = i
  if i == self.round.answer then
    self.streak, self.correct, self.t = self.streak + 1, true, 0
    local ev = { { sound = "success" } }
    if self.streak > self.best then self.best = self.streak; ev[#ev + 1] = { best = self.best } end
    return ev
  end
  self.phase = "over"
  local ev = { { quest = "color-recall", score = self.streak }, { sound = "failure" } }
  if self.streak > 0 then ev[#ev + 1] = { earn = { game = "colorrecall", score = self.streak } } end
  if self.streak > self.best then self.best = self.streak; ev[#ev + 1] = { best = self.best } end
  return ev
end

-- The big panel's colour: grey while masked.
function Game:panel() return self.phase == "mask" and "#8a8a8a" or (self.round and self.round.target or "#8a8a8a") end

return M

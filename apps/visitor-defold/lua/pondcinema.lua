-- Fishing presentation. Progress and tension come from pondgame; sampling these curves never advances it.
local M = {}
local sin, cos, pi = math.sin, math.cos, math.pi
local function clamp(p) return math.max(0, math.min(1, p)) end
local function smooth(p) local t = clamp(p); return t * t * (3 - 2 * t) end
local function out(p) return 1 - (1 - clamp(p)) ^ 3 end
local function mix(a, b, p) return a + (b - a) * p end

M.SETTINGS = {
  { key = "reel_fx", label = "Reel", choices = { "comet", "deep", "lily" }, names = { "Pond Comet", "Deep Dive", "Lily Slingshot" } },
  { key = "catch_fx", label = "Reveal", choices = { "auto", "moon", "curtain", "postcard", "bubble" }, names = { "Match the catch", "Moonwake", "Lily Curtain", "Pond Postcard", "Bubble Boop" } },
  { key = "fish_view", label = "View", choices = { "bank", "first" }, names = { "Pondside", "First person" } },
}

function M.choice(row, prefs, next_choice)
  local index = 1
  for i, choice in ipairs(row.choices) do if choice == prefs[row.key] then index = i; break end end
  if next_choice then index = index % #row.choices + 1 end
  return row.choices[index], row.names[index]
end

M.DURATION = { moon = 2.65, curtain = 2.15, postcard = 2.25, bubble = 2.10 }
M.HOLD, M.DISSOLVE = .65, .51

function M.card_at(style) return M.DURATION[style] + M.HOLD end

function M.reveal_timing(style, elapsed)
  local handoff = (elapsed - M.card_at(style)) / M.DISSOLVE
  -- Let the hero art recede before the card's second fish illustration comes into focus.
  return clamp(elapsed / M.DURATION[style]), smooth((handoff - .35) / .65), 1 - smooth(handoff / .57)
end

-- Give short screens larger shapes instead of scaling details down with the pond.
function M.reel_unit(w, h, compact)
  return compact and 1.2 or math.max(.82, math.min(1.35, math.min(w / 490, h / 350)))
end
M.ACCENT = { moon = 0.70, curtain = 0.40, postcard = 0.74, bubble = 0.62 }

function M.reveal_style(view, pref)
  if M.DURATION[pref] then return pref end
  if view.tier == "legendary" or view.variant == "moonlit" then return "moon" end
  if view.is_new_species or view.personal_best or view.trophy then return "postcard" end
  if view.tier == "rare" or view.tier == "uncommon" then return "curtain" end
  return "bubble"
end

function M.reel_pose(style, progress, landing)
  local p = clamp(progress)
  local x, y = landing.x - .2 * p, landing.y + .012 * p
  if style == "deep" then
    local depth = smooth((p - .08) / .26) * (1 - smooth((p - .63) / .37))
    return { x = x + .035 * depth, y = y + .040 * depth, depth = depth,
      lean = -11 * depth + 12 * smooth((p - .80) / .20), heat = depth }
  elseif style == "lily" then
    local orbit = smooth((p - .12) / .17) * (1 - smooth((p - .72) / .28))
    local theta = .25 + 2 * pi * smooth((p - .22) / .57)
    local lx, ly = landing.x - .093, landing.y + .015
    return { x = mix(x, lx + .049 * cos(theta), orbit), y = mix(y, ly + .034 * sin(theta), orbit),
      lx = lx, ly = ly, wrap = orbit, angle = theta, heat = orbit, lean = -6 * orbit + 13 * smooth((p - .77) / .23) }
  end
  local charge = smooth(p / .57)
  local sprint = clamp((p - .36) / .64) ^ 1.6
  return { x = mix(landing.x + .018 * charge, landing.x - .2, sprint),
    y = y - .022 * sin(pi * sprint), heat = charge, sprint = sprint, lean = -12 * charge + 23 * sprint }
end

-- Painter coordinates are CSS pixels. Both layers use fixed node pools owned by the fishing GUI.
local function ring(paint, x, y, radius, alpha, tint)
  paint("props", "ripple-a", x, y, radius * 2, radius * .53, tint, alpha)
end

local function particles(paint, x, y, t, unit, tint, kind, count)
  if t <= 0 or t >= 1 then return end
  for i = 1, count do
    local side = i % 2 == 0 and -1 or 1
    local dx = side * (20 + (i * 43) % 116) * out(t) * unit
    local dy = (-(45 + (i * 51) % 122) * t + 78 * t * t) * unit
    local size = (4 + i % 6) * unit * (1 - t * .42)
    local w = kind == "disc" and size * 1.55 or size
    paint("fish", kind, x + dx, y + dy, w, size, tint, (1 - t) * .96, side * t * i * 31)
  end
end

function M.reel_layer(paint, style, p, landing, point, unit, age)
  local pose = M.reel_pose(style, p, landing)
  local x, y = point(pose)
  local fade = 1 - smooth(age / .66)
  if fade <= 0 then return end
  if style == "comet" then
    local strength = fade * pose.heat
    paint("fish", "cinema-glow", x, y, 133 * unit, 91 * unit, 0xffb04e, strength * .92)
    local arc = (23 + 22 * pose.sprint) * unit
    ring(paint, x, y + 3, arc, strength * .92, 0xffe6a1)
    paint("fish", "ring", x, y + 2, (33 + pose.sprint * 8) * unit, 15 * unit, 0xfff2c5, strength)
    for i = 8, 1, -1 do
      local back = p - i * .048 - age * .30
      if back > .33 then
        local tx, ty = point(M.reel_pose(style, back, landing))
        local alpha = strength * (1 - i / 10)
        local dx, dy = x - tx, y - ty
        local turn = math.deg(math.atan2(-dy, dx))
        paint("fish", "disc", tx, ty, (28 + i * 2) * unit, (13 - i * .55) * unit, 0xc77628, alpha, turn)
        paint("fish", "disc", tx, ty, (23 + i * 2) * unit, (7 - i * .42) * unit, 0xffefae, alpha, turn)
        if i % 2 == 0 then paint("fish", "emoji-star", tx, ty - (11 + i) * unit, 17 * unit, 17 * unit, 0xffefb4, alpha, i * 21) end
      end
    end
  elseif style == "deep" then
    local depth = pose.depth
    local surface = y - depth * 32 * unit
    paint("fish", "cinema-glow", x, y, (72 + 63 * depth) * unit, (34 + 24 * depth) * unit, 0x17485b, depth * fade * .82)
    paint("fish", "fish-shadow", x - 8 * unit, y, (30 + 59 * depth) * unit, (14 + 19 * depth) * unit,
      0x1b5971, depth * fade, -12)
    ring(paint, x, surface, (29 + depth * 43) * unit, fade * .88, 0x9fefff)
    paint("fish", "ring", x, surface, (52 + depth * 45) * unit, (13 + depth * 12) * unit, 0xcdffff, fade * .86)
    for i = 1, 9 do
      local q = p - .15 - i * .068 + age * .6
      if q > 0 and q < .40 then
        local bx, by = point(M.reel_pose(style, .15 + i * .068, landing))
        local d = (8 + i % 4 * 2) * unit
        paint("fish", "ring", bx + sin(i * 2) * 13 * unit, by - q * 124 * unit,
          d, d, 0xd9faff, fade * sin(q / .40 * pi))
      end
    end
  else
    local lx, ly = point({ x = pose.lx, y = pose.ly })
    local release = smooth((p - .72) / .28)
    paint("props", "lily-pad", lx, ly, 91 * unit, 51 * unit, 0xffffff, fade * smooth(p / .17),
      -pose.wrap * 18 + sin(release * pi * 2 + age * 18) * 18 * fade * release)
    ring(paint, lx, ly + 7 * unit, (38 + 49 * release + age * 61) * unit, fade * math.max(pose.wrap, release), 0xe0f4a8)
    paint("fish", "ring", lx, ly + 5 * unit, (101 + 51 * release) * unit, 43 * unit,
      0xedffba, fade * pose.wrap * .92)
    paint("fish", "ring", lx, ly + 8 * unit, (113 + 51 * release) * unit, 48 * unit,
      0xffabc8, fade * pose.wrap * .7)
    paint("fish", "ring", x, y, 31 * unit, 17 * unit, 0xfff7ce, fade * pose.wrap)
    for i = 1, 8 do
      local back = p - i * .03
      if back > .12 then
        local tx, ty = point(M.reel_pose(style, back, landing))
        paint("fish", "disc", tx, ty + 3 * unit, (12 + i) * unit, 7 * unit,
          i % 2 == 0 and 0xffb6d3 or 0xf6ffc7, fade * (1 - i / 9) * .96, i * 19)
      end
    end
    particles(paint, lx, ly, (p - .76) * 1.6 + age * 2, unit * .56, 0xffcad5, "disc", 10)
  end
end

function M.reveal_layer(paint, fish, style, u, w, h, from_x, from_y, first, opacity)
  local unit = math.min(w / 415, h / 325, 1.7)
  local cx, cy = w * .5, h * .42
  local size = unit * (first and 157 or 136)
  local age = clamp(u)
  local base = opacity or 1
  local rise = out((age - .09) / .54)
  local x, y = mix(from_x, cx, rise), mix(from_y, cy, rise)
  local function fx(texture, art, px, py, fw, fh, tint, alpha, angle)
    paint(texture, art, px, py, fw, fh, tint, (alpha or 1) * base, angle)
  end
  local fish_size, fish_angle = size * mix(.23, 1, rise), 0
  if style == "moon" then
    local night = smooth(age / .33)
    local focus = smooth((age - .37) / .37)
    fx("fish", "white", cx, h * .5, w, h, 0x14234d, .87 * night)
    fx("fish", "cinema-glow", cx, cy, unit * 352, unit * 330, 0x88acff, .98 * night)
    fx("fish", "disc", cx, cy - 20 * unit, 128 * unit, 128 * unit, 0xc7e2ff, night)
    fx("fish", "disc", cx + 5 * unit, cy - 24 * unit, 122 * unit, 122 * unit, 0x273361, night)
    fx("fish", "rays", cx, cy, 379 * unit, 367 * unit, 0x9eb7fc, .68 * focus, age * 32)
    local sx, sy
    for i = 1, 7 do
      local px = cx + (i - 4) * 44 * unit * focus
      local py = cy - (65 + (i * 17) % 58) * unit * focus
      if sx then
        local dx, dy = px - sx, py - sy
        fx("fish", "white", (px + sx) / 2, (py + sy) / 2, math.sqrt(dx * dx + dy * dy), 1.5 * unit,
          0xcde2ff, focus * .85, math.deg(math.atan2(-dy, dx)))
      end
      fx("fish", "emoji-star", px, py, 15 * unit, 15 * unit, 0xffedc5, focus)
      sx, sy = px, py
    end
    particles(fx, cx, cy + 60 * unit, (age - .58) * 2.4, unit, 0xdeebff, "emoji-star", 18)
  elseif style == "curtain" then
    local open = out((age - .24) / .43)
    rise = out((age - .29) / .43)
    x, y = mix(from_x, cx, rise), mix(from_y, cy, rise)
    fish_size = size * mix(.28, 1.09, rise)
    fish_angle = 20 * sin(rise * pi)
    fx("fish", "rays", cx, cy, 330 * unit, 290 * unit, 0xffef9f, .76 * open, -age * 18)
    for side = -1, 1, 2 do
      local px, py = cx + side * (31 + open * 129) * unit, cy + (58 - sin(open * pi) * 27) * unit
      fx("props", "lily-pad", px, py, 154 * unit, 76 * unit, 0xffffff, smooth(age / .19), side * (18 - open * 31))
      for i = 1, 5 do
        local theta = i * 2 * pi / 5
        fx("fish", "disc", px + cos(theta) * 12 * unit, py - (18 + sin(theta) * 8) * unit,
          12 * unit, 8 * unit, 0xffb6cf, smooth(age / .19), i * 32)
      end
      fx("fish", "disc", px, py - 18 * unit, 10 * unit, 10 * unit, 0xffe69b, smooth(age / .19))
    end
    particles(fx, cx, cy + 67 * unit, (age - .32) * 1.55, unit, 0xffc1d2, "disc", 22)
  elseif style == "postcard" then
    local print = smooth((age - .28) / .30)
    local press = sin(pi * smooth((age - .63) / .23))
    local mark = smooth((age - .60) / .15)
    local px, py = mix(cx + 60 * unit, cx, print), cy + 8 * unit * press
    fx("fish", "round", px, py, 298 * unit, 182 * unit, 0xab644c, print)
    fx("fish", "round", px, py, 288 * unit, 172 * unit, 0xffeac4, print)
    fx("fish", "round", px - 60 * unit, py, 143 * unit, 137 * unit, 0xafd8c2, print)
    fx("fish", "rays", px - 60 * unit, py, 128 * unit, 130 * unit, 0xfff2cc, .63 * print, -17)
    local sx, sy = px + (97 + 41 * (1 - mark)) * unit, py - (40 + 95 * (1 - mark)) * unit
    fx("fish", "white", sx, sy, (37 + 18 * (1 - mark)) * unit, (48 + 22 * (1 - mark)) * unit,
      0xb45e4c, smooth((age - .55) / .13), -12)
    fx("fish", "emoji-star", sx, sy, 20 * unit, 20 * unit, 0xffecb2, mark, -12)
    local ink = smooth((age - .72) / .12)
    fx("props", "ripple-a", sx - 12 * unit, sy + 10 * unit, 56 * unit, 42 * unit, 0x734361, ink, 18)
    for i = 1, 3 do
      fx("fish", "white", px + 50 * unit, py + (8 + i * 10) * unit, (56 + (i % 2) * 12) * unit,
        1.5 * unit, 0xa67f64, print * .72)
    end
    particles(fx, sx, sy, (age - .72) * 3.8, unit * .55, 0xffecab, "emoji-star", 12)
    x, y = mix(x, px - 60 * unit, print), mix(y, py, print)
    fish_size = size * mix(.25, 1.05, rise) * (1 - .27 * print)
    fish_angle = 19 * sin(rise * pi) * (1 - print)
  else
    local lift = out(age / .55)
    local wobble = sin(age * 25) * (1 - smooth((age - .46) / .25))
    local pop = clamp((age - .62) / .38)
    x, y = mix(from_x, cx + 15 * unit * wobble, lift), mix(from_y, cy - 6 * unit, lift) + pop * 12 * unit
    fish_size = size * mix(.25, .81, lift) * (1 + .21 * smooth(pop * 5) + .10 * sin(pop * pi * 2) * (1 - pop))
    local d = (55 + lift * 158) * unit
    if age < .62 then
      fx("fish", "cinema-glow", x, y, d * 1.22, d * 1.22, 0xd6a8ff, .84)
      fx("fish", "ring", x, y, d * (1 + wobble * .09), d * (1 - wobble * .08), 0xf7e5ff, .93)
      for i = 1, 6 do
        local theta = age * 7 + i * pi / 3
        fx("fish", "ring", x + cos(theta) * d * .55, y + sin(theta) * d * .43,
          20 * unit, 20 * unit, i % 2 == 0 and 0xffd7f6 or 0xcaffff, lift * .88)
      end
    else
      for i = 1, 2 do
        local q = clamp((pop - (i - 1) * .25) / .75)
        local span = (106 + 143 * out(q)) * unit
        fx("fish", "ring", x, y, span, span * .75, i == 1 and 0xffcffa or 0xc8fcff, sin(pi * q))
      end
      particles(fx, x, y + 15 * unit, pop, unit, 0xffd3f5, "ring", 22)
    end
  end
  fx("fish", fish, x, y, fish_size, fish_size, 0xffffff, smooth(age / .17), fish_angle)
end

return M

-- All geometry uses pastry coordinates, with positive Y up.
local M = {
  FAMILY_ORDER = { "cookie", "tart", "cake" },
  FAMILIES = {
    cookie = { id = "cookie", title = "Cookie" },
    tart = { id = "tart", title = "Tart" },
    cake = { id = "cake", title = "Cake" },
  },
  -- One frosting covers a whole pastry; whipped ones are piped with a ridged tip. `day`: when it joins the tray.
  FROSTING_ORDER = { "berry", "chocolate", "vanilla", "pistachio" },
  FROSTINGS = {
    berry = { id = "berry", title = "Berry glaze", day = 1 },
    chocolate = { id = "chocolate", title = "Chocolate", day = 1 },
    vanilla = { id = "vanilla", title = "Whipped vanilla", day = 2, whipped = true },
    pistachio = { id = "pistachio", title = "Pistachio cream", day = 4, whipped = true },
  },
  TOPPING_ORDER = { "cherry", "blueberry", "sprinkles", "button", "star" },
  TOPPINGS = {
    cherry = { id = "cherry", title = "Cherries", day = 1 },
    blueberry = { id = "blueberry", title = "Blueberries", day = 2 },
    sprinkles = { id = "sprinkles", title = "Sprinkles", day = 3 },
    button = { id = "button", title = "Chocolate buttons", day = 4 },
    star = { id = "star", title = "Sugar stars", day = 6 },
  },
  ORDER = { "heart", "star", "flower", "ribbon", "leaf", "curl", "moon",
    "envelope", "cherries", "moth", "window", "doorway" },
  REGULAR_ORDER = { "mabel", "otis", "juniper", "poppy" },
  REGULARS = {
    mabel = { id = "mabel", name = "Mabel", favorite = "heart",
      first = "A heart cookie for my walk home, please.", again = "I've been thinking about your icing.",
      missed = "I had to catch the bus last time. I've got a little longer today." },
    otis = { id = "otis", name = "Otis", favorite = "star",
      first = "I'd like a star tart, please.", again = "Good to see you behind the counter again.",
      missed = "I'm back from my errands. Fancy another go?" },
    juniper = { id = "juniper", name = "Juniper", favorite = "flower",
      first = "A flower cake would brighten my windowsill.", again = "Always glad to see what's on your shelf.",
      missed = "I couldn't stay last time. I'm glad I caught you today." },
    poppy = { id = "poppy", name = "Poppy", favorite = "cherries",
      first = "I brought a little tin to take my treat home.", again = "The tin's empty again!",
      missed = "I had to pop out last time. My tin's here for another try." },
  },
}

local tau, sin, cos = 2 * math.pi, math.sin, math.cos

local function curve(steps, point, closed)
  local pts = {}
  for i = 0, steps - (closed and 1 or 0) do
    local x, y = point(i / steps, i)
    pts[#pts + 1] = { x, y }
  end
  if closed then pts[#pts + 1] = pts[1] end
  return pts
end

local function arc(cx, cy, rx, ry, start, sweep, steps, closed)
  return curve(steps, function(u)
    local t = start + sweep * u
    return cx + rx * cos(t), cy + ry * sin(t)
  end, closed)
end

-- A soft line through hand-placed points (Catmull-Rom).
local function smooth(p)
  local out = { p[1] }
  for i = 1, #p - 1 do
    local a, b, c, d = p[i-1] or p[i], p[i], p[i+1], p[i+2] or p[i+1]
    for step = 1, 6 do
      local t = step / 6
      local pt = {}
      for k = 1, 2 do
        pt[k] = 0.5 * (2*b[k] + (c[k]-a[k])*t + (2*a[k]-5*b[k]+4*c[k]-d[k])*t^2 + (3*b[k]-a[k]-3*c[k]+d[k])*t^3)
      end
      out[#out + 1] = pt
    end
  end
  return out
end

local function joined(a, b)
  for i = 2, #b do a[#a + 1] = b[i] end
  return a
end

local function heart(cx, cy, scale)
  return curve(80, function(u)
    local t = tau * u
    return cx + scale * 16 * sin(t)^3,
      cy + scale * (13 * cos(t) - 5 * cos(2*t) - 2 * cos(3*t) - cos(4*t))
  end, true)
end

local function star(cx, cy, outer, inner)
  return curve(10, function(u, i)
    local r = i % 2 == 0 and outer or inner
    return cx + r * sin(tau*u), cy + r * cos(tau*u)
  end, true)
end

local function path(name, pts)
  return { name = name, pts = pts }
end

local motifs = {}
local function add(id, title, family, tier, day, ...)
  motifs[id] = { id = id, title = title, family = family, tier = tier, day = day, paths = { ... } }
end

add("heart", "Heart", "cookie", 1, 1, path("the heart", heart(0, 12, 5.3)))
add("star", "Star", "tart", 2, 1, path("the star", star(0, 0, 94, 44)))
add("flower", "Flower", "cake", 3, 1, path("the petals", curve(80, function(u)
  local t = tau * u
  local r = 46 + 48 * math.sqrt(math.abs(cos(5*t/2)))
  return r * sin(t), r * cos(t)
end, true)), path("the center", arc(0, 0, 21, 21, 0, tau, 24, true)))

add("ribbon", "Ribbon", "cookie", 1, 2, path("the ribbon", curve(64, function(u)
  local t = tau * u - 0.55
  return 91 * sin(t), 49 * sin(2*t) - 23 * (1 - u)
end)))
add("leaf", "Leaf", "tart", 2, 2, path("the leaf outline", curve(64, function(u)
  local t = tau * u
  return 96 * cos(t), 59 * sin(t) * math.abs(sin(t))^0.35 + 22 * cos(t)
end, true)), path("the vein", smooth({{-92,-21},{-53,-17},{-9,-7},{35,8},{92,21}})))
add("curl", "Cinnamon Curl", "cookie", 1, 3, path("the curl", curve(64, function(u)
  local r, t = 99 - 82*u, 1.45 * tau * u
  return r * cos(t), r * sin(t)
end)))
add("moon", "Crescent Moon", "tart", 2, 3,
  path("the outer arc", arc(8, 0, 91, 91, math.pi/3, 2*tau/3, 42)),
  path("the inner arc", arc(99, 0, 91, 91, tau/3, tau/3, 24)))
add("envelope", "Envelope", "cookie", 2, 4,
  path("the envelope edge", {{-94,-63},{94,-63},{94,63},{-94,63},{-94,-63}}),
  path("the flap", {{-94,63},{0,-18},{94,63}}))
add("cherries", "Twin Cherries", "cake", 3, 4,
  path("the left cherry", arc(-51,-40,33,33,math.pi/2,tau,28,true)),
  path("the right cherry", arc(51,-40,33,33,math.pi/2,tau,28,true)),
  path("the stems", joined(smooth({{-51,-7},{-37,17},{-28,51},{-26,87}}), smooth({{-26,87},{-9,56},{17,21},{51,-7}}))))
add("moth", "Night Moth", "cake", 3, 5,
  path("the left wings", smooth({{-14,28},{-34,55},{-67,73},{-96,78},{-104,52},{-92,18},
    {-63,-2},{-84,-22},{-80,-46},{-57,-61},{-28,-51},{-14,-25}})),
  path("the right wings", smooth({{14,28},{34,55},{67,73},{96,78},{104,52},{92,18},
    {63,-2},{84,-22},{80,-46},{57,-61},{28,-51},{14,-25}})),
  path("the body", arc(0,-2,14,39,0,tau,30,true)))

local function arch(width, shoulder, sill, height)
  local pts = arc(0, shoulder, width, height, 0, math.pi, 30)
  pts[#pts+1] = { -width, sill }
  pts[#pts+1] = { width, sill }
  pts[#pts+1] = pts[1]
  return pts
end

add("window", "Stained-glass Window", "tart", 3, 5,
  path("the window frame", arch(79, 12, -81, 87)),
  path("the left pane edge", {{-27,-81},{-27,93}}),
  path("the right pane edge", {{27,-81},{27,93}}))
add("doorway", "Bakery Doorway", "cake", 3, 7,
  path("the door arch", arch(64, -4, -99, 53)),
  path("the heart window", heart(0, -32, 1.9)),
  path("the star above the door", star(0, 86, 27, 13)))

function M.get(id)
  return motifs[id]
end

-- The frostings or toppings on the tray by `day`.
function M.stocked(kind, day)
  local ids = {}
  for _, id in ipairs(M[kind .. "_ORDER"]) do
    if M[kind .. "S"][id].day <= day then ids[#ids + 1] = id end
  end
  return ids
end

-- Where a design's toppings go: an even ring of three to five, turned to keep farthest from its lines.
local rings = {}
function M.spots(id)
  if rings[id] then return rings[id] end
  local best
  for n = 3, 5 do
    for turn = 0, 23 do
      local ring, clear = {}, math.huge
      for i = 0, n - 1 do
        local a = tau * (i + turn / 24) / n
        local x, y = 106 * sin(a), 106 * cos(a)
        ring[#ring + 1] = { x, y }
        for _, p in ipairs(motifs[id].paths) do
          for k = 2, #p.pts do
            local a1, b1 = p.pts[k-1], p.pts[k]
            local dx, dy = b1[1] - a1[1], b1[2] - a1[2]
            local t = math.max(0, math.min(1, ((x - a1[1]) * dx + (y - a1[2]) * dy) / math.max(1e-9, dx * dx + dy * dy)))
            clear = math.min(clear, math.sqrt((x - a1[1] - t * dx)^2 + (y - a1[2] - t * dy)^2))
          end
        end
      end
      -- More toppings are more fun: a slightly tighter ring of more still wins.
      local worth = clear + 5 * n
      if not best or worth > best.worth + 1e-6 then best = { worth = worth, ring = ring } end
    end
  end
  rings[id] = best.ring
  return best.ring
end

function M.unlocked(day)
  local ids = {}
  for _, id in ipairs(M.ORDER) do
    if motifs[id].day <= day and (id ~= "doorway" or day >= 8) then
      ids[#ids + 1] = id
    end
  end
  return ids
end

return M

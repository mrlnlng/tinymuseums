-- Upright fishing's geometry (lua/pondupright.lua): what the eye and the thumb need at every upright size.
package.path = "./?.lua;" .. package.path
local U = require "lua.pondupright"
local P = require "lua.pondthumb"
local G = require "lua.pondgame"
local R = require "lua.pondrisk"

local SIZES = { { 390, 844 }, { 390, 664 }, { 375, 553 }, { 320, 480 }, { 430, 932 }, { 820, 1180 } }

test("pond upright: only an upright window gets it", function()
  for _, s in ipairs({ { 844, 390 }, { 1366, 768 }, { 1024, 768 } }) do eq(U.frame(s[1], s[2]), nil) end
end)

test("pond upright: the buttons are thumb sized, apart, and clear of the notch and the home bar", function()
  for _, s in ipairs(SIZES) do
    local up, name = U.frame(s[1], s[2], { top = 47, bottom = 34 }), s[1] .. "x" .. s[2]
    local c = P.layout(U.W, up.H, { u = 1, owns_net = true, member = true })
    U.dock(c, up, true)
    ok(up.H >= 590 and up.side >= 0, name .. " window")
    ok(c.button.w * up.f >= 100 and c.button.x + c.button.w < U.W, name .. " button")
    ok(c.button.y + c.button.h <= up.H - up.bottom, name .. " home bar")
    local tool = c.tools[1]
    ok(tool.y + tool.h < c.button.y and c.bait.y + c.bait.h < tool.y and tool.w * up.f >= 44, name .. " dock")
    ok(c.pouch.y > up.top + 50 and c.pouch.y + c.pouch.h < c.badge.y, name .. " pouch " .. c.pouch.y)
    ok(c.banner.x + c.banner.w < c.button.x and c.meter.y > up.top + 58 and c.meter.y + c.meter.h < c.button.y, name .. " banner and meter")
  end
end)

test("pond upright: the designer's own screen has the designer's own places", function()
  local up, c = U.frame(402, 874, { top = 59, bottom = 34 }), { tools = {}, tiles = {} }
  U.dock(c, up)
  eq(c.bait.y, c.tools[1].y) -- no net: the bait sits right above the reel
  eq(up.f, 1); eq(up.top, 54); eq(up.o, 0); eq(up.shore, 268); eq(up.deep, 768)
  eq(c.button.x, 254); eq(c.button.y, 701); eq(c.banner.y, 778); eq(c.meter.x, 351); eq(c.meter.y, 449)
  local x, y = U.water(G.landing_for_power(0.9), up)
  eq(x, 288); eq(y, 360)
end)

test("pond upright: a stronger cast lands farther and reeling brings the fish to the rod, in the water", function()
  for _, s in ipairs(SIZES) do
    local up = U.frame(s[1], s[2])
    local last = up.deep
    for power = 0, 0.8, 0.1 do
      local _, y = U.water(G.landing_for_power(power), up)
      ok(y < last and y > up.shore + 60); last = y
    end
    local far = G.landing_for_power(0.9)
    last = select(2, U.water(far, up))
    for progress = 0.1, 1, 0.1 do
      local _, y = U.water({ x = far.x - 0.2 * progress }, up)
      ok(y > last and y < up.deep - 60); last = y
    end
  end
end)

test("pond upright: the rod's tip stays over the pond, and a bobber under it, through every phase", function()
  for _, size in ipairs(SIZES) do
    local up = U.frame(size[1], size[2])
    for _, s in ipairs({ { phase = "idle" }, { phase = "charging", power = 0 }, { phase = "charging", power = 1 }, { phase = "flying", power = 1 },
      { phase = "bite" }, { phase = "reeling", reel = { tension = 1 } } }) do
      for flight = 0, 1, 0.1 do
        local tip = U.rod(s, flight, up).tip
        ok(tip.x > 120 and tip.x < 330 and tip.y > up.shore and tip.y < up.deep - 120, s.phase .. " " .. tip.x .. "," .. tip.y)
      end
    end
  end
end)

test("pond upright: a net shadow counts when it is drawn inside the ring", function()
  local a, b = R.SCOOP_REACH.x * U.NET.across, R.SCOOP_REACH.y * U.NET.down
  for _, s in ipairs(SIZES) do
    local up = U.frame(s[1], s[2])
    for t = 0, 60, 0.25 do
      for _, spec in ipairs(R.NET_SHADOWS) do
        local p = R.net_shadow_point(spec, t)
        local x, y = U.net_point(p, R.SCOOP_SPOT, up)
        if ((x - U.NET.x) / a) ^ 2 + ((y - U.net_y(up)) / b) ^ 2 < 1 then ok(R.net_shadow_hits(p)) end
        ok(y > up.shore and y < up.deep, y)
      end
    end
  end
end)

test("pond upright: the button's word and the banner's two lines", function()
  eq(U.label({ label = "AIM" }), "Cast"); eq(U.label({ label = "CAUGHT!" }, "reveal"), "Again"); eq(U.label({ label = "CAST" }), "Cast"); eq(U.label({ label = "BACK" }), "Back")
  eq(U.banner({ phase = "idle" }), "Hold to cast")
  eq(U.banner({ phase = "charging" }, { value = 0.2, low = 0.7 }), "Keep holding...")
  eq(U.banner({ phase = "charging" }, { value = 0.8, low = 0.7 }), "Let go!")
  eq(U.banner({ phase = "charging" }, nil, nil, nil, true), "Tap again")
  eq(select(2, U.banner({ phase = "bite" })), "Tap the reel now")
  eq(U.banner({ phase = "idle" }, nil, "Snap! The line broke."), "Snap!")
  eq(U.banner({ phase = "idle" }, nil, "Another visitor is fishing here"), "Another visitor is fishing here")
end)

test("pond upright: the stamps, streak and luck share a bar that clears the sign; longer chips hang below", function()
  local up = U.frame(402, 874, { top = 59, bottom = 34 })
  local h = { chips = {} }
  U.purse(h, up, 70, {}, {})
  eq(h.stamps.x + h.stamps.w / 2, 201); eq(h.stamps.w, 70)
  U.purse(h, up, 70, { { slim = true }, {}, {}, { slim = true } }, { 50, 90, 120, 40 })
  eq(h.stamps.w, 160)
  ok(h.chips[1].bare and h.chips[4].bare and h.chips[4].x + 40 < h.stamps.x + 160 and h.stamps.x + 160 < 286, "in the bar")
  ok(not h.chips[2].bare and h.chips[2].y > h.stamps.y + h.stamps.h and h.chips[3].y >= h.chips[2].y + 24, "below it")
  U.purse(h, up, 110, { { slim = true }, { slim = true } }, { 50, 40 })
  ok(h.chips[1].bare and not h.chips[2].bare, "many stamps push the luck below")
end)

test("the portrait reel choreography has room to travel in both viewpoints", function()
  local U = require "lua.pondupright"
  for _, height in ipairs({ 640, 844 }) do
    local up = U.frame(390, height)
    for _, first in ipairs({ false, true }) do
      local landing = { x = .53, y = .80 }
      local x0, y0 = U.reel_point(landing, landing, 0, up, first)
      local x1, y1 = U.reel_point({ x = .33, y = .812 }, landing, 1, up, first)
      ok(x0 - x1 >= 110, "reel path is compressed on a narrow phone")
      ok(y1 > y0 and y1 <= up.deep - 108, "end of reel competes with foreground controls")
    end
  end
end)

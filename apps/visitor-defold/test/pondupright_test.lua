-- Upright fishing's geometry (lua/pondupright.lua): what the eye and the thumb need at every upright size.
package.path = "./?.lua;" .. package.path
local U = require "lua.pondupright"
local P = require "lua.pondthumb"
local G = require "lua.pondgame"
local R = require "lua.pondrisk"
local V = require "lua.pondview"

local SIZES = { { 390, 844 }, { 390, 664 }, { 375, 553 }, { 320, 480 }, { 430, 932 }, { 820, 1180 } }

test("pond upright: only an upright window gets it", function()
  for _, s in ipairs({ { 844, 390 }, { 1366, 768 }, { 1024, 768 } }) do eq(U.frame(s[1], s[2]), nil) end
end)

test("pond upright: the buttons are thumb sized, apart, and clear of the notch and the home bar", function()
  for _, s in ipairs(SIZES) do
    local up, name = U.frame(s[1], s[2], { top = 47, bottom = 34 }), s[1] .. "x" .. s[2]
    local c = P.layout(U.W, up.H, { u = 1, owns_net = true, member = true })
    U.dock(c, up)
    ok(c.button.w * up.f >= 100 and c.button.x + c.button.w < U.W, name .. " button")
    ok(c.button.y + c.button.h < up.H - up.bottom and c.toggle.y + c.toggle.h < up.H - up.bottom, name .. " home bar")
    ok(c.toggle.y + c.toggle.h < c.button.y and c.bait.x + c.bait.w < c.toggle.x and c.name.x + 24 < c.button.x, name .. " dock")
    ok(c.pouch.y > up.top + 50 and c.pouch.y + c.pouch.h < c.badge.y, name .. " pouch " .. c.pouch.y)
    ok(c.banner.x + c.banner.w < c.button.x and c.meter.h > 120 and c.meter.y + c.meter.h < c.button.y, name .. " banner and meter")
    ok(up.sign.y >= up.top and up.sign.x > 60 and up.sign.x + up.sign.w < U.W - 60, name .. " sign clear of the X and the gear")
  end
end)

test("pond upright: a stronger cast lands farther and reeling brings the fish to the rod, in the water", function()
  for _, s in ipairs(SIZES) do
    local up = U.frame(s[1], s[2])
    local H, last = up.H, up.H
    for power = 0, 0.9, 0.1 do
      local _, y = U.water(G.landing_for_power(power), H)
      ok(y < last and y > H * 0.44); last = y
    end
    local far = G.landing_for_power(0.9)
    for progress = 0.1, 1, 0.1 do
      local _, y = U.water({ x = far.x - 0.2 * progress }, H)
      ok(y > last and y < H * 0.7); last = y
    end
  end
end)

test("pond upright: the rod's tip stays over the middle of the pond through every lean", function()
  for _, s in ipairs(SIZES) do
    local H = U.frame(s[1], s[2]).H
    for lean = 15, 58 do
      local tip = U.rod(lean, H).tip
      ok(tip.x > 90 and tip.x < 300 and tip.y > H * 0.28 and tip.y < H * 0.47, lean .. " " .. tip.x .. "," .. tip.y)
    end
  end
  ok(V.rod_angle("charging", 1, 0, 0) <= 58)
end)

test("pond upright: a net shadow counts when it is drawn inside the ring", function()
  local a, b = R.SCOOP_REACH.x * U.NET.across, R.SCOOP_REACH.y * U.NET.down
  for _, H in ipairs({ 540, 792 }) do
    for t = 0, 60, 0.25 do
      for _, spec in ipairs(R.NET_SHADOWS) do
        local p = R.net_shadow_point(spec, t)
        local x, y = U.net_point(p, R.SCOOP_SPOT, H)
        if ((x - U.NET.x) / a) ^ 2 + ((y - U.net_y(H)) / b) ^ 2 < 1 then ok(R.net_shadow_hits(p)) end
        ok(y > H * 0.31 and y < H * 0.82, y)
      end
    end
  end
end)

test("pond upright: the button's word and the banner's two lines", function()
  eq(U.label({ label = "AIM" }), "Let go"); eq(U.label({ label = "CAST" }), "Cast"); eq(U.label({ label = "BACK" }), "Back")
  eq(U.banner({ phase = "idle" }), "Hold to cast")
  eq(U.banner({ phase = "charging" }, { value = 0.2, low = 0.7 }), "Keep holding")
  eq(U.banner({ phase = "charging" }, { value = 0.8, low = 0.7 }), "Let go!")
  eq(U.banner({ phase = "charging" }, nil, nil, nil, true), "Tap again")
  eq(select(2, U.banner({ phase = "bite" })), "Tap the reel now")
  eq(U.banner({ phase = "idle" }, nil, "Snap! The line broke."), "Snap!")
  eq(U.banner({ phase = "idle" }, nil, "Another visitor is fishing here"), "Another visitor is fishing here")
end)

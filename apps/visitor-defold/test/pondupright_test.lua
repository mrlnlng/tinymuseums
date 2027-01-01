-- Upright fishing's geometry (lua/pondupright.lua): what the eye and the thumb need at every upright size.
package.path = "./?.lua;" .. package.path
local U = require "lua.pondupright"
local P = require "lua.pondthumb"
local G = require "lua.pondgame"
local R = require "lua.pondrisk"
local V = require "lua.pondview"
local Tutorial = require "lua.pondtutorial"

local SIZES = { { 390, 844 }, { 390, 664 }, { 375, 553 }, { 320, 480 }, { 430, 932 }, { 820, 1180 } }

test("pond upright: only an upright window gets the handheld", function()
  for _, s in ipairs({ { 844, 390 }, { 1366, 768 }, { 1024, 768 } }) do eq(U.frame(s[1], s[2]), nil) end
end)

test("pond upright: the buttons are on the shell, apart and thumb sized, for a guest and a member", function()
  for _, s in ipairs(SIZES) do
    local up = U.frame(s[1], s[2])
    for _, member in ipairs({ true, false }) do
      local c = P.layout(U.W, up.H, { u = 1, owns_net = true, member = member })
      U.dock(c, up, member)
      local name, win = s[1] .. "x" .. s[2], up.window
      ok(c.button.y > up.base and c.button.x > win.x and c.button.x + c.button.w < win.x + win.w, name .. " button")
      ok(c.button.w * up.f >= 110, name .. " button size")
      ok(up.leave.y > c.button.y + c.button.h and up.leave.y + up.leave.h < win.y + win.h, name .. " pills")
      if member then
        ok(c.toggle.x > win.x and c.toggle.x + c.toggle.w < c.button.x and c.toggle.y > c.name.y, name .. " switch")
        ok(c.toggle.y + c.toggle.h < up.settings.y, name .. " switch over the pills")
      end
      ok(c.pouch.y + c.pouch.h < up.H and c.tiles[4].x + 79 <= c.pouch.x + c.pouch.w, name .. " pouch")
    end
  end
end)

test("pond upright: a stronger cast lands farther, reeling brings the fish to the rod, all in the water", function()
  for _, s in ipairs(SIZES) do
    local H = U.frame(s[1], s[2]).H
    local last, far = H
    for power = 0, 0.9, 0.1 do
      local _, y, k = U.water(G.landing_for_power(power), H)
      ok(y < last and y > H - 404 + 156 and k < 1.3); last = y
    end
    far = G.landing_for_power(0.9)
    for progress = 0.1, 1, 0.1 do
      local x, y = U.water({ x = far.x - 0.2 * progress }, H)
      ok(y > last and y < H - 50 and x > 60 and x < 260); last = y
    end
  end
end)

test("pond upright: the rod's tip stays on the screen through every lean", function()
  for _, s in ipairs(SIZES) do
    local H = U.frame(s[1], s[2]).H
    for lean = 15, 58 do
      local tip = U.rod(lean, H).tip
      ok(tip.x > 90 and tip.x < U.W and tip.y > 0 and tip.y < H - 200, lean .. " " .. tip.x .. "," .. tip.y)
    end
  end
  ok(V.rod_angle("charging", 1, 0, 0) <= 58)
end)

test("pond upright: a net shadow counts when it is drawn inside the ring", function()
  local a, b = R.SCOOP_REACH.x * U.NET.across, R.SCOOP_REACH.y * U.NET.down
  for t = 0, 60, 0.25 do
    for _, spec in ipairs(R.NET_SHADOWS) do
      local p = R.net_shadow_point(spec, t)
      local x, y = U.net_point(p, R.SCOOP_SPOT, 404)
      if ((x - U.NET.x) / a) ^ 2 + ((y - U.NET.y) / b) ^ 2 < 1 then ok(R.net_shadow_hits(p)) end
      ok(y > 160 and y < 350)
    end
  end
end)

test("pond upright: the words are for a button that is held", function()
  eq(U.words({ label = "CAST", sub = "" }, { phase = "idle" }), "CAST")
  eq(select(2, U.words({ label = "AIM", sub = "" }, { phase = "charging" })), "let go in gold")
  eq(U.words({ label = "TAP!", sub = "be quick" }, { phase = "bite" }), "HOOK!")
  eq(Tutorial.copy("cast", true, false, true).note, "Hold Cast. Let go in the gold.")
  eq(Tutorial.copy("cast", true, false).note, "Tap the water. Tap again in the gold.")
end)

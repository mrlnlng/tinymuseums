-- lua/pondtutorial.lua: the first-time tutorial's device pref, steps, words and safe placement.
local Tutorial = require "lua.pondtutorial"
local V = require "lua.pondview"
local P = require "lua.pondthumb"

test("pondtutorial: a new device is on, a finished one is off, and an old hook tip counts as done", function()
  ok(Tutorial.enabled({}), "no pref at all is a new device")
  ok(Tutorial.enabled({ tutorial = "0" }), "0 keeps the tutorial on")
  ok(not Tutorial.enabled({ tutorial = "1" }), "1 turns it off")
  ok(not Tutorial.enabled({ hook_tip = "1" }), "an old player with only the hook tip is done")
  ok(Tutorial.enabled({ hook_tip = "0" }), "but an explicit 0 is still new")
  local prefs = { hook_tip = "1" }
  eq(Tutorial.normalise(prefs), true, "an old save is filled in")
  eq(prefs.tutorial, "1", "from the old hook-tip pref")
  eq(Tutorial.normalise(prefs), false, "and only once")
  local fresh = {}
  eq(Tutorial.normalise(fresh), true, "a new save gets 0")
  eq(fresh.tutorial, "0")
  Tutorial.finish(fresh)
  eq(fresh.tutorial, "1", "landing the first fish writes done")
end)

test("pondtutorial: each fishing phase maps to one short step", function()
  eq(Tutorial.step("idle"), "cast")
  eq(Tutorial.step("charging"), "release")
  eq(Tutorial.step("flying"), "wait")
  eq(Tutorial.step("waiting"), "wait")
  eq(Tutorial.step("bite"), "bite")
  eq(Tutorial.step("reeling"), "reel")
  eq(Tutorial.step("landing"), "landing")
  for _, phase in ipairs({ "reveal", "lost", "idle2", nil }) do eq(Tutorial.step(phase), nil) end
end)

test("pondtutorial: touch says tap, a pointer says hold/click and names Space", function()
  local cast = Tutorial.copy("cast", true)
  ok(cast.note:find("Tap"), "touch cast copy says tap")
  ok(not cast.note:find("Space"), "touch copy does not talk about a keyboard")
  local pcast = Tutorial.copy("cast", false)
  ok(pcast.note:find("Hold") and pcast.note:find("Space"), "pointer cast copy names hold and Space")
  local bite = Tutorial.copy("bite", false)
  ok(bite.title:find("Click") and bite.note:find("Space"), "pointer bite copy names click and Space")
  local touch_bite = Tutorial.copy("bite", true)
  ok(touch_bite.title:find("Tap") and touch_bite.note:find("Tap"), "touch bite copy says tap")
  local reel = Tutorial.copy("reel", false)
  ok(reel.title:find("holding") and reel.note:find("Space"), "the reel tip keeps the old hold wording and names Space")
  ok(reel.note:find("green") and reel.note:find("red"), "the reel tip names the green zone and the red danger band")
  local touch_reel = Tutorial.copy("reel", true)
  ok(touch_reel.note:find("green") and touch_reel.note:find("red"), "touch reel copy names the green zone and red")
  eq(Tutorial.copy("nope", true), nil)
end)

test("pondtutorial: after a quick click the release step asks for a second click, not to let go", function()
  eq(Tutorial.copy("release", false).title, "Now let go", "a held press still lets go")
  local clicked = Tutorial.copy("release", false, true)
  eq(clicked.title, "Now click again")
  ok(not clicked.note:find("Let go"), "the player already let go of the quick click")
  eq(Tutorial.copy("release", true, true).title, "Now tap again", "a phone keeps its tap copy")
end)

test("pondtutorial: the bubble stays at the top left inside the safe area", function()
  local r = Tutorial.box(1024, 600, { left = 20, right = 30, top = 12, bottom = 10 }, 1, 320, 44)
  near(r.x, 32, 1e-9, "left of the safe area plus the margin")
  near(r.y, 24, 1e-9, "below the top inset")
  near(r.w, 320, 1e-9)
  local wide = Tutorial.box(1024, 600, { left = 0, right = 0 }, 1, 1200, 40)
  ok(wide.x >= 12 and wide.x + wide.w <= 1012, "a too-wide bubble is clamped inside the margins")
  local narrow = Tutorial.box(300, 600, { left = 100, right = 100 }, 1, 360, 40)
  ok(narrow.w <= 100 and narrow.x >= 112 and narrow.x + narrow.w <= 200, "narrow safe areas still fit")
end)

test("pondtutorial: box_above sits right above the button ring, inside the safe area", function()
  local ring = { x = 900, y = 480, w = 108, h = 108 }
  local r = Tutorial.box_above(1024, { left = 20, top = 12 }, 1, 320, 44, ring)
  near(r.x + r.w, 1008, 1e-9, "right edges line up with the ring")
  ok(r.y + r.h <= ring.y, "above the ring")
  local wide = Tutorial.box_above(1024, { left = 20, top = 12 }, 1, 2000, 44, ring)
  ok(wide.x >= 32, "a too-wide bubble stays inside the left margin")
end)

test("pondtutorial: the bubble never covers the bobber, signs, reel bar or buttons", function()
  local sizes = {
    { id = "828x309", W = 1024, H = 600, u = 1, touch = true },
    { id = "757x283", W = 1024, H = 600, u = 1, touch = true },
    { id = "1024x768", W = 1024, H = 768, u = 768 / 600, touch = true },
    { id = "1366x768", W = 1366, H = 768, u = 768 / 600, touch = false },
  }
  local function overlap(a, b)
    return a.x < b.x + b.w and b.x < a.x + a.w and a.y < b.y + b.h and b.y < a.y + a.h
  end
  for _, s in ipairs(sizes) do
    local u = s.u or P.unit(s.W, s.H, false)
    local world = V.world(s.W, s.H, false, V.CONTROLS)
    local controls = P.layout(s.W, s.H, { u = u, safe = {}, phase = "reeling", owns_net = true })
    local sign = V.box(world, V.SIGN)
    local bubble = Tutorial.box(s.W, s.H, {}, u, 340 * u, 42 * u, sign)
    local bob = V.bobber({ phase = "waiting", landing = { x = 0.56, y = 0.79 } }, { x = 0.5, y = 0.5 }, 0)
    local bobber = { x = world.x + bob.x * world.w - 10, y = world.y + bob.y * world.h - 10, w = 20, h = 20 }
    ok(not overlap(bubble, V.box(world, V.SIGN)), s.id .. ": the pond sign is clear")
    ok(not overlap(bubble, V.box(world, V.SCORE)), s.id .. ": the count sign is clear")
    ok(not overlap(bubble, V.box(world, V.bunny_box())), s.id .. ": the angler is clear")
    ok(not overlap(bubble, bobber), s.id .. ": the bobber is clear")
    ok(not overlap(bubble, P.balance_box(s.W, {}, controls, true)), s.id .. ": the reel bar is clear")
    ok(not overlap(bubble, controls.button), s.id .. ": the action button is clear")
    ok(not overlap(bubble, controls.bait), s.id .. ": the bait button is clear")
  end
end)

test("pondtutorial: with the button outside the frame, the bubble sits in the bottom right corner", function()
  local ring = Tutorial.corner(1024, 576, { right = 20, bottom = 10 }, 1)
  local r = Tutorial.box_above(1024, { left = 20, top = 12 }, 1, 320, 44, ring)
  eq(r.x + r.w, 1024 - 20 - 12)
  ok(r.y + r.h <= 576 - 10 - 12 + 1e-9, "above the safe area")
end)

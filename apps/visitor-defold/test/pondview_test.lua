-- lua/pondview.lua against the web's fishing view, measured with getBoundingClientRect at 390x844 on a
-- phone held upright (touch): the world frame, the scenery on it and the bottom controls.
local V = require "lua.pondview"
local Art = require "lua.pondart"

local function box_near(got, want, tol, what)
  near(got.x, want[1], tol, what .. " x"); near(got.y, want[2], tol, what .. " y")
  near(got.w, want[3], tol, what .. " w"); near(got.h, want[4], tol, what .. " h")
end

test("pond art: contain-fit uses the exported native aspect, never the previous sprite", function()
  eq(Art.SIZES["catch-star-snapper"][1], 450)
  eq(Art.SIZES["catch-star-snapper"][2], 187)
  local w, h = Art.fit("catch-star-snapper", 103, 47)
  near(w, 103, 1e-9); near(h, 103 * 187 / 450, 1e-9)
  w, h = Art.fit("catch-hermit-crab", 103, 47)
  near(h, 47, 1e-9); near(w, 47 * 442 / 480, 1e-9)
end)

test("pondview: the world frame on a phone held upright", function()
  box_near(V.world(390, 844, true), { -16.6, 262.3, 414.9, 280.2 }, 0.1, "world")
end)

test("pondview: a sideways phone clears the boosted controls", function()
  local plain = V.world(1298, 600, false)
  local boosted = V.world(1298, 600, false, V.CONTROLS * 1.077)
  ok(boosted.h < plain.h, "the boosted bottom panel leaves the painting less height")
  ok(boosted.y + boosted.h <= plain.y + plain.h, "and the painting stays above it")
  -- The default (computer) layout is the web's own 124 px clear space.
  local desktop = V.world(1366, 768, false)
  near(desktop.h, V.world(1366, 768, false, V.CONTROLS).h, 1e-9)
end)

test("pondview: the scenery on the world", function()
  local w = V.world(390, 844, true)
  box_near(V.box(w, V.BRIDGE), { 122.6, 353.1, 160.5, 71.2 }, 0.1, "bridge")
  box_near(V.box(w, V.LILY), { 211.6, 449.6, 81.3, 51.9 }, 0.3, "lily") -- it bobs
  -- The sign sways from its top, which widens its measured box by a pixel.
  local sign = V.box(w, V.SIGN)
  near(sign.x + sign.w / 2, 150.0 + 104.7 / 2, 0.6, "sign centre"); near(sign.y, 267.6, 0.6, "sign top")
  near(sign.w, 104.7, 1.2, "sign w")
  box_near(V.box(w, V.SCORE), { 284.8, 360.3, 58.1, 67.4 }, 0.15, "score")
  box_near(V.box(w, V.bucket_box()), { 328.7, 448.6, 56.3, 56.0 }, 0.15, "bucket")
  -- The angler is drawn as the web draws it without its rig (Angler.tsx failed: bunny-right in the box).
end)

test("pondview: the bottom controls at rest", function()
  local c = V.controls(390, 844, nil)
  box_near(c.panel, { 12, 710.8, 366, 125.2 }, 0.05, "panel")
  box_near(c.bar, { 12, 710.8, 366, 34.2 }, 0.05, "bar")
  box_near(c.action, { 24, 754, 342, 68 }, 0.05, "action")
end)

test("pondview: the rod turns about the paw and its tip leans with the cast", function()
  local rest, back = V.rod(V.rod_angle("idle")), V.rod(V.rod_angle("charging", 1))
  near(rest.turn, V.ROD_DRAWN - 28, 1e-9)
  ok(back.tip.y < rest.tip.y, "a full charge lifts the tip")
  local px, py = V.paw()
  near(rest.x * V.STAGE.w + rest.pivot.x * rest.w * V.STAGE.w, px, 1e-6, "grip on the paw")
  near(rest.y * V.STAGE.h + rest.pivot.y * rest.h * V.STAGE.h, py, 1e-6)
end)

test("pondview: words for each phase", function()
  eq((V.words({ phase = "idle" })), "Cast")
  eq((V.words({ phase = "bite" })), "Hook!")
  local _, _, hint = V.words({ phase = "waiting", nibble_active = true })
  eq(hint, "Just a nibble — wait for it…")
end)

test("pondview: a catch is its family's cell for the grade", function()
  eq(V.catch_of("star-snapper", "normal").name, "Snapper Fish")
  eq(V.catch_of("puffer", "shiny").id, "camera")
  eq(V.catch_of("puffer", "golden").id, "disco-ball")
  eq(V.catch_of("puffer", "golden").name, "Disco ball")
  eq(V.catch_of("blobfish", "prismatic").id, "octopus")
  eq(V.catch_of("nobody", "nothing").id, "star-snapper")
end)

test("pondview: the bait on the line uses the shop's art, and no bait keeps the float", function()
  local rows = { { id = "worm", art = "bait-worm" }, { id = "shrimp", art = "bait-shrimp" } }
  eq(V.bait_art("shrimp", rows), "bait-shrimp")
  eq(V.bait_art("worm", rows), "bait-worm")
  eq(V.bait_art(nil, rows), nil)
  eq(V.bait_art("cupcake", rows), nil)
  eq(V.bait_art("shrimp", nil), nil)
end)

test("pondview: the reveal's fish cutout stays rounded at every card size", function()
  eq(V.reveal_cutout_radius(120, 1), 14)
  near(V.reveal_cutout_radius(120, 1.28), 17.92, 1e-9)
  eq(V.reveal_cutout_radius(20, 2), 10) -- never past half the plate
  eq(V.reveal_cutout_radius(0, 1), 0)
end)

test("pondview: reel reports wait out the window and retry like reel-report.ts", function()
  near(V.report_delay(10, 10.5), 1.4, 1e-9)
  eq(V.report_delay(10, 13), 0)
  near(V.landed_retry_delay("too_soon", 400, 0, 10, 11), 0.9, 1e-9)
  near(V.landed_retry_delay("too_soon", 400, 0, 10, 20), 0.08, 1e-9)
  near(V.landed_retry_delay("offline", 0, 1, 0, 0), 0.7, 1e-9)
  near(V.landed_retry_delay("x", 429, 0, 0, 0), 0.9, 1e-9)
  eq(V.landed_retry_delay("used_ticket", 400, 0, 0, 0), nil)
  eq(V.landed_retry_delay("offline", 0, 2, 0, 0), nil)
end)

test("pondview: badges", function()
  local b = V.badges({ is_new_variant = true, personal_best = true, trophy = true })
  eq(table.concat(b, ","), "NEW!,Personal best!,Trophy size")
end)

test("pondview: a member's tray at 390x844 (BaitTray.tsx in the compact panel)", function()
  local t = V.tray(390, 844, nil, { owns_net = true, summary_w = 119.1, action_h = 73 })
  box_near(t.panel, { 12, 705.8, 366, 130.2 }, 0.05, "panel"); box_near(t.bar, { 12, 705.8, 366, 34.2 }, 0.05, "bar")
  box_near(t.summary, { 24, 749, 119.1, 73 }, 0.05, "pouch"); box_near(t.toggle, { 153.1, 749, 139, 38 }, 0.05, "toggle")
  box_near(t.tools[2], { 224.1, 753, 64, 30 }, 0.05, "net tool"); box_near(t.action, { 302.1, 749, 63.9, 73 }, 0.05, "action")
  box_near(t.options, { 14, 598, 342, 136 }, 0.05, "options"); box_near(t.tiles[3], { 188, 610, 75, 62 }, 0.05, "berry tile")
  box_near(t.shot, { 26, 682, 318, 40 }, 0.05, "shot"); box_near(t.picker, { 12, 422.8, 366, 275 }, 0.05, "picker")
  -- "Keep fishing" wraps onto two lines and the panel grows (reel-bucket).
  box_near(V.tray(390, 844, nil, { owns_net = true, action_h = 95 }).panel, { 12, 683.8, 366, 152.2 }, 0.05, "grown panel")
  -- On a touch screen the web hides the bar while reeling, the body grows its 2 px top border upward and
  -- the meter drops by the bar's 34.2 px so the pond stays visible (museum.css is-touch.is-reeling). Web at
  -- 390x844: panel 12,738,366,98; meter top 630.2 = 738 - 8 - 99.8 (NEW 3).
  local r = V.tray(390, 844, "reel", { owns_net = true, action_h = 73, bar_hidden = true })
  eq(r.bar, nil)
  box_near(r.panel, { 12, 738, 366, 98 }, 0.05, "reeling panel"); box_near(r.meter, { 12, 630.2, 366, 99.8 }, 0.05, "reel meter")
  -- The desktop keeps the bar: the web's hide rule is is-touch only.
  box_near(V.tray(390, 844, "reel", { owns_net = true, action_h = 73 }).panel, { 12, 705.8, 366, 130.2 }, 0.05, "desktop reeling panel")
end)

test("pondview: the HUD chips wrap under the stamps (Hud.tsx)", function()
  local h = V.hud(390, true, 72, { 55, 122, 81 }, 48)
  box_near(h.stamps, { 104, 10, 72, 32 }, 0.05, "stamps"); box_near(h.chips[2], { 71, 50, 122, 24 }, 0.05, "wager chip")
  box_near(h.chips[3], { 10, 80, 81, 24 }, 0.05, "lucky chip wraps"); box_near(h.settings, { 146, 74, 232, 112.7 }, 0.05, "settings")
  box_near(V.hud(390, true, 72, { 55, 81 }).stamps, { 45, 10, 72, 32 }, 0.05, "stamps over two chips")
  -- The walked pond's chrome: a 32 px target on computers, 48 px on phones, 12 px in from the visible
  -- corner and 8 px apart (14 on phones), the gear at the corner and the close X beside it.
  box_near(h.gear, { 330, 12, 48, 48 }, 0.05, "gear target"); box_near(h.close, { 268, 12, 48, 48 }, 0.05, "close target")
  local big = V.hud(1920, true, 72, { 55, 81 })
  box_near(big.gear, { 1876, 12, 32, 32 }, 0.05, "desktop gear target")
  box_near(big.close, { 1836, 12, 32, 32 }, 0.05, "desktop close target")
  -- The page toolbar's pill (and the chat under it) owns the top-right corner: gear and X start below it.
  local under = V.hud(1920, true, 72, { 55, 81 }, 32, { corner = 140 })
  box_near(under.gear, { 1876, 148, 32, 32 }, 0.05, "gear under the toolbar corner")
  eq(under.close.y, 148); eq(under.settings.y, 148 + 32 + 14)
end)

test("pondview: a sideways phone keeps finger-sized targets", function()
  local h = V.hud(1205, true, 72, { 55, 122 }, 48)
  eq(h.gear.w, 48); eq(h.close.w, 48); near(h.settings.y, 74, 1e-9)
  local t = V.tray(1205, 557, nil, { owns_net = true, summary_w = 119.1, action_h = 95, big = true })
  eq(t.tools[1].h, 63); eq(t.tiles[1].h, 63); eq(t.shot.h, 63); eq(t.options.h, 158)
end)

test("pondview: words for a member, the net and a lost spot", function()
  local shrimp = { name = "Shrimp", pack = 5, cost = 2 }
  local l, s, h = V.words({ phase = "idle" }, "first", { must_buy = shrimp })
  eq(l .. "|" .. s .. "|" .. h, "Buy 5|2 stamps|Out of shrimp — tap it to buy 5 for 2 stamps")
  eq(select(2, V.words({ phase = "idle" }, "first", { net = { cooling = true } })), "Let the water settle")
  eq((V.words({ phase = "idle" }, "caught")), "Keep fishing")
  eq(select(3, V.words({ phase = "idle" }, "first", { unavailable = true })), "Another visitor is fishing here now.")
  eq(select(2, V.words({ phase = "idle" }, "first", { touch = false })), "Hold to charge")
end)

test("pondview: notices and lost copy (FishingView finishReel)", function()
  eq(V.notice_text("It got away", "You missed the hook window."), "It got away. You missed the hook window.")
  eq(V.notice_text("Snap! The line broke", "Let go when it pulls."), "Snap! The line broke. Let go when it pulls.")
  local m, n = V.lost_notice("missed", 1, nil, false); eq(m, "The big one got away — and your bait with it."); eq(n, "Your live bait is gone.")
  m, n = V.lost_notice("snap", 0, 20, true); eq(m, "Missed the call (−20)"); eq(n, "The chest sank with it.")
  m, n = V.lost_notice("escaped", 0, nil, true); eq(m, "The chest sank with it"); eq(n, "It got away")
end)

test("pondview: the reel status line (ReelMeter.tsx)", function()
  eq(V.reel_status({ run_active = true, tension = 0.5 }, true), "It’s running — let go!")
  eq(V.reel_status({ tension = 0.95 }, false), "Too tight — ease off")
  eq(V.reel_status({ tension = 0.0 }, false), "Slack — hold to pull")
  eq(V.reel_status({ tension = 0.5, treasure_revealed = true, treasure_grabbed = true }, false), "Chest grabbed!")
  eq(V.cast_status(0, true), "Tap in the gold")
end)

test("pondview: the bucket shows the last six fish in their spots", function()
  local kept = {}
  for i = 1, 8 do kept[i] = { species = "crab", variant = "normal", n = i } end
  local pile = V.bucket_pile(kept)
  eq(#pile, 6); eq(pile[1].fish.n, 3); eq(pile[1].x, 0.68); eq(pile[6].new, true); eq(pile[6].x, 0.32)
end)

test("pondview: reduced motion holds the float still (Water.tsx is-still)", function()
  local tip = { x = 0.2, y = 0.3 }
  local s = { phase = "bite", landing = { x = 0.6, y = 0.5 } }
  local a = V.bobber(s, tip, 1.7, true)
  local b = V.bobber(s, tip, 3.1, true)
  eq(a.x, b.x); eq(a.y, b.y)
  local m1 = V.bobber(s, tip, 1.7)
  local m2 = V.bobber(s, tip, 1.71)
  ok(m1.x ~= m2.x, "the bite jitters with motion on")
  s.phase = "waiting"
  eq(V.bobber(s, tip, 2.2, true).y, V.bobber(s, tip, 9.9, true).y)
end)

test("pond view: glints slide and swell, held at half strength when still", function()
  local x0, s0, a0 = V.glint(0)
  near(x0, -0.35, 1e-6); near(s0, 0.35, 1e-6); near(a0, 0, 1e-6)
  local x1, s1, a1 = V.glint(0.5)
  near(x1, 0, 1e-6); near(s1, 1, 1e-6); near(a1, 0.8, 1e-6)
  local _, _, a2 = V.glint(0.99)
  ok(a2 < 0.01, "faded out by the end")
  local xs, ss, as = V.glint(0.3, true)
  eq(xs, 0); eq(ss, 1); eq(as, 0.5)
  local n = 0
  local g = V.glints(function() n = n + 1; return 0.5 end)
  eq(#g, 8); near(g[1].x, 0.52, 1e-9)
end)

test("pond view: petals fall and turn, the score springs back, the line shakes on a run", function()
  local dx, dy, rot, a = V.petal(0.5)
  near(dx, 1, 1e-9); near(dy, 22, 1e-9); near(rot, 170, 1e-9); ok(a > 0.9)
  local _, dy2, rot2, a2 = V.petal(0.9999)
  ok(dy2 > 45 and rot2 > 349 and a2 < 0.01)
  near(V.score_pop(0), 1.6, 1e-6); eq(V.score_pop(0.6), 1); eq(V.score_pop(0.1, true), 1)
  ok(V.score_pop(0.25) < 1, "it overshoots")
  eq(V.line_shake(1, false), 0); eq(V.line_shake(1, true, true), 0)
  near(V.line_shake(0.055, true), 1.6, 1e-6)
end)


test("pondview: touch is a coarse pointer or a window no wider than tall", function()
  eq(V.touch_screen(1280, 720, false), false) -- mouse, landscape: press-hold-release / two quick clicks
  eq(V.touch_screen(390, 844, false), true)   -- narrow window: two taps, as the web's narrow
  eq(V.touch_screen(1280, 720, true), true)   -- a touch screen whatever its shape
  eq(V.touch_screen(390, 844, true), true)
end)

test("pondview: the fishing HUD's tappable corners sit inside the safe area", function()
  local safe = { left = 85.4, right = 85.4, top = 0 }
  local h = V.hud(1205, true, 72, { 55, 122 }, 48, safe)
  near(h.gear.x, 1205 - 12 - 48 - 85.4, 1e-9, "gear clears the right notch")
  near(h.close.x, h.gear.x - 48 - 14, 1e-9, "close follows the gear")
  ok(h.stamps.x >= 10 + 85.4, "stamps clear the left notch")
  -- No safe area (desktop): the original insets.
  local d = V.hud(1920, true, 72, { 55, 81 })
  near(d.gear.x, 1920 - 12 - 32, 1e-9)
  near(d.stamps.x, 45, 1e-9)
end)

test("pondview: a fish that got away names the shadow's size, and says so close only when the reel was nearly done", function()
  local m, n = V.got_away("escaped", "huge", 0.85)
  eq(m, "So close! A huge one got away"); eq(n, "Hold on a moment longer.")
  m, n = V.got_away("escaped", "big", 0.3)
  eq(m, "A big one got away"); eq(n, V.LOST.escaped[2])
  m = V.got_away("escaped", nil, V.NEAR); eq(m, "So close! It got away")
  m, n = V.got_away("snap", "small", 0.9); eq(m, "So close! The line snapped"); eq(n, "Let go when it pulls.")
  m, n = V.got_away("snap", "small", 0.2); eq(m, V.LOST.snap[1]); eq(n, V.LOST.snap[2])
  m, n = V.got_away("missed", "tiny", nil); eq(m, "A tiny one got away"); eq(n, V.LOST.missed[2])
  m, n = V.got_away("spooked", "huge", nil); eq(m, V.LOST.spooked[1]); eq(n, V.LOST.spooked[2])
  m, n = V.got_away(nil, nil, nil); eq(m, V.LOST.escaped[1]); eq(n, V.LOST.escaped[2])
end)

test("pondview: the server's lost notice keeps the near-miss words for a plain escape, and its own for bait, calls and chests", function()
  eq(V.lost_notice("escaped", 0, nil, false, "huge", 0.8), "So close! A huge one got away")
  eq(V.lost_notice("escaped", 0, nil, false), V.LOST.escaped[1], "unchanged without the reel's details")
  eq(V.lost_notice("escaped", 1, nil, false, "huge", 0.8), "The big one got away — and your bait with it.")
  eq(V.lost_notice("escaped", 0, 5, false, "huge", 0.8), "Missed the call (−5)")
  eq(V.lost_notice("escaped", 0, nil, true, "huge", 0.8), "The chest sank with it")
end)

test("each catch tier has its own sound, growing with rarity", function()
  eq(V.TIER_SFX.common, "pond-plink")
  eq(V.TIER_SFX.uncommon, "pond-chime2")
  eq(V.TIER_SFX.rare, "pond-chime3")
  eq(V.TIER_SFX.legendary, "pond-fanfare")
end)

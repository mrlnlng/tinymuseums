-- lua/pondview.lua against the web's fishing view, measured with getBoundingClientRect at 390x844 on a
-- phone held upright (touch): the world frame, the scenery on it and the bottom controls.
local V = require "lua.pondview"

local function box_near(got, want, tol, what)
  near(got.x, want[1], tol, what .. " x"); near(got.y, want[2], tol, what .. " y")
  near(got.w, want[3], tol, what .. " w"); near(got.h, want[4], tol, what .. " h")
end

test("pondview: the world frame on a phone held upright", function()
  box_near(V.world(390, 844, true), { -16.6, 262.3, 414.9, 280.2 }, 0.1, "world")
end)

test("pondview: the scenery on the world", function()
  local w = V.world(390, 844, true)
  box_near(V.box(w, V.BRIDGE), { 122.6, 353.1, 160.5, 71.2 }, 0.1, "bridge")
  box_near(V.box(w, V.LILY), { 211.5, 450.6, 81.3, 50.4 }, 0.3, "lily") -- it bobs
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
  eq(V.catch_of("blobfish", "prismatic").id, "deep-sashimi")
  eq(V.catch_of("nobody", "nothing").id, "star-snapper")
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

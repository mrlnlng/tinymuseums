local U = require "lua.odyssey_ui"

test("odyssey ui: the HUD keeps a floor on a phone held sideways, and is unchanged on a laptop", function()
  near(U.hud_scale(375 / 768, 667), 0.62, 1e-9)            -- iPhone SE sideways
  near(U.hud_scale(320 / 768, 568), 0.62, 1e-9)            -- iPhone 5 sideways
  near(U.hud_scale(280 / 768, 500), 500 / 900, 1e-9)       -- narrower still: as much as the width allows
  near(U.hud_scale(1280 / 1366, 1280), 1280 / 1366, 1e-9)  -- big windows keep the mock's scale
  near(U.hud_scale(720 / 768, 1280), 720 / 768, 1e-9)
end)

test("odyssey ui: the character follows the hull's size and place during the intro", function()
  local sea_hull, seat = { 100, 200, 400, 100 }, { 180, 120, 120, 140 }
  local same = U.seat_on_hull(seat, sea_hull, sea_hull)
  for i = 1, 4 do near(same[i], seat[i], 1e-9) end
  local r = U.seat_on_hull(seat, sea_hull, { 0, 300, 200, 50 }) -- the beach boat at half the size
  near(r[1], 40, 1e-9); near(r[2], 260, 1e-9); near(r[3], 60, 1e-9); near(r[4], 70, 1e-9)
  ok(r[3] / 200 == seat[3] / 400, "same share of the hull")
end)

test("odyssey ui: the game-over card ignores input for a moment", function()
  ok(U.card_ready(nil, 5))
  ok(not U.card_ready(10, 10)); ok(not U.card_ready(10, 10 + U.CARD_LOCK_S - 0.01))
  ok(U.card_ready(10, 10 + U.CARD_LOCK_S))
end)

test("odyssey ui: the steering hint names a finger or keys", function()
  ok(U.steer_hint(true):find("Swipe")); ok(U.steer_hint(false):find("keys"))
end)

test("odyssey ui: the HUD button pauses a run and is the way out everywhere else", function()
  eq(U.hud_button("playing", false), "pause")
  eq(U.hud_button("playing", true), "leave")
  for _, ph in ipairs({ "home", "intro", "game_over" }) do eq(U.hud_button(ph, false), "leave") end
end)

test("odyssey ui: the card's two buttons sit side by side, centred, without touching", function()
  local a, b = U.button_pair(500, 300, 0.5)
  near(a.w, U.PAIR.w * 0.5, 1e-9); near(b.w, a.w, 1e-9); near(a.y, b.y, 1e-9)
  ok(a.x + a.w < b.x, "a gap between them")
  near((a.x + b.x + b.w) / 2, 500, 1e-9)
  near(a.y + a.h / 2, 300, 1e-9)
end)

test("odyssey ui: the stamp words say how far the next stamp is, and when the run's cap is reached", function()
  eq(U.meter_label({ stamps = 3, to_next = 40 }), "Stamps 3 · next in 40")
  eq(U.meter_label({ stamps = 340, to_next = 7 }), "Stamps 340 · next in 7")
end)

test("odyssey ui: the result line is honest about stamps and says when the next one was close", function()
  eq(U.result_stamp_line(0, { to_next = 150 }, 150), "Every 150 points is a stamp.")
  eq(U.result_stamp_line(0, { to_next = 20 }, 150), "Just 20 points short of your first stamp!")
  eq(U.result_stamp_line(1, { to_next = 100 }, 150), "+1 stamp for your points")
  eq(U.result_stamp_line(4, { to_next = 12 }, 150), "+4 stamps for your points  ·  12 more for the next")
  eq(U.result_stamp_line(20, { to_next = 150 }, 150), "+20 stamps for your points")
end)

test("odyssey ui: the pause card says leaving still pays", function()
  eq(U.pause_line(0, 150), "Every 150 points is a stamp.")
  eq(U.pause_line(1, 150), "Leaving now still pays 1 stamp.")
  eq(U.pause_line(6, 150), "Leaving now still pays 6 stamps.")
end)

test("odyssey ui: the sea fits by height on 16:9 and wider, and by width sat on the bottom when narrower", function()
  local H = 2023
  -- 16:9 and wider: by height, no gap at the top (unchanged).
  local s, top = U.sea_fit(1920, 1080, H); near(s, 1080 / H, 1e-9); near(top, 0, 1e-9)
  s, top = U.sea_fit(2560, 1080, H); near(s, 1080 / H, 1e-9); near(top, 0, 1e-9)
  -- 4:3 and square: the view keeps a 16:9 window's width of sea ahead of the boat.
  for _, wh in ipairs({ { 1024, 768 }, { 900, 900 } }) do
    local w, h = wh[1], wh[2]
    s, top = U.sea_fit(w, h, H)
    near(w / s, H * 16 / 9, 1e-6, "a 16:9 window's width of sea")
    ok(top > 0); near(top + H * s, h, 1e-6, "the scene's bottom is the window's bottom")
  end
end)

test("odyssey ui: the game-over card's row is centred, fits the mock's width and leaves Share out where it cannot work", function()
  for share, n in pairs({ [true] = 4, [false] = 3 }) do
    local row = U.button_row(683, 700, 1, share)
    eq(#row, n)
    for i = 2, n do ok(row[i].x > row[i - 1].x + row[i - 1].w, "a gap") end
    near(row[1].x + row[n].x + row[n].w, 2 * 683, 1e-9)
    ok(row[1].x > 0 and row[n].x + row[n].w < 1366)
    eq(row[n].w, U.ROW.widths[4]) -- leaderboard stays last
  end
end)

test("odyssey ui: the handheld is for upright windows, and its screen and buttons fit without touching", function()
  for _, wh in ipairs({ { 667, 375 }, { 1366, 768 }, { 1024, 768 }, { 900, 900 } }) do eq(U.handheld(wh[1], wh[2]), nil) end
  for _, wh in ipairs({ { 390, 844 }, { 390, 664 }, { 375, 553 }, { 320, 480 }, { 430, 932 }, { 820, 1180 } }) do
    local safe = { top = 20, bottom = 20 }
    local c = U.handheld(wh[1], wh[2], safe)
    local s = c.screen
    ok(s.y >= 20 and s.x > 0 and s.x + s.w < wh[1] and s.h > s.w * 0.75, wh[1] .. " screen " .. s.w .. "x" .. s.h)
    ok(c.up.y > c.base and c.up.x > 0 and c.down.x + c.down.w < wh[1] and c.up.x + c.up.w < c.down.x)
    ok(c.up.w >= 90, "a button for a thumb")
    ok(c.pause.y > c.up.y + c.up.h and c.pause.y + c.pause.h < wh[2] - 20, "the pills are under them")
  end
end)

test("odyssey ui: the handheld signs each lane's nearest obstacle that is not on its screen yet", function()
  local objects = { { lane = 0, kind = "big_obstacle", x = 3000 }, { lane = 0, kind = "minor_obstacle", x = 2600 }, { lane = 1, kind = "loot", x = 2600 },
    { lane = 1, kind = "big_obstacle", x = 1000 }, { lane = 2, kind = "big_obstacle", x = 9000 } }
  local w = U.warnings(objects, 0, 263, 2433, 3596)
  eq(w[0], objects[2]); eq(w[1], nil); eq(w[2], nil)
end)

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

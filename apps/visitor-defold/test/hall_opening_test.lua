-- lua/hall_opening.lua against room.ts hallIsReady / opening.ts.
local O = require "lua.hall_opening"

test("hall opening: waits for fonts and the art in view, then gives up at five seconds", function()
  local function at(p)
    local o = { waited = 0, via_door = false, warm = false, fonts_ready = true, art = "ready" }
    for k, v in pairs(p) do o[k] = v end
    return O.ready(o)
  end
  eq(at({ fonts_ready = false, art = "ready" }), false)
  eq(at({ fonts_ready = true, art = "loading" }), false)
  eq(at({ fonts_ready = true, art = "pending" }), false)
  eq(at({ fonts_ready = true, art = "none" }), true)
  eq(at({ fonts_ready = true, art = "ready" }), true)
  eq(at({ waited = 5.01, fonts_ready = false, art = "loading" }), true)
  -- A cold arrival through a door keeps its cover for 2.8 s even when the art is ready.
  eq(at({ via_door = true, warm = false, waited = 2.79 }), false)
  eq(at({ via_door = true, warm = false, waited = 2.8 }), true)
  eq(at({ via_door = true, warm = true, waited = 0 }), true)
  eq(at({ via_door = true, warm = false, waited = 5.01, art = "loading" }), true)
end)

test("hall opening: the art in view, as scene.ts viewArt", function()
  eq(O.view_art(nil, 0, 4), "pending")
  eq(O.view_art({}, 0, 4), "none")
  eq(O.view_art({ { x = 9, w = 1, state = "loading" } }, 0, 4), "none") -- out of view
  eq(O.view_art({ { x = 2.4, w = 1, state = "loading" } }, 0, 4), "loading") -- its edge is in view
  eq(O.view_art({ { x = 1, w = 1, state = "loading" }, { x = -1, w = 1, state = "ready" } }, 0, 4), "ready")
  eq(O.view_art({ { x = 1, w = 1, state = "failed" } }, 0, 4), "none")
end)

test("hall opening: the curtain eases open and its note fades and pulses", function()
  eq(O.open_at(0), 0)
  eq(O.open_at(1.15), 1)
  ok(math.abs(O.open_at(0.575) - 0.5) < 1e-6, "symmetric at the middle")
  ok(O.open_at(0.2) < 0.05, "slow start: " .. O.open_at(0.2))
  eq(O.note_alpha(0.2, 0), 1)
  ok(math.abs(O.note_alpha(0.45, 0) - 0.35) < 1e-6)
  ok(math.abs(O.note_alpha(0.45 + 1.2, 0) - 0.75) < 1e-6)
  ok(math.abs(O.note_alpha(0.45 + 2.4, 0) - 0.35) < 1e-6)
  eq(O.note_alpha(5, 0.25), 0)
end)

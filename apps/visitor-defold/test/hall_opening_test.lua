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

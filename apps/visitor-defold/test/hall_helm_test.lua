local Helm = require "lua.hall_helm"

test("helm: a tap flies the helmet to the head, a tap on its stand flies it home; its stand is bare meanwhile (helm.ts)", function()
  local claims = {}
  local h = Helm.new({ taken = function() return false end, claim = function(stand, on) claims[#claims + 1] = stand .. tostring(on) end })
  local stand = { holds_helm = true, stand = 3, x = 10, y = 0.6, w = 0.8, h = 1.26 }
  eq(Helm.tap(h, { holds_helm = false }), false)
  eq(Helm.tap(h, stand), true); eq(h.carried.state, "to-bunny"); eq(Helm.bare(h), stand); eq(claims[1], "3true")
  local paw = { x = 12, y = 1, width = 0.5, rotation = 0, flip = -1 }
  for _ = 1, 60 do Helm.update(h, 1 / 60, paw, 7.8) end
  eq(Helm.worn(h), true)
  eq(Helm.tap(h, { holds_helm = true, stand = 7 }), true); eq(Helm.worn(h), true)
  eq(Helm.tap(h, stand), true)
  for _ = 1, 60 do Helm.update(h, 1 / 60, paw, 7.8) end
  eq(h.carried.state, "away"); eq(Helm.bare(h), nil); eq(claims[2], "3false")
  local home = Helm.home(stand)
  near(home.x, 10 + (370 / 821 - 0.5) * 0.8); near(home.width, 400 / 821 * 0.8)
end)

test("helm: someone else wearing it keeps it on its stand, and takes it back off our head", function()
  local taken = true
  local h = Helm.new({ taken = function() return taken end, claim = function() end })
  local stand = { holds_helm = true, stand = 0, x = 0, y = 0.6, w = 0.8, h = 1.26 }
  eq(Helm.tap(h, stand), true); eq(h.carried.state, "away")
  taken = false
  Helm.tap(h, stand)
  for _ = 1, 60 do Helm.update(h, 1 / 60, { x = 1, y = 1, width = 0.5, rotation = 0, flip = 1 }, 7.8) end
  eq(Helm.worn(h), true)
  taken = true
  Helm.update(h, 1 / 60, { x = 1, y = 1, width = 0.5, rotation = 0, flip = 1 }, 7.8)
  eq(h.carried.state, "back")
end)

-- lua/npc_talk.lua: every face has editable talk data, the staff is exactly the eleven who work here,
-- and each talk rotates through three lines.
local Talk = require "lua.npc_talk"
local Cast = require "lua.npc_cast"
local NpcHit = require "lua.npc_hit"

test("npc talk: every CAST id has a kind and enough short lines", function()
  for _, c in ipairs(Cast.CAST) do
    local t = Talk.TALK[c.id]
    ok(t, "no talk data for " .. c.id)
    ok(t.kind == "staff" or t.kind == "visitor", c.id .. " kind " .. tostring(t.kind))
    ok(#t.lines >= 6 and #t.lines <= 10, c.id .. " has " .. #t.lines .. " lines")
    for i, line in ipairs(t.lines) do
      ok(#line > 0, c.id .. " line " .. i .. " is empty")
      ok(#line <= 90, c.id .. " line " .. i .. " is " .. #line .. " chars")
      ok(not line:find("[\n\r]"), c.id .. " line " .. i .. " is one line")
    end
    if t.kind == "visitor" then ok(type(t.reason) == "string" and #t.reason > 0, c.id .. " needs a reason") end
    if t.kind == "staff" then ok(t.reason == nil, c.id .. " staff has no visitor reason") end
  end
end)

test("npc talk: the staff ids are exactly the eleven who work here", function()
  local staff = {}
  for id, t in pairs(Talk.TALK) do if t.kind == "staff" then staff[#staff + 1] = id end end
  table.sort(staff)
  eq(table.concat(staff, ","), "bram,bun,button,kip,moss,opal,percy,pip,sorrel,sprig,tuck")
  ok(Talk.staff("pip") and Talk.staff("bram") and Talk.staff("percy"))
  ok(Talk.staff("tuck") and Talk.staff("bun") and Talk.staff("sprig") and Talk.staff("button"))
  ok(Talk.staff("kip") and Talk.staff("sorrel") and Talk.staff("opal") and Talk.staff("moss"))
end)

test("npc talk: the new staff keep their names and the spec's idle lines", function()
  eq(Cast.member("bram").name, "Gus"); eq(Cast.member("bram").role, "Head bellhop")
  eq(Cast.member("bun").name, "Ochre"); eq(Cast.member("bun").role, "Paint seller")
  eq(Cast.member("button").name, "Juno"); eq(Cast.member("button").role, "Bellhop crew")
  eq(Cast.member("moss").name, "Wade"); eq(Cast.member("moss").role, "Pond keeper")
  local function has(id, line)
    for _, text in ipairs(Talk.TALK[id].lines) do if text == line then return true end end
    return false
  end
  ok(has("bram", "Welcome to Tiny Museum! Please, make yourself at home."))
  ok(has("bram", "Five-star service, coming right up!"))
  ok(has("bun", "Try mixing a few swatches! Two colours go in, one brand new colour comes out."))
  ok(has("button", "Tricky knot? Tiny screw? Leave it to Juno!"))
  ok(has("moss", "Step right up! Today's special: a boot. Slightly used. Very rare."))
  ok(has("moss", "Got fish? I've got stamps. Let's make a trade!"))
  ok(has("percy", "Signed, sealed, and only slightly pecked."))
end)

test("npc talk: three lines per talk, rotating without repeats until every line is heard", function()
  Talk.reset()
  local seen, first = {}, nil
  for round = 1, 3 do
    local lines = Talk.pick("bram")
    eq(#lines, 3)
    for i, line in ipairs(lines) do
      ok(not seen[line], "round " .. round .. " repeated " .. line)
      seen[line] = true
      if i == 1 and round == 1 then first = line end
    end
  end
  eq(#Talk.TALK.bram.lines, 9)
  local count = 0
  for _ in pairs(seen) do count = count + 1 end
  eq(count, 9, "a visitor hears every line before a repeat")
  eq(Talk.pick("bram")[1], first, "the fourth talk starts over")
end)

test("npc talk: rotation is remembered per NPC, not shared", function()
  Talk.reset()
  local pip1 = Talk.pick("pip")[1]
  Talk.pick("pip")
  local moss1 = Talk.pick("moss")[1]
  eq(moss1, Talk.TALK.moss.lines[1])
  ok(pip1 ~= Talk.pick("pip")[1], "pip moved on independently of moss")
end)

test("npc talk: the card and stub match the cast", function()
  Talk.reset()
  local kind, reason = Talk.card("bram")
  eq(kind, "staff")
  eq(reason, nil)
  kind, reason = Talk.card("moss")
  eq(kind, "staff")
  eq(reason, nil)
  for _, c in ipairs(Cast.CAST) do
    local n = Talk.number(c.id)
    eq(#n, 4, c.id .. " stub number")
    ok(tonumber(n) ~= nil)
    eq(Talk.number(c.id), n, "stable")
  end
  ok(Talk.date(0):match("^%u%u%u %d+$") ~= nil, Talk.date(0))
end)

test("npc hit: a face takes the tap inside its body box only", function()
  NpcHit.begin()
  NpcHit.add("bram", 100, 200, 100, 150)
  eq(NpcHit.pick(100, 200), "bram")
  eq(NpcHit.pick(100, 126.5), "bram")
  eq(NpcHit.pick(100, 126), nil)
  eq(NpcHit.pick(100 + 31, 200), "bram")
  eq(NpcHit.pick(100 + 32, 200), nil)
  NpcHit.add("moss", 120, 205, 100, 150)
  eq(NpcHit.pick(110, 205), "moss", "the later (nearer) face wins")
  NpcHit.add("pip", 300, 200, 100, 150, true)
  eq(NpcHit.pick(300, 200), nil, "a door guide keeps its own card")
end)

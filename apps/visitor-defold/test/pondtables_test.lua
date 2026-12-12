-- Ports pondgame/lib/tables.test.ts against lua/pondtables.lua, plus the guest roll (the same
-- mulberry32 rolls, via LuaJIT's bit).
local T = require "lua.pondtables"
local bit = require "bit"

local function imul(a, b)
  local ah, al = bit.rshift(a, 16), bit.band(a, 0xffff)
  local bh, bl = bit.rshift(b, 16), bit.band(b, 0xffff)
  return bit.tobit(al * bl + bit.lshift(bit.tobit(ah * bl + al * bh), 16))
end
local function u32(x) return x % 4294967296 end

local function seeded(seed)
  local state = seed
  return function()
    state = u32(state + 0x6d2b79f5)
    local t = bit.tobit(state)
    t = imul(bit.bxor(t, bit.rshift(t, 15)), bit.bor(t, 1))
    t = bit.bxor(t, bit.tobit(t + imul(bit.bxor(t, bit.rshift(t, 7)), bit.bor(t, 61))))
    return u32(bit.bxor(t, bit.rshift(t, 14))) / 4294967296
  end
end

local function same_map(actual, expected)
  for k, v in pairs(expected) do if actual[k] ~= v then return false end end
  for k in pairs(actual) do if expected[k] == nil then return false end end
  return true
end

local function shadow_core(roll, tier)
  local shadows = {
    common = { { 0.55, "tiny" }, { 0.9, "small" }, { 1, "big" } },
    uncommon = { { 0.5, "small" }, { 0.92, "big" }, { 1, "huge" } },
    rare = { { 0.6, "big" }, { 1, "huge" } },
    legendary = { { 1, "huge" } },
  }
  for _, entry in ipairs(shadows[tier]) do if roll < entry[1] then return entry[2] end end
  return shadows[tier][#shadows[tier]][2]
end

test("pondtables: the client species table matches core POND_SPECIES exactly", function()
  local expected = {
    { "star-snapper", "common", 45, 2, 22, 14, 40, 0 },
    { "crab", "uncommon", 33, 4, 18, 10, 34, 1 },
    { "puffer", "rare", 16, 8, 26, 15, 45, 2 },
    { "blobfish", "legendary", 6, 40, 35, 22, 60, 3 },
  }
  eq(#T.SPECIES, #expected)
  for i, row in ipairs(expected) do
    local species = T.SPECIES[i]
    eq(species.id, row[1]); eq(species.tier, row[2]); eq(species.weight, row[3])
    eq(species.base, row[4]); eq(species.median_cm, row[5]); eq(species.min_cm, row[6])
    eq(species.max_cm, row[7]); eq(species.fight, row[8])
  end
  local names = { "Star snapper", "Crab", "Pufferfish", "Sir Blobfish" }
  for i, name in ipairs(names) do eq(T.SPECIES[i].name, name) end
end)

test("pondtables: the client net price matches POND_NET_COST", function()
  eq(T.POND_NET_COST, 10)
end)

test("pondtables: the client bait table matches POND_BAIT_COST and POND_BAIT boosts", function()
  local expected = { { "worm", 0, 0 }, { "shrimp", 5, 20 }, { "berry", 5, 20 }, { "cupcake", 3, 40 } }
  eq(#T.BAIT, #expected)
  for i, row in ipairs(expected) do
    eq(T.BAIT[i].id, row[1]); eq(T.BAIT[i].pack, row[2]); eq(T.BAIT[i].cost, row[3])
  end
  local boosts = { worm = {}, shrimp = { crab = 3 }, berry = { puffer = 3 }, cupcake = { blobfish = 4 } }
  for _, bait in ipairs(T.BAIT) do ok(same_map(bait.boost, boosts[bait.id]), bait.id) end
end)

test("pondtables: the client variant table matches core odds, full-moon odds and multipliers", function()
  local multipliers = { normal = 1, shiny = 1.5, golden = 2, moonlit = 3, prismatic = 5 }
  for _, variant in ipairs(T.VARIANTS) do eq(variant.multiplier, multipliers[variant.id], variant.id) end
  local normal = {
    { "prismatic", 5, 1 / 60 },
    { "moonlit", 3, 0.04 },
    { "golden", 2, 0.1 },
    { "shiny", 1.5, 0.25 },
    { "normal", 1, 1 - 1 / 60 - 0.04 - 0.1 - 0.25 },
  }
  local full = {
    { "prismatic", 5, 1 / 60 },
    { "moonlit", 3, 0.08 },
    { "golden", 2, 0.1 },
    { "shiny", 1.5, 0.25 },
    { "normal", 1, 1 - 1 / 60 - 0.08 - 0.1 - 0.25 },
  }
  for _, pair in ipairs({ { normal, T.variant_odds(false, false) }, { full, T.variant_odds(false, true) } }) do
    eq(#pair[2], #pair[1])
    for i, row in ipairs(pair[1]) do
      eq(pair[2][i].variant, row[1]); eq(pair[2][i].multiplier, row[2])
      near(pair[2][i].probability, row[3], 1e-12)
    end
  end
  near(T.variant_odds(true, false)[4].probability, 0.5, 1e-12)
end)

test("pondtables: new grades are twice as likely and a dry spell ends in a Fine or better", function()
  local helped = T.variant_odds(false, false, { missing = { golden = true, normal = true } })
  near(helped[3].probability, 0.2, 1e-12)
  near(helped[4].probability, 0.25, 1e-12)
  local dry = T.variant_odds(false, false, { dry = true })
  eq(dry[5].probability, 0)
  local total = 0
  for _, row in ipairs(dry) do total = total + row.probability end
  near(total, 1, 1e-12)
  near(dry[4].probability / dry[3].probability, 2.5, 1e-9)
  for step = 0, 999 do ok(T.pick_variant(function() return step / 1000 end, false, false, { dry = true }) ~= "normal") end
  eq(T.pick_variant(function() return 1 end, false, false, { dry = true }), "shiny")

  local basic = { species = "crab", variant = "normal" }
  ok(not T.grade_dry({ basic, basic, basic }))
  ok(T.grade_dry({ basic, basic, basic, basic }))
  ok(not T.grade_dry({ { species = "crab", variant = "shiny" }, basic, basic, basic, basic }))
  local recent = {}
  for _ = 1, 6 do recent = T.remember_catch(recent, "crab", "normal") end
  eq(#recent, T.GRADE_DRY_SPELL)
  ok(T.grade_dry(recent))
  recent = T.remember_catch(recent, "puffer", "golden")
  eq(recent[1].species, "puffer"); ok(not T.grade_dry(recent))
end)

test("pondtables: the family landed twice running is half as likely, unless the bait asks for it", function()
  local snapper = { species = "star-snapper", variant = "normal" }
  eq(T.repeat_family({ snapper, snapper }), "star-snapper")
  eq(T.repeat_family({ snapper, { species = "crab", variant = "normal" } }), nil)
  eq(T.repeat_family({ snapper }), nil)
  local worm = T.species_weights("worm", "star-snapper")
  eq(worm[1].weight, 22.5); eq(worm[2].weight, 33)
  local shrimp = T.species_weights("shrimp", "crab")
  eq(shrimp[2].weight, 99)
  -- A guest who just landed two snappers sees fewer snappers over many casts.
  local random, plain, helped = seeded(9), 0, 0
  for _ = 1, 4000 do
    if T.pick_species("worm", random) == "star-snapper" then plain = plain + 1 end
    if T.pick_species("worm", random, "star-snapper") == "star-snapper" then helped = helped + 1 end
  end
  ok(helped < plain * 0.8, helped .. " vs " .. plain)
end)

test("pondtables: species weights and rolls follow the bait boosts", function()
  local function weights(bait)
    local out = {}
    for _, entry in ipairs(T.species_weights(bait)) do out[#out + 1] = entry.weight end
    return out
  end
  local expected = {
    { "worm", { 45, 33, 16, 6 } },
    { "shrimp", { 45, 99, 16, 6 } },
    { "berry", { 45, 33, 48, 6 } },
    { "cupcake", { 45, 33, 16, 24 } },
  }
  for _, row in ipairs(expected) do
    local actual = weights(row[1])
    for i, weight in ipairs(row[2]) do eq(actual[i], weight, row[1]) end
  end
  eq(T.pick_species("worm", function() return 0 end), "star-snapper")
  eq(T.pick_species("worm", function() return 0.999999 end), "blobfish")
end)

test("pondtables: guest worm casts stay varied and each tier is rarer than the one below", function()
  local random, counts, same, last = seeded(11), {}, 0, nil
  local casts = 20000
  for _ = 1, casts do
    local id = T.pick_species("worm", random)
    counts[id] = (counts[id] or 0) + 1
    if id == last then same = same + 1 end
    last = id
  end
  local share = function(id) return (counts[id] or 0) / casts end
  ok(share("star-snapper") < 0.5, "no fish is half the catches")
  ok(same / casts < 0.37, "two of a kind in a row stays near one cast in three")
  ok(share("star-snapper") > share("crab") and share("crab") > share("puffer") and share("puffer") > share("blobfish"))
  ok(share("blobfish") > 0.04 and share("blobfish") < 0.08, "the legendary stays rare")
end)

test("pondtables: sizes stay inside the species clamp and perfect casts raise them", function()
  local random = seeded(3)
  for _, species in ipairs(T.SPECIES) do
    for _ = 1, 200 do
      local size = T.roll_size(species.id, false, random)
      ok(size.size_cm >= species.min_cm and size.size_cm <= species.max_cm, species.id)
    end
  end
  local plain = T.roll_size("star-snapper", false, function() return 0.5 end)
  local perfect = T.roll_size("star-snapper", true, function() return 0.5 end)
  ok(perfect.size_cm > plain.size_cm)
end)

test("pondtables: catch stamps match core for the four rolls", function()
  local expected = {
    ["star-snapper"] = {
      normal = { 3, 3, 3, 4, 5, 8, 8 },
      shiny = { 4, 4, 5, 6, 8, 11, 11 },
      golden = { 5, 5, 6, 8, 10, 15, 15 },
      moonlit = { 8, 8, 9, 11, 15, 23, 23 },
      prismatic = { 13, 13, 16, 19, 25, 38, 38 },
    },
    ["crab"] = {
      normal = { 5, 5, 6, 8, 10, 15, 15 },
      shiny = { 8, 8, 9, 11, 15, 23, 23 },
      golden = { 10, 10, 13, 15, 20, 30, 30 },
      moonlit = { 15, 15, 19, 23, 30, 45, 45 },
      prismatic = { 25, 25, 31, 38, 50, 75, 75 },
    },
    ["puffer"] = {
      normal = { 10, 10, 13, 15, 20, 30, 30 },
      shiny = { 15, 15, 19, 23, 30, 45, 45 },
      golden = { 20, 20, 25, 30, 40, 60, 60 },
      moonlit = { 30, 30, 38, 45, 60, 90, 90 },
      prismatic = { 50, 50, 63, 75, 100, 151, 151 },
    },
    ["blobfish"] = {
      normal = { 50, 50, 63, 75, 100, 151, 151 },
      shiny = { 75, 75, 94, 113, 151, 226, 226 },
      golden = { 100, 100, 125, 151, 201, 301, 301 },
      moonlit = { 151, 151, 188, 226, 301, 452, 452 },
      prismatic = { 251, 251, 314, 376, 502, 753, 753 },
    },
  }
  local streaks = { 0, 1, 2, 3, 4, 5, 8 }
  for _, species in ipairs(T.SPECIES) do
    local size_cm = species.median_cm * 1.12
    for _, variant in ipairs(T.VARIANTS) do
      for i, streak in ipairs(streaks) do
        local result = T.catch_stamps(species.id, size_cm, variant.id, streak)
        local legacy = expected[species.id][variant.id][i]
        eq(result.stamps, math.max(1, math.floor(legacy / 10)), species.id .. " " .. variant.id .. " " .. streak)
        eq(result.breakdown.base, species.base)
        eq(result.breakdown.variant, variant.multiplier)
        eq(result.breakdown.streak, T.streak_multiplier(streak))
        near(result.breakdown.size, (size_cm / species.median_cm) ^ 2, 1e-15)
      end
    end
  end
end)

test("pondtables: shadows, nibbles and treasure follow the contract distributions", function()
  local random = seeded(21)
  for _, species in ipairs(T.SPECIES) do
    for _ = 1, 100 do
      local roll = random()
      eq(T.shadow_for(function() return roll end, species.tier), shadow_core(roll, species.tier), species.id)
    end
  end
  eq(T.shadow_for(function() return 0.999 end, "legendary"), "huge")
  local nibbles = { 0, 0.25, 0.5, 0.75, 0.99 }
  local expected_nibbles = { 0, 1, 2, 3, 3 }
  for i, roll in ipairs(nibbles) do eq(T.nibbles_for(function() return roll end), expected_nibbles[i]) end
  eq(T.treasure_for(function() return 0.19 end), true)
  eq(T.treasure_for(function() return 0.2 end), false)
  local stamps = T.treasure_loot(function() return 0.1 end, function() return 0.5 end)
  eq(stamps.kind, "stamps"); eq(stamps.stamps, 2)
  local bait = T.treasure_loot(function() return 0.9 end, function() return 0.9 end)
  eq(bait.kind, "bait"); eq(bait.bait, "berry"); eq(bait.count, 5)
  local charm = T.treasure_loot(function() return 0.99 end, function() return 0 end)
  eq(charm.kind, "charm"); eq(charm.casts, 5)
  local tire = T.treasure_loot(function() return 0.05 end, function() return 0.05 end)
  eq(tire.kind, "junk"); eq(tire.junk, "old-tire")
  eq(T.treasure_loot(function() return 0.05 end, function() return 0.3 end).junk, "boot")
  eq(T.treasure_loot(function() return 0.05 end, function() return 0.7 end).junk, "tin-can")
  eq(T.SPECIES_BY_ID.puffer.fight, 2)
  eq(T.BAIT_BY_ID.cupcake.cost, 40)
  eq(T.VARIANT_BY_ID.prismatic.multiplier, 5)
end)

test("pondtables: labels and id guards cover the rest of the table exports", function()
  eq(T.treasure_label(nil), nil)
  eq(T.treasure_label({ kind = "stamps", stamps = 2 }), "2 stamps")
  eq(T.treasure_label({ kind = "bait", bait = "berry", count = 5 }), "5 berry")
  eq(T.treasure_label({ kind = "charm", casts = 5 }), "Lucky charm (5 casts)")
  eq(T.treasure_label({ kind = "junk", junk = "boot" }), "Old boot")
  eq(T.treasure_label({ kind = "junk", junk = "tin-can" }), "Tin can")
  eq(T.treasure_label({ kind = "junk", junk = "old-tire" }), "Old tire")
  eq(T.TREASURE_JUNK["old-tire"].art, "junk-old-tire")
  ok(T.is_fish_id("puffer")); ok(not T.is_fish_id("nope")); ok(not T.is_fish_id(nil))
  ok(T.is_bait_id("cupcake")); ok(not T.is_bait_id("nope"))
  ok(T.is_fish_variant("prismatic")); ok(not T.is_fish_variant("nope"))
end)

test("pondtables: guest debug tokens pick the species, variant and trophy", function()
  local roll = T.roll_guest({ bait = "worm", perfect_cast = false, streak = 0,
    debug = { legendary = true, prismatic = true, trophy = true }, random = seeded(1) })
  eq(roll.species, "blobfish"); eq(roll.tier, "legendary"); eq(roll.variant, "prismatic")
  eq(roll.trophy, true); eq(roll.size_cm, math.floor(35 * 1.7 * 10 + 0.5) / 10)
  eq(roll.fight, 3); eq(roll.shadow, "huge")
  eq(roll.breakdown.base, 40); eq(roll.breakdown.variant, 5); eq(roll.breakdown.streak, 1)
  ok(roll.nibbles >= 0 and roll.nibbles <= 3)
  ok(type(roll.treasure) == "boolean")
end)

test("pondtables: a guest roll uses bait, the streak, and the returned fields", function()
  local roll = T.roll_guest({ bait = "cupcake", perfect_cast = true, streak = 3, random = seeded(2) })
  local species = T.SPECIES_BY_ID[roll.species]
  eq(roll.tier, species.tier); eq(roll.fight, species.fight)
  eq(roll.breakdown.base, species.base); eq(roll.breakdown.streak, 2)
  ok(roll.size_cm >= species.min_cm and roll.size_cm <= species.max_cm)
  ok(roll.shadow == "tiny" or roll.shadow == "small" or roll.shadow == "big" or roll.shadow == "huge")
  ok(roll.nibbles >= 0 and roll.nibbles <= 3)
  local bait = T.guest_treasure(function() return 0.9 end, function() return 0.9 end)
  eq(bait.kind, "bait"); eq(bait.bait, "berry"); eq(bait.count, 5)
end)

test("pondtables: a guest's visit keeps catches varied", function()
  local random, recent, journal = seeded(5), {}, {}
  local same, basics_run, longest_basics, cells = 0, 0, 0, 0
  local last
  for _ = 1, 2000 do
    local roll = T.roll_guest({ bait = "worm", streak = 0, recent = recent, journal = journal, random = random })
    local key = roll.species .. ":" .. roll.variant
    if key == last then same = same + 1 end
    last = key
    basics_run = roll.variant == "normal" and basics_run + 1 or 0
    if basics_run > longest_basics then longest_basics = basics_run end
    journal[roll.species] = journal[roll.species] or {}
    if not journal[roll.species][roll.variant] then cells = cells + 1 end
    journal[roll.species][roll.variant] = true
    recent = T.remember_catch(recent, roll.species, roll.variant)
  end
  ok(same < 2000 * 0.16, "same picture " .. same)
  ok(longest_basics <= T.GRADE_DRY_SPELL, "basic run " .. longest_basics)
  eq(cells, 20)
end)

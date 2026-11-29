-- Ports apps/web/src/features/pondgame/lib/tables.ts and the guest roll of guest.ts: the pure pond
-- tables, catch math and guest rolls. random() is math.random unless given.
local M = {}

M.POND_NET_COST = 100
M.POND_SIGMA = 0.18
M.POND_TROPHY_Z = 2.326

local function clamp01(v) return math.max(0, math.min(0.999999, v)) end
local function round(v) return math.floor(v + 0.5) end

M.SPECIES = {
  { id = "star-snapper", name = "Star snapper", art = "pond/fish-star-snapper", tier = "common",
    weight = 63, pearls = 2, median_cm = 22, min_cm = 14, max_cm = 40, fight = 0 },
  { id = "crab", name = "Crab", art = "pond/fish-crab", tier = "uncommon",
    weight = 28, pearls = 4, median_cm = 18, min_cm = 10, max_cm = 34, fight = 1 },
  { id = "puffer", name = "Pufferfish", art = "pond/fish-puffer", tier = "rare",
    weight = 6, pearls = 8, median_cm = 26, min_cm = 15, max_cm = 45, fight = 2 },
  { id = "blobfish", name = "Sir Blobfish", art = "pond/fish-blobfish", tier = "legendary",
    weight = 3, pearls = 40, median_cm = 35, min_cm = 22, max_cm = 60, fight = 3 },
}

M.SPECIES_BY_ID = {}
for _, species in ipairs(M.SPECIES) do M.SPECIES_BY_ID[species.id] = species end

M.TIER_LABEL = { common = "Common", uncommon = "Uncommon", rare = "Rare", legendary = "Legendary" }
M.TIER_RANK = { common = 0, uncommon = 1, rare = 2, legendary = 3 }

M.VARIANTS = {
  { id = "normal", label = "Basic", odds = 1, full_moon_odds = 1, multiplier = 1 },
  { id = "shiny", label = "Fine", odds = 1 / 40, full_moon_odds = 1 / 40, multiplier = 2 },
  { id = "golden", label = "Premium", odds = 1 / 200, full_moon_odds = 1 / 200, multiplier = 5 },
  { id = "moonlit", label = "Masterpiece", odds = 1 / 600, full_moon_odds = 1 / 150, multiplier = 10 },
  { id = "prismatic", label = "Sashimi grade", odds = 1 / 2500, full_moon_odds = 1 / 2500, multiplier = 25 },
}

M.VARIANT_BY_ID = {}
for _, variant in ipairs(M.VARIANTS) do M.VARIANT_BY_ID[variant.id] = variant end

local RARE_ROLL_ORDER = { "prismatic", "moonlit", "golden", "shiny" }

M.BAIT = {
  { id = "worm", name = "Worm", glyph = "\240\159\170\177", pack = 0, cost = 0, boost = {} },
  { id = "shrimp", name = "Shrimp", glyph = "\240\159\166\144", pack = 5, cost = 20, boost = { crab = 3 } },
  { id = "berry", name = "Berry", glyph = "\240\159\171\144", pack = 5, cost = 20, boost = { puffer = 3 } },
  { id = "cupcake", name = "Cupcake", glyph = "\240\159\167\129", pack = 3, cost = 40, boost = { blobfish = 4 } },
}

M.BAIT_BY_ID = {}
for _, bait in ipairs(M.BAIT) do M.BAIT_BY_ID[bait.id] = bait end

function M.variant_odds(lucky, full_moon)
  local scale = lucky and 3 or 1
  local remaining = 1
  local rows = {}
  for _, id in ipairs(RARE_ROLL_ORDER) do
    local variant = M.VARIANT_BY_ID[id]
    local odds = full_moon and id == "moonlit" and variant.full_moon_odds or variant.odds
    local probability = math.min(remaining, odds * scale)
    rows[#rows + 1] = { variant = id, multiplier = variant.multiplier, probability = probability }
    remaining = remaining - probability
  end
  rows[#rows + 1] = { variant = "normal", multiplier = 1, probability = remaining }
  return rows
end

function M.pick_variant(random, lucky, full_moon)
  local at = clamp01((random or math.random)())
  for _, row in ipairs(M.variant_odds(lucky, full_moon)) do
    if at < row.probability then return row.variant end
    at = at - row.probability
  end
  return "normal"
end

function M.species_weights(bait)
  local boost = M.BAIT_BY_ID[bait or "worm"].boost
  local weights = {}
  for _, species in ipairs(M.SPECIES) do
    weights[#weights + 1] = { id = species.id, weight = species.weight * (boost[species.id] or 1) }
  end
  return weights
end

function M.pick_species(bait, random)
  local weights = M.species_weights(bait)
  local total = 0
  for _, entry in ipairs(weights) do total = total + entry.weight end
  local at = clamp01((random or math.random)()) * total
  for _, entry in ipairs(weights) do
    if at < entry.weight then return entry.id end
    at = at - entry.weight
  end
  return weights[#weights].id
end

local function gaussian(random)
  local first = math.max(1e-9, math.min(1 - 1e-9, random()))
  local second = random()
  return math.sqrt(-2 * math.log(first)) * math.cos(2 * math.pi * second)
end

function M.roll_size(species_id, perfect_cast, random)
  local species = M.SPECIES_BY_ID[species_id]
  local z = gaussian(random or math.random)
  local raw = species.median_cm * math.exp(M.POND_SIGMA * z) * (perfect_cast and 1.1 or 1)
  local size_cm = round(math.min(species.max_cm, math.max(species.min_cm, raw)) * 10) / 10
  return { size_cm = size_cm, z = z, trophy = z > M.POND_TROPHY_Z }
end

function M.streak_multiplier(streak)
  if streak >= 5 then return 3 end
  if streak == 4 then return 2 end
  if streak == 3 then return 1.5 end
  if streak == 2 then return 1.25 end
  return 1
end

function M.catch_pearls(species_id, size_cm, variant, streak)
  local species = M.SPECIES_BY_ID[species_id]
  local size = (size_cm / species.median_cm) ^ 2
  local variant_factor = M.VARIANT_BY_ID[variant].multiplier
  local streak_factor = M.streak_multiplier(streak or 0)
  local pearls = math.max(1, round(species.pearls * size * variant_factor * streak_factor))
  return { pearls = pearls, breakdown = { base = species.pearls, size = size, variant = variant_factor,
    streak = streak_factor } }
end

local SHADOWS = {
  common = { { 0.55, "tiny" }, { 0.9, "small" }, { 1, "big" } },
  uncommon = { { 0.5, "small" }, { 0.92, "big" }, { 1, "huge" } },
  rare = { { 0.6, "big" }, { 1, "huge" } },
  legendary = { { 1, "huge" } },
}

function M.shadow_for(random, tier)
  local roll = clamp01((random or math.random)())
  for _, entry in ipairs(SHADOWS[tier]) do
    if roll < entry[1] then return entry[2] end
  end
  return SHADOWS[tier][#SHADOWS[tier]][2]
end

function M.nibbles_for(random)
  return math.max(0, math.min(3, math.floor(clamp01((random or math.random)()) * 4)))
end

function M.treasure_for(random)
  return clamp01((random or math.random)()) < 0.2
end

function M.treasure_loot(random, detail)
  local r, d = random or math.random, detail or math.random
  local bucket = clamp01(r())
  if bucket < 0.8 then
    return { kind = "pearls", pearls = 10 + math.floor(clamp01(d()) * 31) }
  end
  if bucket < 0.95 then
    local bait = d() < 0.5 and "shrimp" or "berry"
    return { kind = "bait", bait = bait, count = M.BAIT_BY_ID[bait].pack }
  end
  return { kind = "charm", casts = 5 }
end

function M.treasure_label(treasure)
  if not treasure then return nil end
  if treasure.kind == "pearls" then return treasure.pearls .. " pearls" end
  if treasure.kind == "bait" then
    return treasure.count .. " " .. string.lower(M.BAIT_BY_ID[treasure.bait].name)
  end
  return "Lucky charm (" .. treasure.casts .. " casts)"
end

function M.is_fish_id(value)
  return type(value) == "string" and M.SPECIES_BY_ID[value] ~= nil
end

function M.is_bait_id(value)
  return type(value) == "string" and M.BAIT_BY_ID[value] ~= nil
end

function M.is_fish_variant(value)
  return type(value) == "string" and M.VARIANT_BY_ID[value] ~= nil
end

local function debug_has(debug, token)
  return debug ~= nil and debug[token] ~= nil and debug[token] ~= false
end

local function debug_species(debug)
  if debug_has(debug, "legendary") or debug_has(debug, "blobfish") then return "blobfish" end
  if debug_has(debug, "rare") or debug_has(debug, "puffer") then return "puffer" end
  if debug_has(debug, "uncommon") or debug_has(debug, "crab") then return "crab" end
  if debug_has(debug, "common") or debug_has(debug, "snapper") then return "star-snapper" end
  return nil
end

local function debug_variant(debug)
  for _, variant in ipairs({ "prismatic", "moonlit", "golden", "shiny", "normal" }) do
    if debug_has(debug, variant) then return variant end
  end
  return nil
end

function M.roll_guest(opts)
  local o = opts or {}
  local random = o.random or math.random
  local species_id = debug_species(o.debug) or M.pick_species(o.bait, random)
  local species = M.SPECIES_BY_ID[species_id]
  local variant = debug_variant(o.debug) or M.pick_variant(random, false, false)
  local size = M.roll_size(species_id, o.perfect_cast, random)
  if debug_has(o.debug, "trophy") then
    size = { size_cm = round(species.median_cm * 1.7 * 10) / 10, z = size.z, trophy = true }
  end
  local catch = M.catch_pearls(species_id, size.size_cm, variant, (o.streak or 0) + 1)
  return { species = species_id, tier = species.tier, variant = variant, size_cm = size.size_cm,
    trophy = size.trophy, fight = species.fight, shadow = M.shadow_for(random, species.tier),
    nibbles = M.nibbles_for(random), treasure = M.treasure_for(random), pearls = catch.pearls,
    breakdown = catch.breakdown }
end

function M.guest_treasure(random, detail)
  return M.treasure_loot(random or math.random, detail or math.random)
end

return M

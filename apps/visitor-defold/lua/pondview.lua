-- The fishing view's geometry (pondgame Water.tsx and pond-only.css), in CSS pixels with y down, as the
-- web lays it out; main/pond/fishing.gui_script flips y for the GUI. World points are fractions of the
-- painting's box (the "world"). No Defold calls.
local G = require "lua.pondgame"
local M = {}

M.ASPECT = 2995 / 2023
M.STAGE = { w = 1668 * M.ASPECT, h = 1668 }
local SPRITE = { w = 380, h = 552 }
local PAW = { x = 350, y = 238 }
M.POSE = { right = 0.207, bottom = 0.82, height = 0.3, rod_length = 640 }
M.ROD = { w = 1510, h = 862, grip = { x = 0.11258278145695365, y = 0.7888631090487239 }, tip = { x = 0.9973509933774835, y = 0.04524361948955916 } }
M.BRIDGE = { x = 0.335559265442404, y = 0.32427088482451805, w = 0.38697829716193655, h = 0.2540781018289669 }
M.LILY = { x = 0.5499165275459098, y = 0.671280276816609, w = 0.1959933222036728, h = 0.17993079584775087 }
M.SPARKLES = { x = 0.05876460767946578, y = 0.3440434997528423, w = 0.73889816360601, h = 0.2624814631735047 }
M.BUCKET = { x = 0.9, bottom = 0.865, height = 0.2, aspect = 777 / 774 }
M.CONTROLS = 124
-- Water.tsx SIGN_STYLE / SCORE_STYLE: the pond's name hangs over the bridge, the tally staked beside it.
local SIGN_W, SIGN_ASPECT, SCORE_W, SCORE_ASPECT = 0.25, 1366 / 1156, 0.14, 922 / 1070
M.SIGN = { x = M.BRIDGE.x + M.BRIDGE.w / 2 - SIGN_W / 2, w = SIGN_W, h = SIGN_W / SIGN_ASPECT * M.ASPECT }
M.SIGN.y = M.BRIDGE.y + 0.01 - M.SIGN.h
M.SCORE = { x = M.BRIDGE.x + M.BRIDGE.w + 0.004, w = SCORE_W, h = SCORE_W / SCORE_ASPECT * M.ASPECT }
M.SCORE.y = M.BRIDGE.y + M.BRIDGE.h + 0.012 - M.SCORE.h

function M.bucket_box()
  local b = M.BUCKET
  local w = b.height * b.aspect / M.ASPECT
  return { x = b.x - w / 2, y = b.bottom - b.height, w = w, h = b.height }
end

-- .pond-world: a phone held upright (pointer: coarse, portrait) crops to the action; elsewhere the frame
-- fits the screen above the controls.
function M.world(W, H, portrait_touch)
  local a = M.ASPECT
  local frame_w, shift
  if portrait_touch then
    frame_w = W / 0.94 * 1.2
    shift = frame_w / 1.2 * -0.02
  else
    frame_w = math.min(W, H * 1.2 * a, (H - M.CONTROLS) / 0.8 * 1.2 * a)
    shift = frame_w / 1.2 * 0.11
  end
  local frame_h = frame_w / (1.2 * a)
  local frame_top = math.min((H - frame_h) * 0.5, H - M.CONTROLS - frame_h * 0.8)
  local w = frame_w / 1.2
  return { x = W - w - shift, y = frame_top - frame_h * 0.07, w = w, h = w / a }
end

-- A world fraction box onto the screen.
function M.box(world, b)
  return { x = world.x + b.x * world.w, y = world.y + b.y * world.h, w = b.w * world.w, h = b.h * world.h }
end
function M.point(world, p) return world.x + p.x * world.w, world.y + p.y * world.h end

function M.bunny_box()
  local P = M.POSE
  local w = P.height * (M.STAGE.h / M.STAGE.w) * (SPRITE.w / SPRITE.h)
  return { x = P.right - w, y = P.bottom - P.height, w = w, h = P.height }
end

-- The paw, in stage units (1668 tall).
function M.paw()
  local b = M.bunny_box()
  return (b.x + PAW.x / SPRITE.w * b.w) * M.STAGE.w, (b.y + PAW.y / SPRITE.h * b.h) * M.STAGE.h
end

-- How far the rod leans back from level, in degrees, for the moment in the cast.
function M.rod_angle(phase, power, flight, tension)
  local rest = 28
  if phase == "charging" then return rest + 30 * power end
  if phase == "flying" then return rest + 30 * power * (1 - flight) ^ 2 - 12 * math.sin(math.pi * flight) end
  if phase == "reeling" then return rest - 7 * tension end
  if phase == "bite" then return rest - 4 end
  return rest
end

local R = M.ROD
local GRIP = { x = R.grip.x * R.w, y = R.grip.y * R.h }
local TIP = { x = R.tip.x * R.w, y = R.tip.y * R.h }
local REACH = math.sqrt((TIP.x - GRIP.x) ^ 2 + (TIP.y - GRIP.y) ^ 2)
M.ROD_DRAWN = math.deg(math.atan2(GRIP.y - TIP.y, TIP.x - GRIP.x))

-- The rod image: its box (world fractions, before turning), the grip as a fraction of it (the pivot), the
-- clockwise turn in degrees, and the tip (world fractions).
function M.rod(lean)
  local px, py = M.paw()
  local scale = M.POSE.rod_length / REACH
  local rad = math.rad(lean)
  return {
    x = (px - GRIP.x * scale) / M.STAGE.w, y = (py - GRIP.y * scale) / M.STAGE.h,
    w = R.w * scale / M.STAGE.w, h = R.h * scale / M.STAGE.h,
    pivot = R.grip, turn = M.ROD_DRAWN - lean,
    tip = { x = (px + math.cos(rad) * M.POSE.rod_length) / M.STAGE.w, y = (py - math.sin(rad) * M.POSE.rod_length) / M.STAGE.h },
  }
end

local function ease_out(t) return 1 - (1 - t) ^ 3 end

-- Where the float sits: s is the fishing state, time a clock in seconds (for the bob).
function M.bobber(s, tip, time)
  local progress = s.reel and s.reel.progress or 0
  local rest = { x = s.landing.x - progress * 0.2, y = s.landing.y + progress * 0.012 }
  local flight = s.phase == "flying" and math.min(1, s.elapsed / G.FLIGHT_SECONDS) or 1
  if s.phase == "flying" then
    local e = ease_out(flight)
    return { x = tip.x + (s.landing.x - tip.x) * e, y = tip.y + (s.landing.y - tip.y) * e - 0.12 * math.sin(math.pi * math.min(1, flight * 1.05)) }, rest
  end
  if s.phase == "waiting" then return { x = rest.x, y = rest.y + math.sin(time * 2.3) * 0.0018 + (s.nibble_active and 0.006 or 0) }, rest end
  if s.phase == "bite" then return { x = rest.x + math.sin(time * 40) * 0.0015, y = rest.y + 0.009 }, rest end
  if s.phase == "reeling" and s.reel and s.reel.run_active then
    return { x = rest.x + math.sin(time * 28) * 0.003 * s.reel.run_direction, y = rest.y }, rest
  end
  return rest, rest
end

-- The line from the rod tip to the float: a quadratic curve sagging by slack, in stage units.
function M.line(phase, tension, tip, bob)
  local tx, ty = tip.x * M.STAGE.w, tip.y * M.STAGE.h
  local ex, ey = bob.x * M.STAGE.w, bob.y * M.STAGE.h
  local span = math.sqrt((ex - tx) ^ 2 + (ey - ty) ^ 2)
  local slack = phase == "flying" and 0.14 or phase == "reeling" and 0.06 * (1 - tension) or phase == "bite" and 0.02 or 0.07
  return { x = tx / M.STAGE.w, y = ty / M.STAGE.h }, { x = (tx + ex) / 2 / M.STAGE.w, y = ((ty + ey) / 2 + span * slack) / M.STAGE.h }, bob
end

function M.line_colour(tension)
  local t = math.max(0, math.min(1, (tension - 0.45) / 0.45))
  local function mix(a, b) return (a + (b - a) * t) / 255 end
  return mix(244, 255), mix(250, 92), mix(248, 70)
end

-- The controls, measured from the web at 390x844: the bottom panel, its hint bar, the action button and
-- the cast or reel meter above it. meter: "cast", "reel" or nil (the hint bar shows only without one).
function M.controls(W, H, meter)
  local px = 12
  local pw = W - 24
  local bottom = H - 8
  local panel = meter and { x = px, y = bottom - 93, w = pw, h = 93 } or { x = px, y = bottom - 125.2, w = pw, h = 125.2 }
  local out = { panel = panel }
  if not meter then out.bar = { x = px, y = panel.y, w = pw, h = 34.2 } end
  out.action = { x = px + 12, y = bottom - 82, w = pw - 24, h = 68 }
  if meter == "cast" then
    out.meter = { x = px, y = panel.y - 8 - 70.8, w = pw, h = 70.8 }
  elseif meter == "reel" then
    out.meter = { x = px, y = panel.y - 8 - 99.8, w = pw, h = 99.8 }
  end
  if out.meter then
    local m = out.meter
    out.head_y = m.y + 10
    out.track = { x = m.x + 14, y = m.y + 33.8, w = m.w - 28, h = 26 }
    out.haul = { x = m.x + 20, y = m.y + 75.8, w = m.w - 64, h = 6 }
  end
  return out
end

-- The action button's words (FishingView.tsx action/hint), for a touch screen.
local IDLE = { first = { "Cast", "Tap to start", "Tap anywhere to cast" }, again = { "Cast again", "Tap to cast again", "Tap anywhere to cast again" },
  caught = { "Cast again", "Tap to cast again", "Nice! Tap to cast again" } }
function M.words(s, stage)
  local p = s.phase
  if p == "idle" then local w = IDLE[stage or "first"] or IDLE.first return w[1], w[2], w[3] end
  if p == "charging" then return "Tap!", "In the gold zone", "A Perfect cast hooks bigger fish" end
  if p == "flying" then return "Casting…", "Wait for it", "Here it goes…" end
  if p == "waiting" then
    return s.nibble_active and "Wait…" or "Wait", "For the bite", s.nibble_active and "Just a nibble — wait for it…" or "Watch the bobber…"
  end
  if p == "bite" then return "Hook!", "Tap now", "It’s biting — tap anywhere!" end
  if p == "reeling" then return "Reel", "Hold anywhere", "Hold anywhere to pull it in · let go when it pulls" end
  if p == "landing" then return "Landing…", "The line is coming in", "Almost in…" end
  if p == "reveal" then return "Caught!", "Tap the card", "Tap to keep your catch" end
  local w = IDLE.again
  return w[1], w[2], w[3]
end

-- The action button's colour and its darker bottom edge, per phase (pond-only.css .pond-action.is-*).
function M.action_colour(s)
  if s.phase == "bite" then return 0xe3a03a, 0xb0741c end
  if s.phase == "reeling" then return 0x4f9a3c, 0x2f6a22 end
  if s.phase == "charging" and G.is_perfect_power(s.power) then return 0xd8336a, 0x8e1438 end
  return 0xc22252, 0x8e1438
end

M.LOST = {
  spooked = { "Too early — it got spooked", "Tap only when the bobber plunges." },
  missed = { "It got away", "You missed the hook window." },
  snap = { "Snap! The line broke", "Let go when it pulls." },
  escaped = { "It got away", "Hold on, but let go when it pulls." },
}

M.CAST_ERRORS = {
  no_bait = "You’re out of that bait.", insufficient = "Not enough pearls for that.", wager_cap = "That wager is over today’s cap.",
  no_chain = "There is no live-bait chain to use.", invalid_bait = "That bait is not available.",
  signed_out = "Sign in again to fish with pond pearls.", offline = "The pond could not be reached.",
}

-- pondroom/lib/journal.ts: a catch is one cell of family (species) by grade (variant); its art is catch-<id>.
M.GRADES = { normal = 1, shiny = 2, golden = 3, moonlit = 4, prismatic = 5 }
M.GRADE_LABEL = { "Basic", "Fine", "Premium", "Masterpiece", "Sashimi grade" }
local function c(id, name) return { id = id, name = name } end
M.JOURNAL = {
  ["star-snapper"] = { c("star-snapper", "Snapper Fish"), c("puffer", "Pufferfish"), c("party-clownfish", "Clown Fish"),
    c("starry-goldfish", "Starry Night Fish"), c("salmon-nigiri", "Sashimi Bao") },
  crab = { c("painter-shrimp", "Shrimp Artist"), c("hermit-crab", "Hermit Palette"), c("crab", "Starry Crab"),
    c("venus-cat", "The Birth of Venus"), c("tempura-shrimp", "Tempura Bao") },
  puffer = { c("mp3-player", "Ipod"), c("camera", "Digi-Cam"), c("sunken-crown", "Sunken crown"),
    c("treasure-chest", "Treasure chest"), c("treasure-sashimi", "Golden sashimi") },
  blobfish = { c("anglerfish", "Anglerfish"), c("deep-fine", "Lantern eel"), c("blobfish", "Sir Blobfish"),
    c("deep-masterpiece", "Abyssal muse"), c("deep-sashimi", "Midnight sashimi") },
}
function M.catch_of(species, variant)
  local family = M.JOURNAL[species] or M.JOURNAL["star-snapper"]
  return family[M.GRADES[variant] or 1]
end

-- RevealCard.tsx badges.
function M.badges(view)
  local out = {}
  if view.is_new_species or view.is_new_variant then out[#out + 1] = "NEW!" end
  if view.personal_best then out[#out + 1] = "Personal best!" end
  if view.trophy then out[#out + 1] = "Trophy size" end
  return out
end

-- A reel reply's catch (POST /api/pond/reel, camelCase) as the reveal card reads it.
function M.catch_view(reply)
  local k = reply.catch
  return { id = k.id, species = k.species, tier = k.tier, variant = k.variant, size_cm = k.sizeCm, trophy = k.trophy == true,
    pearls = k.pearls, breakdown = k.breakdown, is_new_species = k.isNewSpecies == true, is_new_variant = k.isNewVariant == true,
    personal_best = k.personalBest == true, treasure = type(reply.treasure) == "table" and reply.treasure or nil,
    trophy_collected = reply.trophyCollected == true, guest = false }
end

-- reel-report.ts: the server refuses a report sooner than its window after the cast reply; a landed fish is
-- retried after a timing or transient failure (nil: final).
M.MIN_REPORT = 1.9
M.MAX_REPORT_RETRIES = 2
function M.report_delay(reply_at, now) return math.max(0, reply_at + M.MIN_REPORT - now) end
function M.landed_retry_delay(err, status, attempt, reply_at, now)
  if attempt >= M.MAX_REPORT_RETRIES then return nil end
  if err == "too_soon" then return math.max(0.08, M.report_delay(reply_at, now)) end
  if status == 0 or err == "offline" then return 0.35 * (attempt + 1) end
  if status == 429 or err == "rate_limited" then return 0.9 * (attempt + 1) end
  if status >= 500 then return 0.35 * (attempt + 1) end
  return nil
end

-- The reel meter's status line (ReelMeter.tsx).
function M.reel_status(reel, easy)
  local band = G.safe_band(easy)
  if reel.treasure and reel.treasure_revealed and not reel.treasure_grabbed then return "Hold the gold for the chest" end
  if reel.run_active then return "It’s pulling — let go!" end
  if reel.tension >= G.DANGER_TENSION then return "Too tight — let go!" end
  if reel.tension < band.low then return "Hold to reel in" end
  return "Keep it in the green"
end

return M

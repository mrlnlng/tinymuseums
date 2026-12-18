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
M.LILY = { x = 0.5499165275459098, y = 0.668631040586712, w = 0.1959933222036728, h = 0.18522991882657613 }
M.SPARKLES = { x = 0.05876460767946578, y = 0.3440434997528423, w = 0.73889816360601, h = 0.2624814631735047 }
M.BUCKET = { x = 0.9, bottom = 0.865, height = 0.2, aspect = 777 / 774 }
M.CONTROLS = 124

-- FishingView.tsx: a touch screen is a coarse pointer, or a window no wider than it is tall. The view
-- re-reads it on resize, as the web's matchMedia listeners do; its cast model is two taps on touch and
-- press-hold-release on a mouse (or two quick mouse clicks, the web's TAP_CAST_SECONDS).
function M.touch_screen(css_w, css_h, coarse) return coarse or css_w <= css_h end
-- Water.tsx SIGN_STYLE / SCORE_STYLE: the pond's name hangs over the bridge, the fish count staked beside it.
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
-- fits the screen above the controls. controls is the bottom clear space; a sideways phone's is scaled by
-- the web's panel boost (globals.css html.is-scaled .pond-fishing .pond-world --pond-controls).
function M.world(W, H, portrait_touch, controls)
  local a = M.ASPECT
  local frame_w, shift
  if portrait_touch then
    frame_w = W / 0.94 * 1.2
    shift = frame_w / 1.2 * -0.02
  else
    frame_w = math.min(W, H * 1.2 * a, (H - (controls or M.CONTROLS)) / 0.8 * 1.2 * a)
    shift = frame_w / 1.2 * 0.11
  end
  local frame_h = frame_w / (1.2 * a)
  local frame_top = math.min((H - frame_h) * 0.5, H - (controls or M.CONTROLS) - frame_h * 0.8)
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

-- The baked standing rig (Angler.tsx): its frame in the rig's layer canvas, the paw's fraction of it
-- (GRIP in Angler.tsx), and the hat attachment's box in the same canvas. rig.ts SPECS.bunny: frame
-- 1520 x 2214 from (48 top), sprite 1914 tall, feet 2162; the camera shows canvas x 112..1632.
M.RIG = {
  aspect = 1520 / 2214,
  sprite_scale = 2214 / 1914,
  feet = (2162 - 48) / 2214,
  paw = { x = (1422 - 112) / 1520, y = (1417 - 48) / 2214 },
  hat = { x = (218 - 112) / 1520, y = (250 - 48) / 2214, w = 1133 / 1520 },
}

-- The standing figure's box as the web Angler draws it: the rig canvas is taller than the old sprite
-- box and its feet sit about 0.96 down. world gives the painting's aspect, which keeps the rig unsquashed.
function M.angler_frame(box, world)
  local h = box.h * M.RIG.sprite_scale
  local w = world and h * (M.RIG.aspect / (world.w / world.h)) or box.w
  return { x = box.x + box.w / 2 - w / 2, y = box.y + box.h - h * M.RIG.feet, w = w, h = h }
end

-- The hat attachment's box on the angler frame.
function M.angler_hat(frame)
  local w = frame.w * M.RIG.hat.w
  return { x = frame.x + frame.w * M.RIG.hat.x, y = frame.y + frame.h * M.RIG.hat.y, w = w, h = w / (1063 / 697) }
end

-- The paw, in stage units (1668 tall). At rest, or in the web rig's own frame when world is given.
function M.paw(world)
  local b = M.bunny_box()
  if not world then return (b.x + PAW.x / SPRITE.w * b.w) * M.STAGE.w, (b.y + PAW.y / SPRITE.h * b.h) * M.STAGE.h end
  local f = M.angler_frame(b, world)
  return (f.x + f.w * M.RIG.paw.x) * M.STAGE.w, (f.y + f.h * M.RIG.paw.y) * M.STAGE.h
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
function M.rod(lean, world)
  local px, py = M.paw(world)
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

-- Where the float sits: s is the fishing state, time a clock in seconds (for the bob); still (reduced
-- motion, Water.tsx is-still) drops the bob and the bite and run jitter.
function M.bobber(s, tip, time, still)
  if still then time = 0 end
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

-- CSS pond-ripple-out: quiet fade-in, then a widening fade. Reduced motion keeps a static visible ring.
function M.ripple(t, reduced)
  if reduced then return 1, 0.6 end
  t = math.max(0, math.min(1, t or 0))
  local scale = 0.2 + 1.1 * (1 - (1 - t) ^ 3)
  local alpha = t < 0.18 and 0.85 * t / 0.18 or 0.85 * (1 - (t - 0.18) / 0.82)
  return scale, math.max(0, alpha)
end

-- CSS pond-ring-out for a nibble or bite (one 0.52 second expansion).
function M.event_ring(t, reduced)
  if reduced then return 1, 0.9 end
  t = math.max(0, math.min(1, t or 0))
  return 0.4 + 1.5 * (1 - (1 - t) ^ 3), 0.9 * (1 - t)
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
-- the cast or reel meter above it. meter: "cast", "reel" or nil. The hint bar is always there (FishingView
-- keeps BaitTray under the meter); it grows when its text wraps (NEW 2), so bar_h is measured by the caller.
-- On a touch screen the web hides it while charging, reeling and landing (museum.css
-- .pond-fishing.is-touch.is-{charging,reeling,landing} .pond-panel-bar { display:none }); the body then
-- regains its top border (2 px taller, growing upward) and the meter drops by the bar's 34.2 px (NEW 3).
-- .pond-bottom in the fishing view: width min(580px, 100% - 24px), centred.
local function bottom_box(W)
  local pw = math.min(580, W - 24)
  return (W - pw) / 2, pw
end

function M.controls(W, H, meter, bar_h, hide_bar)
  local px, pw = bottom_box(W)
  local bottom = H - 8
  local bh = hide_bar and 0 or (bar_h or 34.2)
  local border = hide_bar and 2 or 0
  local body_h = meter and 93 or 91
  local panel = { x = px, y = bottom - body_h - border - bh, w = pw, h = body_h + border + bh }
  local out = { panel = panel }
  out.bar = (not hide_bar) and { x = px, y = panel.y, w = pw, h = bh } or nil
  out.body = { x = px, y = panel.y + bh, w = pw, h = body_h + border }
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

-- A member's controls (BaitTray.tsx in .pond-panel-compact), measured at 390x844: the bar, then a body holding
-- the bait pouch, the rod/net switch when the net is owned and the action button, which grows when its words
-- wrap. o: owns_net, summary_w, action_h (the button's natural height), bar_h (the bar's natural height),
-- bar_hidden (the touch charging/reeling/landing rule above; the body keeps its content at the same top).
function M.tray(W, H, meter, o)
  local px, pw = bottom_box(W)
  local bottom = H - 8
  local hidden = o.bar_hidden == true
  local bh = hidden and 0 or (o.bar_h or 34.2)
  local border = hidden and 2 or 0
  local content_h = math.max(o.big and 78 or 73, o.action_h or 73)
  local tool_h = o.big and 63 or 30
  local toggle_h = o.big and (tool_h + 8) or 38
  local body_h = content_h + 23
  local out = {}
  out.body = { x = px, y = bottom - body_h - border, w = pw, h = body_h + border }
  out.panel = hidden and out.body or { x = px, y = out.body.y - bh, w = pw, h = body_h + border + bh }
  out.bar = (not hidden) and { x = px, y = out.panel.y, w = pw, h = bh } or nil
  local top = bottom - body_h + 9
  out.summary = { x = px + 12, y = top, w = o.summary_w or 119.1, h = content_h }
  local x = out.summary.x + out.summary.w + 10
  if o.owns_net then
    out.toggle = { x = x, y = top, w = 139, h = toggle_h }
    out.tools = { { x = x + 4, y = top + 4, w = 64, h = tool_h }, { x = x + 71, y = top + 4, w = 64, h = tool_h } }
    x = x + 139 + 10
  end
  out.action = { x = x, y = top, w = px + pw - 12 - x, h = content_h }
  -- The pouch's options open above it: four tiles and the call-your-shot button.
  local ow = math.min(360, W - 48)
  local tile_h, shot_h = o.big and 63 or 62, o.big and 63 or 40
  local options_h = o.big and 158 or 136
  out.options = { x = out.summary.x - 10, y = top - 15 - options_h, w = ow, h = options_h }
  local o2 = out.options
  local tw = (ow - 24 - 18) / 4
  out.tiles = {}
  for i = 1, 4 do out.tiles[i] = { x = o2.x + 12 + (i - 1) * (tw + 6), y = o2.y + 12, w = tw, h = tile_h } end
  out.shot = { x = o2.x + 12, y = o2.y + (o.big and (12 + tile_h + 8) or 84), w = ow - 24, h = shot_h }
  local m_top = out.panel.y - 8
  if meter == "cast" then out.meter = { x = px, y = m_top - 70.8, w = pw, h = 70.8 }
  elseif meter == "reel" then out.meter = { x = px, y = m_top - 99.8, w = pw, h = 99.8 } end
  if out.meter then
    local m = out.meter
    out.head_y = m.y + 10
    out.track = { x = m.x + 14, y = m.y + 33.8, w = m.w - 28, h = 26 }
    out.haul = { x = m.x + 20, y = m.y + 75.8, w = m.w - 64, h = 6 }
  end
  -- The wager picker sits above the panel (WagerPicker.tsx).
  if o.big then
    local big_w = math.min(680, W - 32)
    local big_h = math.min(510, H - 32)
    out.picker = { x = (W - big_w) / 2, y = (H - big_h) / 2, w = big_w, h = big_h }
  else
    out.picker = { x = px, y = out.panel.y - 8 - 275, w = pw, h = 275 }
  end
  return out
end

-- The top HUD (Hud.tsx at 390 wide): the chips wrap within the left column, the stamp purse sits centred over it.
-- chips: widths in order. Returns the stamp purse, each chip's box and the gear and close buttons. The
-- walked pond's own chrome (main/gui/hud.gui_script and home.gui_script) is the model: a 32 px image
-- on computers and 48 px on phones, 12 px in from the visible corner, 8 px apart (14 on phones), drawn
-- 6 px wider so the art's cream ring shows. The gear keeps the corner the walk's gear does; the close
-- X takes the house's slot beside it.
function M.hud(W, member, stamp_w, chips, target, safe)
  target = target or 32
  safe = safe or {}
  local sl, sr, st = safe.left or 0, safe.right or 0, safe.top or 0
  local inset = 12
  local gap = target > 64 and math.floor(target / 5) or (target >= 44 and 14 or 8) -- a big touch target keeps a finger of room
  local left = 10 + sl
  local max_w = W - 20 - 2 * target - gap - sl - sr
  -- safe.corner: how far down the page toolbar's top-right corner reaches (lua/screen.lua toolbar_corner);
  -- the gear and the X start under it instead of under the pill.
  local gear = { x = W - inset - target - sr, y = math.max(inset + st, (safe.corner or 0) + 8), w = target, h = target }
  local close = { x = gear.x - gap - target, y = gear.y, w = target, h = target }
  local out = { chips = {}, gear = gear, close = close }
  local x, y, row_w = left, (member and 50 or 10) + st, 0
  for i, w in ipairs(chips) do
    -- A wrapped row stretches the column to its full width, as a wrapping flex box does.
    if x > left and x + w > left + max_w then x, y, row_w = left, y + 30, max_w end
    out.chips[i] = { x = x, y = y, w = w, h = 24 }
    row_w = math.max(row_w, x + w - left)
    x = x + w + 6
  end
  if member then
    local col = math.max(row_w, stamp_w)
    out.stamps = { x = left + col / 2 - stamp_w / 2, y = 10 + st, w = stamp_w, h = 32 }
  end
  out.settings = { x = gear.x + target - 232, y = gear.y + target + 14, w = 232, h = 112.7 }
  return out
end

-- The action button's words and the hint bar (FishingView.tsx action/hint, pondgame/lib/copy.ts). o: touch (a
-- phone; default true), tap_cast, must_buy (the selected bait's row when a member is out of it), net (the net
-- is out: { cooling }), unavailable (another visitor took the spot).
local function idle(touch, stage)
  if stage == "first" then return "Cast", touch and "Tap to start" or "Hold to charge", touch and "Tap anywhere to cast" or "Hold the button, then let go in the gold zone" end
  local hint = touch and "Tap anywhere to cast again" or "Hold to cast again when you’re ready"
  if stage == "caught" then return "Keep fishing", touch and "Tap to cast again" or "Hold to cast again", hint end
  return "Cast again", touch and "Tap to cast again" or "Hold to cast again", hint
end
function M.words(s, stage, o)
  o = o or {}
  local touch = o.touch ~= false
  local p = s.phase
  if o.unavailable then return "Back to bank", "Choose another ripple", "Another visitor is fishing here now." end
  if o.net then
    if p == "reveal" then return "Caught!", "Tap the card", "Tap to keep your catch" end
    local hint = o.net.cooling and "The water is settling — scoop again in a moment" or "Tap Scoop when a fish shadow crosses the ring"
    if p ~= "idle" then return "Scoop", "Wait for the shadows", hint end
    if o.net.cooling then return "Scoop", "Let the water settle", hint end
    return "Scoop", "When a shadow passes", hint
  end
  if p == "idle" then
    local b = o.must_buy
    if b then return "Buy " .. b.pack, b.cost .. " stamps", ("Out of %s — tap it to buy %d for %d stamps"):format(b.name:lower(), b.pack, b.cost) end
    return idle(touch, stage or "first")
  end
  if p == "charging" then return (o.tap_cast ~= false and touch) and "Tap!" or "Let go!", "In the gold zone", "A Perfect cast hooks bigger fish" end
  if p == "flying" then return "Casting…", "Wait for it", "Here it goes…" end
  if p == "waiting" then
    return s.nibble_active and "Wait…" or "Wait", "For the bite", s.nibble_active and "Just a nibble — wait for it…" or "Watch the bobber…"
  end
  if p == "bite" then return "Hook!", "Tap now", touch and "It’s biting — tap anywhere!" or "It’s biting — tap now!" end
  if p == "reeling" then
    return "Reel", touch and "Hold anywhere" or "Hold · let go to rest",
      touch and "Hold anywhere to pull it in · let go when it pulls" or "Hold to pull it in · let go when it pulls"
  end
  if p == "landing" then return "Landing…", "The line is coming in", "Almost in…" end
  if p == "reveal" then return "Caught!", "Tap the card", "Tap to keep your catch" end
  return idle(touch, "again")
end

-- The hint bar shows a notice instead of the hint (BaitTray.tsx): the message, a full stop when it has none,
-- and the note.
function M.notice_text(message, note)
  if not note then return message end
  local last = message:sub(-1)
  local ends = last == "." or last == "!" or last == "?" or message:sub(-3) == "…"
  return message .. (ends and "" or ".") .. " " .. note
end

-- A lost fish's notice once the server has answered (FishingView finishReel): live bait, a wager or a grabbed
-- chest change the words. shadow and progress, when given, keep got_away's words for a plain escape.
function M.lost_notice(reason, chain_at_cast, wager_stake, treasure_grabbed, shadow, progress)
  local lost = M.LOST[reason or "escaped"] or M.LOST.escaped
  if chain_at_cast and chain_at_cast > 0 then
    return "The big one got away — and your bait with it.", treasure_grabbed and "The chest sank with it." or "Your live bait is gone."
  end
  if wager_stake then return ("Missed the call (−%d)"):format(wager_stake), treasure_grabbed and "The chest sank with it." or lost[1] end
  if treasure_grabbed then return "The chest sank with it", lost[1] end
  return M.got_away(reason, shadow, progress)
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

-- The words for a fish that got away (Dec 12). They name the size of the shadow the player already saw on the
-- water, and when the reel was nearly done (NEAR of the way in or more) they say how close it was: an honest
-- near miss that tells the player their next try was nearly a catch, never a made-up one. reason is the reel's
-- lost_reason; shadow the cast's shadow ("tiny".."huge", nil for none); progress the reel's 0..1 when it ended.
M.NEAR = 0.7
local ONE = { tiny = "A tiny one", small = "A small one", big = "A big one", huge = "A huge one" }
function M.got_away(reason, shadow, progress)
  local base = M.LOST[reason or "escaped"] or M.LOST.escaped
  local one = ONE[shadow]
  local near = type(progress) == "number" and progress >= M.NEAR
  if reason == "spooked" then return base[1], base[2] end
  if reason == "snap" then
    if near then return "So close! The line snapped", "Let go when it pulls." end
    return base[1], base[2]
  end
  if near then return "So close! " .. (one or "It") .. " got away", "Hold on a moment longer." end
  if one then return one .. " got away", base[2] end
  return base[1], base[2]
end

M.CAST_ERRORS = {
  no_bait = "You’re out of that bait.", insufficient = "Not enough stamps for that.", wager_cap = "That wager is over today’s cap.",
  no_chain = "There is no live-bait chain to use.", invalid_bait = "That bait is not available.",
  signed_out = "Sign in again to fish with museum stamps.", offline = "The pond could not be reached.",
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
  puffer = { c("mp3-player", "Ipod"), c("camera", "Digi-Cam"), c("disco-ball", "Disco ball"),
    c("pearl-bear", "Girl with a Pearl Bear"), c("cowboy-boots", "Cowboy boots") },
  blobfish = { c("anglerfish", "Anglerfish"), c("lionfish", "Lionfish"), c("blobfish", "Sir Blobfish"),
    c("mona-lisa-cat", "Mona Lisa Cat"), c("octopus", "Octopus") },
}
function M.catch_of(species, variant)
  local family = M.JOURNAL[species] or M.JOURNAL["star-snapper"]
  return family[M.GRADES[variant] or 1]
end

-- The bait shop's art for the bait on the line (lua/pondpanels.lua M.BAIT); nil keeps the generic float,
-- which is the old drawing when no bait is selected.
function M.bait_art(id, rows)
  if not id then return nil end
  for _, row in ipairs(rows or {}) do if row.id == id then return row.art end end
  return nil
end

-- The catch card's fish cutout: the mock's 14 px radius, scaled with the compact card and clamped to half
-- the plate so it stays a rounded card at every size.
M.REVEAL_CUTOUT = 14
function M.reveal_cutout_radius(side, scale)
  return math.min(M.REVEAL_CUTOUT * (scale or 1), (side or 0) / 2)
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
  local state = type(reply.state) == "table" and reply.state or nil
  return { id = k.id, species = k.species, tier = k.tier, variant = k.variant, size_cm = k.sizeCm, trophy = k.trophy == true,
    stamps = k.stamps, trade_price = k.tradePrice, breakdown = k.breakdown, is_new_species = k.isNewSpecies == true,
    is_new_variant = k.isNewVariant == true, personal_best = k.personalBest == true,
    treasure = type(reply.treasure) == "table" and reply.treasure or nil, bucket = state and state.bucket or nil,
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

-- The reel meter's status line (ReelMeter.tsx) and the cast meter's (CastMeter).
function M.reel_status(reel, easy)
  local band = G.safe_band(easy)
  if reel.run_active then return "It’s running — let go!" end
  if reel.treasure_grabbed then return "Chest grabbed!" end
  if reel.treasure_revealed then return "Hold the gold for the chest" end
  if reel.tension >= G.DANGER_TENSION then return "Too tight — ease off" end
  if reel.tension < band.low then return "Slack — hold to pull" end
  return "Keep it in the green"
end
function M.cast_status(power, touch)
  if G.is_perfect_power(power) then return "Now!" end
  return touch and "Tap in the gold" or "Let go in the gold"
end

-- The tier's reveal: how long before the card settles, and its sound (RevealCard.tsx TIER_MS, sfx.ts catchSfx).
M.TIER_SETTLE = { common = 1.0, uncommon = 1.7, rare = 2.7, legendary = 4.4 }
M.TIER_SFX = { common = "pond-plink", uncommon = "pond-chime2", rare = "pond-chime3", legendary = "pond-fanfare" }

-- The live-bait offer shows once the card settles, for a member's rod catch of a common or uncommon fish
-- while the chain has room (RevealCard canChain).
function M.can_chain(view, chain_level, settled)
  return not view.guest and not view.net and settled and (view.tier == "common" or view.tier == "uncommon") and (chain_level or 0) < 2
end

-- Keepsakes a treasure can carry (pondroom/lib/journal.ts KEEPSAKES) and what the found card says.
M.KEEPSAKE = {
  camera = { art = "camera", name = "Digi-Cam", hint = "Open your gadgets — the tool button in the bottom-left corner — to take pictures anywhere in the museum." },
  ["mp3-player"] = { art = "mp3-player", name = "Ipod", hint = "Open your gadgets — the tool button in the bottom-left corner — to listen anywhere in the museum." },
}

-- The fish shadow (museum.css .pond-shadow.is-*): its width as a fraction of the world, 30:18.
M.SHADOW_W = { tiny = 0.036, small = 0.062, big = 0.094, huge = 0.13 }
-- Water.tsx: the target shadow swims in from by the bank to just behind the float.
M.SHADOW_FROM = { x = 0.27, y = 0.83 }
function M.shadow_to(landing) return { x = landing.x - 0.03, y = landing.y + 0.016 } end
-- The splash art's box (layout.json splash) and each kind's scale and length (Water.tsx SPLASH_*).
M.SPLASH = { w = 0.09282136894824708, h = 0.10776075135936727 }
M.SPLASH_KIND = { land = { 0.9, 0.75 }, nibble = { 0.45, 0.45 }, bite = { 1.25, 0.95 } }
-- The day's catch standing in the bucket (Water.tsx BUCKET_SPOTS): the last six, in landing order.
M.BUCKET_SHOWN = 6
M.BUCKET_SPOTS = { { x = 0.5, tilt = -8 }, { x = 0.32, tilt = -22 }, { x = 0.68, tilt = 18 }, { x = 0.42, tilt = 8 }, { x = 0.6, tilt = -14 }, { x = 0.25, tilt = 24 } }
function M.bucket_pile(kept)
  local out, n = {}, #kept
  for i = math.max(1, n - M.BUCKET_SHOWN + 1), n do
    local spot = M.BUCKET_SPOTS[(i - 1) % #M.BUCKET_SPOTS + 1]
    out[#out + 1] = { fish = kept[i], x = spot.x, tilt = spot.tilt, new = i == n }
  end
  return out
end

-- The net (Water.tsx): the art's handle sits at the paw and its bag dips at the scoop spot. Returns the net's
-- width as a fraction of the world and its clockwise turn in degrees.
local NET_ANCHOR, NET_BAG = { x = 5 / 849, y = 512 / 866 }, { x = 520 / 849, y = 687 / 866 }
M.NET_ANCHOR = NET_ANCHOR
local NET_DRAWN = math.deg(math.atan2((NET_BAG.y - NET_ANCHOR.y) * 866, (NET_BAG.x - NET_ANCHOR.x) * 849))
local NET_REACH = math.sqrt(((NET_BAG.x - NET_ANCHOR.x) * 849) ^ 2 + ((NET_BAG.y - NET_ANCHOR.y) * 866) ^ 2) / 849
function M.net(spot, dip, world)
  local px, py = M.paw(world)
  local dx, dy = spot.x * M.STAGE.w - px, spot.y * M.STAGE.h - py
  local width = math.max(0.1, math.min(0.3, math.sqrt(dx * dx + dy * dy) / (M.STAGE.w * NET_REACH)))
  return { x = px / M.STAGE.w, y = py / M.STAGE.h, w = width, turn = math.deg(math.atan2(dy, dx)) - NET_DRAWN + (dip and 12 or 0) }
end

-- A CSS cubic-bezier(x1, y1, x2, y2) timing function: progress p (0..1) to eased progress.
local function bezier(x1, y1, x2, y2)
  local function at(a, b, u) return 3 * a * u * (1 - u) ^ 2 + 3 * b * u * u * (1 - u) + u ^ 3 end
  return function(p)
    local lo, hi = 0, 1
    for _ = 1, 24 do
      local mid = (lo + hi) / 2
      if at(x1, x2, mid) < p then lo = mid else hi = mid end
    end
    return at(y1, y2, (lo + hi) / 2)
  end
end
M.bezier = bezier
local EASE_IN_OUT, SPRING = bezier(0.42, 0, 0.58, 1), bezier(0.2, 1.6, 0.4, 1)

-- Water.tsx makeGlints: eight streaks of light on the water (fractions of the stage, seconds).
function M.glints(random)
  local out = {}
  for i = 1, 8 do
    out[i] = { x = 0.3 + random() * 0.44, y = 0.735 + random() * 0.12, width = 0.022 + random() * 0.03,
      duration = 3.6 + random() * 3.4, delay = -random() * 7 }
  end
  return out
end
-- @keyframes pond-glint at t (0..1): centre offset (fraction of its width), x scale, opacity. Reduced motion
-- holds it at half strength (pond-only.css), not moving.
function M.glint(t, reduced)
  if reduced then return 0, 1, 0.5 end
  t = t % 1
  if t < 0.5 then
    local e = EASE_IN_OUT(t / 0.5)
    return -0.35 + 0.35 * e, 0.35 + 0.65 * e, 0.8 * e
  end
  local e = EASE_IN_OUT(math.min(1, (t - 0.5) / 0.49))
  return 0.35 * e, 1 - 0.65 * e, 0.8 * (1 - EASE_IN_OUT((t - 0.5) / 0.5))
end

-- Water.tsx makePetals: nine petals let go from the trees on the left (none under reduced motion).
function M.petals(random)
  local out = {}
  for i = 1, 9 do
    out[i] = { x = 0.02 + random() * 0.4, y = 0.04 + random() * 0.24, size = 0.006 + random() * 0.005,
      duration = 9 + random() * 8, delay = -random() * 17, sway = 0.04 + random() * 0.07 }
  end
  return out
end
-- @keyframes pond-petal-fall at t (0..1), linear: drift across (fraction of --sway), fall (viewport-height
-- percent), turn (degrees), opacity.
function M.petal(t)
  t = t % 1
  local a = t < 0.08 and 0.95 * t / 0.08 or t < 0.82 and 0.95 - 0.05 * (t - 0.08) / 0.74 or 0.9 * (1 - (t - 0.82) / 0.18)
  if t < 0.5 then
    local k = t / 0.5
    return k, 22 * k, 170 * k, a
  end
  local k = (t - 0.5) / 0.5
  return 1 - 0.7 * k, 22 + 24 * k, 170 + 180 * k, a
end

-- .pond-score-count.is-fresh: the count springs from 1.6x back to size over 0.5 s.
function M.score_pop(since, reduced)
  if reduced or not since or since >= 0.5 then return 1 end
  return 1.6 - 0.6 * SPRING(math.max(0, since) / 0.5)
end

-- .pond-line.is-shaking: 1.6 px side to side every 0.11 s while a fish runs.
function M.line_shake(clock, running, reduced)
  if not running or reduced then return 0 end
  local t = (clock % 0.11) / 0.11
  return 1.6 * (1 - math.abs(1 - 2 * t))
end

return M

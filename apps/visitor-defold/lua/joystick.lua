-- The page's virtual joystick, for the rooms a touch device can walk in (web/engine_template.html).
--
-- On a sideways phone the joystick is a DOM control in the beige bar beside the canvas; on a
-- tablet/iPad/native shell (coarse pointer, short viewport side >= 600 CSS px) the same control is
-- overlaid in the game's bottom-right. It is page DOM outside the canvas either way, so its touch
-- never reaches the engine (Defold only listens on the canvas). It publishes an analog horizontal
-- value in window.__tmJoystick; this module reads that value into lua/traversal.lua once a frame.
-- No synthetic key events: the same Traversal that reads KEY_LEFT/KEY_RIGHT takes the analog value.
--
-- The page cannot know when the character may walk (an overlay opening, a room change, the fishing
-- view), so each walkable room publishes window.__tmWalkable here, with a heartbeat: a room that stops
-- running (the pond, a landing screen) stops refreshing it and the page hides the joystick. The page
-- only shows it while the flag is fresh.
--
-- Tap-to-jump: while the joystick is held, the page decides whether a second thumb's touch is a real
-- button (window.__tmButtons, the same rects lua/cursor.lua lists as Tab stops) or the scene. A scene
-- touch never reaches Defold; instead the page increments window.__tmJumpSeq and this module queues
-- Traversal's jump. A button touch is left alone and keeps working as a button.
--
-- The installed app has no page DOM, so the same module also carries a native path. main/gui/
-- joystick.gui_script draws the stick and reports its touches here (native_begin / native_move /
-- native_end) and a second thumb with native_jump; read/apply then hand Traversal the same analog x
-- and y, and the same one-jump-per-tap rule. The page path is untouched: when html5 exists every
-- native function is dormant.
local M = {}

local Cursor = require "lua.cursor"
local Overlays = require "lua.overlays"

-- Four publishes a second keep the page's heartbeat fresh while a room is running.
local HEARTBEAT = 0.4
-- The button list is needed only while a thumb holds the joystick; 10 updates a second keeps a tap on
-- a moving room's door/painting rect accurate without a DOM write every frame.
local BUTTONS_EVERY = 0.1
-- The native GUI stands down when no room has refreshed the flag for this long (the page's heartbeat
-- equivalent): a room that stops running (the pond, a landing screen) stops calling apply.
local NATIVE_WALKABLE_TTL = 0.5
-- The web's scaled radial dead zone: 12% of the travel radius (engine_template.html publish()).
M.DEAD_ZONE = 0.12

-- The native stick owns only its visible disc, above the toolbar on the left.
function M.native_pad(screen, toolbar_top)
  local boost = screen.panel_boost or 1
  local w, h = screen.css_w, screen.css_h
  local safe = screen.safe or {}
  local bottom = math.min(h - (safe.bottom or 0), toolbar_top or h) - 10
  local top = (safe.top or 0) + 8
  local size = math.min(math.max(44, math.min(w, h) * 0.24), 300 / boost,
    bottom - top, w - (safe.left or 0) - (safe.right or 0) - 20)
  if size < 44 then return nil end
  local knob = size * 0.46
  return { cx = (safe.left or 0) + 10 + size / 2, cy = bottom - size / 2,
    base = size, knob = knob, travel = math.max(1, (size - knob) / 2 - 2 / boost) }
end

function M.native_pad_hit(pad, x, y)
  return pad ~= nil and (x - pad.cx)^2 + (y - pad.cy)^2 <= (pad.base / 2)^2
end

local last_walkable, last_publish, last_x, last_y, last_buttons_at, last_jump = nil, nil, nil, nil, nil, 0

-- The synthetic id for the primary press, which has no action.touch entry until a second finger lands.
-- Real touch ids are non-negative, so this cannot collide.
M.NATIVE_PRIMARY = -1

-- The installed app's stick, filled by main/gui/joystick.gui_script. Coordinates and travel are in the
-- GUI's layout px (the same units as the widget), so dx/dy are ready to draw with.
local native = {
  active = false, id = nil, x = 0, y = 0, dx = 0, dy = 0,
  cx = 0, cy = 0, travel = 1,
  jump_seq = 0, walkable = false, walkable_at = nil,
}
local native_last_jump = 0

local function wall_time()
  return socket and socket.gettime and socket.gettime() or os.clock()
end

-- The page's publish() as a pure function: a drag (dx, dy) from the base centre and the travel radius
-- give the analog x, y in -1..1. 0 inside the dead zone; 0 at the zone's edge, growing smoothly to 1
-- at the rim. y is screen-down positive, as Traversal's depth walk expects. Shared by both paths.
function M.analog(dx, dy, travel)
  dx, dy, travel = tonumber(dx) or 0, tonumber(dy) or 0, math.max(1, tonumber(travel) or 1)
  local dead = travel * M.DEAD_ZONE
  local r = math.sqrt(dx * dx + dy * dy)
  if r <= dead then return 0, 0 end
  local out = math.min(1, (r - dead) / math.max(1, travel - dead))
  return (dx / r) * out, (dy / r) * out
end

-- Claim a finger on the stick. (cx, cy) is the base centre and travel the stick's radius, both in the
-- GUI's layout px; (x, y) is the finger's first point. Returns whether the claim took.
function M.native_begin(id, x, y, cx, cy, travel)
  native.id = id
  native.active = true
  native.cx, native.cy = tonumber(cx) or 0, tonumber(cy) or 0
  native.travel = math.max(1, tonumber(travel) or 1)
  native.x, native.y, native.dx, native.dy = 0, 0, 0, 0
  return M.native_move(id, x, y)
end

-- Move the claimed finger. A finger that is not the stick's is ignored, so a second thumb (the jump)
-- can never drag the stick away.
function M.native_move(id, x, y)
  if not native.active or id ~= native.id then return false end
  local dx = (tonumber(x) or native.cx) - native.cx
  local dy = (tonumber(y) or native.cy) - native.cy
  local r = math.sqrt(dx * dx + dy * dy)
  if r > native.travel then dx, dy = dx / r * native.travel, dy / r * native.travel end
  native.dx, native.dy = dx, dy
  native.x, native.y = M.analog(dx, dy, native.travel)
  return true
end

-- Release the claimed finger (nil releases whatever is held). A release from another finger is left
-- alone so the stick keeps its own thumb.
function M.native_end(id)
  if not native.active then return false end
  if id ~= nil and native.id ~= nil and id ~= native.id then return false end
  native.active, native.id = false, nil
  native.x, native.y, native.dx, native.dy = 0, 0, 0, 0
  return true
end

-- Forget the held finger without touching the jump counter (the GUI calls this when it hides, so a
-- finger that was down while a panel opened cannot walk when the panel closes).
function M.native_reset(all)
  M.native_end(nil)
  if all then native.jump_seq, native_last_jump = 0, 0 end
end

-- Tap-to-jump: one queued jump per extra finger while the stick is held. apply() consumes it next
-- frame exactly as it consumes the page's __tmJumpSeq.
function M.native_jump()
  if not native.active then return false end
  native.jump_seq = native.jump_seq + 1
  return true
end

function M.native_active() return native.active end
function M.native_id() return native.id end
function M.native_state() return native.x, native.y, native.active, native.id, native.dx, native.dy end

-- Whether the native GUI should draw. Same final walkable rule apply() uses (which the room call sites
-- already make false under an overlay or the HUD settings panel), the explicit overlay guard the page
-- also applies on its own, and the page's heartbeat freshness.
local joy_why
function M.native_visible()
  if html5 then return false end
  local why
  if not native.walkable then why = "room-not-walkable"
  elseif Overlays.any() then why = "overlay"
  elseif Overlays.hud_panel then why = "hud_panel"
  elseif Overlays.chat then why = "chat"
  elseif not (native.walkable_at ~= nil and wall_time() - native.walkable_at <= NATIVE_WALKABLE_TTL) then why = "stale-heartbeat" end
  if why ~= joy_why then joy_why = why; print("TM_JOY " .. tostring(why or "visible")) end
  return why == nil
end

-- x in -1..1 (0 when centred or the page has none), whether the thumb is still on the joystick, the
-- tap-to-jump counter, and y in -1..1 (screen down positive; the pond walks depth with it).
-- On web one JS call a frame; on the installed app the GUI's native state (no engine call).
function M.read()
  if not html5 then
    return native.x, native.active, native.jump_seq, native.y
  end
  local ok, v = pcall(html5.run,
    "(function(){var j=window.__tmJoystick;var s=window.__tmJumpSeq|0;" ..
    "if(!j||!j.active)return '0 0 '+s;var x=+j.x,y=+j.y;if(!isFinite(x))x=0;if(!isFinite(y))y=0;" ..
    "return x.toFixed(3)+' 1 '+s+' '+y.toFixed(3)})()")
  if not ok or type(v) ~= "string" then return 0, false, 0, 0 end
  local x, active, seq, y = v:match("^(-?[%d.]+) ([01]) (%d+) ?(-?[%d.]*)$")
  if not x then return 0, false, 0, 0 end
  return tonumber(x) or 0, active == "1", tonumber(seq) or 0, tonumber(y) or 0
end

-- The current Tab stops (lua/cursor.lua) in the scene's layout px, as a flat [x,y,w,h,...] list for
-- the page's button test. Rects are compared in the canvas's own layout coordinates.
local function publish_buttons()
  local parts = {}
  for _, r in ipairs(Cursor.rects()) do
    parts[#parts + 1] = ("%.1f,%.1f,%.1f,%.1f"):format(r.x, r.y, r.w, r.h)
  end
  pcall(html5.run, "window.__tmButtons=[" .. table.concat(parts, ",") .. "];''")
end

-- Tell the page whether the character can walk, at most a few times a second. hooks adds
-- window.__tmWalk (the character's x) for the labs; release builds do not pay for it. While a thumb
-- is on the joystick the page also gets the current button rects (tap-to-jump's button test).
function M.publish(walkable, hooks, t, active)
  if not html5 then return end
  local now = wall_time()
  if walkable ~= last_walkable or not last_publish or now - last_publish > HEARTBEAT then
    pcall(html5.run, ("window.__tmWalkable=%s;window.__tmWalkableAt=" ..
      "(performance.now?performance.now():Date.now());''"):format(walkable and "true" or "false"))
    last_walkable, last_publish = walkable, now
  end
  if active and walkable then
    if not last_buttons_at or now - last_buttons_at > BUTTONS_EVERY then
      publish_buttons()
      last_buttons_at = now
    end
  else
    last_buttons_at = nil
  end
  if hooks and t then
    local x = tonumber(t.x) or 0
    local y = tonumber(t.height) or 0
    if last_x == nil or math.abs(x - last_x) > 0.0001 or math.abs(y - (last_y or 0)) > 0.0001 then
      pcall(html5.run, ("window.__tmWalk={x:%.4f,y:%.4f};''"):format(x, y))
      last_x, last_y = x, y
    end
  end
end

-- Read the joystick into traversal t and publish the room's walkable flag. Call once a frame, before
-- t:update(), with walkable false whenever an overlay, panel, viewer, chat or settings covers the room.
function M.apply(t, walkable, hooks)
  if not t then return end
  -- Chat is a chrome panel over the room: keep the walkable rule here too, so a call site that forgets
  -- it cannot leave the joystick up over the chat sheet.
  if Overlays.chat then walkable = false end
  local x, active, seq, y = M.read()
  if not walkable then x, y, active = 0, 0, false end
  t:analog(x)
  t.analog_y = y
  M.publish(walkable and true or false, hooks, t, active)
  -- The native GUI's visibility is the page's heartbeat rule plus the overlay guard the page applies
  -- itself (__tmViewerFull). The room's own call already passes Overlays.any/hud_panel, but a call site
  -- that forgets them must not leave the stick over a sheet. m.apply is still the one place that
  -- decides, exactly as it is for the page.
  native.walkable = (walkable and not Overlays.any() and not Overlays.hud_panel) and true or false
  native.walkable_at = wall_time()
  if not native.walkable then M.native_reset() end
  -- One queued jump per tap. t:jump() refuses in mid-air / while held, as Space does. The page's
  -- counter and the native one are separate so neither path can consume the other's tap.
  if not html5 then
    if active and walkable and seq ~= native_last_jump then t:jump() end
    native_last_jump = seq
  else
    if active and walkable and seq ~= last_jump then t:jump() end
    last_jump = seq
  end
end

return M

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
local M = {}

local Cursor = require "lua.cursor"
local Overlays = require "lua.overlays"

-- Four publishes a second keep the page's heartbeat fresh while a room is running.
local HEARTBEAT = 0.4
-- The button list is needed only while a thumb holds the joystick; 10 updates a second keeps a tap on
-- a moving room's door/painting rect accurate without a DOM write every frame.
local BUTTONS_EVERY = 0.1

local last_walkable, last_publish, last_x, last_y, last_buttons_at, last_jump = nil, nil, nil, nil, nil, 0

local function wall_time()
  return socket and socket.gettime and socket.gettime() or os.clock()
end

-- x in -1..1 (0 when centred or the page has none), whether the thumb is still on the joystick, the
-- page's tap-to-jump counter, and y in -1..1 (screen down positive; the pond walks depth with it).
-- One JS call a frame.
function M.read()
  if not html5 then return 0, false, 0, 0 end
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
  -- One queued jump per page tap. t:jump() refuses in mid-air / while held, as Space does.
  if active and walkable and seq ~= last_jump then t:jump() end
  last_jump = seq
end

return M

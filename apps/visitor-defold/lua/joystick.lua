-- The page's virtual joystick, for the rooms a sideways phone can walk in (web/engine_template.html).
--
-- The joystick is a DOM control in the beige bar beside the canvas, so its touch never reaches the
-- engine (Defold only listens on the canvas). It publishes an analog horizontal value in
-- window.__tmJoystick; this module reads that value into lua/traversal.lua once a frame. No synthetic
-- key events: the same Traversal that reads KEY_LEFT/KEY_RIGHT takes the analog value.
--
-- The page cannot know when the character may walk (an overlay opening, a room change, the fishing
-- view), so each walkable room publishes window.__tmWalkable here, with a heartbeat: a room that stops
-- running (the pond, a landing screen) stops refreshing it and the page hides the joystick. The page
-- only shows it while the flag is fresh.
local M = {}

-- Four publishes a second keep the page's heartbeat fresh while a room is running.
local HEARTBEAT = 0.4

local last_walkable, last_publish, last_x

local function wall_time()
  return socket and socket.gettime and socket.gettime() or os.clock()
end

-- The joystick's horizontal value in -1..1, 0 when it is not held or the page has none.
function M.read()
  if not html5 then return 0 end
  local ok, v = pcall(html5.run,
    "(function(){var j=window.__tmJoystick;if(!j||!j.active)return 0;" ..
    "var x=+j.x;if(!isFinite(x))return 0;return x.toFixed(3)})()")
  if not ok or type(v) ~= "string" then return 0 end
  return tonumber(v) or 0
end

-- Tell the page whether the character can walk, at most a few times a second. hooks adds
-- window.__tmWalk (the character's x) for the labs; release builds do not pay for it.
function M.publish(walkable, hooks, t)
  if not html5 then return end
  local now = wall_time()
  if walkable ~= last_walkable or not last_publish or now - last_publish > HEARTBEAT then
    pcall(html5.run, ("window.__tmWalkable=%s;window.__tmWalkableAt=" ..
      "(performance.now?performance.now():Date.now());''"):format(walkable and "true" or "false"))
    last_walkable, last_publish = walkable, now
  end
  if hooks and t then
    local x = tonumber(t.x) or 0
    if last_x == nil or math.abs(x - last_x) > 0.0001 then
      pcall(html5.run, ("window.__tmWalk={x:%.4f};''"):format(x))
      last_x = x
    end
  end
end

-- Read the joystick into traversal t and publish the room's walkable flag. Call once a frame, before
-- t:update(), with walkable false whenever an overlay, panel, viewer, chat or settings covers the room.
function M.apply(t, walkable, hooks)
  if not t then return end
  local x = M.read()
  if not walkable then x = 0 end
  t:analog(x)
  M.publish(walkable and true or false, hooks, t)
end

return M

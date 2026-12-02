-- TM WHEEL (D2-5/H2-25): the browser's real wheel and trackpad deltas, for the HTML5 build.
--
-- Defold's wheel_up/wheel_down actions carry no delta, so a 4 px trackpad step and a 600 px flick are
-- both one event. web/engine_template.html's TM WHEEL block listens to the canvas's own wheel events
-- (passive) and accumulates deltaX/deltaY in CSS px into window.__tmWheel/window.__tmWheelX. This
-- module reads and resets that accumulator with one html5.run per frame, returning the same signed
-- amount apps/web's traversal.ts wheel handler uses: deltaY, or deltaX when its magnitude is larger.
--
-- Call once per frame from the active room's update (main/hall.script, main/pond/panels.gui_script),
-- never from on_input: Defold samples input once a frame, and reading and resetting once is what keeps
-- a fast trackpad's events from being counted in some frames and dropped in others. On native (no
-- html5) there is no accumulator; callers keep their wheel_up/wheel_down action fallback.
local M = {}

-- One call: both deltas, then reset. The comma keeps it a single html5.run per frame.
local READ = "var y=window.__tmWheel||0,x=window.__tmWheelX||0;window.__tmWheel=0;window.__tmWheelX=0;y+','+x"

-- The signed amount traversal.ts uses: the larger-magnitude axis, so a sideways trackpad gesture walks
-- the hall too. Exposed for test/wheel_test.lua.
function M.amount(dx, dy)
  if math.abs(dx) > math.abs(dy) then return dx end
  return dy
end

-- The amount in a raw "<deltaY>,<deltaX>" answer. Empty/garbled answers read as no wheel, not an error:
-- the page can be mid-load when the first frame asks.
function M.parse(raw)
  if type(raw) ~= "string" then return 0 end
  local ys, xs = raw:match("^([^,]*),([^,]*)$")
  return M.amount(tonumber(xs or "") or 0, tonumber(ys or "") or 0)
end

-- The wheel/trackpad distance (CSS px, signed) accumulated since the previous call. Callers apply it
-- with their web mapping: lua/traversal.lua's wheel() for the hall, a direct scroll for a panel.
function M.read()
  if not html5 then return 0 end
  return M.parse(html5.run(READ))
end

return M

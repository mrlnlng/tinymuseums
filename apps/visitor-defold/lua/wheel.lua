-- TM WHEEL (D2-5/H2-25): the browser's real wheel and trackpad deltas, for the HTML5 build.
--
-- Defold's wheel_up/wheel_down actions carry no delta, so a 4 px trackpad step and a 600 px flick are
-- both one event. web/engine_template.html's TM WHEEL block listens to the canvas's own wheel events and
-- accumulates, in CSS px and raw as the web reads them:
--   window.__tmWheel   per event, deltaX when its magnitude is larger, else deltaY: the axis apps/web's
--                      traversal.ts wheel handler picks, chosen per event as it does (R6-6);
--   window.__tmWheelY  deltaY only: the web's pond panels are native vertical scrollers (R6-7).
-- This module reads and resets both with one html5.run per frame.
--
-- Call read() or read_y() once per frame from the active room's update (main/hall.script,
-- main/pond/panels.gui_script), never from on_input: Defold samples input once a frame, and reading and
-- resetting once is what keeps a fast trackpad's events from being counted in some frames and dropped in
-- others. main/rooms.script drains both on every room change, so wheel turned in a room that reads none
-- (the atelier, a member room, the landing page, a passage, the boot) cannot move the next one (R6-3).
-- On native (no html5) there is no accumulator; callers keep their wheel_up/wheel_down action fallback.
local M = {}

-- One call: both amounts, then reset. The comma keeps it a single html5.run per frame.
local READ = "var a=window.__tmWheel||0,y=window.__tmWheelY||0;window.__tmWheel=0;window.__tmWheelY=0;a+','+y"
local DRAIN = "window.__tmWheel=0;window.__tmWheelY=0;window.__tmWheelSheet=0;window.__tmWheelBackpack=0;''"

-- The signed amount traversal.ts uses for one event: the larger-magnitude axis, so a sideways trackpad
-- gesture walks the hall too. The template applies it per event; kept here as the rule's reference and
-- for test/wheel_test.lua.
function M.amount(dx, dy)
  if math.abs(dx) > math.abs(dy) then return dx end
  return dy
end

-- The two amounts in a raw "<amount>,<deltaY>" answer. Empty/garbled answers read as no wheel, not an
-- error: the page can be mid-load when the first frame asks.
function M.parse(raw)
  if type(raw) ~= "string" then return 0, 0 end
  local as, ys = raw:match("^([^,]*),([^,]*)$")
  return tonumber(as or "") or 0, tonumber(ys or "") or 0
end

local function take()
  if not html5 then return 0, 0 end
  return M.parse(html5.run(READ))
end

-- The hall's wheel/trackpad distance (CSS px, signed) since the previous call: traversal.ts's per-event
-- axis. Callers apply it with their web mapping (lua/traversal.lua's wheel()).
function M.read()
  local amount = take()
  return amount
end

-- The vertical wheel distance (CSS px, signed) since the previous call, for a panel's vertical scroller.
function M.read_y()
  local _, y = take()
  return y
end

-- Whether the page's wheel handler calls preventDefault (M2): traversal.ts does only while the hall's
-- walk is not locked, so a pinch (ctrl+wheel) zooms the page and a two-finger swipe goes Back everywhere
-- else, as on the web. Owners ("hall") say live or not; the page is told only when the answer changes.
-- The accumulators above keep counting either way. A room that says live must say not live in final().
local live_owners, live_written = {}, false
M._write_live = function(on)
  if html5 then html5.run("window.__tmWheelLive=" .. (on and "true" or "false") .. ";''") end
end

function M.live(owner, on)
  live_owners[owner] = on and true or nil
  local any = next(live_owners) ~= nil
  if any ~= live_written then
    live_written = any
    M._write_live(any)
  end
  return any
end

function M.is_live() return live_written end
function M._reset_live() live_owners, live_written = {}, false end

-- Bootstrap panels have their own vertical totals so room updates cannot consume their scroll.
local READ_SHEET = "var s=window.__tmWheelSheet||0;window.__tmWheelSheet=0;''+s"
function M.read_sheet()
  if not html5 then return 0 end
  return tonumber(html5.run(READ_SHEET)) or 0
end

local READ_BACKPACK = "var b=window.__tmWheelBackpack||0;window.__tmWheelBackpack=0;''+b"
function M.read_backpack()
  if not html5 then return 0 end
  return tonumber(html5.run(READ_BACKPACK)) or 0
end

-- A mouse notch is about 100 CSS px of deltaY in every desktop browser; a trackpad sends many small
-- deltas. notches() turns the accumulated px into whole rows for a picker wheel, one row per notch,
-- carrying the remainder so a slow trackpad swipe still turns it. At most MAX_ROWS per frame.
M.NOTCH, M.MAX_ROWS = 100, 6
function M.notches(carry, dy)
  carry = (carry or 0) + (dy or 0)
  local mag = math.floor(math.abs(carry) / M.NOTCH)
  if mag == 0 then return 0, carry end
  local sign = carry < 0 and -1 or 1
  carry = carry - sign * mag * M.NOTCH
  return sign * math.min(mag, M.MAX_ROWS), carry
end

-- Forget whatever accumulated where nothing was reading it (a room change).
function M.drain()
  if html5 then html5.run(DRAIN) end
end

return M

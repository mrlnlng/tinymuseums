-- The keys that move and press the keyboard focus (lua/cursor.lua), shared by the screens with stops.
local Cursor = require "lua.cursor"
local probe = require("main.probe").lab

local TAB, ENTER, JUMP = hash("tab"), hash("enter"), hash("jump")

local M = {}

-- Tab and Shift+Tab move the focus; true when this was that key.
function M.tab(action_id, action)
  if action_id ~= TAB or not action.pressed then return false end
  Cursor.tab(html5 and html5.run("window.__tmShift?'1':''") == "1")
  return true
end

-- Enter presses the owner's focused stop; Space does on its release, as the browser does, and only a
-- button when `buttons` is set. Space shares "jump" with Up and W, which press nothing. Returns whether
-- the stop took the key, and the stop when it is to be pressed.
function M.press(owner, action_id, action, buttons)
  local f = Cursor.focused()
  if not f or f.owner ~= owner then return false end
  if action_id == ENTER and action.pressed then return true, f end
  if action_id ~= JUMP then return false end
  local space = action.released and (f.kind == "button" or not buttons)
    and html5 and html5.run("window.__tmLastKey||''") == " "
  return true, space and f or nil
end

-- Test builds: the focused stop, for scripts/lab-cursor-world.mjs (owner, id, ring box).
function M.probe()
  local f = Cursor.focused()
  if not f then return probe("TM_FOCUS none") end
  local r = Cursor.ring()
  probe(("TM_FOCUS %s %s %.1f %.1f %.1f %.1f ring %.1f %.1f %.1f %.1f %d %s"):format(f.owner, f.id, f.x, f.y, f.w, f.h, r.x, r.y, r.w, r.h, r.width, r.color))
end

return M

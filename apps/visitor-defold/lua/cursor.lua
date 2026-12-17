-- The canvas's CSS cursor (the web's `cursor: pointer` over a link or button, D2-6/H2-28/P2-11). Every
-- script that draws something pressable says what the cursor should be while the mouse is over its part
-- of the screen; the owner with the highest priority that has a say wins, so a panel's card ("default")
-- beats the hall's painting behind it ("pointer"). The page is told only when the winner's cursor
-- changes. On a native build there is no page: html5 is nil and nothing is written.
--
--   Cursor.set(owner, kind [, priority])  -- kind a CSS cursor ("pointer", "grab", "grabbing", ...);
--                                         -- "default" is the page's own (auto); nil gives up the say
--   Cursor.release(owner)                 -- the same as set(owner, nil); call it on close and in final()
--   Cursor.current()                      -- the CSS value written last ("" is the page's own, auto)
--
-- Priorities (Cursor.P): the world under everything, the HUD over it, a modal over both. A tie goes to
-- whoever spoke last. Owners are plain strings ("hall", "hud", "pond-panels", ...).
local M = {}

M.P = { world = 0, room = 0, hud = 10, chrome = 10, modal = 20, sheet = 30, top = 40 }

local says = {} -- owner -> { kind, priority, at }
local tick = 0
local written = ""

-- Tests inject this; the game writes the canvas's style.
M._write = function(css)
  if html5 then html5.run(("document.getElementById('canvas').style.cursor=%q"):format(css)) end
end

local function winner()
  local best
  for owner, s in pairs(says) do
    if not best or s.priority > best.priority or (s.priority == best.priority and s.at > best.at) then
      best = { owner = owner, kind = s.kind, priority = s.priority, at = s.at }
    end
  end
  return best
end

local function apply()
  local w = winner()
  local css = w and w.kind ~= "default" and w.kind or ""
  if css ~= written then
    written = css
    M._write(css)
    return true
  end
  return false
end

-- Returns true when the page's cursor changed.
function M.set(owner, kind, priority)
  owner = tostring(owner)
  if kind == nil or kind == false then
    if not says[owner] then return false end
    says[owner] = nil
    return apply()
  end
  if kind == true then kind = "pointer" end
  local s = says[owner]
  local p = priority or (s and s.priority) or M.P.world
  if s and s.kind == kind and s.priority == p then return false end
  tick = tick + 1
  says[owner] = { kind = kind, priority = p, at = tick }
  return apply()
end

function M.release(owner) return M.set(owner, nil) end

-- Over something pressable or not: "pointer" when over, otherwise the owner's "default" (it still has the
-- say, so what lies under it does not show through) or, with keep_say false, no say at all.
function M.over(owner, over, priority, keep_say)
  if over then return M.set(owner, "pointer", priority) end
  if keep_say == false then return M.set(owner, nil) end
  return M.set(owner, "default", priority)
end

function M.current() return written end
function M.owner() local w = winner(); return w and w.owner or nil end

-- Keyboard focus (D2-10/H2-24) -------------------------------------------------------------------------
-- The web's Tab walks the page's buttons and links in document order, draws each one's :focus-visible
-- outline, and Enter (Space too on a button) presses the focused one. The player's pressable things
-- are drawn in the canvas, so each owner lists the ones the web has as elements (and shows now) as
-- stops, every frame or whenever they change:
--
--   Cursor.stops(owner, rank, list)  -- list of { id, x, y, w, h (CSS px, top-left origin of the page),
--                                    --   kind "link" | "button", ring = { width, offset, color } }
--   Cursor.tab(back)                 -- moves the focus on (back: Shift+Tab); returns the stop or nil
--   Cursor.focused()                 -- the focused stop (with .owner), or nil
--   Cursor.clear()                   -- a press anywhere drops the focus, as a click does on the web
--   Cursor.ring()                    -- the ring to draw now (x, y, w, h, width, color), or nil
--
-- rank orders owners as their elements sit in the web's document (the stage's own overlays before the
-- screen chrome, say); within an owner the list's order is the document's. Past the last stop the
-- focus leaves the page's own things (nil), as the web's leaves for the browser, and the next Tab
-- starts again at the first. A stop that goes away takes the focus with it.
local owners = {} -- owner -> { rank, list }
local focus = nil -- { owner, id }
local flagged = false -- what the page was last told (window.__tmFocusStop)

-- The page keeps Enter from the engine while a stop has the focus (web/engine_template.html TM KEYS).
-- Tests inject these two; the game talks to the page.
M._flag = function(on)
  if html5 then html5.run("window.__tmFocusStop=" .. (on and "true" or "false") .. ";window.__tmFocusEnter=0;window.__tmFocusDropped=false") end
end
M._take = function()
  if not html5 then return "" end
  return html5.run("(function(){var d=window.__tmFocusDropped,n=window.__tmFocusEnter|0;window.__tmFocusDropped=false;window.__tmFocusEnter=0;return (d?'d':'')+n})()")
end

local function sync()
  local on = focus ~= nil
  if on ~= flagged then flagged = on; M._flag(on) end
end

function M.stops(owner, rank, list)
  owner = tostring(owner)
  if not list or #list == 0 then owners[owner] = nil else owners[owner] = { rank = rank or 0, list = list } end
  if focus and focus.owner == owner and not M.focused() then focus = nil end
  sync()
end

-- Every current stop as a plain {x,y,w,h} rect, for tap-to-jump's button test (lua/joystick.lua):
-- a tap inside one is a real button and must keep working; a tap outside is the scene. The same
-- list Tab walks, so the page's notion of a button cannot drift from the game's.
function M.rects()
  local out = {}
  for _, o in pairs(owners) do
    for _, s in ipairs(o.list or {}) do
      local x, y, w, h = tonumber(s.x), tonumber(s.y), tonumber(s.w), tonumber(s.h)
      if x and y and w and h then out[#out + 1] = { x = x, y = y, w = w, h = h } end
    end
  end
  return out
end

function M.has_stop_at(x, y)
  for _, owner in pairs(owners) do
    for _, stop in ipairs(owner.list) do
      local left, top, w, h = tonumber(stop.x), tonumber(stop.y), tonumber(stop.w), tonumber(stop.h)
      if left and top and w and h and x >= left and x <= left + w and y >= top and y <= top + h then
        return true
      end
    end
  end
  return false
end

local function all_stops()
  local order = {}
  for name, o in pairs(owners) do order[#order + 1] = { name = name, rank = o.rank, list = o.list } end
  table.sort(order, function(a, b) if a.rank ~= b.rank then return a.rank < b.rank end return a.name < b.name end)
  local flat = {}
  for _, o in ipairs(order) do
    for _, s in ipairs(o.list) do flat[#flat + 1] = { owner = o.name, stop = s } end
  end
  return flat
end

function M.focused()
  if not focus then return nil end
  local o = owners[focus.owner]
  if not o then return nil end
  for _, s in ipairs(o.list) do
    if s.id == focus.id then
      local copy = { owner = focus.owner }
      for k, v in pairs(s) do copy[k] = v end
      return copy
    end
  end
  return nil
end

function M.tab(back)
  local flat = all_stops()
  if #flat == 0 then focus = nil; return nil end
  local at = 0
  if focus then
    for i, f in ipairs(flat) do if f.owner == focus.owner and f.stop.id == focus.id then at = i end end
  end
  local nxt
  if back then nxt = (at == 0) and #flat or at - 1 else nxt = at + 1 end
  if nxt < 1 or nxt > #flat then focus = nil; sync(); return nil end
  focus = { owner = flat[nxt].owner, id = flat[nxt].stop.id }
  sync()
  return M.focused()
end

function M.clear() focus = nil; sync() end

-- Puts the focus on an owner's stop by id (a page field handing Tab back to the canvas); nil when the
-- owner has no such stop.
function M.focus(owner, id)
  focus = { owner = tostring(owner), id = id }
  if not M.focused() then focus = nil end
  sync()
  return M.focused()
end

-- Once a frame, by each owner of stops: true when Enter was pressed on this owner's focused stop since
-- the last call (the page kept it from the engine, so on_input never sees it on html5). A press
-- anywhere since then drops the focus instead, as a click does on the web; the second result says so.
function M.poll(owner)
  if not focus or focus.owner ~= tostring(owner) then return false, false end
  local r = M._take() or ""
  if r:sub(1, 1) == "d" then M.clear(); return false, true end
  return (tonumber(r) or 0) > 0, false
end

-- The outline the web draws for the focused element: outline-offset outside the box, outline-width wide.
-- `round` is the web's border-radius:50% (the .chrome-button ring, which the screen chrome draws as a
-- pie annulus); `stroke` keeps the outline width when `width` is 0, which suppresses the flat four-box
-- ring for a stop whose round ring the owner draws itself.
function M.ring()
  local f = M.focused()
  if not f then return nil end
  local r = f.ring or {}
  local width, offset = r.width or 2, r.offset or 2
  return { x = f.x - offset - width, y = f.y - offset - width, w = f.w + 2 * (offset + width), h = f.h + 2 * (offset + width),
    width = width, offset = offset, stroke = r.stroke or width, round = r.round == true,
    color = r.color or "c22252", owner = f.owner, id = f.id }
end

-- The test probe both browser labs read (scripts/lab-cursor.mjs, lab-cursor-world.mjs): the owner, id,
-- the item's name when the stop has one (the hall's richer field), the stop's box and its ring. A parser
-- that reads the first two fields and the box after an optional name handles every room's probe.
function M.describe(f)
  if not f then return "TM_FOCUS none" end
  local r = M.ring()
  local name = (f.item and f.item.name) or (f.door and ("cue-" .. tostring(f.door.to))) or "-"
  return ("TM_FOCUS %s %s %s %.1f %.1f %.1f %.1f ring %.1f %.1f %.1f %.1f %d %s"):format(
    f.owner, f.id, name, f.x, f.y, f.w, f.h, r.x, r.y, r.w, r.h, r.width, r.color)
end

function M._reset()
  owners, focus, flagged = {}, nil, false
  says, tick, written = {}, 0, ""
  M._write = function(css)
    if html5 then html5.run(("document.getElementById('canvas').style.cursor=%q"):format(css)) end
  end
end

return M

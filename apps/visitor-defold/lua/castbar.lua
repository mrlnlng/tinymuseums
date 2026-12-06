-- The page's big cast button, for the empty right bar of a sideways phone (web/engine_template.html).
--
-- The button is DOM, outside the canvas, so its touches never reach Defold. This module is the one place
-- that turns the fishing view's presentation state into the JSON the page's canvas draws, and that parses
-- the page's press/release queue. It is pure: no Defold calls (test/castbar_test.lua runs it under LuaJIT).
-- fishing.gui_script makes the single html5.run per frame that writes the state and reads the queue.
local P = require "lua.pondthumb"

local M = {}

-- The full ring, in the gauge's turn coordinates: 0.25 is the top (a Defold pie starts at 3 o'clock and
-- the view rotates the pivot by minus a quarter turn), 1.25 is the same point one turn later. The page
-- draws `(t - 0.25) * 2pi - pi/2`, so these numbers stay exactly the ones the GUI uses.
M.START, M.END = 0.25, 1.25
M.TRACK, M.TRACK_ALPHA = 0x2b1c16, 0.35

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end
M.clamp = clamp

local function norm(t)
  t = t % 1
  if t < 0.25 then t = t + 1 end
  return t
end

-- Split an interval that crosses the top into the two runs the pie can draw.
local function pieces(low, high)
  local a = norm(low)
  local b = a + (high - low)
  if b > 1.25 then return { { a, 1.25 }, { 0.25, b - 1 } } end
  return { { a, b } }
end

-- Paint [a,b] over a sorted, non-overlapping segment list, keeping the untouched parts and merging runs
-- of the same colour/alpha. Copied from fishing.gui_script's layout_controls2 so the DOM ring is the same
-- picture as the in-scene ring, including the gold sweet zone that the charge progress paints over.
local function overlay(segs, a, b, colour, alpha)
  local out = {}
  for _, s in ipairs(segs) do
    if s.b <= a + 1e-9 or s.a >= b - 1e-9 then out[#out + 1] = s else
      if s.a < a - 1e-9 then out[#out + 1] = { a = s.a, b = a, colour = s.colour, alpha = s.alpha } end
      if s.b > b + 1e-9 then out[#out + 1] = { a = b, b = s.b, colour = s.colour, alpha = s.alpha } end
    end
  end
  out[#out + 1] = { a = a, b = b, colour = colour, alpha = alpha }
  table.sort(out, function(x, y) return x.a < y.a end)
  local merged = {}
  for _, s in ipairs(out) do
    local last = merged[#merged]
    if last and last.colour == s.colour and last.alpha == s.alpha and math.abs(last.b - s.a) < 1e-6 then last.b = s.b
    else merged[#merged + 1] = s end
  end
  return merged
end
M.overlay = overlay

-- The final ring segments: the dark track, then the gauge's intervals over it, all multiplied by `dim`.
-- Returns { {a=, b=, colour=0xRRGGBB, alpha=}, ... } sorted by `a`, covering 0.25..1.25 exactly once.
function M.ring(arcs, dim)
  dim = dim or 1
  local segs = overlay({}, M.START, M.END, M.TRACK, M.TRACK_ALPHA)
  for _, arc in ipairs(arcs or {}) do
    for _, p in ipairs(pieces(arc.low, arc.high)) do
      segs = overlay(segs, p[1], p[2], arc.colour, arc.alpha or 1)
    end
  end
  for _, s in ipairs(segs) do s.alpha = s.alpha * dim end
  return segs
end

local BERRY, EDGE, LOW, CREAM = P.COLOUR.berry, P.COLOUR.berry_edge, P.COLOUR.berry_low, P.COLOUR.cream
local GOLD, GOLD_EDGE, GOLD_LOW, GOLD_INK = P.COLOUR.gold, 0x4a2a10, 0xb8862a, P.COLOUR.gold_ink

-- The button's words, face colours and ring, exactly as fishing.gui_script's layout_controls2 draws them.
-- o = { phase, power, reel, easy, holding, unavailable, reveal, net, cooling, net_busy, must_buy,
--       buy_cost, nibble }
function M.action(o)
  o = o or {}
  local s = o
  local phase = s.phase or "idle"
  local face, edge, low, ink = BERRY, EDGE, LOW, CREAM
  local label, sub, icon = "CAST", "", "icon-rod"
  local a, pressed = 1, false
  if s.unavailable then
    label, sub, icon = "BACK", "to bank", nil
  elseif s.reveal then
    label, sub, icon, a = "CAUGHT", "tap the card", nil, 0.55
  elseif s.net then
    label, sub, icon = "SCOOP", s.cooling and "settling" or "tap", "fish-net"
    if s.cooling or s.net_busy then a = 0.55 end
  elseif phase == "charging" then
    label, sub, icon, pressed = "HOLD", ("%d%%"):format(math.floor((s.power or 0) * 100 + 0.5)), nil, true
    face, low = P.COLOUR.berry_pressed, 0x7c1430
  elseif phase == "bite" then
    label, sub, icon = "TAP!", "be quick", nil
    face, edge, low, ink = GOLD, GOLD_EDGE, GOLD_LOW, GOLD_INK
  elseif phase == "reeling" then
    label, sub, icon, pressed = "REEL", s.holding and "holding" or "hold", "icon-rod", s.holding and true or false
  elseif phase == "waiting" then
    label, sub, icon, a = "WAIT", s.nibble and "a nibble" or "for the bite", nil, 0.82
  elseif phase == "flying" then
    label, sub, icon, a = "WAIT", "casting…", nil, 0.58
  elseif phase == "landing" then
    label, sub, icon, a = "WAIT", "landing…", nil, 0.58
  elseif phase == "lost" then
    label, sub = "CAST", "again"
  elseif s.must_buy then
    label, sub, icon = "BUY", s.buy_cost and (tostring(s.buy_cost) .. " stamps") or "", nil
  end

  local arcs, knob = P.gauge(phase, s.power, s.reel, s.easy)
  local dim = 1
  if phase == "flying" or phase == "waiting" or phase == "landing" then dim = 0.62 end
  if phase == "reveal" then dim = 0.5 end
  if s.net and (s.cooling or s.net_busy) then dim = 0.55 end

  return {
    label = label, sub = sub, icon = icon or "",
    face = face, edge = edge, low = low, ink = ink,
    pressed = pressed, disabled = a < 1, alpha = a, marker = knob or -1,
    segments = M.ring(arcs, dim),
    -- A modal picker or a keepsake card owns the screen; the page hides the button but keeps the
    -- ownership flag, so the in-scene button does not flash back underneath.
    hidden = (s.picker_open or s.found) and true or false,
  }
end

-- --- JSON ---------------------------------------------------------------------------------------------
-- Small hand-written JSON so a state costs one short string per frame and the test can compare it exactly.
local function jstr(v)
  return '"' .. tostring(v or ""):gsub('\\', '\\\\'):gsub('"', '\\"') .. '"'
end
M.jstr = jstr

local function jnum(v)
  if v == nil then return "0" end
  if v == math.floor(v) then return ("%d"):format(v) end
  return ("%.4f"):format(v)
end

function M.json(st)
  local segs = {}
  for i, s in ipairs(st.segments or {}) do
    segs[i] = ("[%s,%s,%d,%s]"):format(jnum(s.a), jnum(s.b), s.colour, jnum(s.alpha))
  end
  return ("{\"label\":%s,\"sub\":%s,\"icon\":%s,\"face\":%d,\"edge\":%d,\"low\":%d,\"ink\":%d," ..
    "\"pressed\":%s,\"disabled\":%s,\"alpha\":%s,\"marker\":%s,\"hidden\":%s,\"segments\":[%s]}"):format(
    jstr(st.label), jstr(st.sub), jstr(st.icon), st.face, st.edge, st.low, st.ink,
    st.pressed and "true" or "false", st.disabled and "true" or "false", jnum(st.alpha), jnum(st.marker),
    st.hidden and "true" or "false", table.concat(segs, ","))
end

-- The ONE html5.run of a frame: write the draw state, let the page paint it, and return the page's
-- ownership plus the press/release queue in one round trip. `ring` is the in-scene ring's design size
-- (P.RING); the page multiplies it by the shell's shrink to get CSS px, so 2x is exact on every phone.
function M.script(st, ring)
  return "(function(){window.__tmCastOpen=true;window.__tmCastRing=" .. jnum(ring) .. ";" ..
    "window.__tmCast=" .. M.json(st) .. ";" ..
    "try{if(window.__tmCastDraw)window.__tmCastDraw()}catch(e){}" ..
    "var i=window.__tmCastInput||{};" ..
    "return (window.__tmCastOn===true?'1':'0')+' '+Math.floor(i.downSeq||0)+' '+" ..
    "Math.floor(i.upSeq||0)+' '+Math.floor(i.downAt||0)+' '+Math.floor(i.upAt||0)})()"
end

function M.parse_reply(reply)
  if type(reply) ~= "string" then return false, 0, 0, 0, 0 end
  local on, dseq, useq, down, up = reply:match("^([01]) (%d+) (%d+) (%d+) (%d+)$")
  if not on then return false, 0, 0, 0, 0 end
  return on == "1", tonumber(dseq) or 0, tonumber(useq) or 0, tonumber(down) or 0, tonumber(up) or 0
end

function M.open_script(ring)
  return "(function(){window.__tmCastOpen=true;window.__tmCastRing=" .. jnum(ring) ..
    ";window.__tmCastInput={downSeq:0,upSeq:0,downAt:0,upAt:0};window.__tmCast=null;''})()"
end

function M.close_script()
  return "(function(){window.__tmCastOpen=false;window.__tmCastOn=false;window.__tmCast=null;" ..
    "window.__tmCastInput={downSeq:0,upSeq:0,downAt:0,upAt:0};try{if(window.__tmCastHide)window.__tmCastHide()}catch(e){};''})()"
end

return M

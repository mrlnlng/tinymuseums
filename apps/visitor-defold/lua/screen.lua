-- The one conversion between the browser window and the GUI's 390x844 design space.
--
-- game.project lays the GUI out at 390x844 and fit-scales it into the canvas, centred:
--   k  = min(w / 390, h / 844)          window pixels per design unit
--   ox = (w - 390 * k) / 2, oy = (h - 844 * k) / 2
-- A node at design (gx, gy) is drawn at window (ox + gx * k, oy + (844 - gy) * k); GUI y and
-- action.screen_y both run up from the bottom (action.screen_x from the left). Defold's
-- action.x/action.y are the same point in *stretched* 390x844 units, so arithmetic against node
-- positions must never use them: gui.pick_node takes them as they are, everything else uses press().
--
-- w and h are window pixels: the units of window.get_size() on html5, which are the canvas backing
-- pixels (CSS px times devicePixelRatio). They may equivalently be the CSS window size at DPR 1;
-- fit/to_gui/edges scale with them, css_scale and gui_to_css use dpr. On html5 live() takes the CSS
-- size from the canvas element, so during a quality-governor ratio step (announced ratio new, backing
-- still old) css_w/css_h stay the frame's real CSS size and dpr is the ratio the canvas actually has.
-- No Defold calls except live() and press(), both guarded, so the pure functions run under test/run.lua.
local ScreenScale = require "lua.screen_scale"
local M = {}

M.DESIGN_W, M.DESIGN_H = 390, 844

-- Fit scale and centring offset in window pixels.
function M.fit(w, h)
  local k = math.min(w / M.DESIGN_W, h / M.DESIGN_H)
  return k, (w - M.DESIGN_W * k) / 2, (h - M.DESIGN_H * k) / 2
end

-- action.screen_x/screen_y (window pixels; x from the left, y up from the bottom, as Defold
-- reports them) to GUI design units.
function M.to_gui(sx, sy, w, h)
  local k, ox, oy = M.fit(w, h)
  return (sx - ox) / k, (sy - oy) / k
end

-- The visible window's edges in GUI design units: left < 0 and right > 390 on wide windows.
function M.edges(w, h)
  local k, ox, oy = M.fit(w, h)
  return -ox / k, M.DESIGN_W + ox / k, -oy / k, M.DESIGN_H + oy / k
end

-- Design units per CSS px: the node scale that draws a web CSS length at the same CSS size.
-- A design unit already spans dpr / k CSS px, so dpr / k design units are one CSS px. The clamp
-- keeps a 390-px-wide card inside a narrow window (the height follows the fit).
function M.css_scale(w, h, dpr)
  local k = M.fit(w, h)
  local scale = dpr / k
  -- A 390x844 card at this node scale must fit both visible design dimensions.
  local width_fit = w / (M.DESIGN_W * k)
  local height_fit = h / (M.DESIGN_H * k)
  return math.min(scale, width_fit, height_fit)
end

-- GUI design units to CSS px from the canvas's top-left (y flipped: GUI y 0 is the bottom).
function M.gui_to_css(gx, gy, w, h, dpr)
  local k, ox, oy = M.fit(w, h)
  return (ox + gx * k) / dpr, (oy + (M.DESIGN_H - gy) * k) / dpr
end

-- Design units per CSS px without the card guard: what the HUD uses to keep the web's CSS size.
function M.css_px(w, h, dpr)
  local k = M.fit(w, h)
  return dpr / k
end

-- The web player's layout bucket (globals.css:80-118): phones fill the window edge to edge.
function M.phone(css_w, css_h, coarse)
  if css_w <= 460 then return true end
  if coarse and css_w <= 900 then return true end
  if coarse and css_h <= 500 then return true end
  return false
end

local coarse_cache

-- Is the page's primary pointer coarse? Asked once; a browser does not switch input types.
function M.coarse()
  if coarse_cache == nil then
    coarse_cache = false
    if html5 then
      local ok, v = pcall(html5.run, "matchMedia('(pointer: coarse)').matches?'1':''")
      coarse_cache = ok and v == "1" or false
    elseif sys and sys.get_sys_info then
      local name = sys.get_sys_info().system_name
      coarse_cache = name == "iPhone OS" or name == "Android"
    end
  end
  return coarse_cache
end

-- The canvas element's CSS box. During a quality-governor ratio change the shell installs the new
-- ratio at once but holds the canvas backing resize while a pointer is down or a release is being
-- consumed (about 600 ms in the audited trace). window.get_size() and window.get_display_scale()
-- then disagree for that whole window, so w/dpr is not the frame's CSS size. The element's CSS box
-- never moves during a ratio step: it is the stage the shell laid out, and only the canvas backing
-- follows the ratio. One JS call per frame; the small wall-time cache serves the several GUIs that
-- ask in the same frame.
local canvas_css_t, canvas_css_w, canvas_css_h
local function canvas_css()
  if not html5 then return nil end
  local now = socket and socket.gettime and socket.gettime() or os.clock()
  if canvas_css_t and now - canvas_css_t < 0.001 then return canvas_css_w, canvas_css_h end
  local ok, v = pcall(html5.run, "(function(){var c=document.getElementById('canvas');if(!c)return '';var r=c.getBoundingClientRect();return r.width+' '+r.height})()")
  if not ok or type(v) ~= "string" then return nil end
  local cw, ch = v:match("^([%d%.]+) ([%d%.]+)$")
  cw, ch = tonumber(cw), tonumber(ch)
  if not cw or not ch or cw <= 0 or ch <= 0 then return nil end
  canvas_css_t, canvas_css_w, canvas_css_h = now, cw, ch
  return cw, ch
end

-- Fallback when the canvas element cannot be read (native builds, the first frame, plain Lua): accept
-- a new w/dpr size only after it repeats, so a ratio change does not flash a wrong CSS size.
local stable_w, stable_h, pending_w, pending_h, pending_t
local function stable_css(w, h, dpr)
  local cw, ch = w / dpr, h / dpr
  if not stable_w then stable_w, stable_h = cw, ch return cw, ch end
  if math.abs(cw - stable_w) <= 0.5 and math.abs(ch - stable_h) <= 0.5 then
    pending_w, pending_h = nil, nil
    return stable_w, stable_h
  end
  -- Wall time, not CPU time: a browser can spend a whole resize inside one frame's CPU slice.
  local now = socket and socket.gettime and socket.gettime() or os.clock()
  if pending_w and math.abs(cw - pending_w) <= 0.01 and math.abs(ch - pending_h) <= 0.01
    and now - pending_t >= 0.025 then
    stable_w, stable_h, pending_w, pending_h = cw, ch, nil, nil
    return cw, ch
  end
  if not pending_w or math.abs(cw - pending_w) > 0.01 or math.abs(ch - pending_h) > 0.01 then
    pending_w, pending_h, pending_t = cw, ch, now
  end
  return stable_w, stable_h
end

-- The shell's phone bucket, published in window.__tmScreen by web/engine_template.html. The shell
-- owns the media-query decision (it sees window.innerWidth/innerHeight, not the framed canvas), so
-- Lua must not re-derive it from the canvas CSS size. Asked again when the canvas size changes.
local shell_phone, shell_phone_sig
local function published_phone(w, h)
  if not html5 then return nil end
  local sig = w .. "x" .. h
  -- The template publishes __tmScreen after the engine's first frame; retry until it is there.
  if sig ~= shell_phone_sig or shell_phone == nil then
    -- '' while the template has not published __tmScreen yet, so a missing answer keeps nil and the
    -- next call asks again instead of locking the computer bucket in until the canvas changes.
    local ok, v = pcall(html5.run, "(window.__tmScreen?(window.__tmScreen.phone?'1':'0'):'')")
    if ok and (v == "1" or v == "0") then
      shell_phone = v == "1"
      shell_phone_sig = sig
    end
  end
  return shell_phone
end

-- The live window: physical size, DPR, fit/offset, CSS size, design edges, CSS scale and the
-- web's phone bucket. Reads the canvas element and Defold's window API; the fallback is the design
-- size at DPR 1.
function M.live()
  local w, h, dpr = M.DESIGN_W, M.DESIGN_H, 1
  if window and window.get_size then
    local ok, ww, wh = pcall(window.get_size)
    if ok and ww and wh then w, h = ww, wh end
    if window.get_display_scale then
      local okd, d = pcall(window.get_display_scale)
      if okd and d and d > 0 then dpr = d end
    end
  end
  local k, ox, oy = M.fit(w, h)
  local left, right, bottom, top = M.edges(w, h)
  -- The canvas's real CSS box when the page can be asked; the engine's w/dpr race then cannot move
  -- the layout. Native builds and the pre-canvas first frame keep the stable_css fallback.
  local css_w, css_h = canvas_css()
  local effective
  if css_w and w > 0 then
    effective = w / css_w
    -- The ratio the canvas actually has (backing / CSS), not the one the engine has announced.
    dpr = effective
  else
    css_w, css_h = stable_css(w, h, dpr)
    effective = w / css_w
  end
  local shell = published_phone(w, h)
  local coarse = M.coarse()
  local ss = ScreenScale.decide(css_w, css_h, coarse)
  local page_dpr = dpr
  local phone = shell == nil and M.phone(css_w, css_h, coarse) or shell
  if ss.mode == "phone_landscape" then
    -- Laid out as a computer window ss.h tall: one layout px is ss.s CSS px.
    css_w, css_h, effective, dpr, phone = ss.w, ss.h, effective * ss.s, dpr * ss.s, false
  end
  return {
    mode = ss.mode, shrink = ss.s, boost = ss.boost, panel_boost = ss.panel_boost,
    page_dpr = page_dpr, -- window pixels per page CSS px, for DOM overlays (gui_to_css)
    w = w, h = h, dpr = dpr, k = k, ox = ox, oy = oy,
    css_w = css_w, css_h = css_h,
    left = left, right = right, bottom = bottom, top = top,
    scale = math.min(effective / k, w / (M.DESIGN_W * k), h / (M.DESIGN_H * k)), -- 390x844 card
    css = effective / k, -- exact: layout and sizes use this so the web's CSS px match
    -- The shell's answer when it publishes one; the pure rule is the test/installed-app fallback.
    phone = phone,
  }
end

-- Window pixels per layout px: window.get_display_scale() on computers, times the shrink on a
-- sideways phone. Scripts converting window pixels to CSS px use this so they see the 600-tall layout.
function M.display_scale()
  return M.live().dpr
end

-- S drawn `factor` times larger, still filling the window: the web's `scale: var(--tap-boost)` on an
-- edge-anchored layer. Anything placed from S.left/right/top/bottom keeps its edge and grows.
function M.boosted(S, factor)
  local b = {}
  for key, v in pairs(S) do b[key] = v end
  b.css, b.scale = S.css * factor, S.scale * factor
  b.css_w, b.css_h = S.css_w / factor, S.css_h / factor
  return b
end

-- A corner button's size in an S's layout px: with ui_live (S.ui) that is the phone's finger size in
-- real CSS px; with tap_live a sideways phone's boost is taken back out.
function M.corner_px(S, computer_px, phone_px)
  if S.ui then return (S.phone or S.mode == "phone_landscape") and phone_px or computer_px end
  if S.mode == "phone_landscape" then return phone_px / (S.shrink * S.boost) end
  return S.phone and phone_px or computer_px
end

-- live() for corner controls and the HUD (boost), and for panels and drawers (panel_boost).
function M.tap_live() local S = M.live(); return M.boosted(S, S.boost) end
function M.panel_live() local S = M.live(); return M.boosted(S, S.panel_boost) end

-- live() for cards, sheets, the viewer and the HUD's panel: their layout is the web's own CSS layout at
-- the window's real CSS size. A sideways phone keeps its 600-tall scene, but these overlays are drawn
-- at the page's 390-tall CSS sizes (a 16 px input stays 16 px, so Safari does not zoom it), not shrunk
-- with the scene. On every other window it is live().
function M.ui_live()
  local S = M.live()
  if S.mode == "phone_landscape" and S.shrink and S.shrink > 0 then
    S = M.boosted(S, 1 / S.shrink)
    -- One ui_live CSS px is one real CSS px: the shared size helpers must not boost it again.
    S.ui = true
  end
  return S
end

-- A pointer event's canvas and its point in GUI design units, recorded by the HTML5 shell
-- (web/engine_template.html, noteInput) from the canvas that event was converted with. down=true is
-- the press point, which can differ from the latest move when the engine coalesces them in one frame.
local cache = { [true] = {}, [false] = {} }
local function event_point(down)
  if not html5 then return nil end
  -- The HUD asks for the same action two or three times (hit test, release, volume); one JS call.
  local c = cache[down]
  local now = socket and socket.gettime and socket.gettime() or os.clock()
  if c.t and now - c.t < 0.001 then return c.w, c.h, c.x, c.y end
  local js = down
    and "(typeof window.__tmDownGx==='number'?((window.__tmDownW||0)+' '+(window.__tmDownH||0)+' '+window.__tmDownGx+' '+window.__tmDownGy):'')"
    or "(typeof window.__tmInputGx==='number'?((window.__tmInputW||0)+' '+(window.__tmInputH||0)+' '+window.__tmInputGx+' '+window.__tmInputGy):'')"
  local ok, v = pcall(html5.run, js)
  if not ok or type(v) ~= "string" then return nil end
  local ew, eh, x, y = v:match("^(%d+) (%d+) (-?[%d.]+) (-?[%d.]+)$")
  if not ew then return nil end
  c.t, c.w, c.h, c.x, c.y = now, tonumber(ew), tonumber(eh), tonumber(x), tonumber(y)
  return c.w, c.h, c.x, c.y
end

-- The press in GUI design units, from action.screen_x/screen_y. Falls back to the stretched
-- action.x/action.y when the engine does not send screen coordinates.
function M.press(action, screen)
  local s = screen or M.live()
  local sx, sy = action.screen_x, action.screen_y
  -- Two engine-side mismatches the shell's event points fix:
  --  * a press can be coalesced with a move into one frame, so the engine's pressed action already
  --    carries the moved position; the press must be the DOM mousedown point (the web's hit target);
  --  * window.get_size() is polled once a frame, so just after a canvas resize the action can be
  --    built from the old window while the event was converted with the new canvas.
  if html5 then
    if action.pressed then
      local ew, eh, ex, ey = event_point(true)
      if ew and eh then return ex, ey end
    else
      local ew, eh, ex, ey = event_point(false)
      if ew and eh and (ew ~= s.w or eh ~= s.h) then return ex, ey end
    end
  end
  if sx == nil and action.x ~= nil then sx = action.x * s.w / M.DESIGN_W end
  -- action.y is stretched 0..DESIGN_H up from the bottom, like action.screen_y.
  if sy == nil and action.y ~= nil then sy = action.y * s.h / M.DESIGN_H end
  return M.to_gui(sx or 0, sy or 0, s.w, s.h)
end

return M

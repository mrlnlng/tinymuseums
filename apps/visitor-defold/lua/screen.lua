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
-- The viewport and event helpers guard their Defold calls so the geometry runs under test/run.lua.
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

-- The shell's sideways-phone page, published in window.__tmScreen by web/engine_template.html. On a
-- sideways phone the canvas is the *desktop stage* inside a beige page (the template scales the stage
-- by s and leaves the page margins), so screen_scale.decide must see the browser window, not the
-- canvas box. The shell owns that decision; it publishes the window size and the shrink. Asked again
-- when the canvas size changes.
local shell_meta, shell_meta_sig
local function published_meta(w, h)
  if not html5 then return nil end
  local sig = w .. "x" .. h
  if sig ~= shell_meta_sig or shell_meta == nil then
    local ok, v = pcall(html5.run,
      "(function(){var s=window.__tmScreen;if(!s)return '';return (s.sideways?'1':'0')+' '+"
      .. "(s.windowW||window.innerWidth)+' '+(s.windowH||window.innerHeight)+' '+"
      .. "(s.shrink||1)})()")
    if ok and type(v) == "string" then
      local side, ww, wh, sh = v:match("^([01]) ([%d%.]+) ([%d%.]+) ([%d%.]+)$")
      if side then
        shell_meta = { sideways = side == "1", windowW = tonumber(ww), windowH = tonumber(wh),
          shrink = tonumber(sh) or 1 }
        shell_meta_sig = sig
      end
    end
  end
  return shell_meta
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

-- The page's safe-area insets (notch, rounded corners, home bar), real CSS px. The shell publishes
-- them with __tmScreen on every resize; the scene still draws edge to edge, and only tappable chrome
-- is offset by these. Cached per canvas size like published_phone.
local shell_safe, shell_safe_sig
local function published_safe(w, h)
  if not html5 then return nil end
  local sig = w .. "x" .. h
  if sig ~= shell_safe_sig or shell_safe == nil then
    local ok, v = pcall(html5.run, "(function(){var s=window.__tmScreen&&window.__tmScreen.insets;return s?(s.top+' '+s.right+' '+s.bottom+' '+s.left):''})()")
    if ok and type(v) == "string" then
      local t, r, b, l = v:match("^(-?[%d%.]+) (-?[%d%.]+) (-?[%d%.]+) (-?[%d%.]+)$")
      if t then
        shell_safe = { top = tonumber(t) or 0, right = tonumber(r) or 0,
          bottom = tonumber(b) or 0, left = tonumber(l) or 0 }
        shell_safe_sig = sig
      end
    end
  end
  return shell_safe
end

-- The installed app's safe-area insets in real CSS px (points). Defold's Lua API gives no insets, so this
-- is an estimate by shape: a notched or Dynamic Island iPhone is longer than 2:1, and its sideways
-- sides, home bar and top edge need these margins (rounded corners cut anything closer).
-- shortcut: a fixed estimate, not the device's own numbers; replace with a native extension call
-- (tmsecure) if an iPad or a different notch ever needs exact values.
local function native_safe(w, h, dpr)
  local zero = { top = 0, right = 0, bottom = 0, left = 0 }
  if html5 or not M.coarse() or not (dpr and dpr > 0) then return zero end
  if w >= h then
    if w / h > 2 then return { top = 0, right = 59, bottom = 21, left = 59 } end
  elseif h / w > 2 then
    return { top = 59, right = 0, bottom = 34, left = 0 }
  end
  return zero
end

-- The layout window size last published for the page's tap-to-jump button test (lua/joystick.lua
-- rects are in these units). Only changes are written.
local published_layout_w, published_layout_h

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
  local native_dpr = dpr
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
  local meta = published_meta(w, h)
  local safe = published_safe(w, h)
  local coarse = M.coarse()
  -- A sideways phone's canvas is the scaled desktop stage: decide() must see the browser window (the
  -- page), while every other window's canvas box already is its layout window.
  local page_w, page_h = css_w, css_h
  if meta and meta.sideways and meta.windowW and meta.windowH then
    page_w, page_h = meta.windowW, meta.windowH
  end
  local ss = ScreenScale.decide(page_w, page_h, coarse)
  local visible_css_w, visible_css_h = css_w, css_h
  local page_dpr = dpr
  local phone = shell == nil and M.phone(css_w, css_h, coarse) or shell
  local mode = ss.mode
  local shrink = ss.s
  local sideways = false
  if ss.mode == "phone_landscape" then
    -- The exact desktop copy: lay the screens out for the desktop stage (ss.w x ss.h) and draw every
    -- layout px at ss.s real CSS px. The shell hands the engine that stage as the canvas, so all of
    -- the desktop's CSS sizes, positions and font sizes apply unchanged. Report mode "desktop" so no
    -- phone-specific layout branch runs; the beige page margins sit outside the canvas.
    css_w, css_h = ss.w, ss.h
    visible_css_w, visible_css_h = ss.w, ss.h
    effective, dpr = effective * ss.s, dpr * ss.s
    phone, mode, shrink, sideways = false, "desktop", 1, true
    -- The stage sits in the page's beige margins, and the desktop chrome keeps its desktop insets
    -- (the side notch is over the beige, not over the stage). The phone's page insets do not move
    -- the exact copy; see the report's note on the home-bar sliver.
    safe = { top = 0, right = 0, bottom = 0, left = 0 }
  end
  -- A thumb-sized phone app draws its panels (settings, backpack, letters, sheets) larger than the web's
  -- shrunk desktop copy does (owner: too small on the iPhone).
  local native_panel_boost = (not html5 and coarse) and M.NATIVE_UI_SCALE or nil
  if not html5 then
    -- Points to layout px. The layout may be device pixels (this app's phone) or a scaled stage, so
    -- measure it: layout px per point = the layout's long side over the screen's long side in points
    -- (3 device px per point on every phone this long, 2 on the older notched ones).
    local n = native_safe(w, h, native_dpr)
    local long_px = math.max(w, h)
    local per_pt = (w >= h and css_w or css_h) / (long_px / (long_px >= 2300 and 3 or 2))
    safe = { top = n.top * per_pt, right = n.right * per_pt, bottom = n.bottom * per_pt, left = n.left * per_pt }
  end
  if html5 and (css_w ~= published_layout_w or css_h ~= published_layout_h) then
    pcall(html5.run, ("window.__tmLayout={w:%.4f,h:%.4f};''"):format(css_w, css_h))
    published_layout_w, published_layout_h = css_w, css_h
  end
  return {
    mode = mode, shrink = shrink, boost = ss.boost, panel_boost = native_panel_boost or ss.panel_boost,
    page_dpr = page_dpr, -- window pixels per page CSS px, for DOM overlays (gui_to_css)
    w = w, h = h, dpr = dpr, k = k, ox = ox, oy = oy,
    css_w = css_w, css_h = css_h,
    -- The visible layout window: the desktop stage on a sideways phone, else the canvas box.
    visible_w = visible_css_w, visible_h = visible_css_h,
    -- Safe-area insets, real CSS px (the scene draws under them; chrome does not).
    safe = safe,
    left = left, right = right, bottom = bottom, top = top,
    scale = math.min(effective / k, w / (M.DESIGN_W * k), h / (M.DESIGN_H * k)), -- 390x844 card
    css = effective / k, -- exact: layout and sizes use this so the web's CSS px match
    -- The shell's answer when it publishes one; the pure rule is the test/installed-app fallback.
    phone = phone,
    -- True only on the sideways phone's exact desktop copy: touch-only overlays (the chat sheet)
    -- must use their desktop layout too, while tablets keep their touch layout.
    sideways = sideways,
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
  if not html5 and S.safe and factor ~= 1 then
    -- Native insets are layout px; a boosted layout has fewer of them across the same screen.
    b.safe = { top = S.safe.top / factor, right = S.safe.right / factor,
      bottom = S.safe.bottom / factor, left = S.safe.left / factor }
  end
  if not html5 and factor ~= 1 and S.visible_w and S.visible_h then
    -- The visible window is in the same layout px as css_w/css_h here (no beige page around the canvas),
    -- so it shrinks with them; left alone, a sheet centred on it lands off the screen.
    b.visible_w, b.visible_h = S.visible_w / factor, S.visible_h / factor
  end
  return b
end

-- How much larger the installed phone app draws its panels than the web's layout (owner: too small on
-- the iPhone). The ONE knob: the toolbar, settings panel, sheets, letters and backpack all scale from it.
M.NATIVE_UI_SCALE = 2.0

-- The one place that applies it. ui_live, panel_live and panel_fit_live all go through here, so a
-- panel cannot end up on a different scale than the rest. On the web S.panel_boost is the web's own.
local function ui_scaled(S)
  return M.boosted(S, S.panel_boost)
end

-- A corner button's size in an S's layout px: with ui_live (S.ui) that is the phone's finger size in
-- real CSS px; with tap_live a sideways phone's boost is taken back out. The phone size is capped by
-- screen_scale.corner_css from the real visible height, so it stays 44-52 px on a short screen.
function M.corner_px(S, computer_px, phone_px)
  local want = phone_px or ScreenScale.CORNER_PHONE
  local height = S.visible_h or S.css_h
  -- Only a touch target is clamped to 44-52; small layout values (the 14 px gap between the house
  -- and the gear) must keep their web size.
  if height and want >= ScreenScale.CORNER_MIN then want = ScreenScale.corner_css(height, want) end
  if S.ui then return (S.phone or S.mode == "phone_landscape") and want or computer_px end
  if S.mode == "phone_landscape" then return want / (S.shrink * S.boost) end
  return S.phone and want or computer_px
end

-- A real CSS length (an env(safe-area-inset-*) or a panel size) in S's GUI design units.
function M.css_units(S, css_px)
  return (css_px or 0) * (S.page_dpr or 1) / (S.k or 1)
end

-- The safe-area inset `side` ("left", "right", "top", "bottom") in S's design units.
function M.safe_units(S, side)
  return M.css_units(S, (S.safe and S.safe[side]) or 0)
end

-- Does a panel drawn at w x h real CSS px still fit the visible window? Returns the factor a panel
-- should shrink by (1 when it fits). The shared fit rule, in real CSS px.
function M.panel_fit(S, w, h, margin)
  return ScreenScale.fit(w, h, S.visible_w or S.css_w, S.visible_h or S.css_h, margin)
end

-- live() for corner controls and the HUD (boost), and for panels and drawers (panel_boost).
function M.tap_live() local S = M.live(); return M.boosted(S, S.boost) end
function M.panel_live() return ui_scaled(M.live()) end

-- Reflow scrollable panels such as the backpack and pond shop towards the browser's CSS size.
-- A very short landscape frame keeps a minimum layout height for the fixed header and scrolling area.
-- Everywhere else use the normal panel scale.
function M.panel_fit_live()
  local S = M.live()
  if S.sideways then
    -- The scene reports desktop mode after the shell applies its landscape shrink.
    -- Keep scrollable panels readable while retaining room for their header and scroll area.
    local factor = math.min(S.page_dpr / S.dpr, S.css_h / 310)
    S = M.boosted(S, math.max(1, factor))
    S.ui = true
  else
    S = ui_scaled(S)
  end
  return S
end

-- A fixed-size panel/card laid out against the 600-tall computer stage (the fishing HUD's bottom
-- panel, the camera's album): keep the web's panel boost while a VIRTUAL_HEIGHT-tall card at that
-- boost still fits the visible window, then shrink it by the shared fit rule. The returned view also
-- carries the capped `panel_boost` the caller must use for its own f * size arithmetic.
function M.panel_card_live(S)
  S = S or M.live()
  local b = S.panel_boost
  if S.mode == "phone_landscape" then
    local real = ScreenScale.VIRTUAL_HEIGHT * (S.shrink or 1) * b
    local f = ScreenScale.fit(real, real, S.visible_w or S.css_w, S.visible_h or S.css_h, ScreenScale.PANEL_MARGIN)
    b = b * f
  end
  local V = M.boosted(S, b)
  V.panel_boost = b
  return V
end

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
  elseif not html5 then
    -- The installed app: settings, sheets, letters and the toolbar share the native scale (html5 is
    -- untouched: the web keeps its own).
    S = ui_scaled(S)
  end
  return S
end

-- A pointer event's canvas and its point in GUI design units, recorded by the HTML5 shell
-- (web/engine_template.html, noteInput) from the canvas that event was converted with. down=true is
-- the press point, which can differ from the latest move when the engine coalesces them in one frame.
local cache = { [true] = {}, [false] = {}, release = {} }
local function event_point(down)
  if not html5 then return nil end
  -- The HUD asks for the same action two or three times (hit test, release, volume); one JS call.
  local c = cache[down]
  local now = socket and socket.gettime and socket.gettime() or os.clock()
  if c.t and now - c.t < 0.001 then return c.w, c.h, c.x, c.y end
  -- The press is re-converted from its page point with the *current* canvas: a Safari bar change can
  -- resize the canvas between the DOM press and the frame that samples it. A move already carries the
  -- canvas it was converted with, so it only needs the engine-size disagreement check below.
  local js
  if down then
    local prefix = down == "release" and "__tmUp" or "__tmDown"
    local x, y = "window." .. prefix .. "Cx", "window." .. prefix .. "Cy"
    js = "(function(){if(typeof " .. x .. "!=='number')return '';var c=document.getElementById('canvas');"
      .. "if(!c)return '';var r=c.getBoundingClientRect();if(!r.width||!r.height)return '';"
      .. "var w=c.width,h=c.height;var sx=(" .. x .. "-r.left)*w/r.width;"
      .. "var sy=h-(" .. y .. "-r.top)*h/r.height;var k=Math.min(w/390,h/844);"
      .. "var ox=(w-390*k)/2,oy=(h-844*k)/2;return w+' '+h+' '+((sx-ox)/k)+' '+((sy-oy)/k)})()"
  else
    js = "(typeof window.__tmInputGx==='number'?((window.__tmInputW||0)+' '+(window.__tmInputH||0)+' '+window.__tmInputGx+' '+window.__tmInputGy):'')"
  end
  local ok, v = pcall(html5.run, js)
  if not ok or type(v) ~= "string" then return nil end
  local ew, eh, x, y = v:match("^(%d+) (%d+) (-?[%d.]+) (-?[%d.]+)$")
  if not ew then return nil end
  c.t, c.w, c.h, c.x, c.y = now, tonumber(ew), tonumber(eh), tonumber(x), tonumber(y)
  return c.w, c.h, c.x, c.y
end

-- Use the same canvas coordinates for preview and placement, and preserve the release point
-- even when the next browser move arrives before Defold processes the button event.
function M.placement_point(action)
  if html5 then
    local ew, _, x, y = event_point(action.released and "release" or action.pressed == true)
    if ew then
      local w, h = window.get_size()
      local k, ox, oy = M.fit(w, h)
      return ox + x * k, oy + y * k
    end
  end
  return action.screen_x, action.screen_y
end

-- The page toolbar's top in a scene's layout px (y down from the canvas top), or 0 while it is
-- hidden. __tmToolbarStageTop is page CSS px from the frame's top; a sideways phone draws one layout
-- px at S.shrink page px, so the scene's own coordinates are page px / shrink. Scenes that anchor a
-- control to the bottom keep it 8 layout px above this line (see lua/pondthumb.lua, main/room/decor).
function M.toolbar_top(S)
  if not html5 then return 0 end
  local ok, v = pcall(html5.run, "window.__tmToolbarStageTop||0")
  local top = ok and tonumber(v) or 0
  if not top or top <= 0 then return 0 end
  return top / ((S and S.shrink) or 1)
end

-- Percy's corner (the toolbar's mail button, top-left of the frame) as fractions of the frame:
-- right edge / frame width, bottom edge / frame height. nil while the bar is hidden.
function M.toolbar_mail()
  if not html5 then return nil end
  local ok, v = pcall(html5.run, "window.__tmToolbarMailBox||''")
  if not ok or type(v) ~= "string" then return nil end
  local r, b = v:match("^([%d.]+) ([%d.]+)$")
  if not r then return nil end
  return tonumber(r), tonumber(b)
end

-- The height occupied by the toolbar, mail and goal, as a fraction of the game frame.
function M.toolbar_header()
  if not html5 then return 0 end
  local ok, value = pcall(html5.run, "String(window.__tmToolbarHeader||0)")
  return ok and (tonumber(value) or 0) or 0
end

-- The toolbar's top-right corner (the pill, and the chat panel or its bubble under it) as fractions of
-- the frame: its left edge / frame width, its bottom edge / frame height. nil while the bar is hidden.
-- A scene keeps its own top-right controls out of it (main/pond/fishing.gui_script).
function M.toolbar_corner()
  if not html5 then return nil end
  local ok, v = pcall(html5.run, "window.__tmToolbarCorner||''")
  if not ok or type(v) ~= "string" then return nil end
  local l, b = v:match("^([%d.]+) ([%d.]+)$")
  if not l then return nil end
  return tonumber(l), tonumber(b)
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

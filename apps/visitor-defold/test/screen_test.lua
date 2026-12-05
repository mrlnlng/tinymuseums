-- lua/screen.lua: the fit, centring, edges and CSS conversions, against the web's three shapes and
-- the two desktop windows. w/h are window pixels (window.get_size(), i.e. canvas backing pixels),
-- so a 390x844 CSS viewport at DPR 3 is the 1170x2532 window tested here.
local S = require "lua.screen"

local CASES = {
  { name = "390x844@3", css_w = 390, css_h = 844, dpr = 3 },
  { name = "375x667@2", css_w = 375, css_h = 667, dpr = 2 },
  { name = "1920x1080@1", css_w = 1920, css_h = 1080, dpr = 1 },
  { name = "1280x800@1", css_w = 1280, css_h = 800, dpr = 1 },
  { name = "3440x1440@1", css_w = 3440, css_h = 1440, dpr = 1 },
}

local function window_of(c) return c.css_w * c.dpr, c.css_h * c.dpr end

test("screen: the fit scale and centring offset are min(w/390, h/844) in window pixels", function()
  for _, c in ipairs(CASES) do
    local w, h = window_of(c)
    local k, ox, oy = S.fit(w, h)
    eq(k, math.min(w / 390, h / 844), c.name .. " k")
    eq(ox, (w - 390 * k) / 2, c.name .. " ox")
    eq(oy, (h - 844 * k) / 2, c.name .. " oy")
    ok(math.abs(ox + 390 * k + ox - w) < 1e-9, c.name .. " horizontally centred")
    ok(math.abs(oy + 844 * k + oy - h) < 1e-9, c.name .. " vertically centred")
  end
end)

test("screen: known button centres map back to their design positions at every window size", function()
  -- The HUD pilot's controls in design units: gear top-right, chat bottom-right, the minimap fold,
  -- the settings volume track and a settings row.
  local buttons = {
    gear = { 358, 812 },
    chat = { 388.5, 26 },
    fold = { 166.6, 813.59 },
    volume_60 = { 292.7, 517 },
    account = { 250, 742 },
  }
  for _, c in ipairs(CASES) do
    local w, h = window_of(c)
    local k, ox, oy = S.fit(w, h)
    for name, b in pairs(buttons) do
      local sx, sy = ox + b[1] * k, oy + b[2] * k
      local gx, gy = S.to_gui(sx, sy, w, h)
      near(gx, b[1], 1e-9, c.name .. " " .. name .. " x")
      near(gy, b[2], 1e-9, c.name .. " " .. name .. " y")
    end
  end
end)

test("screen: the visible window's edges are the design card plus the fit gaps", function()
  local w, h = window_of(CASES[1])
  local l, r, b, t = S.edges(w, h)
  eq(l, 0); eq(r, 390); eq(b, 0); eq(t, 844) -- a phone is exactly the design shape
  for _, c in ipairs({ CASES[3], CASES[4], CASES[5] }) do
    local w, h = window_of(c)
    local l, r, b, t = S.edges(w, h)
    ok(l < 0, c.name .. " left " .. l)
    ok(r > 390, c.name .. " right " .. r)
    near(r - l, 390 + 2 * (-l), 1e-9, c.name .. " symmetric")
    near(b, 0, 1e-9); near(t, 844, 1e-9) -- all three windows are wider than the design's ratio
  end
  -- 375x667 is taller than 390:844, so the extra width shows on both sides.
  local w, h = window_of(CASES[2])
  local l, r = S.edges(w, h)
  ok(l < 0 and r > 390, "375x667 shows the walls past 390")
end)

test("screen: css_scale gives a CSS px the same size as the web, but keeps 390 wide inside a narrow window", function()
  local expected = { [1] = 1, [2] = 1, [3] = 1 / math.min(1920 / 390, 1080 / 844) }
  for i, c in ipairs({ CASES[1], CASES[2], CASES[3] }) do
    local w, h = window_of(c)
    near(S.css_scale(w, h, c.dpr), expected[i], 1e-9, c.name .. " css_scale")
  end
  -- 1280x800 is shorter than 844 CSS px, so the height clamp sets the card scale to 1.
  local w, h = window_of(CASES[4])
  near(S.css_scale(w, h, 1), 1, 1e-9, "1280x800 css_scale")
  -- Ultrawide: the design is height-scaled, so a CSS px is smaller in design units.
  w, h = window_of(CASES[5])
  near(S.css_scale(w, h, 1), 844 / h, 1e-9, "3440x1440 css_scale")
  for _, c in ipairs({ CASES[1], CASES[2], CASES[3], CASES[4], CASES[5] }) do
    local w, h = window_of(c)
    local l, r, b, t = S.edges(w, h)
    local scale = S.css_scale(w, h, c.dpr)
    ok(390 * scale <= (r - l) + 1e-9, c.name .. ": a 390 px card fits the visible width")
    ok(844 * scale <= (t - b) + 1e-9, c.name .. ": a 844 px card fits the visible height")
    -- The HUD uses the exact CSS scale, so a 40 px button is 40 CSS px even on a 375 phone.
    near(S.css_px(w, h, c.dpr), c.dpr / math.min(w / 390, h / 844), 1e-9, c.name .. " css_px")
  end
end)

test("screen: gui_to_css flips y and scales into canvas CSS pixels", function()
  local w, h = window_of(CASES[1])
  local x, y = S.gui_to_css(358, 812, w, h, 3)
  near(x, 358, 1e-9); near(y, 32, 1e-9) -- the gear's centre is 12+16 px from the top-right
  w, h = window_of(CASES[3])
  x, y = S.gui_to_css(358, 812, w, h, 1)
  near(x, (w - 390 * (h / 844)) / 2 + 358 * (h / 844), 1e-9)
  near(y, 32 * (h / 844), 1e-9)
  -- Chat sits at the bottom of the same design card: a larger GUI y is nearer the canvas top.
  local _, y_gear = S.gui_to_css(358, 812, w, h, 1)
  local _, y_chat = S.gui_to_css(358, 100, w, h, 1)
  ok(y_chat > y_gear, "chat below gear")
end)

test("screen: a press reads screen_x/screen_y and falls back to the stretched action.x/y", function()
  for _, c in ipairs(CASES) do
    local w, h = window_of(c)
    local k, ox, oy = S.fit(w, h)
    local gx, gy = 292.7, 517
    local sx, sy = ox + gx * k, oy + gy * k
    local win = { w = w, h = h, dpr = c.dpr }
    local ax, ay = S.press({ screen_x = sx, screen_y = sy }, win)
    near(ax, gx, 1e-9); near(ay, gy, 1e-9)
    -- action.x is screen_x stretched to 390 / w; action.y is the same point stretched to 844 / h
    -- and, like screen_y, runs up from the bottom.
    local bx, by = S.press({ x = sx * 390 / w, y = sy * 844 / h }, win)
    near(bx, gx, 1e-9); near(by, gy, 1e-9)
  end
end)

test("screen: the web's phone bucket is edge to edge, computer layouts are framed", function()
  eq(S.phone(390, 844, true), true)
  eq(S.phone(375, 667, true), true)
  eq(S.phone(1920, 1080, false), false)
  eq(S.phone(1280, 800, false), false)
  -- A sideways phone is short: the phone rule wins even though it is wide.
  eq(S.phone(844, 390, true), true)
  -- A narrow desktop window is still a phone layout in the web's CSS (max-width 460).
  eq(S.phone(400, 800, false), true)
end)

test("screen: a missing __tmScreen answer stays unknown until the shell publishes one", function()
  local saved = _G.html5
  _G.html5 = { run = function() return "" end }
  local Fresh = dofile("lua/screen.lua")
  eq(Fresh.live().phone, true, "the missing answer keeps the pure rule's phone bucket")
  -- The template publishes after the first frame; the same canvas size asks again instead of
  -- locking the computer bucket in (the old '0' answer did). Publish "0" and require the computer
  -- bucket, so this assertion can fail if the later answer is ignored.
  _G.html5.run = function() return "0" end
  eq(Fresh.live().phone, false, "a later published 'computer' answer is read")
  _G.html5 = saved
end)

test("screen: live() uses the canvas CSS box while a new ratio leads the backing resize", function()
  -- The audited governor step: 390x844 CSS at DPR 1.5 (585x1266 backing), then the ratio is
  -- announced as 1.25 while the canvas is still 585x1266. w/dpr would report 468x1012.8; the
  -- canvas box is still 390x844, and the canvas's real ratio is 585/390 = 1.5.
  local had_html5, had_window, had_socket = rawget(_G, "html5"), rawget(_G, "window"), rawget(_G, "socket")
  _G.html5 = { run = function(js)
    if js:find("getBoundingClientRect", 1, true) then return "390 844" end
    return "1"
  end }
  _G.window = {
    get_size = function() return 585, 1266 end,
    get_display_scale = function() return 1.25 end,
  }
  local ok, err = pcall(function()
    local Fresh = dofile("lua/screen.lua")
    local win = Fresh.live()
    near(win.css_w, 390, 1e-9, "css_w is the canvas box, not w/dpr")
    near(win.css_h, 844, 1e-9, "css_h is the canvas box, not w/dpr")
    near(win.dpr, 1.5, 1e-9, "dpr is the ratio the canvas actually has")
    near(win.css, 1.5 / Fresh.fit(585, 1266), 1e-9, "css is one real CSS px in design units")
    eq(win.phone, true, "the shell's phone bucket is still read")
  end)
  _G.html5, _G.window, _G.socket = had_html5, had_window, had_socket
  if not ok then error(err, 0) end
end)

test("screen: corner_px keeps a finger's CSS size under tap_live and ui_live", function()
  eq(S.corner_px({ mode = "desktop", phone = false }, 32, 44), 32)
  eq(S.corner_px({ mode = "phone_portrait", phone = true }, 32, 44), 44)
  local boost = 0.85 / 0.65
  -- tap_live's layout px are 0.65 * boost real CSS px, so the phone size is divided back out.
  near(S.corner_px({ mode = "phone_landscape", shrink = 0.65, boost = boost }, 32, 44), 44 / (0.65 * boost), 1e-9)
  -- ui_live already draws 1:1 CSS px, so the same helper must not divide the boost out again.
  eq(S.corner_px({ ui = true, mode = "phone_landscape", phone = false }, 32, 44), 44)
end)

test("screen: a real CSS length and the safe-area insets convert to design units", function()
  -- 3 window px per page CSS px, 1.5 window px per design unit: one CSS px is two design units.
  local S3 = { page_dpr = 3, k = 1.5, safe = { top = 8, right = 44, bottom = 21, left = 44 } }
  near(S.css_units(S3, 1), 2, 1e-9)
  near(S.safe_units(S3, "left"), 88, 1e-9)
  near(S.safe_units(S3, "right"), 88, 1e-9)
  near(S.safe_units(S3, "top"), 16, 1e-9)
  near(S.safe_units(S3, "bottom"), 42, 1e-9)
  near(S.safe_units(S3, "left"), S.css_units(S3, 44), 1e-9)
  -- No page or no published insets: the corner sits at the edge, as before.
  near(S.safe_units({ page_dpr = 1, k = 1 }, "left"), 0, 1e-9)
end)

test("screen: a short phone's corner size is capped by its visible height", function()
  -- tap_live on 828x309: the target is 44-46 px, not the nominal 56 of a computer disc.
  local S5 = { mode = "phone_landscape", shrink = 309 / 600, boost = 0.85 / (309 / 600), visible_h = 309 }
  local px = S.corner_px(S5, 56, 48)
  near(px * (S5.shrink * S5.boost), 46.35, 1e-6)
  -- ui_live returns the same size in real CSS px.
  local U = { ui = true, mode = "phone_landscape", phone = false, visible_h = 309 }
  near(S.corner_px(U, 56, 48), 46.35, 1e-6)
end)

test("screen: the small gap between corner controls is not clamped to a touch target", function()
  local U = { ui = true, mode = "phone_landscape", phone = false, visible_h = 309 }
  eq(S.corner_px(U, 8, 14), 14)
  eq(S.corner_px(U, 32, 48), 46.35)
end)

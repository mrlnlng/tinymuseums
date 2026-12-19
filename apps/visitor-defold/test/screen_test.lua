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

test("screen: placing uses the browser release rather than a stale engine pointer", function()
  local previous_html5, previous_window = html5, window
  local query
  html5 = { run = function(js) query = js; return "780 1688 150 300" end }
  window = { get_size = function() return 780, 1688 end }
  local x, y = S.placement_point({ released = true, screen_x = 282, screen_y = 591 })
  html5, window = previous_html5, previous_window
  ok(query:find("__tmUpCx", 1, true))
  eq(x, 300)
  eq(y, 600)
end)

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

test("screen: corner_px gives a phone its finger size and a computer its desktop size", function()
  eq(S.corner_px({ mode = "desktop", phone = false }, 32, 44), 32)
  eq(S.corner_px({ mode = "phone_portrait", phone = true }, 32, 44), 44)
  -- A sideways phone reports the desktop layout, so its chrome keeps the web's 32 px computer size.
  eq(S.corner_px({ mode = "desktop", phone = false, shrink = 1, boost = 1 }, 32, 44), 32)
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

test("screen: a sideways phone reports the desktop stage, not a boosted phone layout", function()
  -- The template now hands the engine the scaled desktop stage as its canvas: 478x268.67 CSS at DPR 3
  -- for a 1024x576 stage, inside the owner's 844x280 page. screen_scale.decide sees the page (844x280)
  -- and says the layout is the 1024x576 desktop stage; one layout px is 280/600 real CSS px.
  local had_html5, had_window = rawget(_G, "html5"), rawget(_G, "window")
  _G.html5 = { run = function(js)
    if js:find("getBoundingClientRect", 1, true) then return "478 268.6666666667" end
    if js:find("__tmScreen.phone", 1, true) then return "1" end
    if js:find("insets", 1, true) then return "47 47 0 21" end
    if js:find("s.sideways", 1, true) then return "1 844 280 0.4666666667" end
    if js:find("pointer: coarse", 1, true) then return "1" end
    return ""
  end }
  _G.window = {
    get_size = function() return 1434, 806 end,
    get_display_scale = function() return 3 end,
  }
  local ok, err = pcall(function()
    local Fresh = dofile("lua/screen.lua")
    local S = Fresh.live()
    eq(S.mode, "desktop", "no phone_landscape layout branch runs")
    eq(S.shrink, 1, "desktop copy draws at one scale")
    eq(S.boost, 1); eq(S.panel_boost, 1)
    eq(S.phone, false)
    eq(S.sideways, true, "the exact desktop copy flag")
    near(S.css_w, 1024, 1e-6); near(S.css_h, 576, 1e-6)
    near(S.visible_w, 1024, 1e-6); near(S.visible_h, 576, 1e-6)
    near(S.dpr, 1.4, 1e-6); near(S.page_dpr, 3, 1e-6)
    eq(S.safe.left, 0); eq(S.safe.bottom, 0)
    -- Desktop chrome sizes and the shared fit rule agree with a 1024x576 computer window.
    eq(Fresh.corner_px(S, 32, 48), 32)
    eq(Fresh.panel_fit(S, 250, 299), 1)
    local panel = Fresh.panel_fit_live()
    near(panel.css_h, 310, 1e-6, "enough layout height for the header and scrolling content")
    ok(panel.css_w < S.css_w, "scrolling panels use larger, readable controls")
    near(panel.css_h * panel.css, S.css_h * S.css, 1e-6, "the panel still covers exactly the visible game frame")
  end)
  _G.html5, _G.window = had_html5, had_window
  if not ok then error(err, 0) end
end)


test("screen: the toolbar's page top converts into the scene's layout px", function()
  local had_html5 = rawget(_G, "html5")
  _G.html5 = { run = function() return "388.5" end }
  local ok, err = pcall(function()
    near(S.toolbar_top({ shrink = 1 }), 388.5, 1e-9, "desktop: page px are layout px")
    -- A sideways phone draws the 576-tall layout at 0.515 page px per layout px.
    near(S.toolbar_top({ shrink = 0.515 }), 388.5 / 0.515, 1e-9, "sideways phone: page px / shrink")
    _G.html5 = { run = function() return "" end }
    eq(S.toolbar_top({ shrink = 1 }), 0, "no published bar (or a hidden bar) is 0")
  end)
  _G.html5 = had_html5
  if not ok then error(err, 0) end
end)

test("screen: Percy's corner comes back as frame fractions, nil while the bar is hidden", function()
  local had_html5 = rawget(_G, "html5")
  local ok, err = pcall(function()
    _G.html5 = { run = function() return "0.0912 0.1033" end }
    local r, b = S.toolbar_mail()
    near(r, 0.0912, 1e-9, "right edge fraction")
    near(b, 0.1033, 1e-9, "bottom edge fraction")
    _G.html5 = { run = function() return "" end }
    eq(S.toolbar_mail(), nil, "no box while the bar is off")
  end)
  _G.html5 = had_html5
  if not ok then error(err, 0) end
end)

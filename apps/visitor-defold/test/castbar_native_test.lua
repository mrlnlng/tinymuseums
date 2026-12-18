-- lua/castbar.lua's native side: the installed app's copy of the page's big cast button.
-- The GUI (main/pond/fishing.gui_script, layout_native_cast) draws from these numbers; the touch queue
-- runs through the same consumer as the page's parsed reply.
local C = require "lua.castbar"
local P = require "lua.pondthumb"
local G = require "lua.pondgame"

-- A Screen.ui_live() shape (layout px, y down) as the installed app sees it: native scale 2 of a
-- 1024x576 desktop stage, with the notched phone's safe inset halved into that space.
local function screen(o)
  o = o or {}
  local w, h = o.w or 512, o.h or 288
  return {
    css_w = w, css_h = h, visible_w = w, visible_h = h,
    safe = o.safe or { top = 0, right = 34, bottom = 12, left = 0 },
  }
end

test("castbar native: shows only with the state that shows #tm-cast", function()
  local S = screen()
  ok(C.native_shown(C.action({ phase = "idle" }), S), "the ready button is on")
  ok(C.native_shown(C.action({ phase = "charging", power = 0.7 }), S), "the gauge is on")
  ok(C.native_shown(C.action({ phase = "reeling", holding = true }), S), "reel is on")
  ok(C.native_shown(C.action({ phase = "idle", reveal = {} }), S), "the reveal's CAUGHT button is on")
  ok(not C.native_shown(C.action({ phase = "idle", picker_open = true }), S), "the wager picker hides it")
  ok(not C.native_shown(C.action({ phase = "idle", found = true }), S), "a keepsake card hides it")
  ok(not C.native_shown(nil, S), "no state, no button")
  -- The page also refuses a button that does not fit the usable height; so does the native copy.
  ok(not C.native_shown(C.action({ phase = "idle" }), screen({ w = 150, h = 80,
    safe = { top = 0, right = 10, bottom = 8, left = 0 } })), "a too-short window hides it")
end)

test("castbar native: bottom-right inside the safe area and above the toolbar", function()
  local S = screen()
  local box = C.native_box(S)
  near(box.w, C.native_size(S), 1e-9, "square button")
  near(box.h, box.w, 1e-9, "square button")
  -- castSize() is 2 x the 108 px ring at the page's shrink (288 / 600 here).
  near(box.w, 2 * P.RING * 288 / 600 * 0.6, 1e-9, "60% of the page's castSize")
  near(box.w, 0.36 * 0.6 * S.css_h, 1e-9, "60% of the page's 36% of height")
  near(C.NATIVE_BUTTON_SCALE, 0.6, 1e-9, "the device-feedback shrink")
  near(box.x + box.w, S.css_w - S.safe.right - C.NATIVE_MARGIN, 1e-9, "right edge inside the safe area")
  near(box.y + box.h, S.css_h - S.safe.bottom - C.NATIVE_TOOLBAR - C.NATIVE_MARGIN, 1e-9,
    "bottom edge inside the safe area and above the bar")
  ok(box.x >= 0 and box.y >= 0, "the whole button is on screen")
  ok(box.y + box.h <= S.css_h - S.safe.bottom - C.NATIVE_TOOLBAR, "clear of the toolbar")
  -- A measured bar height moves the button up/down, not the margins.
  local higher = C.native_box(S, 40)
  near(higher.y - box.y, C.NATIVE_TOOLBAR - 40, 1e-9, "the toolbar height is the only variable")
end)

test("castbar native: the label, sub-label, marker and ring come from the action state", function()
  local S = screen()
  local box = C.native_box(S)
  local charge = C.action({ phase = "charging", power = 0.7 })
  local p = C.native_parts(charge, box)
  eq(p.label.text, "HOLD")
  eq(p.sub.text, "70%")
  eq(p.label.px, 16 * p.u, "a short label is the page's 16 px")
  eq(p.sub.px, 11 * p.u, "the sub-label is 11 px")
  near(p.label.x, p.cx, 1e-9, "centred on the disc")
  near(p.marker.x, p.cx + 49 * p.u * math.cos(-math.pi / 2 + 0.7 * math.pi * 2), 1e-9, "marker angle")
  near(p.marker.y, p.cy + 49 * p.u * math.sin(-math.pi / 2 + 0.7 * math.pi * 2), 1e-9, "marker angle")
  near(p.ring.radius, 49 * p.u, 1e-9, "the canvas's 49 px ring")
  near(p.ring.line, 9 * p.u, 1e-9, "the canvas's 9 px stroke")
  eq(p.face.r, 39 * p.u, "the canvas's 39 px face")
  ok(p.icon == nil, "charging has no icon")
  eq(p.face.colour, P.COLOUR.berry_pressed)

  -- The ring is the same exact cover the page strokes, gold sweet zone included.
  local segs = charge.segments
  near(segs[1].a, 0.25, 1e-9)
  near(segs[#segs].b, 1.25, 1e-9)
  local gold
  for _, s in ipairs(segs) do
    if s.colour == P.COLOUR.gold then gold = s end
    ok(s.alpha > 0 and s.alpha <= 1, "every segment carries its alpha")
  end
  ok(gold, "the gold sweet zone is in the native ring")

  -- A long word shrinks to the page's 13 px, and an icon pushes the words down.
  local caught = C.native_parts(C.action({ phase = "idle", reveal = {} }), box)
  eq(caught.label.text, "CAUGHT")
  eq(caught.label.px, 13 * caught.u, "a word over five letters is 13 px")
  local bite = C.native_parts(C.action({ phase = "bite" }), box)
  eq(bite.label.text, "TAP!")
  eq(bite.icon.image, "icon-hook", "TAP! shows the fishing pack hook")
  eq(C.skin(bite.label.text, false), "btn_round_yellow")
  local idle = C.native_parts(C.action({ phase = "idle" }), box)
  ok(idle.label.y > p.label.y, "an icon pushes CAST's word down")
  ok(idle.icon ~= nil and idle.icon.image == "icon-rod", "the rod icon over CAST")
  near(idle.icon.w, 24 * idle.u, 1e-9, "the canvas's 24 px icon")
end)

test("castbar native: a press/release pair is the page reply, parsed the same", function()
  local q = C.queue_new()
  C.queue_down(q, 1000)
  C.queue_up(q, 1700)
  local reply = C.queue_reply(q)
  eq(reply, "1 1 1 1000 1700", "the native queue's reply has the page's shape")
  local on, dseq, useq, down, up = C.parse_reply(reply)
  eq(on, true)
  eq(dseq, 1); eq(useq, 1); eq(down, 1000); eq(up, 1700)

  local page = { C.parse_reply("1 1 1 1000 1700") }
  local native_ev = C.events(dseq, useq, down, up, 0, 0)
  local page_ev = C.events(page[2], page[3], page[4], page[5], 0, 0)
  eq(native_ev.held, page_ev.held, "the same hold decision")
  ok(native_ev.held, "1700 - 1000 ms is a hold")
  eq(#native_ev.events, #page_ev.events, "the same number of events")
  for i = 1, #native_ev.events do eq(native_ev.events[i], page_ev.events[i], "same event order") end
  eq(native_ev.events[1], "down"); eq(native_ev.events[2], "up")
end)

test("castbar native: a quick tap is a tap, and the 200 ms edge is the page's", function()
  local function pair(at, up_at)
    local q = C.queue_new()
    C.queue_down(q, at); C.queue_up(q, up_at)
    local on, ds, us, d, u = C.parse_reply(C.queue_reply(q))
    ok(on)
    return C.events(ds, us, d, u, 0, 0)
  end
  ok(not pair(1000, 1199).held, "199 ms is a tap")
  ok(not pair(1000, 1100).held, "100 ms is a tap")
  ok(pair(1000, 1200).held, "200 ms is the hold edge")
  eq(#pair(1000, 1100).events, 2, "a tap still delivers both edges")
  eq(pair(1000, 1100).events[1], "down")
  eq(pair(1000, 1100).events[2], "up")
  -- A press and a release from the previous press can land between two frames; the older up comes first.
  local both = C.events(2, 3, 2000, 1500, 0, 0)
  eq(both.events[1], "up"); eq(both.events[2], "down")
  ok(not both.held, "an up stamped before the down is not this press's hold")
end)

test("castbar native: a queue event is consumed once", function()
  local first = C.events(1, 0, 1000, 0, 0, 0)
  eq(first.down_new, true); eq(first.up_new, false)
  eq(#first.events, 1); eq(first.events[1], "down")
  local again = C.events(1, 0, 1000, 0, first.down_seq, first.up_seq)
  eq(again.down_new, false); eq(#again.events, 0, "the same down is not pressed twice")
  local released = C.events(1, 1, 1000, 1100, first.down_seq, first.up_seq)
  eq(released.up_new, true); eq(#released.events, 1); eq(released.events[1], "up")
  -- The page's ownership bit is read before events; a closed native queue reports off.
  eq(C.parse_reply(C.queue_reply(C.queue_new(), false)), false, "a closed native queue is not on")
end)

test("castbar native: a press ON the button hits; one beside it does not", function()
  local S = screen()
  S.left, S.top, S.css = -20, 400, 2 -- GUI units: x from the left edge, y up from the bottom
  local box = C.native_box(S)
  local function gui_pt(x, y) return S.left + x * S.css, S.top - y * S.css end
  local cx, cy = box.x + box.w / 2, box.y + box.h / 2
  ok(C.native_hit_test(S, box, gui_pt(cx, cy)), "the centre is on the button")
  ok(C.native_hit_test(S, box, gui_pt(box.x + 1, box.y + 1)), "its top-left corner")
  ok(C.native_hit_test(S, box, gui_pt(box.x + box.w - 1, box.y + box.h - 1)), "its bottom-right corner")
  ok(not C.native_hit_test(S, box, gui_pt(box.x - 40, cy)), "well left of it is the scene")
  ok(not C.native_hit_test(S, box, gui_pt(cx, box.y - 40)), "well above it is the scene")
  -- y is not inverted: the point mirrored about the screen's middle must miss.
  ok(not C.native_hit_test(S, box, gui_pt(cx, S.css_h - cy)), "a mirrored y misses")
  -- Un-converted layout px used as GUI units (the bug being guarded) would miss the button.
  ok(not C.native_hit_test(S, box, cx, cy), "layout px are not GUI units")
  -- The target is at least 44 layout px and always contains the drawn button.
  local hit = C.native_hit(box)
  ok(hit.w >= 44 and hit.h >= 44, "a finger-sized target")
  ok(hit.x <= box.x and hit.y <= box.y and hit.x + hit.w >= box.x + box.w and hit.y + hit.h >= box.y + box.h,
    "the target contains the drawn button")
  near(hit.x + hit.w / 2, cx, 1e-9, "centred"); near(hit.y + hit.h / 2, cy, 1e-9, "centred")
  ok(not C.native_hit_test(S, nil, 0, 0), "no button, no hit")
end)

test("castbar native: the zones are a flat bar directly above the reel bar, same width, no ring", function()
  local reel = { x = 40, y = 200, w = 300, h = 40 }
  local u = 1.5
  local charge = C.action({ phase = "charging", power = 0.7 })
  local nb = C.native_bar(charge, reel, u)
  near(nb.bar.x, reel.x, 1e-9); near(nb.bar.w, reel.w, 1e-9, "the reel bar's width")
  near(nb.bar.y + nb.bar.h + C.NATIVE_BAR_GAP * u, reel.y, 1e-9, "sits directly above the reel bar")
  ok(nb.bar.y + nb.bar.h < reel.y, "above, not overlapping")
  near(nb.marker.x, reel.x + 0.7 * reel.w, 1e-9, "the marker is the power along the bar")
  local gold
  for _, sg in ipairs(nb.segs) do
    ok(sg.x >= reel.x - 1e-9 and sg.x + sg.w <= reel.x + reel.w + 1e-9, "every zone is inside the bar")
    if sg.colour == P.COLOUR.gold then gold = sg end
  end
  ok(gold, "the gold sweet zone is on the bar")
  near(gold.x, reel.x + G.SWEET_LOW * reel.w, 1e-6, "gold starts at the sweet zone's low edge")
  near(gold.w, (G.SWEET_HIGH - G.SWEET_LOW) * reel.w, 1e-6, "and spans the sweet zone")

  local rl = C.action({ phase = "reeling", holding = true, reel = { tension = 0.4, progress = 0.2 } })
  local rb = C.native_bar(rl, reel, u)
  local green
  for _, sg in ipairs(rb.segs) do if sg.colour == P.COLOUR.safe then green = sg end end
  ok(green, "the green safe band is on the bar while reeling")
  near(rb.marker.x, reel.x + 0.4 * reel.w, 1e-9, "the marker follows tension")
  ok(C.native_bar(nil, reel, u) == nil and C.native_bar(rl, nil, u) == nil, "nothing without a state or a reel bar")
  ok(C.native_bar(C.action({ phase = "idle" }), reel, u).marker == nil, "no marker when idle")
end)

test("castbar native: zones touching a bar end get rounded caps, so no square end pokes past the pill", function()
  local reel = { x = 40, y = 200, w = 300, h = 40 }
  local nb = C.native_bar(C.action({ phase = "reeling", holding = true, reel = { tension = 0.4, progress = 0.2 } }), reel, 1)
  local h = nb.bar.h
  local ncaps, left, right = 0, 0, 0
  for _, sg in ipairs(nb.segs) do
    local pc = C.native_seg_pieces(sg, nb.bar)
    ncaps = ncaps + #pc.caps
    for _, cp in ipairs(pc.caps) do
      if math.abs(cp.x - nb.bar.x) < 1e-6 then left = left + 1 end
      if math.abs(cp.x + cp.w - (nb.bar.x + nb.bar.w)) < 1e-6 then right = right + 1 end
    end
    local lo, hi = sg.x, sg.x + sg.w
    local function span(r) lo, hi = math.min(lo, r.x), math.max(hi, r.x + r.w) end
    if pc.body then span(pc.body) end
    for _, cp in ipairs(pc.caps) do span(cp) end
    ok(lo >= sg.x - 1e-6 and hi <= sg.x + sg.w + 1e-6, "pieces stay inside the zone")
  end
  ok(left == 1 and right == 1, "exactly one cap at each end")
  local whole = C.native_seg_pieces({ x = 40, y = 1, w = 300, h = h }, nb.bar)
  ok(#whole.caps == 1 and whole.body == nil, "a zone spanning the bar is one rounded cap")
  local mid = C.native_seg_pieces({ x = 100, y = 1, w = 50, h = h }, nb.bar)
  ok(#mid.caps == 0 and mid.body.w == 50, "an interior zone stays square-ended")
  local lft = C.native_seg_pieces({ x = 40, y = 1, w = 100, h = h }, nb.bar)
  ok(#lft.caps == 1 and lft.caps[1].w == h and lft.body.x == 40 + h / 2 and lft.body.x + lft.body.w == 140, "left zone: round cap plus square body")
  local tiny = C.native_seg_pieces({ x = 40, y = 1, w = 5, h = h }, nb.bar)
  ok(tiny.body == nil and tiny.caps[1].w == 5, "a sliver narrower than the bar's height is just a cap, never past its end")
end)

-- --- finger tracking ---------------------------------------------------------------------------------
local function on_button(x, y) return x >= 400 and x <= 460 and y >= 200 and y <= 260 end
local function kinds(list)
  local k = {}
  for _, e in ipairs(list) do k[#k + 1] = e[1] .. (e.why and (":" .. e.why) or "") end
  return table.concat(k, ",")
end

test("castbar finger: press on the button, move off, release = one down, one up", function()
  local st, log = {}, {}
  local function feed(touches, now)
    local r = C.finger_track(st, touches, on_button, now)
    for _, e in ipairs(r) do log[#log + 1] = e end
    return r
  end
  local r = feed({ { id = 7, pressed = true, x = 430, y = 230 } }, 1000)
  ok(r.claimed, "the press on the button is claimed")
  eq(kinds(log), "down")
  feed({ { id = 7, x = 300, y = 100 } }, 1200)   -- dragged well off the button
  feed({ { id = 7, x = 10, y = 10 } }, 1400)
  eq(kinds(log), "down", "moving off the button does not end the hold")
  feed({ { id = 7, released = true, x = 10, y = 10 } }, 1700)
  eq(kinds(log), "down,up:release")
  eq(log[2].held_ms, 700, "held time is reported")
  feed({}, 1800)
  eq(#log, 2, "nothing more after the release")
end)

test("castbar finger: a second finger elsewhere does not end or restart it", function()
  local st, log = {}, {}
  local function feed(touches, now)
    local r = C.finger_track(st, touches, on_button, now)
    for _, e in ipairs(r) do log[#log + 1] = e end
    return r
  end
  feed({ { id = 1, pressed = true, x = 420, y = 220 } }, 0)
  local r = feed({ { id = 1, x = 420, y = 220 }, { id = 2, pressed = true, x = 50, y = 50 } }, 100)
  ok(not r.claimed, "a finger off the button is not claimed")
  feed({ { id = 1, x = 420, y = 220 }, { id = 2, released = true, x = 50, y = 50 } }, 200)
  eq(kinds(log), "down", "the other finger lifting leaves the hold")
  -- A second finger landing ON the button while held is not a second press.
  r = feed({ { id = 1, x = 420, y = 220 }, { id = 3, pressed = true, x = 440, y = 240 } }, 300)
  ok(not r.claimed and #r == 0, "a held button ignores another finger on it")
  feed({ { id = 1, released = true, x = 420, y = 220 }, { id = 3, x = 440, y = 240 } }, 400)
  eq(kinds(log), "down,up:release")
end)

test("castbar finger: an emptied list cancels, blur ends once, a press off the button is ignored", function()
  local st = {}
  local r = C.finger_track(st, { { id = 4, pressed = true, x = 5, y = 5 } }, on_button, 0)
  ok(not r.claimed and #r == 0 and st.id == nil, "a press off the button starts nothing")
  C.finger_track(st, { { id = 4, pressed = true, x = 430, y = 230 } }, on_button, 10)
  r = C.finger_track(st, {}, on_button, 60)
  eq(kinds(r), "up:cancel"); eq(r[1].held_ms, 50)
  eq(st.id, nil)
  C.finger_track(st, { { id = 5, pressed = true, x = 430, y = 230 } }, on_button, 100)
  local e = C.finger_end(st, "blur", 160)
  eq(e.why, "blur"); eq(e.held_ms, 60)
  eq(C.finger_end(st, "blur", 200), nil, "ending twice gives one up")
  -- A single-touch fallback hold survives an empty multi-touch list.
  st.id, st.at = "primary", 0
  eq(#C.finger_track(st, {}, on_button, 10), 0, "the fallback hold waits for its own release")
end)

-- --- the pond's corners --------------------------------------------------------------------------------
local function column_for(w, h, safe)
  local S = { css_w = w, css_h = h, visible_w = w, visible_h = h, safe = safe }
  local u = P.unit(w, h)
  local c = P.layout(w, h, { u = u, safe = safe, phase = "reeling", reel = {}, owns_net = true })
  return S, c, u, C.native_column(c, u, S)
end

test("castbar layout: tray, reel bar, zone bar and cast button never overlap and keep 12 px", function()
  for _, dim in ipairs({ { 512, 288 }, { 600, 270 }, { 660, 300 }, { 844, 390 } }) do
    local safe = { top = 0, right = 34, bottom = 12, left = 24 }
    local S, c, u, col = column_for(dim[1], dim[2], safe)
    local rects = { tray = col.tray, reel = col.reel, zone = col.zone, button = col.button }
    local names = { "tray", "reel", "zone", "button" }
    for i = 1, #names do
      local r = rects[names[i]]
      ok(r.x >= safe.left and r.x + r.w <= S.css_w - (safe.right or 0) + 1e-9, names[i] .. " inside the safe width @" .. dim[1])
      ok(r.y >= 0 and r.y + r.h <= S.css_h - safe.bottom + 1e-9, names[i] .. " inside the safe height @" .. dim[1])
      for j = i + 1, #names do
        local o = rects[names[j]]
        ok(not C.rects_overlap(r, o), names[i] .. " does not overlap " .. names[j] .. " @" .. dim[1])
      end
    end
    ok(col.tray.y - (col.reel.y + col.reel.h) >= C.COLUMN_GAP - 1e-9, "tray to reel gap")
    ok(col.reel.y - (col.zone.y + col.zone.h) >= C.COLUMN_GAP - 1e-9, "reel to zone gap")
    ok(col.button.x - (col.tray.x + col.tray.w) >= C.COLUMN_GAP, "button clear of the tray sideways")
    ok(col.button.w + 2 * C.NATIVE_HIT_PAD >= C.NATIVE_HIT_MIN, "touch target >= 44")
    -- Order bottom up: tray, reel, zone.
    ok(col.zone.y < col.reel.y and col.reel.y < col.tray.y, "zone above reel above tray")
    -- The zone bar the GUI draws (native_bar over the shifted reel) is the rect tested.
    local nb = C.native_bar(C.action({ phase = "idle" }), col.reel, u)
    near(nb.bar.y - 2 * u, col.zone.y, 1e-9, "the zone rect is the drawn bar plus its plate")
  end
end)
